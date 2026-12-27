-- 000099_dynamic_media_storage.up.sql
-- Arsitektur Dynamic Multi-Provider Media & Hardcopy Document Storage
-- Mendukung perpindahan server penyimpanan tanpa downtime:
-- LOCAL, MINIO, RUSTFS, S3, R2, GCS (Service Account / HMAC), GDRIVE (Google Drive v3)

BEGIN;

-- 1. Profil Server Penyimpanan Media (terisolasi per tenant, maksimal 1 profil aktif per tenant)
CREATE TABLE IF NOT EXISTS public.t_media_storage_profile (
    profile_id              BIGSERIAL PRIMARY KEY,
    tenant_id               BIGINT NOT NULL DEFAULT 1,
    profile_code            VARCHAR(50) NOT NULL,
    profile_name            VARCHAR(120) NOT NULL,
    provider_type           VARCHAR(30) NOT NULL
                            CHECK (provider_type IN ('LOCAL','MINIO','RUSTFS','S3','R2','GCS','GDRIVE')),
    is_active               BOOLEAN NOT NULL DEFAULT FALSE,
    endpoint_url            TEXT,
    region                  VARCHAR(60) NOT NULL DEFAULT 'us-east-1',
    bucket_name             VARCHAR(150),
    base_prefix             VARCHAR(200) NOT NULL DEFAULT 'syspro',
    access_key_id           TEXT,
    secret_access_key_enc   TEXT,
    service_account_json_enc TEXT,
    gdrive_folder_id        VARCHAR(200),
    force_path_style        BOOLEAN NOT NULL DEFAULT TRUE,
    use_ssl                 BOOLEAN NOT NULL DEFAULT TRUE,
    skip_tls_verify         BOOLEAN NOT NULL DEFAULT FALSE,
    access_mode             VARCHAR(30) NOT NULL DEFAULT 'PROXY_STREAM'
                            CHECK (access_mode IN ('PROXY_STREAM','PRESIGNED_REDIRECT','PUBLIC_URL')),
    public_base_url         TEXT,
    presign_expiry_sec      INTEGER NOT NULL DEFAULT 300 CHECK (presign_expiry_sec >= 30 AND presign_expiry_sec <= 86400),
    max_file_size_mb        INTEGER NOT NULL DEFAULT 25 CHECK (max_file_size_mb >= 1 AND max_file_size_mb <= 500),
    allowed_mime_types      TEXT NOT NULL DEFAULT 'application/pdf,image/jpeg,image/png,image/webp,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    local_root_dir          TEXT,
    last_test_status        VARCHAR(20) NOT NULL DEFAULT 'UNTESTED'
                            CHECK (last_test_status IN ('UNTESTED','OK','FAILED')),
    last_test_message       TEXT,
    last_tested_at          TIMESTAMPTZ,
    created_by              VARCHAR(60),
    updated_by              VARCHAR(60),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_media_storage_profile_code UNIQUE (tenant_id, profile_code)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_media_storage_active_tenant
    ON public.t_media_storage_profile (tenant_id)
    WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_media_storage_profile_tenant
    ON public.t_media_storage_profile (tenant_id, is_active, provider_type);

-- 2. Registry Lampiran & Dokumen Hardcopy ERP (provider-agnostic via attachment_uuid)
CREATE TABLE IF NOT EXISTS public.t_erp_document_attachment (
    attachment_id       BIGSERIAL PRIMARY KEY,
    attachment_uuid     VARCHAR(64) NOT NULL UNIQUE,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    entity_id           BIGINT,
    branch_id           BIGINT,
    outlet_id           BIGINT,
    module_code         VARCHAR(40) NOT NULL,
    source_doc_id       VARCHAR(64) NOT NULL DEFAULT '',
    source_doc_no       VARCHAR(80) NOT NULL DEFAULT '',
    doc_category        VARCHAR(40) NOT NULL DEFAULT 'HARDCOPY_SCAN',
    storage_profile_id  BIGINT NOT NULL REFERENCES public.t_media_storage_profile(profile_id),
    provider_type       VARCHAR(30) NOT NULL,
    bucket_name         VARCHAR(150),
    object_key          TEXT NOT NULL,
    external_file_id    VARCHAR(200),
    original_filename   VARCHAR(255) NOT NULL,
    mime_type           VARCHAR(120) NOT NULL,
    file_size_bytes     BIGINT NOT NULL DEFAULT 0,
    sha256_checksum     VARCHAR(64),
    visibility          VARCHAR(20) NOT NULL DEFAULT 'PRIVATE'
                        CHECK (visibility IN ('PRIVATE','PUBLIC')),
    notes               TEXT,
    is_deleted          BOOLEAN NOT NULL DEFAULT FALSE,
    uploaded_by         VARCHAR(60),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_erp_doc_att_lookup
    ON public.t_erp_document_attachment (tenant_id, module_code, source_doc_id, is_deleted);

CREATE INDEX IF NOT EXISTS idx_erp_doc_att_profile
    ON public.t_erp_document_attachment (storage_profile_id, is_deleted);

CREATE INDEX IF NOT EXISTS idx_erp_doc_att_object_key
    ON public.t_erp_document_attachment (tenant_id, object_key);

-- 3. Seed profil LOCAL-DEFAULT untuk setiap tenant yang belum memiliki profil aktif
DO $$
DECLARE
    v_tenant_id BIGINT;
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 't_org_tenant'
    ) THEN
        FOR v_tenant_id IN SELECT tenant_id FROM public.t_org_tenant ORDER BY tenant_id LOOP
            IF NOT EXISTS (
                SELECT 1 FROM public.t_media_storage_profile
                WHERE tenant_id = v_tenant_id AND is_active = TRUE
            ) THEN
                INSERT INTO public.t_media_storage_profile (
                    tenant_id, profile_code, profile_name, provider_type, is_active,
                    base_prefix, access_mode, created_by, updated_by
                ) VALUES (
                    v_tenant_id, 'LOCAL-DEFAULT', 'Local Disk (Default)', 'LOCAL', TRUE,
                    'syspro', 'PROXY_STREAM', 'migration-000099', 'migration-000099'
                )
                ON CONFLICT (tenant_id, profile_code) DO NOTHING;
            END IF;
        END LOOP;
    END IF;

    -- Fallback untuk tenant_id = 1 jika belum ada
    IF NOT EXISTS (
        SELECT 1 FROM public.t_media_storage_profile
        WHERE tenant_id = 1 AND is_active = TRUE
    ) THEN
        INSERT INTO public.t_media_storage_profile (
            tenant_id, profile_code, profile_name, provider_type, is_active,
            base_prefix, access_mode, created_by, updated_by
        ) VALUES (
            1, 'LOCAL-DEFAULT', 'Local Disk (Default)', 'LOCAL', TRUE,
            'syspro', 'PROXY_STREAM', 'migration-000099', 'migration-000099'
        )
        ON CONFLICT (tenant_id, profile_code) DO NOTHING;
    END IF;
END $$;

-- 4. Registrasi Menu Backoffice: Penyimpanan Media & Dokumen (Parent 8 - Pengaturan)
DO $$
DECLARE
    v_is_active_bool BOOLEAN := FALSE;
    v_parent_id      INTEGER;
    v_menu_id        INTEGER;
BEGIN
    SELECT (data_type = 'boolean') INTO v_is_active_bool
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 't_menu'
      AND column_name = 'is_active';

    SELECT menu_id INTO v_parent_id
    FROM public.t_menu
    WHERE menu_id = 8
    LIMIT 1;

    SELECT menu_id INTO v_menu_id
    FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmmediastorage'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/settings/media-storage'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 110) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Penyimpanan Media & Dokumen', 'Penyimpanan Media & Dokumen', 'hard_drive_icon',
                'Retail.frmMediaStorage', 'frmMediaStorage', '/backoffice/settings/media-storage', 12, TRUE, TRUE,
                'migration-000099', NOW(), 'migration-000099', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Penyimpanan Media & Dokumen', 'Penyimpanan Media & Dokumen', 'hard_drive_icon',
                'Retail.frmMediaStorage', 'frmMediaStorage', '/backoffice/settings/media-storage', 12, 'Y', TRUE,
                'migration-000099', NOW(), 'migration-000099', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Penyimpanan Media & Dokumen',
            menu_caption   = 'Penyimpanan Media & Dokumen',
            menu_icon      = 'hard_drive_icon',
            menu_url       = 'Retail.frmMediaStorage',
            form_name      = 'frmMediaStorage',
            web_route      = '/backoffice/settings/media-storage',
            menu_order     = 12,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000099',
            updated_at     = NOW()
        WHERE menu_id = v_menu_id;

        IF v_is_active_bool THEN
            EXECUTE 'UPDATE public.t_menu SET is_active = TRUE WHERE menu_id = $1' USING v_menu_id;
        ELSE
            EXECUTE 'UPDATE public.t_menu SET is_active = ''Y'' WHERE menu_id = $1' USING v_menu_id;
        END IF;
    END IF;

    -- Hanya Administrator (1) & Developer (99); pastikan Kasir (2) diblokir mutlak
    DELETE FROM public.t_role_menu_access
    WHERE menu_id = v_menu_id AND role_id IN (1, 2, 99);

    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE,
           'migration-000099', NOW(), 'migration-000099', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 99);

    IF pg_get_serial_sequence('public.t_menu', 'menu_id') IS NOT NULL THEN
        PERFORM setval(
            pg_get_serial_sequence('public.t_menu', 'menu_id'),
            COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1),
            TRUE
        );
    END IF;
END $$;

COMMIT;
