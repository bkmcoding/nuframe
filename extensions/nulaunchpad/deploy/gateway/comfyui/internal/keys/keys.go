// Package keys stores only hashes of gateway bearer keys and their metadata.
package keys

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

var (
	ErrInvalid    = errors.New("invalid bearer key")
	ErrValidation = errors.New("invalid key parameters")
)

var allowedScopes = map[string]bool{
	"control":     true,
	"keys:manage": true,
	"generate":    true,
	"read":        true,
}

type Key struct {
	ID          string     `json:"id"`
	Name        string     `json:"name"`
	Scopes      []string   `json:"scopes"`
	ExpiresAt   time.Time  `json:"expires_at"`
	RateLimit   int        `json:"rate_limit"`
	Concurrency int        `json:"concurrency"`
	JobBudget   int        `json:"job_budget"`
	JobsUsed    int        `json:"jobs_used"`
	RevokedAt   *time.Time `json:"revoked_at,omitempty"`
	CreatedAt   time.Time  `json:"created_at"`
}

func (k Key) HasScope(scope string) bool {
	for _, candidate := range k.Scopes {
		if candidate == scope {
			return true
		}
	}

	return false
}

type Registry struct {
	db     *sql.DB
	pepper []byte
	now    func() time.Time
}

func Open(path string, pepper []byte) (*Registry, error) {
	if len(pepper) < 32 {
		return nil, fmt.Errorf("key pepper must be at least 32 bytes")
	}

	db, err := sql.Open("sqlite", "file:"+path+"?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=foreign_keys(1)")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)

	r := &Registry{db: db, pepper: pepper, now: time.Now}
	if err := r.migrate(); err != nil {
		_ = db.Close()

		return nil, err
	}

	return r, nil
}

func (r *Registry) Close() error { return r.db.Close() }

func (r *Registry) DB() *sql.DB { return r.db }

func (r *Registry) migrate() error {
	_, err := r.db.Exec(`
		CREATE TABLE IF NOT EXISTS gateway_keys (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			hash BLOB NOT NULL,
			scopes TEXT NOT NULL,
			expires_at INTEGER NOT NULL,
			rate_limit INTEGER NOT NULL,
			concurrency INTEGER NOT NULL,
			job_budget INTEGER NOT NULL,
			jobs_used INTEGER NOT NULL DEFAULT 0,
			revoked_at INTEGER,
			created_at INTEGER NOT NULL
		);
		CREATE INDEX IF NOT EXISTS gateway_keys_expiry ON gateway_keys(expires_at);
	`)

	return err
}

type CreateInput struct {
	Name        string
	Scopes      []string
	ExpiresAt   time.Time
	RateLimit   int
	Concurrency int
	JobBudget   int
}

func (r *Registry) Create(ctx context.Context, input CreateInput) (Key, string, error) {
	name := strings.TrimSpace(input.Name)
	if name == "" || len(name) > 100 {
		return Key{}, "", fmt.Errorf("%w: name must be 1-100 characters", ErrValidation)
	}
	if len(input.Scopes) == 0 {
		return Key{}, "", fmt.Errorf("%w: at least one scope is required", ErrValidation)
	}
	seen := map[string]bool{}
	scopes := make([]string, 0, len(input.Scopes))
	for _, scope := range input.Scopes {
		if !allowedScopes[scope] {
			return Key{}, "", fmt.Errorf("%w: unsupported scope %q", ErrValidation, scope)
		}
		if !seen[scope] {
			seen[scope] = true
			scopes = append(scopes, scope)
		}
	}
	if !input.ExpiresAt.After(r.now().Add(time.Minute)) || input.ExpiresAt.After(r.now().Add(366*24*time.Hour)) {
		return Key{}, "", fmt.Errorf("%w: expiry must be between 1 minute and 366 days", ErrValidation)
	}
	if input.RateLimit < 1 || input.RateLimit > 10000 {
		return Key{}, "", fmt.Errorf("%w: rate limit must be 1-10000 requests per minute", ErrValidation)
	}
	if input.Concurrency < 1 || input.Concurrency > 100 {
		return Key{}, "", fmt.Errorf("%w: concurrency must be 1-100", ErrValidation)
	}
	if input.JobBudget < -1 || input.JobBudget > 1000000 {
		return Key{}, "", fmt.Errorf("%w: job budget must be -1 (unlimited) or 0-1000000", ErrValidation)
	}

	idBytes := make([]byte, 8)
	secretBytes := make([]byte, 32)
	if _, err := rand.Read(idBytes); err != nil {
		return Key{}, "", err
	}
	if _, err := rand.Read(secretBytes); err != nil {
		return Key{}, "", err
	}

	id := hex.EncodeToString(idBytes)
	secret := base64.RawURLEncoding.EncodeToString(secretBytes)
	token := "gwk_" + id + "_" + secret
	hash := r.hash(token)
	now := r.now().UTC()
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO gateway_keys
			(id, name, hash, scopes, expires_at, rate_limit, concurrency, job_budget, jobs_used, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
	`, id, name, hash, strings.Join(scopes, ","), input.ExpiresAt.UTC().Unix(), input.RateLimit, input.Concurrency, input.JobBudget, now.Unix())
	if err != nil {
		return Key{}, "", err
	}

	return Key{
		ID: id, Name: name, Scopes: scopes, ExpiresAt: input.ExpiresAt.UTC(),
		RateLimit: input.RateLimit, Concurrency: input.Concurrency,
		JobBudget: input.JobBudget, CreatedAt: now,
	}, token, nil
}

func (r *Registry) Authenticate(ctx context.Context, token string) (Key, error) {
	token = strings.TrimSpace(token)
	if len(token) > 256 || !strings.HasPrefix(token, "gwk_") {
		return Key{}, ErrInvalid
	}
	rest := strings.TrimPrefix(token, "gwk_")
	if len(rest) < 16+1+32 || rest[16] != '_' {
		return Key{}, ErrInvalid
	}
	id, secret := rest[:16], rest[17:]
	if len(secret) < 32 || len(secret) > 128 {
		return Key{}, ErrInvalid
	}
	if _, err := hex.DecodeString(id); err != nil {
		return Key{}, ErrInvalid
	}

	var (
		key       Key
		scopes    string
		hash      []byte
		expiresAt int64
		revokedAt sql.NullInt64
		createdAt int64
	)
	err := r.db.QueryRowContext(ctx, `
		SELECT id, name, hash, scopes, expires_at, rate_limit, concurrency, job_budget, jobs_used, revoked_at, created_at
		FROM gateway_keys WHERE id = ?
	`, id).Scan(
		&key.ID, &key.Name, &hash, &scopes, &expiresAt, &key.RateLimit,
		&key.Concurrency, &key.JobBudget, &key.JobsUsed, &revokedAt, &createdAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return Key{}, ErrInvalid
	}
	if err != nil {
		return Key{}, err
	}
	if revokedAt.Valid || expiresAt <= r.now().Unix() {
		return Key{}, ErrInvalid
	}
	if !hmac.Equal(hash, r.hash(token)) {
		return Key{}, ErrInvalid
	}

	key.Scopes = splitScopes(scopes)
	key.ExpiresAt = time.Unix(expiresAt, 0).UTC()
	key.CreatedAt = time.Unix(createdAt, 0).UTC()
	if revokedAt.Valid {
		t := time.Unix(revokedAt.Int64, 0).UTC()
		key.RevokedAt = &t
	}

	return key, nil
}

func (r *Registry) List(ctx context.Context) ([]Key, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, name, scopes, expires_at, rate_limit, concurrency, job_budget, jobs_used, revoked_at, created_at
		FROM gateway_keys ORDER BY created_at DESC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var result []Key
	for rows.Next() {
		var (
			key       Key
			scopes    string
			expiresAt int64
			revokedAt sql.NullInt64
			createdAt int64
		)
		if err := rows.Scan(&key.ID, &key.Name, &scopes, &expiresAt, &key.RateLimit,
			&key.Concurrency, &key.JobBudget, &key.JobsUsed, &revokedAt, &createdAt); err != nil {
			return nil, err
		}
		key.Scopes = splitScopes(scopes)
		key.ExpiresAt = time.Unix(expiresAt, 0).UTC()
		key.CreatedAt = time.Unix(createdAt, 0).UTC()
		if revokedAt.Valid {
			t := time.Unix(revokedAt.Int64, 0).UTC()
			key.RevokedAt = &t
		}
		result = append(result, key)
	}

	return result, rows.Err()
}

func (r *Registry) Revoke(ctx context.Context, id string) error {
	result, err := r.db.ExecContext(ctx,
		`UPDATE gateway_keys SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL`,
		r.now().Unix(), id,
	)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return sql.ErrNoRows
	}

	return nil
}

func (r *Registry) hash(token string) []byte {
	mac := hmac.New(sha256.New, r.pepper)
	_, _ = mac.Write([]byte(token))

	return mac.Sum(nil)
}

func splitScopes(value string) []string {
	var result []string
	for _, scope := range strings.Split(value, ",") {
		if scope != "" {
			result = append(result, scope)
		}
	}

	return result
}
