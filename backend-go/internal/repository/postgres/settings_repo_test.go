package postgres

import "testing"

func TestNormalizeWAAuthMode(t *testing.T) {
	cases := []struct {
		name string
		in   string
		want string
	}{
		{name: "crm_gateway exact", in: "crm_gateway", want: "crm_gateway"},
		{name: "crm_gateway trimmed uppercase", in: " CRM_GATEWAY ", want: "crm_gateway"},
		{name: "evolution", in: "evolution", want: "evolution"},
		{name: "waha", in: "waha", want: "waha"},
		{name: "bearer", in: "bearer", want: "bearer"},
		{name: "x-api-key", in: "x-api-key", want: "x-api-key"},
		{name: "body", in: "body", want: "body"},
		{name: "raw", in: "raw", want: "raw"},
		{name: "empty defaults to waha", in: "", want: "waha"},
		{name: "unknown defaults to waha", in: "unknown", want: "waha"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := normalizeWAAuthMode(tc.in); got != tc.want {
				t.Fatalf("normalizeWAAuthMode(%q) = %q, want %q", tc.in, got, tc.want)
			}
		})
	}
}
