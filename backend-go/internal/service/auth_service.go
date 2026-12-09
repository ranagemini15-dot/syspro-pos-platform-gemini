package service

import (
	"context"
	"crypto/md5"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"

	"syspro-pos/backend/internal/domain"
)

type LoginInput struct {
	UserName           string
	Password           string
	Terminal           string
	DeviceID           string
	ComputerName       string
	IPAddress          string
	UserAgent          string
	ForceTakeover      bool
	SupervisorPIN      string
	SupervisorUserName string
}

type LoginPINInput struct {
	PinCode            string
	Terminal           string
	DeviceID           string
	ComputerName       string
	IPAddress          string
	UserAgent          string
	ForceTakeover      bool
	SupervisorPIN      string
	SupervisorUserName string
}

type loginDeviceMeta struct {
	Terminal           string
	DeviceID           string
	ComputerName       string
	IPAddress          string
	UserAgent          string
	ForceTakeover      bool
	SupervisorPIN      string
	SupervisorUserName string
}

type UserProfileResult struct {
	User              domain.User         `json:"user"`
	IsSuperAdmin      bool                `json:"is_super_admin"`
	Role              *domain.UserRole    `json:"role"`
	Scopes            []domain.UserScope  `json:"scopes"`
	Menus             []domain.MenuAccess `json:"menus"`
	AccessibleOutlets []domain.Outlet     `json:"accessible_outlets"`
	AccessiblePameran []domain.Pameran    `json:"accessible_pameran"`
}

type LoginResult struct {
	SessionID         string              `json:"session_id,omitempty"`
	AccessToken       string              `json:"access_token"`
	RefreshToken      string              `json:"refresh_token"`
	TokenType         string              `json:"token_type"`
	ExpiresAt         time.Time           `json:"expires_at"`
	RefreshExpiresAt  time.Time           `json:"refresh_expires_at"`
	IsSuperAdmin      bool                `json:"is_super_admin"`
	User              domain.User         `json:"user"`
	Role              *domain.UserRole    `json:"role"`
	Scopes            []domain.UserScope  `json:"scopes"`
	Menus             []domain.MenuAccess `json:"menus"`
	AccessibleOutlets []domain.Outlet     `json:"accessible_outlets"`
	AccessiblePameran []domain.Pameran    `json:"accessible_pameran"`
}

type VerifyPINInput struct {
	PinCode            string
	RequiredPermission string
	SupervisorUserName string
}

type SupervisorInfo struct {
	UserID   int64  `json:"user_id"`
	UserName string `json:"user_name"`
	RoleID   int64  `json:"role_id"`
	RoleName string `json:"role_name"`
}

type VerifyPINResult struct {
	Authorized bool           `json:"authorized"`
	Permission string         `json:"permission,omitempty"`
	Supervisor SupervisorInfo `json:"supervisor"`
	VerifiedAt time.Time      `json:"verified_at"`
}

type AuthService struct {
	userRepo     domain.UserRepository
	outletRepo   domain.OutletRepository
	pameranRepo  domain.PameranRepository
	sessionRepo  domain.UserSessionRepository
	allowlistSvc *TerminalAllowlistService
	jwtManager   *JWTManager
	logger       *slog.Logger
}

func NewAuthService(
	userRepo domain.UserRepository,
	outletRepo domain.OutletRepository,
	pameranRepo domain.PameranRepository,
	jwtManager *JWTManager,
	logger *slog.Logger,
) *AuthService {
	if logger == nil {
		logger = slog.Default()
	}
	return &AuthService{
		userRepo:    userRepo,
		outletRepo:  outletRepo,
		pameranRepo: pameranRepo,
		jwtManager:  jwtManager,
		logger:      logger,
	}
}

// SetUserSessionRepository mengaktifkan pencatatan perangkat & penguncian sesi tunggal khusus Kasir (role_id = 2).
func (s *AuthService) SetUserSessionRepository(repo domain.UserSessionRepository) {
	s.sessionRepo = repo
}

// SetTerminalAllowlistService mengaktifkan Lapis 1 Device Allowlist khusus Kasir (role_id = 2).
func (s *AuthService) SetTerminalAllowlistService(svc *TerminalAllowlistService) {
	s.allowlistSvc = svc
}

func (s *AuthService) Login(ctx context.Context, input LoginInput) (*LoginResult, error) {
	username := strings.TrimSpace(input.UserName)
	if username == "" || input.Password == "" {
		return nil, fmt.Errorf("%w: user_name and password are required", domain.ErrInvalidInput)
	}

	user, err := s.userRepo.FindByUsername(ctx, username)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			return nil, domain.ErrInvalidCredentials
		}
		return nil, err
	}

	if !user.Active {
		return nil, domain.ErrUserInactive
	}
	if err := s.validateUserLifecycle(ctx, user); err != nil {
		return nil, err
	}
	if user.IsExpired(time.Now()) {
		return nil, fmt.Errorf("%w: masa berlaku akun pameran/outsource telah berakhir", domain.ErrUserExpired)
	}

	if !verifyPassword(input.Password, user.PasswordHash, user.Password) {
		return nil, domain.ErrInvalidCredentials
	}

	return s.finalizeLogin(ctx, user, loginDeviceMeta{
		Terminal:           input.Terminal,
		DeviceID:           input.DeviceID,
		ComputerName:       input.ComputerName,
		IPAddress:          input.IPAddress,
		UserAgent:          input.UserAgent,
		ForceTakeover:      input.ForceTakeover,
		SupervisorPIN:      input.SupervisorPIN,
		SupervisorUserName: input.SupervisorUserName,
	})
}

// LoginWithPIN authenticates an active user using their 6-digit PIN code.
func (s *AuthService) LoginWithPIN(ctx context.Context, input LoginPINInput) (*LoginResult, error) {
	pin := strings.TrimSpace(input.PinCode)
	if pin == "" {
		return nil, fmt.Errorf("%w: pin_code is required", domain.ErrInvalidInput)
	}

	candidates, err := s.userRepo.FindActiveUsersWithPIN(ctx)
	if err != nil {
		return nil, err
	}

	for i := range candidates {
		if verifySecretValue(pin, candidates[i].PinCode) {
			if err := s.validateUserLifecycle(ctx, &candidates[i]); err != nil {
				return nil, err
			}
			if candidates[i].IsExpired(time.Now()) {
				return nil, fmt.Errorf("%w: masa berlaku akun pameran/outsource telah berakhir", domain.ErrUserExpired)
			}
			return s.finalizeLogin(ctx, &candidates[i], loginDeviceMeta{
				Terminal:           input.Terminal,
				DeviceID:           input.DeviceID,
				ComputerName:       input.ComputerName,
				IPAddress:          input.IPAddress,
				UserAgent:          input.UserAgent,
				ForceTakeover:      input.ForceTakeover,
				SupervisorPIN:      input.SupervisorPIN,
				SupervisorUserName: input.SupervisorUserName,
			})
		}
	}

	return nil, domain.ErrInvalidPIN
}

func (s *AuthService) finalizeLogin(ctx context.Context, user *domain.User, meta loginDeviceMeta) (*LoginResult, error) {
	if s.allowlistSvc != nil {
		boundTerm, err := s.allowlistSvc.ValidateCashierDeviceAccess(ctx, user, meta.DeviceID, meta.ComputerName, meta.IPAddress)
		if err != nil {
			return nil, err
		}
		if boundTerm != "" && (strings.TrimSpace(meta.Terminal) == "" || strings.EqualFold(strings.TrimSpace(meta.Terminal), "WEB-POS-01")) {
			meta.Terminal = boundTerm
		}
	}
	profile, claims, err := s.buildUserProfileAndClaims(ctx, user)
	if err != nil {
		return nil, err
	}

	terminal := strings.TrimSpace(meta.Terminal)
	if terminal == "" {
		terminal = "WEB-POS-01"
	}
	computerName := strings.TrimSpace(meta.ComputerName)
	if computerName == "" {
		computerName = terminal
	}
	deviceID := strings.TrimSpace(meta.DeviceID)

	var sessionID string
	if s.sessionRepo != nil {
		isCashier := user.IsCashier() || (claims.RoleID != nil && *claims.RoleID == domain.RoleIDCashier)
		activeSessions, err := s.sessionRepo.FindActiveByUserID(ctx, user.UserID)
		if err != nil {
			s.logger.Warn("failed to query active user sessions", "user_id", user.UserID, "error", err)
		} else {
			if isCashier {
				var conflict *domain.UserDeviceSession
				for i := range activeSessions {
					if deviceID == "" || activeSessions[i].DeviceID != deviceID {
						conflict = &activeSessions[i]
						break
					}
				}
				if conflict != nil {
					supPIN := strings.TrimSpace(meta.SupervisorPIN)
					if !meta.ForceTakeover && supPIN == "" {
						return nil, &domain.SessionConflictError{ActiveSession: *conflict}
					}
					if supPIN == "" {
						return nil, fmt.Errorf("%w: PIN 6-digit Supervisor wajib diisi untuk mengambil alih sesi kasir", domain.ErrInvalidInput)
					}
					supRes, err := s.VerifySupervisorPIN(ctx, VerifyPINInput{
						PinCode:            supPIN,
						SupervisorUserName: meta.SupervisorUserName,
					})
					if err != nil {
						return nil, err
					}
					if supRes.Supervisor.RoleID == domain.RoleIDCashier {
						return nil, fmt.Errorf("%w: PIN kasir tidak dapat digunakan untuk mengambil alih sesi", domain.ErrForbidden)
					}
					reason := fmt.Sprintf(
						"Sesi dipindahkan ke terminal %s (%s) dengan otorisasi Supervisor %s",
						terminal,
						computerName,
						supRes.Supervisor.UserName,
					)
					if _, err := s.sessionRepo.RevokeActiveByUserID(
						ctx,
						user.UserID,
						"",
						domain.UserSessionStatusKicked,
						supRes.Supervisor.UserName,
						reason,
					); err != nil {
						s.logger.Warn("failed to revoke prior cashier sessions on takeover", "user_id", user.UserID, "error", err)
					}
				} else if deviceID != "" {
					// Login ulang pada komputer/browser yang sama: tutup sesi lama di device_id yang sama secara rapi.
					for _, prev := range activeSessions {
						if prev.DeviceID == deviceID {
							_ = s.sessionRepo.Revoke(ctx, prev.SessionID, domain.UserSessionStatusExpired, user.UserName, "Login ulang di perangkat yang sama")
						}
					}
				}
			} else if deviceID != "" {
				// Role non-kasir (Admin / Developer / SPV): bebas multi-device; cukup ganti sesi lama di device_id yang sama.
				for _, prev := range activeSessions {
					if prev.DeviceID == deviceID {
						_ = s.sessionRepo.Revoke(ctx, prev.SessionID, domain.UserSessionStatusExpired, user.UserName, "Login ulang di perangkat yang sama")
					}
				}
			}
		}

		var roleID int64
		if claims.RoleID != nil {
			roleID = *claims.RoleID
		} else if user.RoleID != nil {
			roleID = *user.RoleID
		}
		created, err := s.sessionRepo.Create(ctx, domain.CreateUserSessionInput{
			TenantID:     user.TenantID,
			UserID:       user.UserID,
			UserName:     user.UserName,
			RoleID:       roleID,
			RoleName:     claims.RoleName,
			DeviceID:     deviceID,
			TerminalID:   terminal,
			ComputerName: computerName,
			IPAddress:    meta.IPAddress,
			UserAgent:    meta.UserAgent,
		})
		if err != nil {
			s.logger.Warn("failed to persist t_user_sessions entry", "user_id", user.UserID, "error", err)
		} else {
			sessionID = created.SessionID
			claims.SessionID = created.SessionID
		}
	}

	if err := s.userRepo.UpdateLoginState(ctx, user.UserID, true, terminal); err != nil {
		s.logger.Warn("failed to update login state", "user_id", user.UserID, "error", err)
	} else {
		profile.User.IsLogin = true
		profile.User.LastLoginTerminal = &terminal
	}

	pair, err := s.jwtManager.GeneratePair(claims)
	if err != nil {
		return nil, err
	}

	return &LoginResult{
		SessionID:         sessionID,
		AccessToken:       pair.AccessToken,
		RefreshToken:      pair.RefreshToken,
		TokenType:         "Bearer",
		ExpiresAt:         pair.ExpiresAt,
		RefreshExpiresAt:  pair.RefreshExpiresAt,
		IsSuperAdmin:      profile.IsSuperAdmin,
		User:              profile.User,
		Role:              profile.Role,
		Scopes:            profile.Scopes,
		Menus:             profile.Menus,
		AccessibleOutlets: profile.AccessibleOutlets,
		AccessiblePameran: profile.AccessiblePameran,
	}, nil
}

// Refresh validates a refresh token, verifies active device session (if bound), and issues a fresh token pair.
func (s *AuthService) Refresh(ctx context.Context, refreshToken string) (*LoginResult, error) {
	trimmed := strings.TrimSpace(refreshToken)
	if trimmed == "" {
		return nil, fmt.Errorf("%w: refresh_token is required", domain.ErrInvalidInput)
	}

	userID, sid, err := s.jwtManager.ParseRefreshWithSession(trimmed)
	if err != nil {
		return nil, domain.ErrInvalidCredentials
	}

	if s.sessionRepo != nil && sid != "" {
		active, reason, checkErr := s.sessionRepo.CheckActive(ctx, sid)
		if checkErr == nil && !active {
			return nil, &domain.SessionRevokedError{Message: reason}
		}
		_ = s.sessionRepo.TouchHeartbeat(ctx, sid, "")
	}

	user, err := s.userRepo.FindByID(ctx, userID)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			return nil, domain.ErrInvalidCredentials
		}
		return nil, err
	}
	if !user.Active {
		return nil, domain.ErrUserInactive
	}
	if err := s.validateUserLifecycle(ctx, user); err != nil {
		return nil, err
	}
	if user.IsExpired(time.Now()) {
		return nil, fmt.Errorf("%w: masa berlaku akun pameran/outsource telah berakhir", domain.ErrUserExpired)
	}

	profile, claims, err := s.buildUserProfileAndClaims(ctx, user)
	if err != nil {
		return nil, err
	}
	claims.SessionID = sid

	pair, err := s.jwtManager.GeneratePair(claims)
	if err != nil {
		return nil, err
	}

	return &LoginResult{
		SessionID:         sid,
		AccessToken:       pair.AccessToken,
		RefreshToken:      pair.RefreshToken,
		TokenType:         "Bearer",
		ExpiresAt:         pair.ExpiresAt,
		RefreshExpiresAt:  pair.RefreshExpiresAt,
		IsSuperAdmin:      profile.IsSuperAdmin,
		User:              profile.User,
		Role:              profile.Role,
		Scopes:            profile.Scopes,
		Menus:             profile.Menus,
		AccessibleOutlets: profile.AccessibleOutlets,
		AccessiblePameran: profile.AccessiblePameran,
	}, nil
}

// Logout mengakhiri sesi perangkat aktif user dan memperbarui status is_login di t_user.
func (s *AuthService) Logout(ctx context.Context, claims *domain.AuthClaims) error {
	if claims == nil {
		return nil
	}
	if s.sessionRepo != nil && strings.TrimSpace(claims.SessionID) != "" {
		if err := s.sessionRepo.Revoke(ctx, claims.SessionID, domain.UserSessionStatusLoggedOut, claims.UserName, "User logout"); err != nil && !errors.Is(err, domain.ErrNotFound) {
			s.logger.Warn("failed to revoke device session on logout", "session_id", claims.SessionID, "error", err)
		}
		return nil
	}
	if claims.UserID > 0 {
		_ = s.userRepo.UpdateLoginState(ctx, claims.UserID, false, "")
	}
	return nil
}

// Heartbeat memperbarui last_seen_at untuk indikator Online/Idle di Backoffice
// sekaligus memvalidasi lifecycle real-time (karyawan HRIS aktif & masa aktif event outsource).
func (s *AuthService) Heartbeat(ctx context.Context, claims *domain.AuthClaims, ipAddress string) error {
	if claims == nil {
		return nil
	}
	if claims.UserID > 0 {
		if v, ok := s.userRepo.(userLifecycleValidator); ok {
			if err := v.ValidateUserLifecycle(ctx, claims.UserID); err != nil {
				return err
			}
		}
	}
	if s.sessionRepo == nil || strings.TrimSpace(claims.SessionID) == "" {
		return nil
	}
	return s.sessionRepo.TouchHeartbeat(ctx, claims.SessionID, ipAddress)
}

// ListDeviceSessions menampilkan daftar sesi perangkat (Admin scoped ke tenant, Developer lintas tenant).
func (s *AuthService) ListDeviceSessions(ctx context.Context, claims *domain.AuthClaims, activeOnly bool, limit int) ([]domain.UserDeviceSession, error) {
	if claims == nil || !claims.IsAdminOrDeveloper() {
		return nil, domain.ErrForbidden
	}
	if s.sessionRepo == nil {
		return []domain.UserDeviceSession{}, nil
	}
	return s.sessionRepo.ListSessions(ctx, claims.TenantID, claims.IsDeveloper(), activeOnly, limit)
}

// RevokeDeviceSession memutus paksa (Force Logout) satu sesi perangkat oleh Admin/Developer.
func (s *AuthService) RevokeDeviceSession(ctx context.Context, claims *domain.AuthClaims, sessionID string, reason string) error {
	if claims == nil || !claims.IsAdminOrDeveloper() {
		return domain.ErrForbidden
	}
	if s.sessionRepo == nil {
		return domain.ErrNotFound
	}
	target, err := s.sessionRepo.FindByID(ctx, sessionID)
	if err != nil {
		return err
	}
	if !claims.IsDeveloper() {
		if target.RoleID == domain.RoleIDDeveloper {
			return fmt.Errorf("%w: Administrator tidak dapat memutus sesi Developer", domain.ErrForbidden)
		}
		if claims.TenantID != nil && target.TenantID != nil && *claims.TenantID != *target.TenantID {
			return fmt.Errorf("%w: sesi berada di tenant berbeda", domain.ErrForbidden)
		}
	}
	cleanReason := strings.TrimSpace(reason)
	if cleanReason == "" {
		cleanReason = fmt.Sprintf("Sesi dihentikan paksa (Force Logout) oleh %s", claims.UserName)
	}
	return s.sessionRepo.Revoke(ctx, target.SessionID, domain.UserSessionStatusKicked, claims.UserName, cleanReason)
}

// GetMe loads the current authenticated user's profile, scope, menu RBAC matrix, and accessible outlets/pameran.
func (s *AuthService) GetMe(ctx context.Context, userID int64) (*UserProfileResult, error) {
	if userID <= 0 {
		return nil, domain.ErrInvalidCredentials
	}

	user, err := s.userRepo.FindByID(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !user.Active {
		return nil, domain.ErrUserInactive
	}
	if err := s.validateUserLifecycle(ctx, user); err != nil {
		return nil, err
	}
	if user.IsExpired(time.Now()) {
		return nil, fmt.Errorf("%w: masa berlaku akun pameran/outsource telah berakhir", domain.ErrUserExpired)
	}

	profile, _, err := s.buildUserProfileAndClaims(ctx, user)
	if err != nil {
		return nil, err
	}
	return profile, nil
}

func (s *AuthService) buildUserProfileAndClaims(ctx context.Context, user *domain.User) (*UserProfileResult, domain.AuthClaims, error) {
	var (
		role  *domain.UserRole
		menus []domain.MenuAccess
		err   error
	)

	if user.RoleID != nil {
		role, err = s.userRepo.FindRoleByID(ctx, *user.RoleID)
		if err != nil && !errors.Is(err, domain.ErrNotFound) {
			return nil, domain.AuthClaims{}, err
		}

		menus, err = s.userRepo.FindMenuAccessByRoleID(ctx, *user.RoleID)
		if err != nil {
			s.logger.Warn("unable to load menu access matrix; continuing with role flags", "role_id", *user.RoleID, "error", err)
			menus = []domain.MenuAccess{}
		}
	}
	if menus == nil {
		menus = []domain.MenuAccess{}
	}

	scopes, err := s.userRepo.FindScopesByUserID(ctx, user.UserID)
	if err != nil {
		return nil, domain.AuthClaims{}, err
	}

	outlets, err := s.outletRepo.FindAccessibleOutlets(ctx, user, scopes)
	if err != nil {
		return nil, domain.AuthClaims{}, err
	}

	pameran, err := s.pameranRepo.FindAccessiblePameran(ctx, user, scopes)
	if err != nil {
		return nil, domain.AuthClaims{}, err
	}

	roleName := ""
	if role != nil {
		roleName = role.RoleName
	}

	isSuperAdmin := user.IsSuperAdmin()

	var menuPerms map[string]uint8
	if !isSuperAdmin && len(menus) > 0 {
		menuPerms = make(map[string]uint8, len(menus))
		for _, m := range menus {
			mask := domain.EncodeMenuPerm(m)
			if mask == 0 {
				continue
			}
			if key := m.Key(); key != "" {
				menuPerms[key] = mask
			}
		}
	}

	supplierCode := ""
	if user.SupplierCode != nil {
		supplierCode = strings.TrimSpace(*user.SupplierCode)
	}
	claims := domain.AuthClaims{
		UserID:          user.UserID,
		UserName:        user.UserName,
		RoleID:          user.RoleID,
		RoleName:        roleName,
		TenantID:        user.TenantID,
		BranchID:        user.BranchID,
		OutletID:        user.EffectiveOutletID(),
		PameranID:       user.PameranID,
		UserScopeLevel:  user.UserScopeLevel,
		SupplierCode:    supplierCode,
		SupplierSubRole: strings.TrimSpace(user.SupplierSubRole),
		IsSuperAdmin:    isSuperAdmin,
		Permissions:     role.PermissionsMap(),
		MenuPerms:       menuPerms,
	}

	profile := &UserProfileResult{
		User:              *user,
		IsSuperAdmin:      isSuperAdmin,
		Role:              role,
		Scopes:            scopes,
		Menus:             menus,
		AccessibleOutlets: outlets,
		AccessiblePameran: pameran,
	}
	return profile, claims, nil
}

func (s *AuthService) VerifySupervisorPIN(ctx context.Context, input VerifyPINInput) (*VerifyPINResult, error) {
	pin := strings.TrimSpace(input.PinCode)
	if pin == "" {
		return nil, fmt.Errorf("%w: pin_code is required", domain.ErrInvalidInput)
	}

	perm := strings.TrimSpace(input.RequiredPermission)
	if perm != "" && !domain.IsValidPermission(perm) {
		return nil, fmt.Errorf("%w: unknown permission %q", domain.ErrInvalidInput, perm)
	}

	candidates, err := s.userRepo.FindActiveSupervisorsWithPIN(ctx, input.SupervisorUserName)
	if err != nil {
		return nil, err
	}

	pinMatchedButForbidden := false
	for _, candidate := range candidates {
		if !verifySecretValue(pin, candidate.User.PinCode) {
			continue
		}
		if candidate.User.IsCashier() {
pinMatchedButForbidden = true
continue
}
if perm != "" && !candidate.User.IsSuperAdmin() && !candidate.User.IsAdministrator() && !candidate.Role.HasPermission(perm) {
			pinMatchedButForbidden = true
			continue
		}

		var roleID int64
		var roleName string
		if candidate.Role != nil {
			roleID = candidate.Role.RoleID
			roleName = candidate.Role.RoleName
		}

		return &VerifyPINResult{
			Authorized: true,
			Permission: perm,
			Supervisor: SupervisorInfo{
				UserID:   candidate.User.UserID,
				UserName: candidate.User.UserName,
				RoleID:   roleID,
				RoleName: roleName,
			},
			VerifiedAt: time.Now(),
		}, nil
	}

	if pinMatchedButForbidden {
		return nil, domain.ErrForbidden
	}
	return nil, domain.ErrInvalidPIN
}

func verifyPassword(plain string, passwordHash, legacyPassword *string) bool {
	if passwordHash != nil && strings.TrimSpace(*passwordHash) != "" {
		if verifySecretValue(plain, passwordHash) {
			return true
		}
	}
	return verifySecretValue(plain, legacyPassword)
}

func verifySecretValue(plain string, storedPtr *string) bool {
	if storedPtr == nil {
		return false
	}
	stored := strings.TrimSpace(*storedPtr)
	if stored == "" {
		return false
	}

	if strings.HasPrefix(stored, "$2a$") || strings.HasPrefix(stored, "$2b$") || strings.HasPrefix(stored, "$2y$") {
		return bcrypt.CompareHashAndPassword([]byte(stored), []byte(plain)) == nil
	}

	if len(stored) == 64 && isHexString(stored) {
		sum := sha256.Sum256([]byte(plain))
		computed := hex.EncodeToString(sum[:])
		return subtle.ConstantTimeCompare([]byte(strings.ToLower(stored)), []byte(computed)) == 1
	}

	if len(stored) == 32 && isHexString(stored) {
		sum := md5.Sum([]byte(plain))
		computed := hex.EncodeToString(sum[:])
		return subtle.ConstantTimeCompare([]byte(strings.ToLower(stored)), []byte(computed)) == 1
	}

	return subtle.ConstantTimeCompare([]byte(stored), []byte(plain)) == 1
}

func isHexString(s string) bool {
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
			return false
		}
	}
	return len(s) > 0
}

type userLifecycleValidator interface {
ValidateUserLifecycle(ctx context.Context, userID int64) error
}

func (s *AuthService) validateUserLifecycle(ctx context.Context, user *domain.User) error {
if s == nil || user == nil || s.userRepo == nil {
return nil
}
if v, ok := s.userRepo.(userLifecycleValidator); ok {
return v.ValidateUserLifecycle(ctx, user.UserID)
}
return nil
}
