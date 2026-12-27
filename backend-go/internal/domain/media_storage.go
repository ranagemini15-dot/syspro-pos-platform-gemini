package domain

import "time"

const (
	MediaProviderLocal  = "LOCAL"
	MediaProviderMinIO  = "MINIO"
	MediaProviderRustFS = "RUSTFS"
	MediaProviderS3     = "S3"
	MediaProviderR2     = "R2"
	MediaProviderGCS    = "GCS"
	MediaProviderGDrive = "GDRIVE"

	MediaAccessProxyStream = "PROXY_STREAM"
	MediaAccessPresigned   = "PRESIGNED_REDIRECT"
	MediaAccessPublicURL   = "PUBLIC_URL"

	MediaVisibilityPrivate = "PRIVATE"
	MediaVisibilityPublic  = "PUBLIC"

	MediaTestUntested = "UNTESTED"
	MediaTestOK       = "OK"
	MediaTestFailed   = "FAILED"

	DefaultAllowedMediaMIMEs = "application/pdf,image/jpeg,image/png,image/webp,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
)

// MediaStorageProfile holds a tenant-scoped storage server profile (public.t_media_storage_profile).
// Sensitive credentials are encrypted with AES-256-GCM and never serialized in JSON responses.
type MediaStorageProfile struct {
	ProfileID             int64      `json:"profile_id"`
	TenantID              int64      `json:"tenant_id"`
	ProfileCode           string     `json:"profile_code"`
	ProfileName           string     `json:"profile_name"`
	ProviderType          string     `json:"provider_type"`
	IsActive              bool       `json:"is_active"`
	EndpointURL           string     `json:"endpoint_url"`
	Region                string     `json:"region"`
	BucketName            string     `json:"bucket_name"`
	BasePrefix            string     `json:"base_prefix"`
	AccessKeyID           string     `json:"access_key_id"`
	SecretAccessKeyEnc    string     `json:"-"`
	HasSecretAccessKey    bool       `json:"has_secret_access_key"`
	ServiceAccountJSONEnc string     `json:"-"`
	HasServiceAccountJSON bool       `json:"has_service_account_json"`
	GDriveFolderID        string     `json:"gdrive_folder_id"`
	ForcePathStyle        bool       `json:"force_path_style"`
	UseSSL                bool       `json:"use_ssl"`
	SkipTLSVerify         bool       `json:"skip_tls_verify"`
	AccessMode            string     `json:"access_mode"`
	PublicBaseURL         string     `json:"public_base_url"`
	PresignExpirySec      int        `json:"presign_expiry_sec"`
	MaxFileSizeMB         int        `json:"max_file_size_mb"`
	AllowedMIMETypes      string     `json:"allowed_mime_types"`
	LocalRootDir          string     `json:"local_root_dir"`
	LastTestStatus        string     `json:"last_test_status"`
	LastTestMessage       string     `json:"last_test_message"`
	LastTestedAt          *time.Time `json:"last_tested_at,omitempty"`
	AttachmentCount       int64      `json:"attachment_count"`
	TotalBytes            int64      `json:"total_bytes"`
	CreatedBy             string     `json:"created_by,omitempty"`
	UpdatedBy             string     `json:"updated_by,omitempty"`
	CreatedAt             time.Time  `json:"created_at"`
	UpdatedAt             time.Time  `json:"updated_at"`
}

// MediaStorageProfileUpsertInput is the payload for creating/updating/testing a storage profile.
type MediaStorageProfileUpsertInput struct {
	ProfileID               int64  `json:"profile_id"`
	ProfileCode             string `json:"profile_code"`
	ProfileName             string `json:"profile_name"`
	ProviderType            string `json:"provider_type"`
	IsActive                bool   `json:"is_active"`
	EndpointURL             string `json:"endpoint_url"`
	Region                  string `json:"region"`
	BucketName              string `json:"bucket_name"`
	BasePrefix              string `json:"base_prefix"`
	AccessKeyID             string `json:"access_key_id"`
	SecretAccessKey         string `json:"secret_access_key"`
	ClearSecretAccessKey    bool   `json:"clear_secret_access_key"`
	ServiceAccountJSON      string `json:"service_account_json"`
	ClearServiceAccountJSON bool   `json:"clear_service_account_json"`
	GDriveFolderID          string `json:"gdrive_folder_id"`
	ForcePathStyle          bool   `json:"force_path_style"`
	UseSSL                  bool   `json:"use_ssl"`
	SkipTLSVerify           bool   `json:"skip_tls_verify"`
	AccessMode              string `json:"access_mode"`
	PublicBaseURL           string `json:"public_base_url"`
	PresignExpirySec        int    `json:"presign_expiry_sec"`
	MaxFileSizeMB           int    `json:"max_file_size_mb"`
	AllowedMIMETypes        string `json:"allowed_mime_types"`
	LocalRootDir            string `json:"local_root_dir"`
}

// MediaStorageTestResult describes a live PUT -> GET -> DELETE healthcheck result.
type MediaStorageTestResult struct {
	Success      bool      `json:"success"`
	ProviderType string    `json:"provider_type"`
	LatencyMs    int64     `json:"latency_ms"`
	Message      string    `json:"message"`
	CheckedAt    time.Time `json:"checked_at"`
}

// MediaMigrationInput defines a batch migration between two storage profiles.
type MediaMigrationInput struct {
	SourceProfileID int64  `json:"source_profile_id"`
	TargetProfileID int64  `json:"target_profile_id"`
	ModuleCode      string `json:"module_code"`
	Limit           int    `json:"limit"`
	DryRun          bool   `json:"dry_run"`
	DeleteSource    bool   `json:"delete_source"`
}

// MediaMigrationResult summarizes a storage server migration run.
type MediaMigrationResult struct {
	DryRun          bool     `json:"dry_run"`
	TotalCandidates int      `json:"total_candidates"`
	MigratedCount   int      `json:"migrated_count"`
	SkippedCount    int      `json:"skipped_count"`
	FailedCount     int      `json:"failed_count"`
	TotalBytes      int64    `json:"total_bytes"`
	Errors          []string `json:"errors,omitempty"`
}

// ERPDocumentAttachment represents a hardcopy/document stored in a dynamic storage profile.
type ERPDocumentAttachment struct {
	AttachmentID     int64     `json:"attachment_id"`
	AttachmentUUID   string    `json:"attachment_uuid"`
	TenantID         int64     `json:"tenant_id"`
	EntityID         *int64    `json:"entity_id,omitempty"`
	BranchID         *int64    `json:"branch_id,omitempty"`
	OutletID         *int64    `json:"outlet_id,omitempty"`
	ModuleCode       string    `json:"module_code"`
	SourceDocID      string    `json:"source_doc_id"`
	SourceDocNo      string    `json:"source_doc_no"`
	DocCategory      string    `json:"doc_category"`
	StorageProfileID int64     `json:"storage_profile_id"`
	ProfileCode      string    `json:"profile_code,omitempty"`
	ProfileName      string    `json:"profile_name,omitempty"`
	ProviderType     string    `json:"provider_type"`
	BucketName       string    `json:"bucket_name,omitempty"`
	ObjectKey        string    `json:"object_key"`
	ExternalFileID   string    `json:"external_file_id,omitempty"`
	OriginalFilename string    `json:"original_filename"`
	MIMEType         string    `json:"mime_type"`
	FileSizeBytes    int64     `json:"file_size_bytes"`
	SHA256Checksum   string    `json:"sha256_checksum,omitempty"`
	Visibility       string    `json:"visibility"`
	Notes            string    `json:"notes,omitempty"`
	AccessURL        string    `json:"access_url"`
	UploadedBy       string    `json:"uploaded_by,omitempty"`
	CreatedAt        time.Time `json:"created_at"`
	UpdatedAt        time.Time `json:"updated_at"`
}

// ERPDocumentAttachmentFilter filters the hardcopy document archive listing.
type ERPDocumentAttachmentFilter struct {
	ModuleCode  string
	SourceDocID string
	SourceDocNo string
	DocCategory string
	ProfileID   *int64
	Search      string
	Limit       int
}

// NormalizeMediaProvider validates and normalizes a storage provider code.
func NormalizeMediaProvider(raw string) (string, bool) {
	switch raw {
	case MediaProviderLocal, MediaProviderMinIO, MediaProviderRustFS,
		MediaProviderS3, MediaProviderR2, MediaProviderGCS, MediaProviderGDrive:
		return raw, true
	default:
		return "", false
	}
}

// NormalizeMediaAccessMode validates and defaults access mode.
func NormalizeMediaAccessMode(raw string) string {
	switch raw {
	case MediaAccessProxyStream, MediaAccessPresigned, MediaAccessPublicURL:
		return raw
	default:
		return MediaAccessProxyStream
	}
}
