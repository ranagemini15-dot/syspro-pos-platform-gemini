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
	UserName string
	Password string
	Terminal string
}

type LoginPINInput struct {
	PinCode  string
	Terminal string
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
	userRepo    domain.UserRepository
	outletRepo  domain.OutletRepository
	pameranRepo domain.PameranRepository
	jwtManager  *JWTManager
	logger      *slog.Logger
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
	if user.IsExpired(time.Now()) {
		return nil, fmt.Errorf("%w: masa berlaku akun pameran/outsource telah berakhir", domain.ErrUserExpired)
	}

	if !verifyPassword(input.Password, user.PasswordHash, user.Password) {
		return nil, domain.ErrInvalidCredentials
	}

	return s.finalizeLogin(ctx, user, input.Terminal)
}

// LoginWithPIN authenticates an active user using their 6-digit PIN code (porting frmLogin.vb DoLoginPIN).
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
			if candidates[i].IsExpired(time.Now()) {
				return nil, fmt.Errorf("%w: masa berlaku akun pameran/outsource telah berakhir", domain.ErrUserExpired)
			}
			return s.finalizeLogin(ctx, &candidates[i], input.Terminal)
		}
	}

	return nil, domain.ErrInvalidPIN
}

func (s *AuthService) finalizeLogin(ctx context.Context, user *domain.User, terminal string) (*LoginResult, error) {
	profile, claims, err := s.buildUserProfileAndClaims(ctx, user)
	if err != nil {
		return nil, err
	}

	if err := s.userRepo.UpdateLoginState(ctx, user.UserID, true, terminal); err != nil {
		// Log but do not block authentication if terminal audit update fails.
		s.logger.Warn("failed to update login state", "user_id", user.UserID, "error", err)
	} else {
		profile.User.IsLogin = true
		if trimmedTerm := strings.TrimSpace(terminal); trimmedTerm != "" {
			profile.User.LastLoginTerminal = &trimmedTerm
		}
	}

	pair, err := s.jwtManager.GeneratePair(claims)
	if err != nil {
		return nil, err
	}

	return &LoginResult{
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

// Refresh validates a refresh token, re-verifies the user is active, and issues a fresh access+refresh token pair.
func (s *AuthService) Refresh(ctx context.Context, refreshToken string) (*LoginResult, error) {
	trimmed := strings.TrimSpace(refreshToken)
	if trimmed == "" {
		return nil, fmt.Errorf("%w: refresh_token is required", domain.ErrInvalidInput)
	}

	userID, err := s.jwtManager.ParseRefresh(trimmed)
	if err != nil {
		return nil, domain.ErrInvalidCredentials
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
	if user.IsExpired(time.Now()) {
		return nil, fmt.Errorf("%w: masa berlaku akun pameran/outsource telah berakhir", domain.ErrUserExpired)
	}

	profile, claims, err := s.buildUserProfileAndClaims(ctx, user)
	if err != nil {
		return nil, err
	}

	pair, err := s.jwtManager.GeneratePair(claims)
	if err != nil {
		return nil, err
	}

	return &LoginResult{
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

// GetMe loads the current authenticated user's profile, scope, menu RBAC matrix, and accessible outlets/pameran (Blueprint §5).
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

		// Load menu RBAC matrix gracefully so Stage 1 stays resilient if t_menu/t_role_menu_access DDL differs.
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

	// Encode compact menu permission bitmasks in JWT for non-developer roles only
	// (Developer role_id=99 bypasses menu checks; avoids HTTP 431 Request Header Fields Too Large).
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

	claims := domain.AuthClaims{
		UserID:         user.UserID,
		UserName:       user.UserName,
		RoleID:         user.RoleID,
		RoleName:       roleName,
		TenantID:       user.TenantID,
		BranchID:       user.BranchID,
		OutletID:       user.EffectiveOutletID(),
		PameranID:      user.PameranID,
		UserScopeLevel: user.UserScopeLevel,
		IsSuperAdmin:   isSuperAdmin,
		Permissions:    role.PermissionsMap(),
		MenuPerms:      menuPerms,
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
		if perm != "" && !candidate.User.IsSuperAdmin() && !candidate.Role.HasPermission(perm) {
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

// verifyPassword checks password_hash first (bcrypt/SHA-256/MD5), then falls back to legacy
// VB.NET password column (which in frmLogin.vb may also store bcrypt $2... or plaintext).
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

	// Bcrypt hash ($2a$, $2b$, $2y$)
	if strings.HasPrefix(stored, "$2a$") || strings.HasPrefix(stored, "$2b$") || strings.HasPrefix(stored, "$2y$") {
		return bcrypt.CompareHashAndPassword([]byte(stored), []byte(plain)) == nil
	}

	// Hex-encoded SHA-256 hash (64 hex chars)
	if len(stored) == 64 && isHexString(stored) {
		sum := sha256.Sum256([]byte(plain))
		computed := hex.EncodeToString(sum[:])
		return subtle.ConstantTimeCompare([]byte(strings.ToLower(stored)), []byte(computed)) == 1
	}

	// Hex-encoded MD5 hash (32 hex chars — legacy desktop apps)
	if len(stored) == 32 && isHexString(stored) {
		sum := md5.Sum([]byte(plain))
		computed := hex.EncodeToString(sum[:])
		return subtle.ConstantTimeCompare([]byte(strings.ToLower(stored)), []byte(computed)) == 1
	}

	// Legacy plaintext fallback from VB.NET SYSPro database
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
