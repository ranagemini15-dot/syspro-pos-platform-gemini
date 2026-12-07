package domain

import (
	"strings"
	"time"
)

// FSNConfig stores dynamic, tenant-scoped FSN (Fast/Regular/Slow/Dead + New/Limited) thresholds.
type FSNConfig struct {
	ConfigID               int64      `json:"config_id"`
	TenantID               int64      `json:"tenant_id"`
	ShortWindowDays        int        `json:"short_window_days"`
	LongWindowDays         int        `json:"long_window_days"`
	NewArrivalDays         int        `json:"new_arrival_days"`
	FastMinQtyShort        float64    `json:"fast_min_qty_short"`
	FastMinQtyFreq         float64    `json:"fast_min_qty_freq"`
	FastMinTxShort         int        `json:"fast_min_tx_short"`
	FastMinQtyLong         float64    `json:"fast_min_qty_long"`
	FastMinActiveMonths    int        `json:"fast_min_active_months"`
	FastMinQtyRecent       float64    `json:"fast_min_qty_recent"`
	RegularMinQtyShort     float64    `json:"regular_min_qty_short"`
	RegularMinTxShort      int        `json:"regular_min_tx_short"`
	RegularMinQtyLong      float64    `json:"regular_min_qty_long"`
	RegularMinActiveMonths int        `json:"regular_min_active_months"`
	LimitedKeywords        string     `json:"limited_keywords"`
	NewArrivalCodePrefixes string     `json:"new_arrival_code_prefixes"`
	RespectManualLock      bool       `json:"respect_manual_lock"`
	LastRecalibratedAt     *time.Time `json:"last_recalibrated_at,omitempty"`
	LastRecalibratedBy     *string    `json:"last_recalibrated_by,omitempty"`
	UpdatedAt              *time.Time `json:"updated_at,omitempty"`
	UpdatedBy              *string    `json:"updated_by,omitempty"`
}

// DefaultFSNConfig returns calibrated retail FSN defaults matching migration 000079/000080.
func DefaultFSNConfig(tenantID int64) FSNConfig {
	if tenantID <= 0 {
		tenantID = 1
	}
	return FSNConfig{
		TenantID:               tenantID,
		ShortWindowDays:        180,
		LongWindowDays:         365,
		NewArrivalDays:         90,
		FastMinQtyShort:        25,
		FastMinQtyFreq:         15,
		FastMinTxShort:         8,
		FastMinQtyLong:         40,
		FastMinActiveMonths:    5,
		FastMinQtyRecent:       5,
		RegularMinQtyShort:     4,
		RegularMinTxShort:      3,
		RegularMinQtyLong:      8,
		RegularMinActiveMonths: 4,
		LimitedKeywords:        "limited,edisi terbatas,eksklusif,exclusive,exlusive,special edition,signature,ramadhan,ramadan",
		NewArrivalCodePrefixes: "PT3026",
		RespectManualLock:      true,
	}
}

// Normalize clamps parameters into safe bounds so invalid UI inputs can never break SQL execution.
func (c *FSNConfig) Normalize() {
	if c.ShortWindowDays < 7 {
		c.ShortWindowDays = 7
	} else if c.ShortWindowDays > 730 {
		c.ShortWindowDays = 730
	}
	if c.LongWindowDays < c.ShortWindowDays {
		c.LongWindowDays = c.ShortWindowDays
	}
	if c.LongWindowDays < 30 {
		c.LongWindowDays = 30
	} else if c.LongWindowDays > 1825 {
		c.LongWindowDays = 1825
	}
	if c.NewArrivalDays < 7 {
		c.NewArrivalDays = 7
	} else if c.NewArrivalDays > 365 {
		c.NewArrivalDays = 365
	}
	if c.FastMinQtyShort < 1 {
		c.FastMinQtyShort = 1
	}
	if c.FastMinQtyFreq < 1 {
		c.FastMinQtyFreq = 1
	}
	if c.FastMinTxShort < 1 {
		c.FastMinTxShort = 1
	}
	if c.FastMinQtyLong < 1 {
		c.FastMinQtyLong = 1
	}
	if c.FastMinActiveMonths < 1 {
		c.FastMinActiveMonths = 1
	}
	if c.FastMinQtyRecent < 0 {
		c.FastMinQtyRecent = 0
	}
	if c.RegularMinQtyShort < 1 {
		c.RegularMinQtyShort = 1
	}
	if c.RegularMinTxShort < 1 {
		c.RegularMinTxShort = 1
	}
	if c.RegularMinQtyLong < 1 {
		c.RegularMinQtyLong = 1
	}
	if c.RegularMinActiveMonths < 1 {
		c.RegularMinActiveMonths = 1
	}
	c.LimitedKeywords = strings.TrimSpace(c.LimitedKeywords)
	c.NewArrivalCodePrefixes = strings.TrimSpace(c.NewArrivalCodePrefixes)
}

// FSNClassBucket summarizes SKU counts, sales volume, and revenue for one classification tier.
type FSNClassBucket struct {
	Classification string  `json:"classification"`
	SKUCount       int     `json:"sku_count"`
	LockedCount    int     `json:"locked_count"`
	QtyAllTime     float64 `json:"qty_all_time"`
	QtyShortWindow float64 `json:"qty_short_window"`
	RevenueAllTime float64 `json:"revenue_all_time"`
	StockTotal     float64 `json:"stock_total"`
}

// FSNConfigResponse bundles the saved FSN parameters with the current live catalog breakdown.
type FSNConfigResponse struct {
	Config          FSNConfig        `json:"config"`
	CurrentSummary  []FSNClassBucket `json:"current_summary"`
	TotalSKUs       int              `json:"total_skus"`
	TotalLockedSKUs int              `json:"total_locked_skus"`
	ReferenceDate   string           `json:"reference_date"`
}

// FSNRecalculateInput triggers a dry-run simulation or live FSN classification update.
type FSNRecalculateInput struct {
	DryRun         bool       `json:"dry_run"`
	OverrideLocked bool       `json:"override_locked"`
	SaveConfig     bool       `json:"save_config"`
	Config         *FSNConfig `json:"config,omitempty"`
}

// FSNChangeSample shows a single SKU whose classification changes (or would change in dry-run).
type FSNChangeSample struct {
	KodeProduk     string  `json:"kode_produk"`
	NamaProduk     string  `json:"nama_produk"`
	Category       string  `json:"category"`
	OldClass       string  `json:"old_class"`
	NewClass       string  `json:"new_class"`
	QtyShortWindow float64 `json:"qty_short_window"`
	QtyLongWindow  float64 `json:"qty_long_window"`
	QtyAllTime     float64 `json:"qty_all_time"`
	TxShortWindow  int     `json:"tx_short_window"`
	ActiveMonths   int     `json:"active_months"`
	WasLocked      bool    `json:"was_locked"`
}

// FSNRecalculateResult returns before/after summaries and sample SKU movements.
type FSNRecalculateResult struct {
	DryRun        bool              `json:"dry_run"`
	ReferenceDate string            `json:"reference_date"`
	TotalSKUs     int               `json:"total_skus"`
	ChangedCount  int               `json:"changed_count"`
	SkippedLocked int               `json:"skipped_locked"`
	ConfigUsed    FSNConfig         `json:"config_used"`
	BeforeSummary []FSNClassBucket  `json:"before_summary"`
	AfterSummary  []FSNClassBucket  `json:"after_summary"`
	Changes       []FSNChangeSample `json:"changes"`
}
