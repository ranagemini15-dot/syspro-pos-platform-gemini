package postgres

import (
	"context"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type BackofficeRepository struct {
	pool      *pgxpool.Pool
	salesRepo *SalesRepository
}

func NewBackofficeRepository(pool *pgxpool.Pool, salesRepo *SalesRepository) *BackofficeRepository {
	ensureCustomerAcquisitionSchema(context.Background(), pool)
	return &BackofficeRepository{pool: pool, salesRepo: salesRepo}
}

func normalizeDateRange(startDate, endDate string) (string, string) {
	today := time.Now().Format("2006-01-02")
	s := strings.TrimSpace(startDate)
	e := strings.TrimSpace(endDate)
	if s == "" {
		s = today
	}
	if e == "" {
		e = today
	}
	return s, e
}
