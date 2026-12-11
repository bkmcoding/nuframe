// Package jobs owns job state and the per-key budget and concurrency gate.
package jobs

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"
)

var (
	ErrNotFound    = errors.New("job not found")
	ErrConcurrency = errors.New("per-key concurrency limit reached")
	ErrBudget      = errors.New("per-key job budget exhausted")
	ErrKey         = errors.New("key not found")
)

const (
	StatusQueued    = "queued"
	StatusRunning   = "running"
	StatusSucceeded = "succeeded"
	StatusFailed    = "failed"
)

type Output struct {
	Index       int    `json:"index"`
	Filename    string `json:"filename"`
	ContentType string `json:"content_type"`
	Bytes       int64  `json:"bytes"`
}

type Job struct {
	ID        string    `json:"id"`
	KeyID     string    `json:"key_id,omitempty"`
	Template  string    `json:"template"`
	Status    string    `json:"status"`
	PromptID  string    `json:"prompt_id,omitempty"`
	Error     string    `json:"error,omitempty"`
	Outputs   []Output  `json:"outputs,omitempty"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type Store struct {
	db        *sql.DB
	outputDir string
	now       func() time.Time
}

func Open(db *sql.DB, outputDir string) (*Store, error) {
	if err := os.MkdirAll(outputDir, 0o700); err != nil {
		return nil, err
	}
	if _, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS gateway_jobs (
			id TEXT PRIMARY KEY,
			key_id TEXT NOT NULL,
			template TEXT NOT NULL,
			status TEXT NOT NULL,
			prompt_id TEXT,
			error TEXT,
			outputs_json TEXT,
			created_at INTEGER NOT NULL,
			updated_at INTEGER NOT NULL
		);
		CREATE INDEX IF NOT EXISTS gateway_jobs_key ON gateway_jobs(key_id, status);
		CREATE INDEX IF NOT EXISTS gateway_jobs_created ON gateway_jobs(created_at);
	`); err != nil {
		return nil, err
	}

	return &Store{db: db, outputDir: outputDir, now: time.Now}, nil
}

func (s *Store) Create(ctx context.Context, keyID, template string) (Job, error) {
	id := newID()
	now := s.now().Unix()

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Job{}, err
	}
	defer func() { _ = tx.Rollback() }()

	var (
		budget      int
		used        int
		concurrency int
		revokedAt   sql.NullInt64
		expiresAt   int64
	)
	err = tx.QueryRowContext(ctx, `
		SELECT job_budget, jobs_used, concurrency, revoked_at, expires_at
		FROM gateway_keys WHERE id = ?
	`, keyID).Scan(&budget, &used, &concurrency, &revokedAt, &expiresAt)
	if errors.Is(err, sql.ErrNoRows) {
		return Job{}, ErrKey
	}
	if err != nil {
		return Job{}, err
	}
	if revokedAt.Valid || expiresAt <= s.now().Unix() {
		return Job{}, ErrKey
	}

	var active int
	if err := tx.QueryRowContext(ctx,
		`SELECT COUNT(*) FROM gateway_jobs WHERE key_id = ? AND status IN (?, ?)`,
		keyID, StatusQueued, StatusRunning,
	).Scan(&active); err != nil {
		return Job{}, err
	}
	if active >= concurrency {
		return Job{}, ErrConcurrency
	}
	if budget >= 0 && used >= budget {
		return Job{}, ErrBudget
	}

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO gateway_jobs (id, key_id, template, status, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?)
	`, id, keyID, template, StatusQueued, now, now); err != nil {
		return Job{}, err
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE gateway_keys SET jobs_used = jobs_used + 1 WHERE id = ?`, keyID,
	); err != nil {
		return Job{}, err
	}
	if err := tx.Commit(); err != nil {
		return Job{}, err
	}

	return Job{
		ID: id, KeyID: keyID, Template: template, Status: StatusQueued,
		CreatedAt: time.Unix(now, 0).UTC(), UpdatedAt: time.Unix(now, 0).UTC(),
	}, nil
}

func (s *Store) SetPrompt(ctx context.Context, id, promptID string) error {
	_, err := s.db.ExecContext(ctx, `
		UPDATE gateway_jobs SET prompt_id = ?, status = ?, updated_at = ?
		WHERE id = ? AND status IN (?, ?)
	`, promptID, StatusRunning, s.now().Unix(), id, StatusQueued, StatusRunning)

	return err
}

func (s *Store) Fail(ctx context.Context, id, message string) error {
	_, err := s.db.ExecContext(ctx, `
		UPDATE gateway_jobs SET status = ?, error = ?, updated_at = ?
		WHERE id = ? AND status IN (?, ?, ?)
	`, StatusFailed, truncate(message, 500), s.now().Unix(), id, StatusQueued, StatusRunning, StatusFailed)

	return err
}

func (s *Store) Succeed(ctx context.Context, id string, outputs []Output) error {
	encoded, err := json.Marshal(outputs)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `
		UPDATE gateway_jobs SET status = ?, outputs_json = ?, error = NULL, updated_at = ?
		WHERE id = ?
	`, StatusSucceeded, string(encoded), s.now().Unix(), id)

	return err
}

func (s *Store) Get(ctx context.Context, id string) (Job, error) {
	return s.scanJob(s.db.QueryRowContext(ctx, jobSelect+` WHERE id = ?`, id))
}

func (s *Store) GetForKey(ctx context.Context, id, keyID string) (Job, error) {
	return s.scanJob(s.db.QueryRowContext(ctx, jobSelect+` WHERE id = ? AND key_id = ?`, id, keyID))
}

func (s *Store) Delete(ctx context.Context, id, keyID string) error {
	result, err := s.db.ExecContext(ctx, `DELETE FROM gateway_jobs WHERE id = ? AND key_id = ?`, id, keyID)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrNotFound
	}
	if err := os.RemoveAll(s.OutputPath(id)); err != nil {
		return err
	}

	return nil
}

func (s *Store) OutputPath(id string) string {
	return filepath.Join(s.outputDir, sanitizeID(id))
}

func (s *Store) PurgeBefore(ctx context.Context, before time.Time) error {
	rows, err := s.db.QueryContext(ctx, `SELECT id FROM gateway_jobs WHERE created_at < ?`, before.Unix())
	if err != nil {
		return err
	}
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		ids = append(ids, id)
	}
	if err := rows.Close(); err != nil {
		return err
	}
	for _, id := range ids {
		if err := os.RemoveAll(s.OutputPath(id)); err != nil {
			return err
		}
	}
	if len(ids) == 0 {
		return nil
	}
	_, err = s.db.ExecContext(ctx, `DELETE FROM gateway_jobs WHERE created_at < ?`, before.Unix())

	return err
}

const jobSelect = `SELECT id, key_id, template, status, COALESCE(prompt_id, ''),
	COALESCE(error, ''), COALESCE(outputs_json, '[]'), created_at, updated_at
	FROM gateway_jobs`

func (s *Store) scanJob(row *sql.Row) (Job, error) {
	var (
		job       Job
		outputs   string
		createdAt int64
		updatedAt int64
	)
	err := row.Scan(&job.ID, &job.KeyID, &job.Template, &job.Status, &job.PromptID,
		&job.Error, &outputs, &createdAt, &updatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return Job{}, ErrNotFound
	}
	if err != nil {
		return Job{}, err
	}
	if outputs != "" && outputs != "[]" {
		if err := json.Unmarshal([]byte(outputs), &job.Outputs); err != nil {
			return Job{}, fmt.Errorf("invalid job outputs: %w", err)
		}
	}
	job.CreatedAt = time.Unix(createdAt, 0).UTC()
	job.UpdatedAt = time.Unix(updatedAt, 0).UTC()

	return job, nil
}

func newID() string {
	var bytes [16]byte
	if _, err := rand.Read(bytes[:]); err != nil {
		return fmt.Sprintf("job-%d", time.Now().UnixNano())
	}

	return fmt.Sprintf("%x", bytes)
}

func sanitizeID(id string) string {
	out := make([]rune, 0, len(id))
	for _, char := range id {
		if (char >= 'a' && char <= 'z') || (char >= '0' && char <= '9') {
			out = append(out, char)
		}
	}
	if len(out) == 0 {
		return "unknown"
	}

	return string(out)
}

func truncate(value string, limit int) string {
	runes := []rune(value)
	if len(runes) <= limit {
		return value
	}

	return string(runes[:limit])
}
