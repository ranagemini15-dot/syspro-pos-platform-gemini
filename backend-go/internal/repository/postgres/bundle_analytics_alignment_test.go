package postgres

import (
	"os"
	"strings"
	"testing"
)

func TestBundleAnalyticsSQLAlignment_GuardsPresent(t *testing.T) {
	checks := []struct {
		file     string
		required []string
	}{
		{
			file: "dashboard_report_repo.go",
			required: []string{
				"COALESCE(d.is_bundle_child, FALSE) = FALSE",
				"COALESCE(pd.is_bundle_parent, FALSE) = FALSE",
				"pd.allocated_revenue",
				"pd.hpp_snapshot",
			},
		},
		{
			file: "supplier_settlement_repo.go",
			required: []string{
				"COALESCE(d.is_bundle_parent, FALSE) = FALSE",
				"COALESCE(d.is_bundle_child, FALSE) = TRUE THEN COALESCE(d.allocated_revenue, 0)::float8",
			},
		},
		{
			file: "stock_intelligence_repo.go",
			required: []string{
				"COALESCE(d.is_bundle_parent, FALSE) = FALSE",
				"paket_produk",
			},
		},
	}

	for _, tc := range checks {
		raw, err := os.ReadFile(tc.file)
		if err != nil {
			t.Fatalf("gagal membaca %s: %v", tc.file, err)
		}
		txt := string(raw)
		for _, tok := range tc.required {
			if !strings.Contains(txt, tok) {
				t.Errorf("%s tidak mengandung guard penyelarasan bundling: %q", tc.file, tok)
			}
		}
	}
}
