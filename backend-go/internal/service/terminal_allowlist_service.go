package service

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

const pairingCodeAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"

type SupervisorPINVerifier interface {
	VerifySupervisorPIN(ctx context.Context, input VerifyPINInput) (*VerifyPINResult, error)
}

type TerminalAllowlistService struct {
	repo        domain.TerminalAllowlistRepository
	pinVerifier SupervisorPINVerifier
	logger      *slog.Logger
}

func NewTerminalAllowlistService(
	repo domain.TerminalAllowlistRepository,
	pinVerifier SupervisorPINVerifier,
	logger *slog.Logger,
) *TerminalAllowlistService {
	return &TerminalAllowlistService{
		repo:        repo,
		pinVerifier: pinVerifier,
		logger:      logger,
	}
}

func generateTAPairingCode() string {
	buf := make([]byte, 6)
	max := big.NewInt(int64(len(pairingCodeAlphabet)))
	for i := range buf {
		n, err := rand.Int(rand.Reader, max)
		if err != nil {
			buf[i] = pairingCodeAlphabet[i%len(pairingCodeAlphabet)]
			continue
		}
		buf[i] = pairingCodeAlphabet[n.Int64()]
	}
	return fmt.Sprintf("%s-%s", string(buf[:3]), string(buf[3:]))
}

// CheckDevice reports current policy mode & whether deviceID is already registered.
func (s *TerminalAllowlistService) CheckDevice(ctx context.Context, deviceID string) (*domain.DeviceCheckResult, error) {
	mode, err := s.repo.GetAllowlistMode(ctx)
	if err != nil {
		mode = domain.DeviceAllowlistModeAuditOnly
	}
	outlets, _ := s.repo.ListActiveOutletsBrief(ctx)

	clean := strings.TrimSpace(deviceID)
	if clean == "" {
		return &domain.DeviceCheckResult{
			Mode:         mode,
			Registered:   false,
			Allowed:      mode != domain.DeviceAllowlistModeStrict,
			DeviceStatus: "UNREGISTERED",
			Outlets:      outlets,
		}, nil
	}

	dev, err := s.repo.FindDeviceByID(ctx, clean)
	if errors.Is(err, domain.ErrNotFound) {
		return &domain.DeviceCheckResult{
			Mode:         mode,
			Registered:   false,
			Allowed:      mode != domain.DeviceAllowlistModeStrict,
			DeviceStatus: "UNREGISTERED",
			Outlets:      outlets,
		}, nil
	}
	if err != nil {
		return nil, err
	}

	active := dev.IsActive && strings.EqualFold(dev.DeviceStatus, domain.TerminalDeviceStatusActive)
	status := dev.DeviceStatus
	if !dev.IsActive && strings.EqualFold(status, domain.TerminalDeviceStatusActive) {
		status = "INACTIVE"
	}
	return &domain.DeviceCheckResult{
		Mode:         mode,
		Registered:   true,
		Allowed:      active || mode != domain.DeviceAllowlistModeStrict,
		DeviceStatus: status,
		Terminal:     dev,
		Outlets:      outlets,
	}, nil
}

// ValidateCashierDeviceAccess enforces Lapis 1 Device Allowlist strictly on Cashier (role_id = 2).
// Admin (1), Developer (99), and non-cashier roles are exempt so Backoffice remains accessible.
func (s *TerminalAllowlistService) ValidateCashierDeviceAccess(
	ctx context.Context,
	user *domain.User,
	deviceID, computerName, ipAddr string,
) (string, error) {
	if s == nil || s.repo == nil || user == nil {
		return "", nil
	}
	if !user.IsCashier() {
		return "", nil
	}

	mode, err := s.repo.GetAllowlistMode(ctx)
	if err != nil {
		if s.logger != nil {
			s.logger.Warn("failed to load device allowlist mode; defaulting to AUDIT_ONLY", "error", err)
		}
		mode = domain.DeviceAllowlistModeAuditOnly
	}
	if mode == domain.DeviceAllowlistModeOff {
		return "", nil
	}

	cleanDev := strings.TrimSpace(deviceID)
	var dev *domain.RegisteredTerminalDevice
	if cleanDev != "" {
		found, findErr := s.repo.FindDeviceByID(ctx, cleanDev)
		if findErr == nil {
			dev = found
		}
	}

	if dev != nil && dev.IsActive && strings.EqualFold(dev.DeviceStatus, domain.TerminalDeviceStatusActive) {
		_ = s.repo.TouchDeviceAccess(ctx, dev.TerminalID, ipAddr, computerName)
		return dev.TerminalCode, nil
	}

	status := "UNREGISTERED"
	reason := "Perangkat ini belum terdaftar sebagai terminal kasir resmi. Minta Supervisor mengaktifkan perangkat (PIN 6-digit atau Kode Aktivasi)."
	if dev != nil {
		if strings.EqualFold(dev.DeviceStatus, domain.TerminalDeviceStatusRevoked) {
			status = domain.TerminalDeviceStatusRevoked
			reason = "Izin perangkat ini telah dicabut oleh Admin/Supervisor. Hubungi Admin untuk mengaktifkan ulang."
		} else {
			status = "INACTIVE"
			reason = "Terminal perangkat ini sedang dinonaktifkan di Master Terminal."
		}
	}

	if mode == domain.DeviceAllowlistModeAuditOnly {
		if s.logger != nil {
			s.logger.Warn("device allowlist audit: cashier logged in from non-whitelisted device",
				"user_name", user.UserName,
				"device_id", cleanDev,
				"computer_name", computerName,
				"ip_address", ipAddr,
				"device_status", status,
			)
		}
		return "", nil
	}

	return "", &domain.DeviceNotRegisteredError{
		DeviceID:      cleanDev,
		ComputerName:  strings.TrimSpace(computerName),
		DeviceStatus:  status,
		Reason:        reason,
		CanSelfEnroll: status != domain.TerminalDeviceStatusRevoked,
	}
}

func (s *TerminalAllowlistService) EnrollBySupervisorPIN(
	ctx context.Context,
	in domain.EnrollDeviceByPINInput,
	ipAddr, userAgent string,
) (*domain.RegisteredTerminalDevice, error) {
	if s.pinVerifier == nil {
		return nil, fmt.Errorf("supervisor PIN verifier belum dikonfigurasi")
	}
	supRes, err := s.pinVerifier.VerifySupervisorPIN(ctx, VerifyPINInput{
		PinCode:            strings.TrimSpace(in.SupervisorPIN),
		SupervisorUserName: strings.TrimSpace(in.SupervisorUserName),
	})
	if err != nil {
		return nil, err
	}
	if supRes.Supervisor.RoleID == domain.RoleIDCashier {
		return nil, fmt.Errorf("%w: PIN Kasir tidak memiliki wewenang mendaftarkan perangkat", domain.ErrForbidden)
	}

	return s.repo.RegisterDevice(ctx, domain.RegisterDeviceParams{
		DeviceID:         strings.TrimSpace(in.DeviceID),
		TerminalCode:     strings.TrimSpace(in.TerminalCode),
		TerminalName:     strings.TrimSpace(in.TerminalName),
		OutletID:         in.OutletID,
		MachineName:      strings.TrimSpace(in.ComputerName),
		IPAddress:        ipAddr,
		UserAgent:        userAgent,
		EnrollmentMethod: domain.EnrollMethodSupervisorPIN,
		ApprovedBy:       supRes.Supervisor.UserName,
	})
}

func (s *TerminalAllowlistService) EnrollByPairingCode(
	ctx context.Context,
	in domain.EnrollDeviceByCodeInput,
	ipAddr, userAgent string,
) (*domain.RegisteredTerminalDevice, error) {
	return s.repo.ConsumePairingCodeAndRegister(ctx, in.PairingCode, domain.RegisterDeviceParams{
		DeviceID:     strings.TrimSpace(in.DeviceID),
		TerminalName: strings.TrimSpace(in.TerminalName),
		MachineName:  strings.TrimSpace(in.ComputerName),
		IPAddress:    ipAddr,
		UserAgent:    userAgent,
	})
}

func (s *TerminalAllowlistService) GetPolicySummary(ctx context.Context) (*domain.DeviceAllowlistPolicy, error) {
	mode, err := s.repo.GetAllowlistMode(ctx)
	if err != nil {
		return nil, err
	}
	devs, err := s.repo.ListRegisteredDevices(ctx)
	if err != nil {
		return nil, err
	}
	codes, _ := s.repo.ListPairingCodes(ctx, false)

	regCnt, revCnt := 0, 0
	for _, d := range devs {
		if d.DeviceID != nil && strings.TrimSpace(*d.DeviceID) != "" {
			if strings.EqualFold(d.DeviceStatus, domain.TerminalDeviceStatusRevoked) || !d.IsActive {
				revCnt++
			} else {
				regCnt++
			}
		}
	}
	return &domain.DeviceAllowlistPolicy{
		Mode:            mode,
		EnforceCashier:  mode == domain.DeviceAllowlistModeStrict,
		ExemptAdminDev:  true,
		RegisteredCount: regCnt,
		RevokedCount:    revCnt,
		ActiveCodeCount: len(codes),
	}, nil
}

func (s *TerminalAllowlistService) UpdatePolicyMode(ctx context.Context, mode string) (*domain.DeviceAllowlistPolicy, error) {
	if err := s.repo.SetAllowlistMode(ctx, mode); err != nil {
		return nil, err
	}
	return s.GetPolicySummary(ctx)
}

func (s *TerminalAllowlistService) ListDevices(ctx context.Context) ([]domain.RegisteredTerminalDevice, error) {
	return s.repo.ListRegisteredDevices(ctx)
}

func (s *TerminalAllowlistService) RevokeDevice(ctx context.Context, terminalID int64, actor, reason string) (*domain.RegisteredTerminalDevice, error) {
	return s.repo.RevokeDevice(ctx, terminalID, actor, reason)
}

func (s *TerminalAllowlistService) ReactivateDevice(ctx context.Context, terminalID int64, actor string) (*domain.RegisteredTerminalDevice, error) {
	return s.repo.ReactivateDevice(ctx, terminalID, actor)
}

func (s *TerminalAllowlistService) DeleteDevice(ctx context.Context, terminalID int64, actor string) (*domain.DeleteDeviceResult, error) {
	return s.repo.DeleteDevice(ctx, terminalID, actor)
}

func (s *TerminalAllowlistService) PurgeRevokedDevices(ctx context.Context, actor string) (*domain.PurgeRevokedDevicesResult, error) {
	return s.repo.PurgeRevokedDevices(ctx, actor)
}

// ValidatePOSDeviceAccess enforces Lapis 1 Device Allowlist on POS operational endpoints
// (open shift, checkout, hold) for ALL operational roles including Cashier (2), Supervisor (3),
// Store Manager (5), and Administrator (1). Only Developer (role_id = 99) is exempt as break-glass,
// while Backoffice remains accessible from any device for all authorized roles.
func (s *TerminalAllowlistService) ValidatePOSDeviceAccess(
	ctx context.Context,
	claims *domain.AuthClaims,
	deviceID, computerName, ipAddr string,
) error {
	if s == nil || s.repo == nil || claims == nil {
		return nil
	}
	if claims.RoleID != nil && *claims.RoleID == domain.RoleIDDeveloper {
		return nil
	}

	mode, err := s.repo.GetAllowlistMode(ctx)
	if err != nil {
		if s.logger != nil {
			s.logger.Warn("failed to load device allowlist mode for POS guard; defaulting to AUDIT_ONLY", "error", err)
		}
		mode = domain.DeviceAllowlistModeAuditOnly
	}
	if mode == domain.DeviceAllowlistModeOff {
		return nil
	}

	cleanDev := strings.TrimSpace(deviceID)
	var dev *domain.RegisteredTerminalDevice
	if cleanDev != "" {
		found, findErr := s.repo.FindDeviceByID(ctx, cleanDev)
		if findErr == nil {
			dev = found
		} else if !errors.Is(findErr, domain.ErrNotFound) {
			if s.logger != nil {
				s.logger.Warn("failed to lookup POS terminal device", "device_id", cleanDev, "error", findErr)
			}
		}
	}

	if dev == nil {
		if mode == domain.DeviceAllowlistModeStrict {
			return &domain.DeviceNotRegisteredError{
				DeviceID:      cleanDev,
				ComputerName:  strings.TrimSpace(computerName),
				DeviceStatus:  "UNREGISTERED",
				Reason:        "Perangkat ini belum terdaftar sebagai terminal kasir resmi. Aktifkan terminal dengan PIN Supervisor atau Kode Aktivasi 6-Karakter untuk membuka/transaksi di POS.",
				CanSelfEnroll: true,
			}
		}
		if s.logger != nil {
			s.logger.Warn("AUDIT_ONLY: POS operation from unregistered device",
				"user_id", claims.UserID,
				"user_name", claims.UserName,
				"device_id", cleanDev,
				"computer_name", computerName,
				"ip", ipAddr,
			)
		}
		return nil
	}

	if !dev.IsActive || strings.EqualFold(dev.DeviceStatus, domain.TerminalDeviceStatusRevoked) {
		if mode == domain.DeviceAllowlistModeStrict {
			reason := "Izin terminal kasir ini telah dicabut oleh Administrator."
			if dev.RevokeReason != nil && strings.TrimSpace(*dev.RevokeReason) != "" {
				reason = fmt.Sprintf("Izin terminal kasir ini telah dicabut: %s", strings.TrimSpace(*dev.RevokeReason))
			}
			return &domain.DeviceNotRegisteredError{
				DeviceID:      cleanDev,
				ComputerName:  strings.TrimSpace(computerName),
				DeviceStatus:  domain.TerminalDeviceStatusRevoked,
				Reason:        reason,
				CanSelfEnroll: false,
			}
		}
		return nil
	}

	_ = s.repo.TouchDeviceAccess(ctx, dev.TerminalID, ipAddr, computerName)
	return nil
}

func (s *TerminalAllowlistService) CreatePairingCode(ctx context.Context, claims *domain.AuthClaims, in domain.CreatePairingCodeInput) (*domain.TerminalPairingCode, error) {
	expMin := in.ExpiresMinutes
	if expMin <= 0 || expMin > 1440 {
		expMin = 15
	}
	var tenantID int64 = 1
	actor := "admin"
	if claims != nil {
		if claims.TenantID != nil && *claims.TenantID > 0 {
			tenantID = *claims.TenantID
		}
		if strings.TrimSpace(claims.UserName) != "" {
			actor = claims.UserName
		}
	}
	code := generateTAPairingCode()
	return s.repo.CreatePairingCode(ctx, tenantID, in.OutletID, code, in.TerminalPrefix, in.Note, actor, time.Now().Add(time.Duration(expMin)*time.Minute))
}

func (s *TerminalAllowlistService) ListPairingCodes(ctx context.Context, includeUsed bool) ([]domain.TerminalPairingCode, error) {
	return s.repo.ListPairingCodes(ctx, includeUsed)
}

func (s *TerminalAllowlistService) ImportFromSessions(ctx context.Context, actor string, defaultOutletID int64) (*domain.ImportDevicesResult, error) {
	return s.repo.ImportDevicesFromSessions(ctx, actor, defaultOutletID)
}
