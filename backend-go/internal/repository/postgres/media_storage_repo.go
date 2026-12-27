package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// MediaStorageRepository manages public.t_media_storage_profile and public.t_erp_document_attachment.
type MediaStorageRepository struct {
	pool *pgxpool.Pool
}

func NewMediaStorageRepository(pool *pgxpool.Pool) *MediaStorageRepository {
	return &MediaStorageRepository{pool: pool}
}

func resolveMediaTenantID(ctx context.Context) int64 {
	if id := domain.EffectiveTenantWriteID(ctx); id != nil && *id > 0 {
		return *id
	}
	return 1
}

const profileSelectCols = `
	p.profile_id, p.tenant_id, p.profile_code, p.profile_name, p.provider_type, p.is_active,
	COALESCE(p.endpoint_url, ''), COALESCE(p.region, 'us-east-1'), COALESCE(p.bucket_name, ''),
	COALESCE(p.base_prefix, 'syspro'), COALESCE(p.access_key_id, ''),
	COALESCE(p.secret_access_key_enc, ''), COALESCE(p.service_account_json_enc, ''),
	COALESCE(p.gdrive_folder_id, ''), p.force_path_style, p.use_ssl, p.skip_tls_verify,
	p.access_mode, COALESCE(p.public_base_url, ''), p.presign_expiry_sec, p.max_file_size_mb,
	COALESCE(p.allowed_mime_types, ''), COALESCE(p.local_root_dir, ''),
	COALESCE(p.last_test_status, 'UNTESTED'), COALESCE(p.last_test_message, ''), p.last_tested_at,
	COALESCE(p.created_by, ''), COALESCE(p.updated_by, ''), p.created_at, p.updated_at
`

func scanProfile(row pgx.Row, withAgg bool) (*domain.MediaStorageProfile, error) {
	p := &domain.MediaStorageProfile{}
	var err error
	if withAgg {
		err = row.Scan(
			&p.ProfileID, &p.TenantID, &p.ProfileCode, &p.ProfileName, &p.ProviderType, &p.IsActive,
			&p.EndpointURL, &p.Region, &p.BucketName,
			&p.BasePrefix, &p.AccessKeyID,
			&p.SecretAccessKeyEnc, &p.ServiceAccountJSONEnc,
			&p.GDriveFolderID, &p.ForcePathStyle, &p.UseSSL, &p.SkipTLSVerify,
			&p.AccessMode, &p.PublicBaseURL, &p.PresignExpirySec, &p.MaxFileSizeMB,
			&p.AllowedMIMETypes, &p.LocalRootDir,
			&p.LastTestStatus, &p.LastTestMessage, &p.LastTestedAt,
			&p.CreatedBy, &p.UpdatedBy, &p.CreatedAt, &p.UpdatedAt,
			&p.AttachmentCount, &p.TotalBytes,
		)
	} else {
		err = row.Scan(
			&p.ProfileID, &p.TenantID, &p.ProfileCode, &p.ProfileName, &p.ProviderType, &p.IsActive,
			&p.EndpointURL, &p.Region, &p.BucketName,
			&p.BasePrefix, &p.AccessKeyID,
			&p.SecretAccessKeyEnc, &p.ServiceAccountJSONEnc,
			&p.GDriveFolderID, &p.ForcePathStyle, &p.UseSSL, &p.SkipTLSVerify,
			&p.AccessMode, &p.PublicBaseURL, &p.PresignExpirySec, &p.MaxFileSizeMB,
			&p.AllowedMIMETypes, &p.LocalRootDir,
			&p.LastTestStatus, &p.LastTestMessage, &p.LastTestedAt,
			&p.CreatedBy, &p.UpdatedBy, &p.CreatedAt, &p.UpdatedAt,
		)
	}
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	p.HasSecretAccessKey = strings.TrimSpace(p.SecretAccessKeyEnc) != ""
	p.HasServiceAccountJSON = strings.TrimSpace(p.ServiceAccountJSONEnc) != ""
	return p, nil
}

func (r *MediaStorageRepository) ListProfiles(ctx context.Context) ([]domain.MediaStorageProfile, error) {
	tenantID := resolveMediaTenantID(ctx)
	rows, err := r.pool.Query(ctx, `
		SELECT `+profileSelectCols+`,
			COALESCE(agg.cnt, 0)::bigint,
			COALESCE(agg.total_bytes, 0)::bigint
		FROM public.t_media_storage_profile p
		LEFT JOIN (
			SELECT storage_profile_id, COUNT(*) AS cnt, COALESCE(SUM(file_size_bytes), 0) AS total_bytes
			FROM public.t_erp_document_attachment
			WHERE is_deleted = FALSE
			GROUP BY storage_profile_id
		) agg ON agg.storage_profile_id = p.profile_id
		WHERE p.tenant_id = $1
		ORDER BY p.is_active DESC, p.profile_id ASC
	`, tenantID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.MediaStorageProfile
	for rows.Next() {
		p, err := scanProfile(rows, true)
		if err != nil {
			return nil, err
		}
		out = append(out, *p)
	}
	if out == nil {
		out = []domain.MediaStorageProfile{}
	}
	return out, rows.Err()
}

func (r *MediaStorageRepository) GetProfile(ctx context.Context, profileID int64) (*domain.MediaStorageProfile, error) {
	tenantID := resolveMediaTenantID(ctx)
	row := r.pool.QueryRow(ctx, `
		SELECT `+profileSelectCols+`,
			COALESCE((SELECT COUNT(*) FROM public.t_erp_document_attachment a WHERE a.storage_profile_id = p.profile_id AND a.is_deleted = FALSE), 0)::bigint,
			COALESCE((SELECT COALESCE(SUM(file_size_bytes), 0) FROM public.t_erp_document_attachment a WHERE a.storage_profile_id = p.profile_id AND a.is_deleted = FALSE), 0)::bigint
		FROM public.t_media_storage_profile p
		WHERE p.profile_id = $1 AND p.tenant_id = $2
	`, profileID, tenantID)
	return scanProfile(row, true)
}

func (r *MediaStorageRepository) GetProfileByIDAnyTenant(ctx context.Context, profileID int64) (*domain.MediaStorageProfile, error) {
	row := r.pool.QueryRow(ctx, `
		SELECT `+profileSelectCols+`
		FROM public.t_media_storage_profile p
		WHERE p.profile_id = $1
	`, profileID)
	return scanProfile(row, false)
}

func (r *MediaStorageRepository) GetActiveProfile(ctx context.Context) (*domain.MediaStorageProfile, error) {
	tenantID := resolveMediaTenantID(ctx)
	row := r.pool.QueryRow(ctx, `
		SELECT `+profileSelectCols+`
		FROM public.t_media_storage_profile p
		WHERE p.tenant_id = $1 AND p.is_active = TRUE
		ORDER BY p.profile_id ASC
		LIMIT 1
	`, tenantID)
	return scanProfile(row, false)
}

func (r *MediaStorageRepository) EnsureDefaultLocalProfile(ctx context.Context, actor string) (*domain.MediaStorageProfile, error) {
	if p, err := r.GetActiveProfile(ctx); err == nil {
		return p, nil
	} else if !errors.Is(err, domain.ErrNotFound) {
		return nil, err
	}
	tenantID := resolveMediaTenantID(ctx)
	_, err := r.pool.Exec(ctx, `
		INSERT INTO public.t_media_storage_profile (
			tenant_id, profile_code, profile_name, provider_type, is_active,
			base_prefix, access_mode, created_by, updated_by
		) VALUES ($1, 'LOCAL-DEFAULT', 'Local Disk (Default)', 'LOCAL', TRUE, 'syspro', 'PROXY_STREAM', $2, $2)
		ON CONFLICT (tenant_id, profile_code) DO NOTHING
	`, tenantID, actor)
	if err != nil {
		return nil, err
	}
	return r.GetActiveProfile(ctx)
}

func (r *MediaStorageRepository) UpsertProfile(
	ctx context.Context,
	in domain.MediaStorageProfileUpsertInput,
	secretEnc *string,
	saEnc *string,
	actor string,
) (*domain.MediaStorageProfile, error) {
	tenantID := resolveMediaTenantID(ctx)
	var savedID int64

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.IsActive {
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_media_storage_profile
				SET is_active = FALSE, updated_at = NOW(), updated_by = $2
				WHERE tenant_id = $1 AND is_active = TRUE AND profile_id <> $3
			`, tenantID, actor, in.ProfileID); err != nil {
				return err
			}
		}

		if in.ProfileID > 0 {
			var curSecret, curSA string
			if err := tx.QueryRow(ctx, `
				SELECT COALESCE(secret_access_key_enc, ''), COALESCE(service_account_json_enc, '')
				FROM public.t_media_storage_profile
				WHERE profile_id = $1 AND tenant_id = $2
				FOR UPDATE
			`, in.ProfileID, tenantID).Scan(&curSecret, &curSA); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return domain.ErrNotFound
				}
				return err
			}

			finalSecret := curSecret
			if in.ClearSecretAccessKey {
				finalSecret = ""
			} else if secretEnc != nil {
				finalSecret = *secretEnc
			}

			finalSA := curSA
			if in.ClearServiceAccountJSON {
				finalSA = ""
			} else if saEnc != nil {
				finalSA = *saEnc
			}

			if _, err := tx.Exec(ctx, `
				UPDATE public.t_media_storage_profile
				SET profile_code = $1,
					profile_name = $2,
					provider_type = $3,
					is_active = $4,
					endpoint_url = NULLIF($5, ''),
					region = $6,
					bucket_name = NULLIF($7, ''),
					base_prefix = $8,
					access_key_id = NULLIF($9, ''),
					secret_access_key_enc = NULLIF($10, ''),
					service_account_json_enc = NULLIF($11, ''),
					gdrive_folder_id = NULLIF($12, ''),
					force_path_style = $13,
					use_ssl = $14,
					skip_tls_verify = $15,
					access_mode = $16,
					public_base_url = NULLIF($17, ''),
					presign_expiry_sec = $18,
					max_file_size_mb = $19,
					allowed_mime_types = $20,
					local_root_dir = NULLIF($21, ''),
					updated_by = $22,
					updated_at = NOW()
				WHERE profile_id = $23 AND tenant_id = $24
			`,
				in.ProfileCode, in.ProfileName, in.ProviderType, in.IsActive,
				in.EndpointURL, in.Region, in.BucketName, in.BasePrefix,
				in.AccessKeyID, finalSecret, finalSA, in.GDriveFolderID,
				in.ForcePathStyle, in.UseSSL, in.SkipTLSVerify,
				in.AccessMode, in.PublicBaseURL, in.PresignExpirySec,
				in.MaxFileSizeMB, in.AllowedMIMETypes, in.LocalRootDir,
				actor, in.ProfileID, tenantID,
			); err != nil {
				return err
			}
			savedID = in.ProfileID
			return nil
		}

		finalSecret := ""
		if secretEnc != nil {
			finalSecret = *secretEnc
		}
		finalSA := ""
		if saEnc != nil {
			finalSA = *saEnc
		}

		return tx.QueryRow(ctx, `
			INSERT INTO public.t_media_storage_profile (
				tenant_id, profile_code, profile_name, provider_type, is_active,
				endpoint_url, region, bucket_name, base_prefix,
				access_key_id, secret_access_key_enc, service_account_json_enc, gdrive_folder_id,
				force_path_style, use_ssl, skip_tls_verify,
				access_mode, public_base_url, presign_expiry_sec,
				max_file_size_mb, allowed_mime_types, local_root_dir,
				created_by, updated_by
			) VALUES (
				$1, $2, $3, $4, $5,
				NULLIF($6, ''), $7, NULLIF($8, ''), $9,
				NULLIF($10, ''), NULLIF($11, ''), NULLIF($12, ''), NULLIF($13, ''),
				$14, $15, $16,
				$17, NULLIF($18, ''), $19,
				$20, $21, NULLIF($22, ''),
				$23, $23
			)
			RETURNING profile_id
		`,
			tenantID, in.ProfileCode, in.ProfileName, in.ProviderType, in.IsActive,
			in.EndpointURL, in.Region, in.BucketName, in.BasePrefix,
			in.AccessKeyID, finalSecret, finalSA, in.GDriveFolderID,
			in.ForcePathStyle, in.UseSSL, in.SkipTLSVerify,
			in.AccessMode, in.PublicBaseURL, in.PresignExpirySec,
			in.MaxFileSizeMB, in.AllowedMIMETypes, in.LocalRootDir,
			actor,
		).Scan(&savedID)
	})
	if err != nil {
		return nil, err
	}
	return r.GetProfile(ctx, savedID)
}

func (r *MediaStorageRepository) ActivateProfile(ctx context.Context, profileID int64, actor string) (*domain.MediaStorageProfile, error) {
	tenantID := resolveMediaTenantID(ctx)
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var exists bool
		if err := tx.QueryRow(ctx, `
			SELECT TRUE FROM public.t_media_storage_profile
			WHERE profile_id = $1 AND tenant_id = $2
		`, profileID, tenantID).Scan(&exists); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if _, err := tx.Exec(ctx, `
			UPDATE public.t_media_storage_profile
			SET is_active = FALSE, updated_at = NOW(), updated_by = $2
			WHERE tenant_id = $1 AND is_active = TRUE
		`, tenantID, actor); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			UPDATE public.t_media_storage_profile
			SET is_active = TRUE, updated_at = NOW(), updated_by = $3
			WHERE profile_id = $1 AND tenant_id = $2
		`, profileID, tenantID, actor)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetProfile(ctx, profileID)
}

func (r *MediaStorageRepository) DeleteProfile(ctx context.Context, profileID int64) error {
	p, err := r.GetProfile(ctx, profileID)
	if err != nil {
		return err
	}
	if p.IsActive {
		return fmt.Errorf("%w: profil penyimpanan aktif tidak dapat dihapus; aktifkan profil lain terlebih dahulu", domain.ErrInvalidInput)
	}
	if p.AttachmentCount > 0 {
		return fmt.Errorf("%w: profil masih menyimpan %d dokumen; migrasikan dokumen terlebih dahulu sebelum menghapus", domain.ErrInvalidInput, p.AttachmentCount)
	}
	tenantID := resolveMediaTenantID(ctx)
	_, err = r.pool.Exec(ctx, `
		DELETE FROM public.t_media_storage_profile
		WHERE profile_id = $1 AND tenant_id = $2
	`, profileID, tenantID)
	return err
}

func (r *MediaStorageRepository) UpdateTestStatus(ctx context.Context, profileID int64, status, message string) error {
	tenantID := resolveMediaTenantID(ctx)
	_, err := r.pool.Exec(ctx, `
		UPDATE public.t_media_storage_profile
		SET last_test_status = $1, last_test_message = $2, last_tested_at = NOW(), updated_at = NOW()
		WHERE profile_id = $3 AND tenant_id = $4
	`, status, message, profileID, tenantID)
	return err
}

const attachmentSelectCols = `
	a.attachment_id, a.attachment_uuid, a.tenant_id, a.entity_id, a.branch_id, a.outlet_id,
	a.module_code, COALESCE(a.source_doc_id, ''), COALESCE(a.source_doc_no, ''), COALESCE(a.doc_category, 'HARDCOPY_SCAN'),
	a.storage_profile_id, COALESCE(p.profile_code, ''), COALESCE(p.profile_name, ''),
	a.provider_type, COALESCE(a.bucket_name, ''), a.object_key, COALESCE(a.external_file_id, ''),
	a.original_filename, a.mime_type, a.file_size_bytes, COALESCE(a.sha256_checksum, ''),
	a.visibility, COALESCE(a.notes, ''), COALESCE(a.uploaded_by, ''), a.created_at, a.updated_at
`

func scanAttachment(row pgx.Row) (*domain.ERPDocumentAttachment, error) {
	a := &domain.ERPDocumentAttachment{}
	err := row.Scan(
		&a.AttachmentID, &a.AttachmentUUID, &a.TenantID, &a.EntityID, &a.BranchID, &a.OutletID,
		&a.ModuleCode, &a.SourceDocID, &a.SourceDocNo, &a.DocCategory,
		&a.StorageProfileID, &a.ProfileCode, &a.ProfileName,
		&a.ProviderType, &a.BucketName, &a.ObjectKey, &a.ExternalFileID,
		&a.OriginalFilename, &a.MIMEType, &a.FileSizeBytes, &a.SHA256Checksum,
		&a.Visibility, &a.Notes, &a.UploadedBy, &a.CreatedAt, &a.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	a.AccessURL = "/api/v1/media/" + a.AttachmentUUID
	return a, nil
}

func (r *MediaStorageRepository) CreateAttachment(ctx context.Context, a *domain.ERPDocumentAttachment) (*domain.ERPDocumentAttachment, error) {
	tenantID := resolveMediaTenantID(ctx)
	var id int64
	err := r.pool.QueryRow(ctx, `
		INSERT INTO public.t_erp_document_attachment (
			attachment_uuid, tenant_id, entity_id, branch_id, outlet_id,
			module_code, source_doc_id, source_doc_no, doc_category,
			storage_profile_id, provider_type, bucket_name, object_key, external_file_id,
			original_filename, mime_type, file_size_bytes, sha256_checksum,
			visibility, notes, uploaded_by
		) VALUES (
			$1, $2, $3, $4, $5,
			$6, $7, $8, $9,
			$10, $11, NULLIF($12, ''), $13, NULLIF($14, ''),
			$15, $16, $17, NULLIF($18, ''),
			$19, NULLIF($20, ''), $21
		)
		RETURNING attachment_id
	`,
		a.AttachmentUUID, tenantID, a.EntityID, a.BranchID, a.OutletID,
		a.ModuleCode, a.SourceDocID, a.SourceDocNo, a.DocCategory,
		a.StorageProfileID, a.ProviderType, a.BucketName, a.ObjectKey, a.ExternalFileID,
		a.OriginalFilename, a.MIMEType, a.FileSizeBytes, a.SHA256Checksum,
		a.Visibility, a.Notes, a.UploadedBy,
	).Scan(&id)
	if err != nil {
		return nil, err
	}
	return r.GetAttachmentByUUID(ctx, a.AttachmentUUID)
}

func (r *MediaStorageRepository) GetAttachmentByUUID(ctx context.Context, uuid string) (*domain.ERPDocumentAttachment, error) {
	row := r.pool.QueryRow(ctx, `
		SELECT `+attachmentSelectCols+`
		FROM public.t_erp_document_attachment a
		LEFT JOIN public.t_media_storage_profile p ON p.profile_id = a.storage_profile_id
		WHERE a.attachment_uuid = $1 AND a.is_deleted = FALSE
	`, uuid)
	return scanAttachment(row)
}

func (r *MediaStorageRepository) GetAttachmentByObjectKey(ctx context.Context, objectKey string) (*domain.ERPDocumentAttachment, error) {
	row := r.pool.QueryRow(ctx, `
		SELECT `+attachmentSelectCols+`
		FROM public.t_erp_document_attachment a
		LEFT JOIN public.t_media_storage_profile p ON p.profile_id = a.storage_profile_id
		WHERE a.object_key = $1 AND a.is_deleted = FALSE
		ORDER BY a.attachment_id DESC
		LIMIT 1
	`, objectKey)
	return scanAttachment(row)
}

func (r *MediaStorageRepository) ListAttachments(ctx context.Context, f domain.ERPDocumentAttachmentFilter) ([]domain.ERPDocumentAttachment, error) {
	tenantID := resolveMediaTenantID(ctx)
	limit := f.Limit
	if limit <= 0 || limit > 200 {
		limit = 50
	}

	conds := []string{"a.tenant_id = $1", "a.is_deleted = FALSE"}
	args := []any{tenantID}
	idx := 2

	if v := strings.TrimSpace(f.ModuleCode); v != "" {
		conds = append(conds, fmt.Sprintf("UPPER(a.module_code) = UPPER($%d)", idx))
		args = append(args, v)
		idx++
	}
	if v := strings.TrimSpace(f.SourceDocID); v != "" {
		conds = append(conds, fmt.Sprintf("a.source_doc_id = $%d", idx))
		args = append(args, v)
		idx++
	}
	if v := strings.TrimSpace(f.SourceDocNo); v != "" {
		conds = append(conds, fmt.Sprintf("UPPER(a.source_doc_no) = UPPER($%d)", idx))
		args = append(args, v)
		idx++
	}
	if v := strings.TrimSpace(f.DocCategory); v != "" {
		conds = append(conds, fmt.Sprintf("UPPER(a.doc_category) = UPPER($%d)", idx))
		args = append(args, v)
		idx++
	}
	if f.ProfileID != nil && *f.ProfileID > 0 {
		conds = append(conds, fmt.Sprintf("a.storage_profile_id = $%d", idx))
		args = append(args, *f.ProfileID)
		idx++
	}
	if v := strings.TrimSpace(f.Search); v != "" {
		conds = append(conds, fmt.Sprintf("(a.original_filename ILIKE $%d OR a.source_doc_no ILIKE $%d OR a.object_key ILIKE $%d)", idx, idx, idx))
		args = append(args, "%"+v+"%")
		idx++
	}
	args = append(args, limit)

	rows, err := r.pool.Query(ctx, `
		SELECT `+attachmentSelectCols+`
		FROM public.t_erp_document_attachment a
		LEFT JOIN public.t_media_storage_profile p ON p.profile_id = a.storage_profile_id
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY a.created_at DESC
		LIMIT $`+fmt.Sprintf("%d", idx), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.ERPDocumentAttachment
	for rows.Next() {
		item, err := scanAttachment(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *item)
	}
	if out == nil {
		out = []domain.ERPDocumentAttachment{}
	}
	return out, rows.Err()
}

func (r *MediaStorageRepository) ListMigrationCandidates(
	ctx context.Context,
	sourceProfileID int64,
	moduleCode string,
	limit int,
) ([]domain.ERPDocumentAttachment, error) {
	tenantID := resolveMediaTenantID(ctx)
	if limit <= 0 || limit > 500 {
		limit = 50
	}
	conds := []string{"a.tenant_id = $1", "a.storage_profile_id = $2", "a.is_deleted = FALSE"}
	args := []any{tenantID, sourceProfileID}
	idx := 3
	if v := strings.TrimSpace(moduleCode); v != "" {
		conds = append(conds, fmt.Sprintf("UPPER(a.module_code) = UPPER($%d)", idx))
		args = append(args, v)
		idx++
	}
	args = append(args, limit)

	rows, err := r.pool.Query(ctx, `
		SELECT `+attachmentSelectCols+`
		FROM public.t_erp_document_attachment a
		LEFT JOIN public.t_media_storage_profile p ON p.profile_id = a.storage_profile_id
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY a.attachment_id ASC
		LIMIT $`+fmt.Sprintf("%d", idx), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.ERPDocumentAttachment
	for rows.Next() {
		item, err := scanAttachment(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *item)
	}
	return out, rows.Err()
}

func (r *MediaStorageRepository) UpdateAttachmentStorage(
	ctx context.Context,
	attachmentID int64,
	targetProfileID int64,
	providerType, bucketName, objectKey, externalFileID, sha256Hex string,
) error {
	tenantID := resolveMediaTenantID(ctx)
	_, err := r.pool.Exec(ctx, `
		UPDATE public.t_erp_document_attachment
		SET storage_profile_id = $1,
			provider_type = $2,
			bucket_name = NULLIF($3, ''),
			object_key = $4,
			external_file_id = NULLIF($5, ''),
			sha256_checksum = NULLIF($6, ''),
			updated_at = NOW()
		WHERE attachment_id = $7 AND tenant_id = $8
	`, targetProfileID, providerType, bucketName, objectKey, externalFileID, sha256Hex, attachmentID, tenantID)
	return err
}

func (r *MediaStorageRepository) SoftDeleteAttachment(ctx context.Context, uuid string) error {
	tenantID := resolveMediaTenantID(ctx)
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_erp_document_attachment
		SET is_deleted = TRUE, updated_at = NOW()
		WHERE attachment_uuid = $1 AND tenant_id = $2 AND is_deleted = FALSE
	`, uuid, tenantID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}
