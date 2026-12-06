package postgres

import "testing"

func TestNormalizeIndoWhatsAppNumber(t *testing.T) {
	cases := []struct {
		raw  string
		want string
	}{
		{"0812-3456-7890", "6281234567890"},
		{"+62 812 3456 7890", "6281234567890"},
		{"6281234567890", "6281234567890"},
		{"81234567890", "6281234567890"},
		{"  0811 2233 4455  ", "6281122334455"},
		{"123", ""},
		{"", ""},
	}
	for _, tc := range cases {
		if got := normalizeIndoWhatsAppNumber(tc.raw); got != tc.want {
			t.Errorf("normalizeIndoWhatsAppNumber(%q) = %q, want %q", tc.raw, got, tc.want)
		}
	}
}
