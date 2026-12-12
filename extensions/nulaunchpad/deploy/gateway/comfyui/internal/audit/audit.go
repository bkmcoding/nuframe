// Package audit records mutating gateway calls without secrets or prompts.
package audit

import (
	"context"
	"database/sql"
	"time"
)

type Store struct {
	db  *sql.DB
	now func() time.Time
}

func New(db *sql.DB) (*Store, error) {
	if _, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS gateway_audit (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			key_id TEXT NOT NULL,
			action TEXT NOT NULL,
			job_id TEXT,
			result TEXT NOT NULL,
			detail TEXT,
			created_at INTEGER NOT NULL
		);
		CREATE INDEX IF NOT EXISTS gateway_audit_created ON gateway_audit(created_at);
	`); err != nil {
		return nil, err
	}

	return &Store{db: db, now: time.Now}, nil
}

func (s *Store) Record(ctx context.Context, keyID, action, jobID, result, detail string) error {
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO gateway_audit (key_id, action, job_id, result, detail, created_at)
		VALUES (?, ?, NULLIF(?, ''), ?, NULLIF(?, ''), ?)
	`, keyID, action, jobID, result, detail, s.now().Unix())

	return err
}

type Record struct {
	KeyID  string `json:"key_id"`
	Action string `json:"action"`
	JobID  string `json:"job_id,omitempty"`
	Result string `json:"result"`
	Detail string `json:"detail,omitempty"`
}

func (s *Store) Recent(ctx context.Context, limit int) ([]Record, error) {
	if limit < 1 || limit > 1000 {
		limit = 100
	}
	rows, err := s.db.QueryContext(ctx, `
		SELECT key_id, action, COALESCE(job_id, ''), result, COALESCE(detail, '')
		FROM gateway_audit ORDER BY id DESC LIMIT ?
	`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var records []Record
	for rows.Next() {
		var record Record
		if err := rows.Scan(&record.KeyID, &record.Action, &record.JobID, &record.Result, &record.Detail); err != nil {
			return nil, err
		}
		records = append(records, record)
	}

	return records, rows.Err()
}

func (s *Store) PurgeBefore(ctx context.Context, before time.Time) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM gateway_audit WHERE created_at < ?`, before.Unix())

	return err
}
