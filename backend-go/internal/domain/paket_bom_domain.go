package domain

type PaketSubstituteItem struct {
	SubstituteID         int64    `json:"substitute_id,omitempty"`
	KodePaket            string   `json:"kode_paket,omitempty"`
	PrimaryKodeProduk    string   `json:"primary_kode_produk"`
	SubstituteKodeProduk string   `json:"substitute_kode_produk"`
	SubstituteNamaProduk string   `json:"substitute_nama_produk,omitempty"`
	Priority             int      `json:"priority"`
	QtyRatio             float64  `json:"qty_ratio"`
	MaxHPPDiff           *float64 `json:"max_hpp_diff,omitempty"`
	HPPUnit              float64  `json:"hpp_unit,omitempty"`
	IsActive             bool     `json:"is_active"`
}

type PaketAssemblyAllocationInput struct {
	PrimaryKodeProduk string  `json:"primary_kode_produk"`
	ActualKodeProduk  string  `json:"actual_kode_produk"`
	TotalQty          float64 `json:"total_qty"`
}

type PaketAssemblyRequest struct {
	AssemblyType        string                         `json:"assembly_type"`
	KodeCabang          string                         `json:"kode_cabang" binding:"required"`
	QtyPaket            float64                        `json:"qty_paket" binding:"required,gt=0"`
	AllowAutoSubstitute *bool                          `json:"allow_auto_substitute,omitempty"`
	Notes               string                         `json:"notes,omitempty"`
	Allocations         []PaketAssemblyAllocationInput `json:"allocations,omitempty"`
}

type PaketAssemblyAllocationPreview struct {
	Seq               int     `json:"seq"`
	PrimaryKodeProduk string  `json:"primary_kode_produk"`
	PrimaryNamaProduk string  `json:"primary_nama_produk"`
	ActualKodeProduk  string  `json:"actual_kode_produk"`
	ActualNamaProduk  string  `json:"actual_nama_produk"`
	IsSubstituted     bool    `json:"is_substituted"`
	QtyPerPaket       float64 `json:"qty_per_paket"`
	RequiredTotalQty  float64 `json:"required_total_qty"`
	AvailableStock    float64 `json:"available_stock"`
	AllocatedQty      float64 `json:"allocated_qty"`
	ShortageQty       float64 `json:"shortage_qty"`
	HPPUnit           float64 `json:"hpp_unit"`
	HPPTotal          float64 `json:"hpp_total"`
}

type PaketAssemblySubstituteOption struct {
	PrimaryKodeProduk    string  `json:"primary_kode_produk"`
	SubstituteKodeProduk string  `json:"substitute_kode_produk"`
	SubstituteNamaProduk string  `json:"substitute_nama_produk"`
	Priority             int     `json:"priority"`
	QtyRatio             float64 `json:"qty_ratio"`
	AvailableStock       float64 `json:"available_stock"`
	HPPUnit              float64 `json:"hpp_unit"`
}

type PaketAssemblyPreviewResult struct {
	AssemblyType       string                           `json:"assembly_type"`
	KodeCabang         string                           `json:"kode_cabang"`
	KodePaket          string                           `json:"kode_paket"`
	NamaPaket          string                           `json:"nama_paket"`
	SkuPaket           string                           `json:"sku_paket"`
	QtyPaket           float64                          `json:"qty_paket"`
	CurrentPaketStock  float64                          `json:"current_paket_stock"`
	ProjectedPaketQty  float64                          `json:"projected_paket_qty"`
	CanExecute         bool                             `json:"can_execute"`
	HasSubstitution    bool                             `json:"has_substitution"`
	EstimatedHPPPerPkt float64                          `json:"estimated_hpp_per_paket"`
	EstimatedTotalHPP  float64                          `json:"estimated_total_hpp"`
	Warnings           []string                         `json:"warnings,omitempty"`
	Allocations        []PaketAssemblyAllocationPreview `json:"allocations"`
	SubstituteOptions  []PaketAssemblySubstituteOption  `json:"substitute_options,omitempty"`
}

type PaketAssemblyItemRow struct {
	ItemID            int64   `json:"item_id"`
	Seq               int     `json:"seq"`
	PrimaryKodeProduk string  `json:"primary_kode_produk"`
	PrimaryNamaProduk string  `json:"primary_nama_produk,omitempty"`
	ActualKodeProduk  string  `json:"actual_kode_produk"`
	ActualNamaProduk  string  `json:"actual_nama_produk,omitempty"`
	IsSubstituted     bool    `json:"is_substituted"`
	QtyPerPaket       float64 `json:"qty_per_paket"`
	TotalQty          float64 `json:"total_qty"`
	HPPUnit           float64 `json:"hpp_unit"`
	HPPTotal          float64 `json:"hpp_total"`
}

type PaketAssemblyRow struct {
	AssemblyID      int64                  `json:"assembly_id"`
	AssemblyNo      string                 `json:"assembly_no"`
	AssemblyType    string                 `json:"assembly_type"`
	KodeCabang      string                 `json:"kode_cabang"`
	KodePaket       string                 `json:"kode_paket"`
	NamaPaket       string                 `json:"nama_paket,omitempty"`
	SkuPaket        string                 `json:"sku_paket"`
	QtyPaket        float64                `json:"qty_paket"`
	HPPPerPaket     float64                `json:"hpp_per_paket"`
	TotalHPP        float64                `json:"total_hpp"`
	HasSubstitution bool                   `json:"has_substitution"`
	Status          string                 `json:"status"`
	Notes           string                 `json:"notes,omitempty"`
	CreatedBy       string                 `json:"created_by"`
	CreatedAt       string                 `json:"created_at"`
	Items           []PaketAssemblyItemRow `json:"items"`
}
