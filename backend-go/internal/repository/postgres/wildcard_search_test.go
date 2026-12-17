package postgres

import (
	"reflect"
	"testing"
)

func TestWildcardTokenToSQLPattern(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"madina", "%madina%"},
		{"*madina*", "%madina%"},
		{"PJL-2612*", "PJL-2612%"},
		{"HMA-?L*", "HMA-_L%"},
		{"100%_diskon", `%100\%\_diskon%`},
		{"*50%*", `%50\%%`},
	}
	for _, tc := range cases {
		if got := wildcardTokenToSQLPattern(tc.in); got != tc.want {
			t.Errorf("wildcardTokenToSQLPattern(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestParseWildcardPatterns(t *testing.T) {
	got := parseWildcardPatterns("  mushaf*   navy  a?  ")
	want := []string{"mushaf%", "%navy%", "a_"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("parseWildcardPatterns = %#v, want %#v", got, want)
	}
}
