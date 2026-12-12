// Package limit holds the small in-process per-key request window.
package limit

import (
	"sync"
	"time"
)

type window struct {
	minute int64
	count  int
}

type Limiter struct {
	mu      sync.Mutex
	windows map[string]window
	now     func() time.Time
}

func New() *Limiter {
	return &Limiter{windows: map[string]window{}, now: time.Now}
}

// Allow counts a request in the current one-minute window. The gateway runs
// as one process; a future multi-instance deployment must move this counter
// into shared storage.
func (l *Limiter) Allow(keyID string, limit int) bool {
	if limit <= 0 {
		return false
	}

	l.mu.Lock()
	defer l.mu.Unlock()

	minute := l.now().Unix() / 60
	current := l.windows[keyID]
	if current.minute != minute {
		l.windows[keyID] = window{minute: minute, count: 1}

		return true
	}
	if current.count >= limit {
		return false
	}
	current.count++
	l.windows[keyID] = current

	return true
}
