package service

import (
	"context"
	"fmt"
	"math"
	"strings"

	"syspro-pos/backend/internal/domain"
)

type ERPPrintingOpsRepository interface {
	ListPrintEstimates(ctx context.Context, status string) ([]domain.PrintEstimate, error)
	GetPrintEstimate(ctx context.Context, estimateID int64) (*domain.PrintEstimate, error)
	CreatePrintEstimate(ctx context.Context, in domain.PrintEstimateCreateInput, calc domain.PrintEstimatePreviewResult, actor string) (*domain.PrintEstimate, error)
	ApprovePrintEstimate(ctx context.Context, estimateID int64, actor string) (*domain.PrintEstimate, error)
	ConvertPrintEstimateToSQ(ctx context.Context, estimateID int64, actor string) (*domain.PrintEstimate, error)

	ListPBs(ctx context.Context, status string) ([]domain.InternalRequestPB, error)
	GetPB(ctx context.Context, pbID int64) (*domain.InternalRequestPB, error)
	CreatePB(ctx context.Context, in domain.InternalRequestPBCreateInput, actor string) (*domain.InternalRequestPB, error)
	ApprovePB(ctx context.Context, pbID int64, actor string) (*domain.InternalRequestPB, error)
	PackPB(ctx context.Context, pbID int64, in domain.PBPackInput, actor string) (*domain.InternalRequestPB, error)
	IssuePB(ctx context.Context, pbID int64, actor string) (*domain.InternalRequestPB, error)

	ListRIUs(ctx context.Context, direction, status string) ([]domain.UnplannedRIU, error)
	GetRIU(ctx context.Context, riuID int64) (*domain.UnplannedRIU, error)
	CreateRIU(ctx context.Context, in domain.UnplannedRIUCreateInput, actor string) (*domain.UnplannedRIU, error)
	PostRIU(ctx context.Context, riuID int64, actor string) (*domain.UnplannedRIU, error)
}

type ERPPrintingOpsService struct {
	repo ERPPrintingOpsRepository
}

func NewERPPrintingOpsService(repo ERPPrintingOpsRepository) *ERPPrintingOpsService {
	return &ERPPrintingOpsService{repo: repo}
}

func round2Prn(v float64) float64 {
	return math.Round(v*100) / 100
}

// ComputePrintEstimate calculates paper plano sheets, auto-plate counts, BOP/BTKL, finishing/outsource,
// total HPP, HPP/copy, and suggested selling price deterministically.
func ComputePrintEstimate(oplah int, marginPct float64, comps []domain.PrintEstimateCompInput) (domain.PrintEstimatePreviewResult, error) {
	if oplah <= 0 {
		return domain.PrintEstimatePreviewResult{}, fmt.Errorf("%w: oplah harus lebih dari 0", domain.ErrInvalidInput)
	}
	if len(comps) == 0 {
		return domain.PrintEstimatePreviewResult{}, fmt.Errorf("%w: minimal 1 komponen estimasi cetak diperlukan", domain.ErrInvalidInput)
	}
	if marginPct < 0 {
		marginPct = 0
	}

	out := make([]domain.PrintEstimateComp, 0, len(comps))
	var sumMat, sumPlate, sumLabor, sumFin float64

	for i, c := range comps {
		ctype := strings.ToUpper(strings.TrimSpace(c.CompType))
		if ctype == "" {
			ctype = "ISI"
		}
		cname := strings.TrimSpace(c.CompName)
		if cname == "" {
			cname = ctype
		}
		isPaper := ctype == "ISI" || ctype == "COVER" || ctype == "SISIPAN" || ctype == "KARTON"
		impo := c.ImpositionUp
		if impo <= 0 {
			impo = 16
		}
		insheet := c.InsheetPct
		if insheet < 0 {
			insheet = 0
		}

		planoSheets := 0.0
		matCost := 0.0
		plateQty := c.PlateQty
		plateCost := 0.0
		labor := round2Prn(math.Max(c.MachineBOPBTKL, 0))
		fin := round2Prn(math.Max(c.FinishingCost, 0))

		if isPaper {
			var baseSheets float64
			if c.Pages > 0 {
				baseSheets = (float64(oplah) * float64(c.Pages)) / float64(impo*2)
			} else {
				baseSheets = float64(oplah) / float64(impo)
			}
			planoSheets = math.Ceil(baseSheets * (1 + insheet/100))
			matCost = round2Prn(planoSheets * math.Max(c.PaperUnitPrice, 0))

			if plateQty <= 0 && ctype != "KARTON" && (c.ColorsFront > 0 || c.ColorsBack > 0) {
				pages := c.Pages
				if pages <= 0 {
					pages = 2
				}
				forms := math.Ceil(float64(pages) / float64(impo*2))
				if forms < 1 {
					forms = 1
				}
				plateQty = int(forms) * (c.ColorsFront + c.ColorsBack)
			}
			plateCost = round2Prn(float64(plateQty) * math.Max(c.PlateUnitCost, 0))
		}

		sub := round2Prn(matCost + plateCost + labor + fin)
		sumMat += matCost
		sumPlate += plateCost
		sumLabor += labor
		sumFin += fin

		out = append(out, domain.PrintEstimateComp{
			Seq:            i + 1,
			CompType:       ctype,
			CompName:       cname,
			PaperSKU:       strings.ToUpper(strings.TrimSpace(c.PaperSKU)),
			Pages:          c.Pages,
			ImpositionUp:   impo,
			ColorsFront:    c.ColorsFront,
			ColorsBack:     c.ColorsBack,
			InsheetPct:     insheet,
			PlanoSheets:    planoSheets,
			PaperUnitPrice: round2Prn(c.PaperUnitPrice),
			MaterialCost:   matCost,
			PlateQty:       plateQty,
			PlateUnitCost:  round2Prn(c.PlateUnitCost),
			PlateCost:      plateCost,
			MachineBOPBTKL: labor,
			FinishingCost:  fin,
			SubtotalCost:   sub,
			Notes:          strings.TrimSpace(c.Notes),
		})
	}

	totalHPP := round2Prn(sumMat + sumPlate + sumLabor + sumFin)
	hppCopy := round2Prn(totalHPP / float64(oplah))
	suggested := round2Prn(hppCopy * (1 + marginPct/100))

	return domain.PrintEstimatePreviewResult{
		Oplah:                   oplah,
		MarginPct:               marginPct,
		TotalMaterialCost:       round2Prn(sumMat),
		TotalPlateCost:          round2Prn(sumPlate),
		TotalPrintLaborBOP:      round2Prn(sumLabor),
		TotalFinishingOutsource: round2Prn(sumFin),
		TotalHPP:                totalHPP,
		HPPPerCopy:              hppCopy,
		SuggestedPricePerCopy:   suggested,
		Components:              out,
	}, nil
}

// --- Service Methods ---

func (s *ERPPrintingOpsService) PreviewEstimate(in domain.PrintEstimateCreateInput) (*domain.PrintEstimatePreviewResult, error) {
	res, err := ComputePrintEstimate(in.Oplah, in.MarginPct, in.Components)
	if err != nil {
		return nil, err
	}
	return &res, nil
}
func (s *ERPPrintingOpsService) ListPrintEstimates(ctx context.Context, status string) ([]domain.PrintEstimate, error) {
	return s.repo.ListPrintEstimates(ctx, status)
}
func (s *ERPPrintingOpsService) GetPrintEstimate(ctx context.Context, id int64) (*domain.PrintEstimate, error) {
	return s.repo.GetPrintEstimate(ctx, id)
}
func (s *ERPPrintingOpsService) CreatePrintEstimate(ctx context.Context, in domain.PrintEstimateCreateInput, actor string) (*domain.PrintEstimate, error) {
	in.BookTitle = strings.TrimSpace(in.BookTitle)
	if in.BookTitle == "" {
		return nil, fmt.Errorf("%w: book_title wajib diisi", domain.ErrInvalidInput)
	}
	in.BindingType = strings.ToUpper(strings.TrimSpace(in.BindingType))
	if in.BindingType == "" {
		in.BindingType = "SOFTCOVER"
	}
	calc, err := ComputePrintEstimate(in.Oplah, in.MarginPct, in.Components)
	if err != nil {
		return nil, err
	}
	return s.repo.CreatePrintEstimate(ctx, in, calc, actor)
}
func (s *ERPPrintingOpsService) ApprovePrintEstimate(ctx context.Context, id int64, actor string) (*domain.PrintEstimate, error) {
	return s.repo.ApprovePrintEstimate(ctx, id, actor)
}
func (s *ERPPrintingOpsService) ConvertPrintEstimateToSQ(ctx context.Context, id int64, actor string) (*domain.PrintEstimate, error) {
	return s.repo.ConvertPrintEstimateToSQ(ctx, id, actor)
}

func (s *ERPPrintingOpsService) ListPBs(ctx context.Context, status string) ([]domain.InternalRequestPB, error) {
	return s.repo.ListPBs(ctx, status)
}
func (s *ERPPrintingOpsService) GetPB(ctx context.Context, id int64) (*domain.InternalRequestPB, error) {
	return s.repo.GetPB(ctx, id)
}
func (s *ERPPrintingOpsService) CreatePB(ctx context.Context, in domain.InternalRequestPBCreateInput, actor string) (*domain.InternalRequestPB, error) {
	if in.FromWarehouseID <= 0 || len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: from_warehouse_id dan minimal 1 item wajib diisi", domain.ErrInvalidInput)
	}
	in.PurposeType = strings.ToUpper(strings.TrimSpace(in.PurposeType))
	if in.PurposeType == "" {
		in.PurposeType = "PRODUCTION"
	}
	return s.repo.CreatePB(ctx, in, actor)
}
func (s *ERPPrintingOpsService) ApprovePB(ctx context.Context, id int64, actor string) (*domain.InternalRequestPB, error) {
	return s.repo.ApprovePB(ctx, id, actor)
}
func (s *ERPPrintingOpsService) PackPB(ctx context.Context, id int64, in domain.PBPackInput, actor string) (*domain.InternalRequestPB, error) {
	if in.PackedColli <= 0 {
		return nil, fmt.Errorf("%w: packed_colli harus lebih dari 0", domain.ErrInvalidInput)
	}
	return s.repo.PackPB(ctx, id, in, actor)
}
func (s *ERPPrintingOpsService) IssuePB(ctx context.Context, id int64, actor string) (*domain.InternalRequestPB, error) {
	return s.repo.IssuePB(ctx, id, actor)
}

func (s *ERPPrintingOpsService) ListRIUs(ctx context.Context, direction, status string) ([]domain.UnplannedRIU, error) {
	return s.repo.ListRIUs(ctx, direction, status)
}
func (s *ERPPrintingOpsService) GetRIU(ctx context.Context, id int64) (*domain.UnplannedRIU, error) {
	return s.repo.GetRIU(ctx, id)
}
func (s *ERPPrintingOpsService) CreateRIU(ctx context.Context, in domain.UnplannedRIUCreateInput, actor string) (*domain.UnplannedRIU, error) {
	in.TxDirection = strings.ToUpper(strings.TrimSpace(in.TxDirection))
	in.ReasonCode = strings.ToUpper(strings.TrimSpace(in.ReasonCode))
	if in.WarehouseID <= 0 || len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: warehouse_id dan minimal 1 item wajib diisi", domain.ErrInvalidInput)
	}
	if in.TxDirection != "RECEIPT" && in.TxDirection != "ISSUE" {
		return nil, fmt.Errorf("%w: tx_direction harus RECEIPT atau ISSUE", domain.ErrInvalidInput)
	}
	if in.ReasonCode == "" {
		in.ReasonCode = "SAMPLE"
	}
	return s.repo.CreateRIU(ctx, in, actor)
}
func (s *ERPPrintingOpsService) PostRIU(ctx context.Context, id int64, actor string) (*domain.UnplannedRIU, error) {
	return s.repo.PostRIU(ctx, id, actor)
}
