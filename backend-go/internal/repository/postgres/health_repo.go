package postgres

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
)

// HealthChecker wraps pgxpool.Pool to satisfy domain.HealthChecker.
type HealthChecker struct {
	pool *pgxpool.Pool
}

func NewHealthChecker(pool *pgxpool.Pool) *HealthChecker {
	return &HealthChecker{pool: pool}
}

func (h *HealthChecker) Ping(ctx context.Context) error {
	return database.Ping(ctx, h.pool)
}
