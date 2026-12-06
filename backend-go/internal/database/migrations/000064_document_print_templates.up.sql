-- Migration 000064: Enterprise Multi-Tenant Document Print Templates (Desainer Dokumen)
-- Stores tenant-scoped overrides for standardized printable documents (letterhead, titles,
-- recipients, callouts, signature columns, footer notes) with full revert-to-default support.

BEGIN;

CREATE TABLE IF NOT EXISTS public.t_doc_print_template (
    template_id    BIGSERIAL PRIMARY KEY,
    tenant_id      BIGINT       NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE CASCADE,
    doc_type       VARCHAR(64)  NOT NULL,
    template_name  VARCHAR(150) NOT NULL,
    config_json    JSONB        NOT NULL DEFAULT '{}'::jsonb,
    is_active      BOOLEAN      NOT NULL DEFAULT TRUE,
    created_by     VARCHAR(50),
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_by     VARCHAR(50),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_t_doc_print_template_tenant_type UNIQUE (tenant_id, doc_type)
);

CREATE INDEX IF NOT EXISTS idx_t_doc_print_template_tenant
    ON public.t_doc_print_template (tenant_id, is_active);

-- Seed Backoffice menu item: Desainer Dokumen (Print Template) under Parent 8 (Pengaturan Toko & Perangkat)
-- Admin (role_id = 1) & Developer (role_id = 99) ONLY.
DO $$
DECLARE
    v_parent_id INTEGER;
    v_menu_id   INTEGER;
BEGIN
    SELECT menu_id INTO v_parent_id
    FROM public.t_menu
    WHERE menu_id = 8
    LIMIT 1;

    SELECT menu_id INTO v_menu_id
    FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmdocumentdesigner'
       OR LOWER(COALESCE(menu_url, '')) LIKE '%.frmdocumentdesigner'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/document-designer'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 108) + 1 INTO v_menu_id FROM public.t_menu;
        INSERT INTO public.t_menu (
            menu_id, parent_id, menu_name, menu_caption, menu_icon,
            menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
            created_by, created_at, updated_by, updated_at
        )
        VALUES (
            v_menu_id, v_parent_id, 'Desainer Dokumen (Print)', 'Desainer Dokumen (Print)', 'print_icon',
            'Retail.frmDocumentDesigner', 'frmDocumentDesigner', '/backoffice/document-designer', 12, 'Y', TRUE,
            'migration-000064', NOW(), 'migration-000064', NOW()
        );
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Desainer Dokumen (Print)',
            menu_caption   = 'Desainer Dokumen (Print)',
            menu_icon      = 'print_icon',
            menu_url       = 'Retail.frmDocumentDesigner',
            form_name      = 'frmDocumentDesigner',
            web_route      = '/backoffice/document-designer',
            menu_order     = 12,
            is_active      = 'Y',
            is_web_enabled = TRUE,
            updated_by     = 'migration-000064',
            updated_at     = NOW()
        WHERE menu_id = v_menu_id;
    END IF;

    PERFORM setval(
        pg_get_serial_sequence('public.t_menu', 'menu_id'),
        COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1),
        TRUE
    );

    DELETE FROM public.t_role_menu_access
    WHERE menu_id = v_menu_id AND role_id IN (1, 99);

    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE,
           'migration-000064', NOW(), 'migration-000064', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 99);
END $$;

COMMIT;
