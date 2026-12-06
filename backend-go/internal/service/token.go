package service

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"syspro-pos/backend/internal/domain"
)

const (
	jwtTokenTypeAccess  = "access"
	jwtTokenTypeRefresh = "refresh"
)

type jwtCustomClaims struct {
	TokenType      string                       `json:"token_type"`
	SessionID      string                       `json:"sid,omitempty"`
	UserID         int64                        `json:"user_id"`
	UserName       string                       `json:"user_name"`
	RoleID         *int64                       `json:"role_id,omitempty"`
	RoleName       string                       `json:"role_name,omitempty"`
	TenantID       *int64                       `json:"tenant_id,omitempty"`
	BranchID       *int64                       `json:"branch_id,omitempty"`
	OutletID       *int64                       `json:"outlet_id,omitempty"`
	PameranID      *int64                       `json:"pameran_id,omitempty"`
	UserScopeLevel  *string                      `json:"user_scope_level,omitempty"`
	SupplierCode    string                       `json:"supplier_code,omitempty"`
	SupplierSubRole string                       `json:"supplier_sub_role,omitempty"`
	IsSuperAdmin    bool                         `json:"is_super_admin"`
	Permissions    map[string]bool              `json:"permissions,omitempty"`
	MenuPerms      map[string]uint8             `json:"mp,omitempty"`
	MenuAccess     map[string]domain.MenuAccess `json:"menu_access,omitempty"`
	jwt.RegisteredClaims
}

// TokenPair bundles a short-lived access token and a longer-lived refresh token.
type TokenPair struct {
	AccessToken      string
	ExpiresAt        time.Time
	RefreshToken     string
	RefreshExpiresAt time.Time
}

// JWTManager signs and validates HS256 access and refresh JWT tokens.
type JWTManager struct {
	secret        []byte
	expiry        time.Duration
	refreshExpiry time.Duration
	issuer        string
}

func NewJWTManager(secret string, expiry time.Duration, refreshExpiry ...time.Duration) *JWTManager {
	refExp := 7 * 24 * time.Hour
	if len(refreshExpiry) > 0 && refreshExpiry[0] > 0 {
		refExp = refreshExpiry[0]
	}
	return &JWTManager{
		secret:        []byte(secret),
		expiry:        expiry,
		refreshExpiry: refExp,
		issuer:        "syspro-pos-backend",
	}
}

func (m *JWTManager) Generate(claims domain.AuthClaims) (string, time.Time, error) {
	now := time.Now()
	expiresAt := now.Add(m.expiry)

	perms := claims.Permissions
	if perms == nil {
		perms = map[string]bool{}
	}

	payload := jwtCustomClaims{
		TokenType:      jwtTokenTypeAccess,
		SessionID:      strings.TrimSpace(claims.SessionID),
		UserID:         claims.UserID,
		UserName:       claims.UserName,
		RoleID:         claims.RoleID,
		RoleName:       claims.RoleName,
		TenantID:       claims.TenantID,
		BranchID:       claims.BranchID,
		OutletID:       claims.OutletID,
		PameranID:      claims.PameranID,
		UserScopeLevel:  claims.UserScopeLevel,
		SupplierCode:    strings.TrimSpace(claims.SupplierCode),
		SupplierSubRole: strings.TrimSpace(claims.SupplierSubRole),
		IsSuperAdmin:    claims.IsSuperAdmin,
		Permissions:    perms,
		MenuPerms:      claims.MenuPerms,
		MenuAccess:     claims.MenuAccess,
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    m.issuer,
			Subject:   strconv.FormatInt(claims.UserID, 10),
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(expiresAt),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, payload)
	signed, err := token.SignedString(m.secret)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("sign access jwt: %w", err)
	}
	return signed, expiresAt, nil
}

func (m *JWTManager) GenerateRefresh(userID int64, userName string, sessionID ...string) (string, time.Time, error) {
	now := time.Now()
	expiresAt := now.Add(m.refreshExpiry)
	sid := ""
	if len(sessionID) > 0 {
		sid = strings.TrimSpace(sessionID[0])
	}

	payload := jwtCustomClaims{
		TokenType: jwtTokenTypeRefresh,
		SessionID: sid,
		UserID:    userID,
		UserName:  userName,
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    m.issuer,
			Subject:   strconv.FormatInt(userID, 10),
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(expiresAt),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, payload)
	signed, err := token.SignedString(m.secret)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("sign refresh jwt: %w", err)
	}
	return signed, expiresAt, nil
}

func (m *JWTManager) GeneratePair(claims domain.AuthClaims) (*TokenPair, error) {
	accessToken, expiresAt, err := m.Generate(claims)
	if err != nil {
		return nil, err
	}
	refreshToken, refreshExpiresAt, err := m.GenerateRefresh(claims.UserID, claims.UserName, claims.SessionID)
	if err != nil {
		return nil, err
	}
	return &TokenPair{
		AccessToken:      accessToken,
		ExpiresAt:        expiresAt,
		RefreshToken:     refreshToken,
		RefreshExpiresAt: refreshExpiresAt,
	}, nil
}

// Parse validates an access token and returns its AuthClaims.
func (m *JWTManager) Parse(tokenString string) (*domain.AuthClaims, error) {
	custom, err := m.parseRaw(tokenString)
	if err != nil {
		return nil, err
	}
	if custom.TokenType != "" && custom.TokenType != jwtTokenTypeAccess {
		return nil, errors.New("token is not an access token")
	}

	perms := custom.Permissions
	if perms == nil {
		perms = map[string]bool{}
	}

	return &domain.AuthClaims{
		SessionID:      strings.TrimSpace(custom.SessionID),
		UserID:         custom.UserID,
		UserName:       custom.UserName,
		RoleID:         custom.RoleID,
		RoleName:       custom.RoleName,
		TenantID:       custom.TenantID,
		BranchID:       custom.BranchID,
		OutletID:       custom.OutletID,
		PameranID:      custom.PameranID,
		UserScopeLevel:  custom.UserScopeLevel,
		SupplierCode:    strings.TrimSpace(custom.SupplierCode),
		SupplierSubRole: strings.TrimSpace(custom.SupplierSubRole),
		IsSuperAdmin:    custom.IsSuperAdmin,
		Permissions:    perms,
		MenuPerms:      custom.MenuPerms,
		MenuAccess:     custom.MenuAccess,
	}, nil
}

// ParseRefreshWithSession validates a refresh token and returns userID and sessionID.
func (m *JWTManager) ParseRefreshWithSession(tokenString string) (int64, string, error) {
	custom, err := m.parseRaw(tokenString)
	if err != nil {
		return 0, "", err
	}
	if custom.TokenType != jwtTokenTypeRefresh {
		return 0, "", errors.New("token is not a refresh token")
	}
	if custom.UserID <= 0 {
		return 0, "", errors.New("invalid user_id in refresh token")
	}
	return custom.UserID, strings.TrimSpace(custom.SessionID), nil
}

// ParseRefresh validates a refresh token and returns the user ID.
func (m *JWTManager) ParseRefresh(tokenString string) (int64, error) {
	uid, _, err := m.ParseRefreshWithSession(tokenString)
	return uid, err
}

func (m *JWTManager) parseRaw(tokenString string) (*jwtCustomClaims, error) {
	parsed, err := jwt.ParseWithClaims(tokenString, &jwtCustomClaims{}, func(token *jwt.Token) (any, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
		}
		return m.secret, nil
	})
	if err != nil {
		return nil, fmt.Errorf("parse jwt: %w", err)
	}

	custom, ok := parsed.Claims.(*jwtCustomClaims)
	if !ok || !parsed.Valid {
		return nil, errors.New("invalid jwt claims")
	}
	return custom, nil
}
