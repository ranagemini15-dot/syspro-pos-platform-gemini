package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type stubMediaStorageRepo struct {
	profiles []domain.MediaStorageProfile
}

func (s *stubMediaStorageRepo) ListProfiles(_ context.Context) ([]domain.MediaStorageProfile, error) {
	return s.profiles, nil
}
func (s *stubMediaStorageRepo) GetProfile(_ context.Context, _ int64) (*domain.MediaStorageProfile, error) {
	return nil, domain.ErrNotFound
}
func (s *stubMediaStorageRepo) GetProfileByIDAnyTenant(_ context.Context, _ int64) (*domain.MediaStorageProfile, error) {
	return nil, domain.ErrNotFound
}
func (s *stubMediaStorageRepo) GetActiveProfile(_ context.Context) (*domain.MediaStorageProfile, error) {
	return nil, domain.ErrNotFound
}
func (s *stubMediaStorageRepo) EnsureDefaultLocalProfile(_ context.Context, _ string) (*domain.MediaStorageProfile, error) {
	return nil, domain.ErrNotFound
}
func (s *stubMediaStorageRepo) UpsertProfile(_ context.Context, _ domain.MediaStorageProfileUpsertInput, _, _ *string, _ string) (*domain.MediaStorageProfile, error) {
	return nil, domain.ErrNotFound
}
func (s *stubMediaStorageRepo) ActivateProfile(_ context.Context, _ int64, _ string) (*domain.MediaStorageProfile, error) {
	return nil, domain.ErrNotFound
}
func (s *stubMediaStorageRepo) DeleteProfile(_ context.Context, _ int64) error { return nil }
func (s *stubMediaStorageRepo) UpdateTestStatus(_ context.Context, _ int64, _, _ string) error {
	return nil
}
func (s *stubMediaStorageRepo) CreateAttachment(_ context.Context, a *domain.ERPDocumentAttachment) (*domain.ERPDocumentAttachment, error) {
	return a, nil
}
func (s *stubMediaStorageRepo) GetAttachmentByUUID(_ context.Context, _ string) (*domain.ERPDocumentAttachment, error) {
	return nil, domain.ErrNotFound
}
func (s *stubMediaStorageRepo) GetAttachmentByObjectKey(_ context.Context, _ string) (*domain.ERPDocumentAttachment, error) {
	return nil, domain.ErrNotFound
}
func (s *stubMediaStorageRepo) ListAttachments(_ context.Context, _ domain.ERPDocumentAttachmentFilter) ([]domain.ERPDocumentAttachment, error) {
	return []domain.ERPDocumentAttachment{}, nil
}
func (s *stubMediaStorageRepo) ListMigrationCandidates(_ context.Context, _ int64, _ string, _ int) ([]domain.ERPDocumentAttachment, error) {
	return nil, nil
}
func (s *stubMediaStorageRepo) UpdateAttachmentStorage(_ context.Context, _, _ int64, _, _, _, _, _ string) error {
	return nil
}
func (s *stubMediaStorageRepo) SoftDeleteAttachment(_ context.Context, _ string) error { return nil }

func TestRouter_MediaStorageRBAC(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	mediaSvc := service.NewMediaStorageService(&stubMediaStorageRepo{
		profiles: []domain.MediaStorageProfile{
			{ProfileID: 1, ProfileCode: "LOCAL-DEFAULT", ProfileName: "Local Disk", ProviderType: "LOCAL", IsActive: true},
		},
	}, "unit-test-secret-32-chars-minimum", t.TempDir(), nil)

	router := NewRouter(RouterDeps{
		AppEnv:              "test",
		CORSAllowedOrigins:  []string{"*"},
		JWTManager:          jwtMgr,
		HealthHandler:       NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:         NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		MediaStorageHandler: NewMediaStorageHandler(mediaSvc, jwtMgr),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin

	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	// Cashier MUST be rejected (403)
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/v1/backoffice/media-storage/profiles", nil)
	req.Header.Set("Authorization", "Bearer "+cashierToken)
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected cashier 403 on media-storage profiles, got %d: %s", rec.Code, rec.Body.String())
	}

	// Admin MUST succeed (200)
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/api/v1/backoffice/media-storage/profiles", nil)
	req.Header.Set("Authorization", "Bearer "+adminToken)
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected admin 200 on media-storage profiles, got %d: %s", rec.Code, rec.Body.String())
	}
}
