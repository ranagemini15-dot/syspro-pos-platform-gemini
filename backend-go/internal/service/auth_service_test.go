package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"golang.org/x/crypto/bcrypt"

	"syspro-pos/backend/internal/domain"
)

type mockUserRepo struct {
	users       map[string]*domain.User
	usersByID   map[int64]*domain.User
	roles       map[int64]*domain.UserRole
	scopes      map[int64][]domain.UserScope
	menus       map[int64][]domain.MenuAccess
	supervisors []domain.UserWithRole
}

func (m *mockUserRepo) FindByID(_ context.Context, userID int64) (*domain.User, error) {
	if u, ok := m.usersByID[userID]; ok {
		cp := *u
		return &cp, nil
	}
	for _, u := range m.users {
		if u.UserID == userID {
			cp := *u
			return &cp, nil
		}
	}
	return nil, domain.ErrNotFound
}

func (m *mockUserRepo) FindByUsername(_ context.Context, username string) (*domain.User, error) {
	u, ok := m.users[username]
	if !ok {
		return nil, domain.ErrNotFound
	}
	cp := *u
	return &cp, nil
}

func (m *mockUserRepo) FindActiveUsersWithPIN(_ context.Context) ([]domain.User, error) {
	out := make([]domain.User, 0)
	for _, u := range m.users {
		if u.Active && u.PinCode != nil && *u.PinCode != "" {
			out = append(out, *u)
		}
	}
	return out, nil
}

func (m *mockUserRepo) FindRoleByID(_ context.Context, roleID int64) (*domain.UserRole, error) {
	r, ok := m.roles[roleID]
	if !ok {
		return nil, domain.ErrNotFound
	}
	cp := *r
	return &cp, nil
}

func (m *mockUserRepo) FindScopesByUserID(_ context.Context, userID int64) ([]domain.UserScope, error) {
	return m.scopes[userID], nil
}

func (m *mockUserRepo) FindMenuAccessByRoleID(_ context.Context, roleID int64) ([]domain.MenuAccess, error) {
	return m.menus[roleID], nil
}

func (m *mockUserRepo) FindActiveSupervisorsWithPIN(_ context.Context, supervisorUsername string) ([]domain.UserWithRole, error) {
	if supervisorUsername == "" {
		return m.supervisors, nil
	}
	out := make([]domain.UserWithRole, 0)
	for _, s := range m.supervisors {
		if s.User.UserName == supervisorUsername {
			out = append(out, s)
		}
	}
	return out, nil
}

func (m *mockUserRepo) UpdateLoginState(_ context.Context, _ int64, _ bool, _ string) error {
	return nil
}

type mockOutletRepo struct {
	outlets []domain.Outlet
}

func (m *mockOutletRepo) FindAccessibleOutlets(_ context.Context, _ *domain.User, _ []domain.UserScope) ([]domain.Outlet, error) {
	return m.outlets, nil
}

func (m *mockOutletRepo) FindByCodeOrID(_ context.Context, outletCode string, outletID *int64) (*domain.Outlet, error) {
	for _, o := range m.outlets {
		if outletID != nil && o.OutletID == *outletID {
			cp := o
			return &cp, nil
		}
		if outletCode != "" && o.OutletCode == outletCode {
			cp := o
			return &cp, nil
		}
	}
	return nil, domain.ErrNotFound
}

type mockPameranRepo struct {
	pameran []domain.Pameran
}

func (m *mockPameranRepo) FindAccessiblePameran(_ context.Context, _ *domain.User, _ []domain.UserScope) ([]domain.Pameran, error) {
	return m.pameran, nil
}

func (m *mockPameranRepo) FindByKodePameran(_ context.Context, kode string) (*domain.Pameran, error) {
	for _, p := range m.pameran {
		if p.KodePameran == kode {
			cp := p
			return &cp, nil
		}
	}
	return nil, domain.ErrNotFound
}

func strPtr(s string) *string { return &s }
func int64Ptr(v int64) *int64 { return &v }

func TestAuthService_LoginRefreshMeAndClaims(t *testing.T) {
	bcryptBytes, err := bcrypt.GenerateFromPassword([]byte("super-secret"), bcrypt.MinCost)
	if err != nil {
		t.Fatalf("generate bcrypt: %v", err)
	}
	bcryptHash := string(bcryptBytes)

	userRepo := &mockUserRepo{
		users: map[string]*domain.User{
			"kasir01": {
				UserID:       42,
				UserName:     "kasir01",
				PasswordHash: &bcryptHash,
				Active:       true,
				RoleID:       int64Ptr(2),
				TenantID:     int64Ptr(1),
				BranchID:     int64Ptr(5),
				OutletID:     int64Ptr(10),
				PameranID:    int64Ptr(3),
			},
			"superdev": {
				UserID:   1,
				UserName: "superdev",
				Password: strPtr("devpass"),
				PinCode:  strPtr("123456"),
				Active:   true,
				RoleID:   int64Ptr(99),
				BranchID: int64Ptr(0),
			},
			"inactive01": {
				UserID:   43,
				UserName: "inactive01",
				Password: strPtr("1234"),
				Active:   false,
				RoleID:   int64Ptr(2),
			},
		},
		roles: map[int64]*domain.UserRole{
			2: {
				RoleID:          2,
				RoleName:        "Cashier",
				CanGiveDiscount: true,
			},
			99: {
				RoleID:   99,
				RoleName: "Super Admin",
			},
		},
		scopes: map[int64][]domain.UserScope{
			42: {{ScopeID: 1, UserID: 42, OutletID: int64Ptr(10)}},
		},
		menus: map[int64][]domain.MenuAccess{
			2: {{MenuID: 100, MenuName: "Penjualan POS", FormName: strPtr("POS_SALES"), CanView: true, CanAdd: true}},
		},
	}

	outletRepo := &mockOutletRepo{
		outlets: []domain.Outlet{{OutletID: 10, OutletCode: "OUT01", OutletName: "Outlet Utama", IsActive: true, UseSesiKasir: true}},
	}
	pameranRepo := &mockPameranRepo{
		pameran: []domain.Pameran{{KodePameran: "PAM2026", NamaPameran: "Pameran Jakarta", IsCurrentEvent: true}},
	}

	jwtMgr := NewJWTManager("test-secret-key-at-least-32-bytes", time.Hour, 24*time.Hour)
	authSvc := NewAuthService(userRepo, outletRepo, pameranRepo, jwtMgr, nil)

	res, err := authSvc.Login(context.Background(), LoginInput{
		UserName: "kasir01",
		Password: "super-secret",
		Terminal: "POS-WEB-01",
	})
	if err != nil {
		t.Fatalf("expected successful login, got error: %v", err)
	}
	if res.AccessToken == "" || res.RefreshToken == "" {
		t.Fatal("expected non-empty access and refresh tokens")
	}
	if len(res.Menus) != 1 || res.Menus[0].Key() != "POS_SALES" {
		t.Fatalf("unexpected menus: %+v", res.Menus)
	}

	// Access token should contain full Blueprint §2.A claims
	claims, err := jwtMgr.Parse(res.AccessToken)
	if err != nil {
		t.Fatalf("expected valid access JWT, got error: %v", err)
	}
	if claims.UserID != 42 ||
		claims.BranchID == nil || *claims.BranchID != 5 ||
		claims.OutletID == nil || *claims.OutletID != 10 ||
		claims.PameranID == nil || *claims.PameranID != 3 ||
		!claims.HasPermission(domain.PermGiveDiscount) ||
		!claims.HasMenuAccess("POS_SALES", domain.MenuActionAdd) ||
		claims.HasMenuAccess("POS_SALES", domain.MenuActionDelete) {
		t.Fatalf("unexpected claims: %+v", claims)
	}

	// Refresh token must NOT be accepted as an access token
	if _, err := jwtMgr.Parse(res.RefreshToken); err == nil {
		t.Fatal("expected refresh token to be rejected by access token parser")
	}

	// Refresh flow issues new pair
	refreshed, err := authSvc.Refresh(context.Background(), res.RefreshToken)
	if err != nil || refreshed.AccessToken == "" {
		t.Fatalf("expected refresh to succeed, got res=%+v err=%v", refreshed, err)
	}

	// GetMe returns user profile + menus
	me, err := authSvc.GetMe(context.Background(), 42)
	if err != nil || me.User.UserName != "kasir01" || len(me.Menus) != 1 {
		t.Fatalf("unexpected GetMe result: %+v err=%v", me, err)
	}

	// Super Admin (role_id=99) automatically passes RBAC & menu checks with compact JWT (< 4KB to prevent HTTP 431)
	saRes, err := authSvc.Login(context.Background(), LoginInput{
		UserName: "superdev",
		Password: "devpass",
	})
	if err != nil || !saRes.IsSuperAdmin {
		t.Fatalf("expected Super Admin login, got res=%+v err=%v", saRes, err)
	}
	if len(saRes.AccessToken) > 4096 {
		t.Fatalf("expected compact JWT (<4096 bytes) to prevent HTTP 431, got %d bytes", len(saRes.AccessToken))
	}
	saClaims, err := jwtMgr.Parse(saRes.AccessToken)
	if err != nil || !saClaims.HasPermission(domain.PermManageUsers) || !saClaims.HasMenuAccess("ANY_MENU", domain.MenuActionDelete) {
		t.Fatalf("expected Super Admin full bypass, got claims=%+v err=%v", saClaims, err)
	}

	// Inactive account rejected
	_, err = authSvc.Login(context.Background(), LoginInput{
		UserName: "inactive01",
		Password: "1234",
	})
	if !errors.Is(err, domain.ErrUserInactive) {
		t.Fatalf("expected ErrUserInactive, got: %v", err)
	}

	// Quick 6-digit PIN login (frmLogin.vb DoLoginPIN)
	pinRes, err := authSvc.LoginWithPIN(context.Background(), LoginPINInput{
		PinCode:  "123456",
		Terminal: "WEB-POS-01",
	})
	if err != nil || pinRes.User.UserName != "superdev" || !pinRes.IsSuperAdmin {
		t.Fatalf("expected PIN login for superdev to succeed, got res=%+v err=%v", pinRes, err)
	}
	if _, err := authSvc.LoginWithPIN(context.Background(), LoginPINInput{PinCode: "000000"}); !errors.Is(err, domain.ErrInvalidPIN) {
		t.Fatalf("expected ErrInvalidPIN for wrong PIN, got %v", err)
	}

	// README §3 Role Isolation: role_id = 1 (Administrator) even with branch_id = 0 must NOT trigger Developer/SuperAdmin.
	adminUser := &domain.User{UserID: 2, UserName: "admin_ops", Active: true, RoleID: int64Ptr(domain.RoleIDAdmin), BranchID: int64Ptr(0)}
	if adminUser.IsSuperAdmin() || !adminUser.IsAdministrator() {
		t.Fatalf("expected role_id=1 to be Administrator and NOT SuperAdmin")
	}
	cashierUser := &domain.User{UserID: 3, UserName: "kasir_ops", Active: true, RoleID: int64Ptr(domain.RoleIDCashier)}
	if cashierUser.IsSuperAdmin() || !cashierUser.IsCashier() {
		t.Fatalf("expected role_id=2 to be Cashier only")
	}
}

func TestAuthService_VerifySupervisorPIN(t *testing.T) {
	userRepo := &mockUserRepo{
		supervisors: []domain.UserWithRole{
			{
				User: domain.User{UserID: 1, UserName: "spv01", Active: true, PinCode: strPtr("998877")},
				Role: &domain.UserRole{RoleID: 1, RoleName: "Supervisor", CanCancelTransaction: true, CanOverridePrice: false},
			},
		},
	}

	jwtMgr := NewJWTManager("test-secret-key-at-least-32-bytes", time.Hour)
	authSvc := NewAuthService(userRepo, &mockOutletRepo{}, &mockPameranRepo{}, jwtMgr, nil)

	res, err := authSvc.VerifySupervisorPIN(context.Background(), VerifyPINInput{
		PinCode:            "998877",
		RequiredPermission: domain.PermCancelTransaction,
	})
	if err != nil || !res.Authorized || res.Supervisor.UserName != "spv01" {
		t.Fatalf("expected PIN authorization to succeed, got res=%+v err=%v", res, err)
	}

	_, err = authSvc.VerifySupervisorPIN(context.Background(), VerifyPINInput{
		PinCode:            "998877",
		RequiredPermission: domain.PermOverridePrice,
	})
	if !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected ErrForbidden when supervisor lacks permission, got: %v", err)
	}

	_, err = authSvc.VerifySupervisorPIN(context.Background(), VerifyPINInput{
		PinCode:            "000000",
		RequiredPermission: domain.PermCancelTransaction,
	})
	if !errors.Is(err, domain.ErrInvalidPIN) {
		t.Fatalf("expected ErrInvalidPIN, got: %v", err)
	}
}
