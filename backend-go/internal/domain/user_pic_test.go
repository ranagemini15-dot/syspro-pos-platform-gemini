package domain

import (
	"testing"
	"time"
)

func TestNormalizeUserType(t *testing.T) {
	cases := []struct {
		in     string
		want   string
		wantOK bool
	}{
		{"", UserTypeEmployee, true},
		{"employee", UserTypeEmployee, true},
		{" OUTSOURCE ", UserTypeOutsource, true},
		{"system", UserTypeSystem, true},
		{"ADMIN", "", false},
	}
	for _, tc := range cases {
		got, ok := NormalizeUserType(tc.in)
		if ok != tc.wantOK || got != tc.want {
			t.Errorf("NormalizeUserType(%q) = (%q, %v), want (%q, %v)", tc.in, got, ok, tc.want, tc.wantOK)
		}
	}
}

func TestUserIsExpired(t *testing.T) {
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	past := now.Add(-1 * time.Hour)
	future := now.Add(1 * time.Hour)
	devRole := RoleIDDeveloper
	cashierRole := RoleIDCashier

	if (&User{UserType: UserTypeOutsource, RoleID: &cashierRole, ValidUntil: &past}).IsExpired(now) != true {
		t.Fatal("expected OUTSOURCE user with past valid_until to be expired")
	}
	if (&User{UserType: UserTypeOutsource, RoleID: &cashierRole, ValidUntil: &future}).IsExpired(now) != false {
		t.Fatal("expected OUTSOURCE user with future valid_until to be active")
	}
	if (&User{UserType: UserTypeSystem, RoleID: &cashierRole, ValidUntil: &past}).IsExpired(now) != false {
		t.Fatal("expected SYSTEM user never to expire")
	}
	if (&User{UserType: UserTypeEmployee, RoleID: &devRole, ValidUntil: &past}).IsExpired(now) != false {
		t.Fatal("expected Developer (role_id=99) never to expire")
	}
}

func TestNormalizePICType(t *testing.T) {
	cases := []struct {
		in     string
		want   string
		wantOK bool
	}{
		{"", PICTypeKaryawan, true},
		{"karyawan", PICTypeKaryawan, true},
		{"mitra_eksternal", PICTypeMitraEksternal, true},
		{"TOUR_LEADER", PICTypeTourLeader, true},
		{"outsource_eo", PICTypeOutsourceEO, true},
		{"UNKNOWN", "", false},
	}
	for _, tc := range cases {
		got, ok := NormalizePICType(tc.in)
		if ok != tc.wantOK || got != tc.want {
			t.Errorf("NormalizePICType(%q) = (%q, %v), want (%q, %v)", tc.in, got, ok, tc.want, tc.wantOK)
		}
	}
}
