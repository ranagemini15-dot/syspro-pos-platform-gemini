package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"syspro-pos/backend/internal/domain"
)

type stubAllowlistRepo struct {
	mode    string
	devices map[string]*domain.RegisteredTerminalDevice
	touched int
}

func (s *stubAllowlistRepo) GetAllowlistMode(_ context.Context) (string, error) { return s.mode, nil }
func (s *stubAllowlistRepo) SetAllowlistMode(_ context.Context, mode string) error {
	s.mode = domain.NormalizeDeviceAllowlistMode(mode)
	return nil
}
func (s *stubAllowlistRepo) FindDeviceByID(_ context.Context, id string) (*domain.RegisteredTerminalDevice, error) {
	if d, ok := s.devices[id]; ok {
		return d, nil
	}
	return nil, domain.ErrNotFound
}
func (s *stubAllowlistRepo) ListRegisteredDevices(_ context.Context) ([]domain.RegisteredTerminalDevice, error) {
	return nil, nil
}
func (s *stubAllowlistRepo) ListActiveOutletsBrief(_ context.Context) ([]domain.PublicOutletBrief, error) {
	return nil, nil
}
func (s *stubAllowlistRepo) RegisterDevice(_ context.Context, p domain.RegisterDeviceParams) (*domain.RegisteredTerminalDevice, error) {
	return &domain.RegisteredTerminalDevice{TerminalCode: p.TerminalCode, DeviceID: &p.DeviceID, IsActive: true, DeviceStatus: domain.TerminalDeviceStatusActive}, nil
}
func (s *stubAllowlistRepo) RevokeDevice(_ context.Context, _ int64, _, _ string) (*domain.RegisteredTerminalDevice, error) {
	return nil, nil
}
func (s *stubAllowlistRepo) ReactivateDevice(_ context.Context, _ int64, _ string) (*domain.RegisteredTerminalDevice, error) {
	return nil, nil
}
func (s *stubAllowlistRepo) DeleteDevice(_ context.Context, id int64, _ string) (*domain.DeleteDeviceResult, error) {
	return &domain.DeleteDeviceResult{TerminalID: id, TerminalCode: "KASIR-TMP", Action: "DELETED"}, nil
}
func (s *stubAllowlistRepo) PurgeRevokedDevices(_ context.Context, _ string) (*domain.PurgeRevokedDevicesResult, error) {
	return &domain.PurgeRevokedDevicesResult{DeletedCount: 1, TotalCleaned: 1}, nil
}
func (s *stubAllowlistRepo) TouchDeviceAccess(_ context.Context, _ int64, _, _ string) error {
	s.touched++
	return nil
}
func (s *stubAllowlistRepo) CreatePairingCode(_ context.Context, _, _ int64, _, _, _, _ string, _ time.Time) (*domain.TerminalPairingCode, error) {
	return nil, nil
}
func (s *stubAllowlistRepo) ListPairingCodes(_ context.Context, _ bool) ([]domain.TerminalPairingCode, error) {
	return nil, nil
}
func (s *stubAllowlistRepo) ConsumePairingCodeAndRegister(_ context.Context, _ string, _ domain.RegisterDeviceParams) (*domain.RegisteredTerminalDevice, error) {
	return nil, nil
}
func (s *stubAllowlistRepo) ImportDevicesFromSessions(_ context.Context, _ string, _ int64) (*domain.ImportDevicesResult, error) {
	return nil, nil
}

func TestValidateCashierDeviceAccessPolicy(t *testing.T) {
	cashierRole := int64(domain.RoleIDCashier)
	adminRole := int64(domain.RoleIDAdmin)
	cashier := &domain.User{UserID: 6, UserName: "endah", RoleID: &cashierRole}
	admin := &domain.User{UserID: 9, UserName: "yunda", RoleID: &adminRole}

	devOK := "dev-registered-01"
	devRev := "dev-revoked-02"
	repo := &stubAllowlistRepo{
		mode: domain.DeviceAllowlistModeStrict,
		devices: map[string]*domain.RegisteredTerminalDevice{
			devOK:  {TerminalID: 1, TerminalCode: "KASIR-01", DeviceID: &devOK, IsActive: true, DeviceStatus: domain.TerminalDeviceStatusActive},
			devRev: {TerminalID: 2, TerminalCode: "KASIR-02", DeviceID: &devRev, IsActive: false, DeviceStatus: domain.TerminalDeviceStatusRevoked},
		},
	}
	svc := NewTerminalAllowlistService(repo, nil, nil)

	// 1. Admin selalu lolos meski perangkat belum terdaftar
	if _, err := svc.ValidateCashierDeviceAccess(context.Background(), admin, "dev-unknown", "Laptop", "127.0.0.1"); err != nil {
		t.Fatalf("expected admin to bypass allowlist, got %v", err)
	}

	// 2. Kasir di perangkat terdaftar lolos & mengembalikan terminal_code
	termCode, err := svc.ValidateCashierDeviceAccess(context.Background(), cashier, devOK, "PC-KASIR-01", "127.0.0.1")
	if err != nil || termCode != "KASIR-01" || repo.touched != 1 {
		t.Fatalf("expected registered cashier device to pass, got (%q, %v, touched=%d)", termCode, err, repo.touched)
	}

	// 3. Kasir di perangkat asing pada mode STRICT -> DeviceNotRegisteredError
	_, err = svc.ValidateCashierDeviceAccess(context.Background(), cashier, "dev-stranger", "Unknown-PC", "1.2.3.4")
	var devErr *domain.DeviceNotRegisteredError
	if !errors.As(err, &devErr) || devErr.DeviceStatus != "UNREGISTERED" || !devErr.CanSelfEnroll {
		t.Fatalf("expected UNREGISTERED DeviceNotRegisteredError, got %v", err)
	}

	// 4. Kasir di perangkat REVOKED -> ditolak tanpa self-enroll
	_, err = svc.ValidateCashierDeviceAccess(context.Background(), cashier, devRev, "Stolen-Tab", "1.2.3.4")
	devErr = nil
	if !errors.As(err, &devErr) || devErr.DeviceStatus != domain.TerminalDeviceStatusRevoked || devErr.CanSelfEnroll {
		t.Fatalf("expected REVOKED DeviceNotRegisteredError, got %v", err)
	}

	// 5. Mode AUDIT_ONLY mengizinkan perangkat asing masuk (hanya audit log)
	repo.mode = domain.DeviceAllowlistModeAuditOnly
	if _, err := svc.ValidateCashierDeviceAccess(context.Background(), cashier, "dev-stranger", "Unknown-PC", "1.2.3.4"); err != nil {
		t.Fatalf("expected AUDIT_ONLY to allow login, got %v", err)
	}
}

func TestValidatePOSDeviceAccess_SupervisorAndManager(t *testing.T) {
	spvRole := int64(3)
	adminRole := int64(domain.RoleIDAdmin)
	devRole := int64(domain.RoleIDDeveloper)
	devOK := "dev-pos-ok"
	repo := &stubAllowlistRepo{
		mode: domain.DeviceAllowlistModeStrict,
		devices: map[string]*domain.RegisteredTerminalDevice{
			devOK: {TerminalID: 10, TerminalCode: "KASIR-SPV", DeviceID: &devOK, IsActive: true, DeviceStatus: domain.TerminalDeviceStatusActive},
		},
	}
	svc := NewTerminalAllowlistService(repo, nil, nil)

	// 1. Supervisor (role_id = 3) ditolak buka POS dari perangkat baru pada mode STRICT
	err := svc.ValidatePOSDeviceAccess(context.Background(), &domain.AuthClaims{UserID: 12, UserName: "spv01", RoleID: &spvRole}, "dev-laptop-spv", "Laptop-SPV", "10.0.0.5")
	var devErr *domain.DeviceNotRegisteredError
	if !errors.As(err, &devErr) || devErr.DeviceStatus != "UNREGISTERED" || !devErr.CanSelfEnroll {
		t.Fatalf("expected UNREGISTERED DeviceNotRegisteredError for Supervisor on new POS device, got %v", err)
	}

	// 2. Administrator (role_id = 1) juga wajib terminal terdaftar saat masuk POS pada mode STRICT
	err = svc.ValidatePOSDeviceAccess(context.Background(), &domain.AuthClaims{UserID: 9, UserName: "yunda", RoleID: &adminRole}, "dev-incognito-admin", "Chrome Incognito", "10.0.0.2")
	devErr = nil
	if !errors.As(err, &devErr) || devErr.DeviceStatus != "UNREGISTERED" || !devErr.CanSelfEnroll {
		t.Fatalf("expected UNREGISTERED DeviceNotRegisteredError for Admin on new POS device, got %v", err)
	}

	// 3. Supervisor & Admin di perangkat terdaftar -> lolos
	if err := svc.ValidatePOSDeviceAccess(context.Background(), &domain.AuthClaims{UserID: 12, UserName: "spv01", RoleID: &spvRole}, devOK, "PC-KASIR", "10.0.0.5"); err != nil {
		t.Fatalf("expected registered device to allow Supervisor POS access, got %v", err)
	}
	if err := svc.ValidatePOSDeviceAccess(context.Background(), &domain.AuthClaims{UserID: 9, UserName: "yunda", RoleID: &adminRole}, devOK, "PC-KASIR", "10.0.0.2"); err != nil {
		t.Fatalf("expected registered device to allow Admin POS access, got %v", err)
	}

	// 4. Developer (role_id = 99) tetap exempt sebagai break-glass
	if err := svc.ValidatePOSDeviceAccess(context.Background(), &domain.AuthClaims{UserID: 1, UserName: "dev", RoleID: &devRole}, "dev-laptop-dev", "Laptop-Dev", "10.0.0.1"); err != nil {
		t.Fatalf("expected Developer (99) to bypass POS device allowlist, got %v", err)
	}
}
