package service

import (
	"context"
	"fmt"
	"strconv"
	"strings"

	"syspro-pos/backend/internal/domain"
)

type promoProductLister interface {
	ListPromoProducts(ctx context.Context, kodeCabang string, limit int) ([]domain.Product, error)
}

type ProductService struct {
	repo domain.ProductRepository
}

func NewProductService(repo domain.ProductRepository) *ProductService {
	return &ProductService{repo: repo}
}

// ParseScanInput parses barcode scanner input supporting multiplier syntax "qty*barcode"
// (for example, "5*20004224" -> qty = 5, code = "20004224").
func ParseScanInput(raw string) (float64, string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return 0, "", fmt.Errorf("%w: scan code is required", domain.ErrInvalidInput)
	}

	qty := 1.0
	code := trimmed

	if idx := strings.Index(trimmed, "*"); idx > 0 {
		left := strings.TrimSpace(trimmed[:idx])
		right := strings.TrimSpace(trimmed[idx+1:])
		if right == "" {
			return 0, "", fmt.Errorf("%w: barcode after '*' cannot be empty", domain.ErrInvalidInput)
		}
		parsedQty, err := strconv.ParseFloat(left, 64)
		if err != nil || parsedQty <= 0 {
			return 0, "", fmt.Errorf("%w: invalid quantity multiplier %q", domain.ErrInvalidInput, left)
		}
		qty = parsedQty
		code = right
	}

	return qty, code, nil
}

func (s *ProductService) Scan(ctx context.Context, rawCode string, kodeCabang string) (*domain.ProductScanResult, error) {
	qty, code, err := ParseScanInput(rawCode)
	if err != nil {
		return nil, err
	}

	product, err := s.repo.FindByScanCode(ctx, code, kodeCabang)
	if err != nil {
		return nil, err
	}

	return &domain.ProductScanResult{
		RawInput: strings.TrimSpace(rawCode),
		Code:     code,
		Qty:      qty,
		Product:  *product,
	}, nil
}

func (s *ProductService) SearchProducts(ctx context.Context, query, category, kodeCabang string, limit, offset int) ([]domain.Product, error) {
	return s.repo.SearchProducts(ctx, query, category, kodeCabang, limit, offset)
}

func (s *ProductService) SearchCustomers(ctx context.Context, query string, limit int) ([]domain.Customer, error) {
	return s.repo.SearchCustomers(ctx, query, limit)
}

func (s *ProductService) ListPromoProducts(ctx context.Context, kodeCabang string, limit int) ([]domain.Product, error) {
	if lister, ok := s.repo.(promoProductLister); ok {
		return lister.ListPromoProducts(ctx, kodeCabang, limit)
	}
	return []domain.Product{}, nil
}
