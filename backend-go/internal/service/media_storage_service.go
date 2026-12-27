package service

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"path"
	"regexp"
	"strings"
	"sync"
	"time"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/gateway"
	"syspro-pos/backend/internal/storage"
)

// MediaStorageRepository abstracts persistence for storage profiles and ERP document attachments.
type MediaStorageRepository interface {
	ListProfiles(ctx context.Context) ([]domain.MediaStorageProfile, error)
	GetProfile(ctx context.Context, profileID int64) (*domain.MediaStorageProfile, error)
	GetProfileByIDAnyTenant(ctx context.Context, profileID int64) (*domain.MediaStorageProfile, error)
	GetActiveProfile(ctx context.Context) (*domain.MediaStorageProfile, error)
	EnsureDefaultLocalProfile(ctx context.Context, actor string) (*domain.MediaStorageProfile, error)
	UpsertProfile(ctx context.Context, in domain.MediaStorageProfileUpsertInput, secretEnc, saEnc *string, actor string) (*domain.MediaStorageProfile, error)
	ActivateProfile(ctx context.Context, profileID int64, actor string) (*domain.MediaStorageProfile, error)
	DeleteProfile(ctx context.Context, profileID int64) error
	UpdateTestStatus(ctx context.Context, profileID int64, status, message string) error
	CreateAttachment(ctx context.Context, a *domain.ERPDocumentAttachment) (*domain.ERPDocumentAttachment, error)
	GetAttachmentByUUID(ctx context.Context, uuid string) (*domain.ERPDocumentAttachment, error)
	GetAttachmentByObjectKey(ctx context.Context, objectKey string) (*domain.ERPDocumentAttachment, error)
	ListAttachments(ctx context.Context, f domain.ERPDocumentAttachmentFilter) ([]domain.ERPDocumentAttachment, error)
	ListMigrationCandidates(ctx context.Context, sourceProfileID int64, moduleCode string, limit int) ([]domain.ERPDocumentAttachment, error)
	UpdateAttachmentStorage(ctx context.Context, attachmentID, targetProfileID int64, providerType, bucketName, objectKey, externalFileID, sha256Hex string) error
	SoftDeleteAttachment(ctx context.Context, uuid string) error
}

// UploadAttachmentParams carries metadata when saving an ERP hardcopy/media file.
type UploadAttachmentParams struct {
	EntityID         *int64
	BranchID         *int64
	OutletID         *int64
	ModuleCode       string
	SourceDocID      string
	SourceDocNo      string
	DocCategory      string
	OriginalFilename string
	MIMEType         string
	Visibility       string
	Notes            string
	UploadedBy       string
}

// OpenMediaResult represents either a redirect target (public/presigned URL) or a live stream.
type OpenMediaResult struct {
	Attachment  *domain.ERPDocumentAttachment
	RedirectURL string
	Stream      io.ReadCloser
	ContentType string
	SizeBytes   int64
}

type cachedMediaProvider struct {
	updatedAt time.Time
	provider  storage.ObjectProvider
	profile   domain.MediaStorageProfile
}

// MediaStorageService coordinates dynamic multi-provider object storage, encryption,
// health checks, attachment registry, and zero-downtime migration between servers.
type MediaStorageService struct {
	repo            MediaStorageRepository
	masterSecret    string
	defaultLocalDir string
	logger          *slog.Logger

	cacheMu sync.RWMutex
	cache   map[int64]cachedMediaProvider
}

func NewMediaStorageService(
	repo MediaStorageRepository,
	masterSecret string,
	defaultLocalDir string,
	logger *slog.Logger,
) *MediaStorageService {
	if logger == nil {
		logger = slog.Default()
	}
	return &MediaStorageService{
		repo:            repo,
		masterSecret:    masterSecret,
		defaultLocalDir: defaultLocalDir,
		logger:          logger,
		cache:           map[int64]cachedMediaProvider{},
	}
}

func (s *MediaStorageService) invalidateProfile(profileID int64) {
	s.cacheMu.Lock()
	defer s.cacheMu.Unlock()
	if profileID > 0 {
		delete(s.cache, profileID)
	} else {
		s.cache = map[int64]cachedMediaProvider{}
	}
}

func (s *MediaStorageService) decryptConfig(p *domain.MediaStorageProfile) (storage.DecryptedConfig, error) {
	secretKey, err := gateway.DecryptSecret(p.SecretAccessKeyEnc, s.masterSecret)
	if err != nil {
		return storage.DecryptedConfig{}, fmt.Errorf("gagal mendekripsi Secret Access Key: %w", err)
	}
	saJSON, err := gateway.DecryptSecret(p.ServiceAccountJSONEnc, s.masterSecret)
	if err != nil {
		return storage.DecryptedConfig{}, fmt.Errorf("gagal mendekripsi Service Account JSON: %w", err)
	}
	return storage.DecryptedConfig{
		ProviderType:       p.ProviderType,
		EndpointURL:        p.EndpointURL,
		Region:             p.Region,
		BucketName:         p.BucketName,
		BasePrefix:         p.BasePrefix,
		AccessKeyID:        p.AccessKeyID,
		SecretAccessKey:    secretKey,
		ServiceAccountJSON: saJSON,
		GDriveFolderID:     p.GDriveFolderID,
		ForcePathStyle:     p.ForcePathStyle,
		UseSSL:             p.UseSSL,
		SkipTLSVerify:      p.SkipTLSVerify,
		LocalRootDir:       p.LocalRootDir,
		PublicBaseURL:      p.PublicBaseURL,
		PresignExpirySec:   p.PresignExpirySec,
	}, nil
}

func (s *MediaStorageService) getProviderForProfile(p *domain.MediaStorageProfile) (storage.ObjectProvider, error) {
	s.cacheMu.RLock()
	if cached, ok := s.cache[p.ProfileID]; ok && cached.updatedAt.Equal(p.UpdatedAt) {
		s.cacheMu.RUnlock()
		return cached.provider, nil
	}
	s.cacheMu.RUnlock()

	cfg, err := s.decryptConfig(p)
	if err != nil {
		return nil, err
	}
	prov, err := storage.BuildProvider(cfg, s.defaultLocalDir)
	if err != nil {
		return nil, err
	}
	s.cacheMu.Lock()
	s.cache[p.ProfileID] = cachedMediaProvider{
		updatedAt: p.UpdatedAt,
		provider:  prov,
		profile:   *p,
	}
	s.cacheMu.Unlock()
	return prov, nil
}

func (s *MediaStorageService) ListProfiles(ctx context.Context) ([]domain.MediaStorageProfile, error) {
	return s.repo.ListProfiles(ctx)
}

func normalizeProfileInput(in *domain.MediaStorageProfileUpsertInput) error {
	in.ProfileCode = strings.ToUpper(strings.TrimSpace(in.ProfileCode))
	in.ProfileName = strings.TrimSpace(in.ProfileName)
	prov, ok := domain.NormalizeMediaProvider(strings.ToUpper(strings.TrimSpace(in.ProviderType)))
	if !ok {
		return fmt.Errorf("%w: provider_type tidak valid (gunakan LOCAL, MINIO, RUSTFS, S3, R2, GCS, atau GDRIVE)", domain.ErrInvalidInput)
	}
	in.ProviderType = prov
	if in.ProfileCode == "" {
		return fmt.Errorf("%w: profile_code wajib diisi", domain.ErrInvalidInput)
	}
	if in.ProfileName == "" {
		in.ProfileName = in.ProfileCode
	}
	in.EndpointURL = strings.TrimRight(strings.TrimSpace(in.EndpointURL), "/")
	in.Region = strings.TrimSpace(in.Region)
	if in.Region == "" {
		in.Region = "us-east-1"
	}
	in.BucketName = strings.TrimSpace(in.BucketName)
	in.BasePrefix = strings.Trim(strings.TrimSpace(strings.ReplaceAll(in.BasePrefix, "\\", "/")), "/")
	in.AccessKeyID = strings.TrimSpace(in.AccessKeyID)
	in.SecretAccessKey = strings.TrimSpace(in.SecretAccessKey)
	in.ServiceAccountJSON = strings.TrimSpace(in.ServiceAccountJSON)
	in.GDriveFolderID = strings.TrimSpace(in.GDriveFolderID)
	in.PublicBaseURL = strings.TrimRight(strings.TrimSpace(in.PublicBaseURL), "/")
	in.LocalRootDir = strings.TrimSpace(in.LocalRootDir)
	in.AccessMode = domain.NormalizeMediaAccessMode(strings.ToUpper(strings.TrimSpace(in.AccessMode)))
	if in.PresignExpirySec < 30 {
		in.PresignExpirySec = 300
	}
	if in.PresignExpirySec > 86400 {
		in.PresignExpirySec = 86400
	}
	if in.MaxFileSizeMB < 1 {
		in.MaxFileSizeMB = 25
	}
	if in.MaxFileSizeMB > 500 {
		in.MaxFileSizeMB = 500
	}
	if strings.TrimSpace(in.AllowedMIMETypes) == "" {
		in.AllowedMIMETypes = domain.DefaultAllowedMediaMIMEs
	}
	return nil
}

func (s *MediaStorageService) SaveProfile(ctx context.Context, in domain.MediaStorageProfileUpsertInput, actor string) (*domain.MediaStorageProfile, error) {
	if err := normalizeProfileInput(&in); err != nil {
		return nil, err
	}

	var secretEnc *string
	if in.SecretAccessKey != "" {
		enc, err := gateway.EncryptSecret(in.SecretAccessKey, s.masterSecret)
		if err != nil {
			return nil, fmt.Errorf("gagal mengenkripsi Secret Access Key: %w", err)
		}
		secretEnc = &enc
	}
	var saEnc *string
	if in.ServiceAccountJSON != "" {
		enc, err := gateway.EncryptSecret(in.ServiceAccountJSON, s.masterSecret)
		if err != nil {
			return nil, fmt.Errorf("gagal mengenkripsi Service Account JSON: %w", err)
		}
		saEnc = &enc
	}

	saved, err := s.repo.UpsertProfile(ctx, in, secretEnc, saEnc, actor)
	if err != nil {
		return nil, err
	}
	s.invalidateProfile(saved.ProfileID)
	return saved, nil
}

func (s *MediaStorageService) ActivateProfile(ctx context.Context, profileID int64, actor string) (*domain.MediaStorageProfile, error) {
	saved, err := s.repo.ActivateProfile(ctx, profileID, actor)
	if err != nil {
		return nil, err
	}
	s.invalidateProfile(0)
	return saved, nil
}

func (s *MediaStorageService) DeleteProfile(ctx context.Context, profileID int64) error {
	if err := s.repo.DeleteProfile(ctx, profileID); err != nil {
		return err
	}
	s.invalidateProfile(profileID)
	return nil
}

func (s *MediaStorageService) TestSavedProfile(ctx context.Context, profileID int64) (*domain.MediaStorageTestResult, error) {
	p, err := s.repo.GetProfile(ctx, profileID)
	if err != nil {
		return nil, err
	}
	cfg, err := s.decryptConfig(p)
	if err != nil {
		msg := err.Error()
		_ = s.repo.UpdateTestStatus(ctx, profileID, domain.MediaTestFailed, msg)
		return &domain.MediaStorageTestResult{
			Success:      false,
			ProviderType: p.ProviderType,
			Message:      msg,
			CheckedAt:    time.Now(),
		}, nil
	}
	res := s.runHealthCheck(ctx, cfg)
	status := domain.MediaTestFailed
	if res.Success {
		status = domain.MediaTestOK
	}
	_ = s.repo.UpdateTestStatus(ctx, profileID, status, res.Message)
	s.invalidateProfile(profileID)
	return res, nil
}

func (s *MediaStorageService) TestDraftProfile(ctx context.Context, in domain.MediaStorageProfileUpsertInput) (*domain.MediaStorageTestResult, error) {
	if strings.TrimSpace(in.ProfileCode) == "" {
		in.ProfileCode = "DRAFT-TEST"
	}
	if err := normalizeProfileInput(&in); err != nil {
		return nil, err
	}

	secret := in.SecretAccessKey
	saJSON := in.ServiceAccountJSON
	if in.ProfileID > 0 && (secret == "" || saJSON == "") {
		if saved, err := s.repo.GetProfile(ctx, in.ProfileID); err == nil {
			if secret == "" && !in.ClearSecretAccessKey && saved.SecretAccessKeyEnc != "" {
				if dec, derr := gateway.DecryptSecret(saved.SecretAccessKeyEnc, s.masterSecret); derr == nil {
					secret = dec
				}
			}
			if saJSON == "" && !in.ClearServiceAccountJSON && saved.ServiceAccountJSONEnc != "" {
				if dec, derr := gateway.DecryptSecret(saved.ServiceAccountJSONEnc, s.masterSecret); derr == nil {
					saJSON = dec
				}
			}
		}
	}

	cfg := storage.DecryptedConfig{
		ProviderType:       in.ProviderType,
		EndpointURL:        in.EndpointURL,
		Region:             in.Region,
		BucketName:         in.BucketName,
		BasePrefix:         in.BasePrefix,
		AccessKeyID:        in.AccessKeyID,
		SecretAccessKey:    secret,
		ServiceAccountJSON: saJSON,
		GDriveFolderID:     in.GDriveFolderID,
		ForcePathStyle:     in.ForcePathStyle,
		UseSSL:             in.UseSSL,
		SkipTLSVerify:      in.SkipTLSVerify,
		LocalRootDir:       in.LocalRootDir,
		PublicBaseURL:      in.PublicBaseURL,
		PresignExpirySec:   in.PresignExpirySec,
	}
	return s.runHealthCheck(ctx, cfg), nil
}

func (s *MediaStorageService) runHealthCheck(ctx context.Context, cfg storage.DecryptedConfig) *domain.MediaStorageTestResult {
	start := time.Now()
	checkCtx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()

	prov, err := storage.BuildProvider(cfg, s.defaultLocalDir)
	if err != nil {
		return &domain.MediaStorageTestResult{
			Success:      false,
			ProviderType: cfg.ProviderType,
			LatencyMs:    time.Since(start).Milliseconds(),
			Message:      err.Error(),
			CheckedAt:    time.Now(),
		}
	}
	if err := prov.HealthCheck(checkCtx); err != nil {
		return &domain.MediaStorageTestResult{
			Success:      false,
			ProviderType: cfg.ProviderType,
			LatencyMs:    time.Since(start).Milliseconds(),
			Message:      err.Error(),
			CheckedAt:    time.Now(),
		}
	}
	latency := time.Since(start).Milliseconds()
	return &domain.MediaStorageTestResult{
		Success:      true,
		ProviderType: cfg.ProviderType,
		LatencyMs:    latency,
		Message:      fmt.Sprintf("Koneksi %s berhasil (PUT -> GET -> verifikasi -> DELETE selesai dalam %d ms).", cfg.ProviderType, latency),
		CheckedAt:    time.Now(),
	}
}

var unsafeFilenameRe = regexp.MustCompile(`[^a-zA-Z0-9._-]+`)

func sanitizeFilename(name string) string {
	base := path.Base(strings.ReplaceAll(strings.TrimSpace(name), "\\", "/"))
	base = unsafeFilenameRe.ReplaceAllString(base, "_")
	base = strings.Trim(base, "._")
	if base == "" {
		base = "document.bin"
	}
	if len(base) > 120 {
		ext := path.Ext(base)
		base = base[:120-len(ext)] + ext
	}
	return base
}

func generateMediaUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	h := hex.EncodeToString(b[:])
	return fmt.Sprintf("%s-%s-%s-%s-%s", h[0:8], h[8:12], h[12:16], h[16:20], h[20:32])
}

func isMIMEAllowed(allowedCSV, mimeType string) bool {
	trimmed := strings.TrimSpace(allowedCSV)
	if trimmed == "" || trimmed == "*" {
		return true
	}
	baseMime := strings.ToLower(strings.TrimSpace(strings.Split(mimeType, ";")[0]))
	for _, token := range strings.Split(trimmed, ",") {
		t := strings.ToLower(strings.TrimSpace(token))
		if t == "" {
			continue
		}
		if t == "*" || t == baseMime {
			return true
		}
		if strings.HasSuffix(t, "/*") && strings.HasPrefix(baseMime, strings.TrimSuffix(t, "*")) {
			return true
		}
	}
	return false
}

func (s *MediaStorageService) UploadAttachment(ctx context.Context, params UploadAttachmentParams, data []byte) (*domain.ERPDocumentAttachment, error) {
	if len(data) == 0 {
		return nil, fmt.Errorf("%w: file kosong", domain.ErrInvalidInput)
	}
	profile, err := s.repo.EnsureDefaultLocalProfile(ctx, params.UploadedBy)
	if err != nil {
		return nil, err
	}
	maxBytes := int64(profile.MaxFileSizeMB) * 1024 * 1024
	if maxBytes > 0 && int64(len(data)) > maxBytes {
		return nil, fmt.Errorf("%w: ukuran file melebihi batas profil aktif (%d MB)", domain.ErrInvalidInput, profile.MaxFileSizeMB)
	}
	mimeType := strings.TrimSpace(params.MIMEType)
	if mimeType == "" {
		mimeType = "application/octet-stream"
	}
	if !isMIMEAllowed(profile.AllowedMIMETypes, mimeType) {
		return nil, fmt.Errorf("%w: tipe file %s tidak diizinkan oleh profil penyimpanan aktif", domain.ErrInvalidInput, mimeType)
	}

	moduleCode := strings.ToUpper(strings.TrimSpace(params.ModuleCode))
	if moduleCode == "" {
		moduleCode = "GENERAL"
	}
	docCategory := strings.ToUpper(strings.TrimSpace(params.DocCategory))
	if docCategory == "" {
		docCategory = "HARDCOPY_SCAN"
	}
	visibility := strings.ToUpper(strings.TrimSpace(params.Visibility))
	if visibility != domain.MediaVisibilityPublic {
		visibility = domain.MediaVisibilityPrivate
	}

	uuid := generateMediaUUID()
	now := time.Now()
	cleanName := sanitizeFilename(params.OriginalFilename)
	relKey := fmt.Sprintf("%s/%04d/%02d/%s_%s", strings.ToLower(moduleCode), now.Year(), now.Month(), uuid, cleanName)
	objectKey, err := storage.JoinKey(profile.BasePrefix, relKey)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", domain.ErrInvalidInput, err)
	}

	prov, err := s.getProviderForProfile(profile)
	if err != nil {
		return nil, err
	}
	putRes, err := prov.Put(ctx, objectKey, mimeType, data)
	if err != nil {
		return nil, fmt.Errorf("gagal mengunggah dokumen ke %s (%s): %w", profile.ProviderType, profile.ProfileCode, err)
	}

	att := &domain.ERPDocumentAttachment{
		AttachmentUUID:   uuid,
		EntityID:         params.EntityID,
		BranchID:         params.BranchID,
		OutletID:         params.OutletID,
		ModuleCode:       moduleCode,
		SourceDocID:      strings.TrimSpace(params.SourceDocID),
		SourceDocNo:      strings.TrimSpace(params.SourceDocNo),
		DocCategory:      docCategory,
		StorageProfileID: profile.ProfileID,
		ProviderType:     profile.ProviderType,
		BucketName:       profile.BucketName,
		ObjectKey:        putRes.ObjectKey,
		ExternalFileID:   putRes.ExternalFileID,
		OriginalFilename: params.OriginalFilename,
		MIMEType:         mimeType,
		FileSizeBytes:    putRes.SizeBytes,
		SHA256Checksum:   putRes.SHA256,
		Visibility:       visibility,
		Notes:            strings.TrimSpace(params.Notes),
		UploadedBy:       strings.TrimSpace(params.UploadedBy),
	}
	saved, err := s.repo.CreateAttachment(ctx, att)
	if err != nil {
		_ = prov.Delete(ctx, putRes.ObjectKey, putRes.ExternalFileID)
		return nil, err
	}
	return saved, nil
}

func (s *MediaStorageService) OpenAttachment(ctx context.Context, uuid string) (*OpenMediaResult, error) {
	att, err := s.repo.GetAttachmentByUUID(ctx, uuid)
	if err != nil {
		return nil, err
	}
	profile, err := s.repo.GetProfileByIDAnyTenant(ctx, att.StorageProfileID)
	if err != nil {
		return nil, err
	}
	prov, err := s.getProviderForProfile(profile)
	if err != nil {
		return nil, err
	}

	switch profile.AccessMode {
	case domain.MediaAccessPublicURL:
		if pubURL := prov.PublicURL(att.ObjectKey); pubURL != "" {
			return &OpenMediaResult{Attachment: att, RedirectURL: pubURL}, nil
		}
	case domain.MediaAccessPresigned:
		expiry := time.Duration(profile.PresignExpirySec) * time.Second
		if expiry < 30*time.Second {
			expiry = 5 * time.Minute
		}
		if presigned, perr := prov.PresignGet(ctx, att.ObjectKey, expiry); perr == nil && presigned != "" {
			return &OpenMediaResult{Attachment: att, RedirectURL: presigned}, nil
		}
	}

	getRes, err := prov.Get(ctx, att.ObjectKey, att.ExternalFileID)
	if err != nil {
		return nil, err
	}
	ct := att.MIMEType
	if ct == "" {
		ct = getRes.ContentType
	}
	size := att.FileSizeBytes
	if size <= 0 {
		size = getRes.SizeBytes
	}
	return &OpenMediaResult{
		Attachment:  att,
		Stream:      getRes.Body,
		ContentType: ct,
		SizeBytes:   size,
	}, nil
}

func (s *MediaStorageService) OpenByLegacyUploadPath(ctx context.Context, relPath string) (*OpenMediaResult, error) {
	cleanRel := strings.TrimPrefix(strings.ReplaceAll(strings.TrimSpace(relPath), "\\", "/"), "/")
	if cleanRel == "" {
		return nil, domain.ErrNotFound
	}
	if att, err := s.repo.GetAttachmentByObjectKey(ctx, cleanRel); err == nil {
		return s.OpenAttachment(ctx, att.AttachmentUUID)
	}
	profile, err := s.repo.GetActiveProfile(ctx)
	if err != nil {
		return nil, err
	}
	if profile.ProviderType == domain.MediaProviderLocal {
		return nil, domain.ErrNotFound
	}
	prov, err := s.getProviderForProfile(profile)
	if err != nil {
		return nil, err
	}
	key, err := storage.JoinKey(profile.BasePrefix, cleanRel)
	if err != nil {
		return nil, domain.ErrNotFound
	}
	getRes, err := prov.Get(ctx, key, "")
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	return &OpenMediaResult{
		Stream:      getRes.Body,
		ContentType: getRes.ContentType,
		SizeBytes:   getRes.SizeBytes,
	}, nil
}

func (s *MediaStorageService) ListAttachments(ctx context.Context, filter domain.ERPDocumentAttachmentFilter) ([]domain.ERPDocumentAttachment, error) {
	return s.repo.ListAttachments(ctx, filter)
}

func (s *MediaStorageService) DeleteAttachment(ctx context.Context, uuid string, deleteObject bool) error {
	att, err := s.repo.GetAttachmentByUUID(ctx, uuid)
	if err != nil {
		return err
	}
	if err := s.repo.SoftDeleteAttachment(ctx, uuid); err != nil {
		return err
	}
	if deleteObject {
		if profile, perr := s.repo.GetProfileByIDAnyTenant(ctx, att.StorageProfileID); perr == nil {
			if prov, gerr := s.getProviderForProfile(profile); gerr == nil {
				if derr := prov.Delete(ctx, att.ObjectKey, att.ExternalFileID); derr != nil {
					s.logger.Warn("failed deleting object from storage backend", "uuid", uuid, "error", derr)
				}
			}
		}
	}
	return nil
}

func (s *MediaStorageService) MigrateAttachments(ctx context.Context, in domain.MediaMigrationInput, actor string) (*domain.MediaMigrationResult, error) {
	if in.SourceProfileID <= 0 || in.TargetProfileID <= 0 {
		return nil, fmt.Errorf("%w: source_profile_id dan target_profile_id wajib dipilih", domain.ErrInvalidInput)
	}
	if in.SourceProfileID == in.TargetProfileID {
		return nil, fmt.Errorf("%w: profil sumber dan tujuan tidak boleh sama", domain.ErrInvalidInput)
	}
	srcProfile, err := s.repo.GetProfile(ctx, in.SourceProfileID)
	if err != nil {
		return nil, err
	}
	dstProfile, err := s.repo.GetProfile(ctx, in.TargetProfileID)
	if err != nil {
		return nil, err
	}
	candidates, err := s.repo.ListMigrationCandidates(ctx, srcProfile.ProfileID, in.ModuleCode, in.Limit)
	if err != nil {
		return nil, err
	}

	res := &domain.MediaMigrationResult{
		DryRun:          in.DryRun,
		TotalCandidates: len(candidates),
	}
	for _, c := range candidates {
		res.TotalBytes += c.FileSizeBytes
	}
	if in.DryRun || len(candidates) == 0 {
		return res, nil
	}

	srcProv, err := s.getProviderForProfile(srcProfile)
	if err != nil {
		return nil, err
	}
	dstProv, err := s.getProviderForProfile(dstProfile)
	if err != nil {
		return nil, err
	}

	for _, att := range candidates {
		getRes, err := srcProv.Get(ctx, att.ObjectKey, att.ExternalFileID)
		if err != nil {
			res.FailedCount++
			res.Errors = append(res.Errors, fmt.Sprintf("%s: gagal baca sumber (%v)", att.OriginalFilename, err))
			continue
		}
		data, readErr := io.ReadAll(getRes.Body)
		_ = getRes.Body.Close()
		if readErr != nil {
			res.FailedCount++
			res.Errors = append(res.Errors, fmt.Sprintf("%s: gagal stream sumber (%v)", att.OriginalFilename, readErr))
			continue
		}

		// Preserve logical path while swapping base prefix cleanly when moving between buckets/providers.
		relKey := att.ObjectKey
		if srcPrefix := strings.Trim(strings.TrimSpace(srcProfile.BasePrefix), "/"); srcPrefix != "" {
			relKey = strings.TrimPrefix(relKey, srcPrefix+"/")
		}
		targetKey, kerr := storage.JoinKey(dstProfile.BasePrefix, relKey)
		if kerr != nil {
			targetKey = att.ObjectKey
		}

		putRes, err := dstProv.Put(ctx, targetKey, att.MIMEType, data)
		if err != nil {
			res.FailedCount++
			res.Errors = append(res.Errors, fmt.Sprintf("%s: gagal tulis tujuan (%v)", att.OriginalFilename, err))
			continue
		}
		if att.SHA256Checksum != "" && putRes.SHA256 != att.SHA256Checksum {
			_ = dstProv.Delete(ctx, putRes.ObjectKey, putRes.ExternalFileID)
			res.FailedCount++
			res.Errors = append(res.Errors, fmt.Sprintf("%s: mismatch checksum SHA-256", att.OriginalFilename))
			continue
		}

		if err := s.repo.UpdateAttachmentStorage(
			ctx, att.AttachmentID, dstProfile.ProfileID,
			dstProfile.ProviderType, dstProfile.BucketName,
			putRes.ObjectKey, putRes.ExternalFileID, putRes.SHA256,
		); err != nil {
			res.FailedCount++
			res.Errors = append(res.Errors, fmt.Sprintf("%s: gagal update database (%v)", att.OriginalFilename, err))
			continue
		}

		if in.DeleteSource {
			if derr := srcProv.Delete(ctx, att.ObjectKey, att.ExternalFileID); derr != nil {
				s.logger.Warn("migration source delete failed", "actor", actor, "uuid", att.AttachmentUUID, "error", derr)
			}
		}
		res.MigratedCount++
	}
	return res, nil
}
