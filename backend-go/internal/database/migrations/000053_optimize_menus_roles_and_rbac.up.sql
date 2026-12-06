-- 000053_optimize_menus_roles_and_rbac.up.sql
-- Penyelarasan menu, pembersihan duplikat t_role_menu_access, dan optimalisasi matriks
-- hak akses role (1, 2, 3, 4, 5, 6, 7, 99) sesuai skema terbaru (tetap menjaga isolasi role 10 SUPPLIER_ONLY).

BEGIN;

-- 1. Bersihkan duplikasi baris (role_id, menu_id) pada t_role_menu_access
DELETE FROM public.t_role_menu_access a
USING public.t_role_menu_access b
WHERE a.ctid < b.ctid
  AND a.role_id = b.role_id
  AND a.menu_id = b.menu_id;

-- 2. Normalisasi menu_caption yang masih kosong agar konsisten dengan menu_name
UPDATE public.t_menu
SET menu_caption = menu_name,
    updated_by   = 'migration-000053',
    updated_at   = NOW()
WHERE (menu_caption IS NULL OR BTRIM(menu_caption) = '')
  AND menu_name IS NOT NULL
  AND BTRIM(menu_name) <> '';

-- 3. Lepas hak akses yang masih menempel pada menu legacy nonaktif (is_web_enabled = false, misal menu_id 54)
DELETE FROM public.t_role_menu_access rma
USING public.t_menu m
WHERE rma.menu_id = m.menu_id
  AND COALESCE(m.is_web_enabled, FALSE) = FALSE;

-- 4. Pastikan flag can_view_reports aktif untuk Staf Gudang (role_id = 4) agar akses Laporan Posisi & Mutasi Stok konsisten
UPDATE public.t_user_role
SET can_view_reports = TRUE
WHERE role_id = 4
  AND COALESCE(can_view_reports, FALSE) = FALSE;

-- 5. Terapkan matriks hak akses optimal per role secara deterministik & idempoten
DO $$
DECLARE
    v_dev_forms TEXT[] := ARRAY[
        'frmsystemlog', 'frmqueryconsole', 'frmentryupdate', 'frmbackupdb', 'frmrestoredb'
    ];
    v_admin_forms TEXT[] := ARRAY[
        'frmmasteruser', 'frmsettingakses', 'frmmastermenu', 'frmauditlog', 'frmdevicesessions',
        'frmmastertenant', 'frmmasterentity', 'frmmasterbranch', 'frmmasteroutlet', 'frmmasterwarehouse',
        'frmreleasecontrol', 'frmsettingglobal', 'frmadminsettingkasir', 'frmmasterterminal',
        'frmsettingcommunication', 'frmintegrationhub', 'frmpaymentgateway', 'frmdeviceallowlist'
    ];
BEGIN
    -- =========================================================================
    -- ROLE 99: Developer / Super Admin (Full CRUD semua menu web aktif)
    -- =========================================================================
    IF EXISTS (SELECT 1 FROM public.t_user_role WHERE role_id = 99) THEN
        DELETE FROM public.t_role_menu_access WHERE role_id = 99;
        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        )
        SELECT 99, m.menu_id, TRUE, TRUE, TRUE, TRUE,
               'migration-000053', NOW(), 'migration-000053', NOW()
        FROM public.t_menu m
        WHERE COALESCE(m.is_web_enabled, FALSE) = TRUE;
    END IF;

    -- =========================================================================
    -- ROLE 1: Administrator (Full CRUD semua menu aktif kecuali DEV_ONLY)
    -- =========================================================================
    IF EXISTS (SELECT 1 FROM public.t_user_role WHERE role_id = 1) THEN
        DELETE FROM public.t_role_menu_access WHERE role_id = 1;
        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        )
        SELECT 1, m.menu_id, TRUE, TRUE, TRUE, TRUE,
               'migration-000053', NOW(), 'migration-000053', NOW()
        FROM public.t_menu m
        WHERE COALESCE(m.is_web_enabled, FALSE) = TRUE
          AND LOWER(COALESCE(m.form_name, '')) <> ALL(v_dev_forms);
    END IF;

    -- =========================================================================
    -- ROLE 2: Kasir (Terisolasi: hanya Hardware & Ganti Password/PIN)
    -- =========================================================================
    IF EXISTS (SELECT 1 FROM public.t_user_role WHERE role_id = 2) THEN
        DELETE FROM public.t_role_menu_access WHERE role_id = 2;
        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        )
        SELECT 2, m.menu_id, TRUE, FALSE, TRUE, FALSE,
               'migration-000053', NOW(), 'migration-000053', NOW()
        FROM public.t_menu m
        WHERE COALESCE(m.is_web_enabled, FALSE) = TRUE
          AND LOWER(COALESCE(m.form_name, '')) IN ('frmsettinghardware', 'frmchangepassword');
    END IF;

    -- =========================================================================
    -- ROLE 3: Supervisor (Operasional Toko, Shift EOD, Promo/Event & Laporan)
    -- =========================================================================
    IF EXISTS (SELECT 1 FROM public.t_user_role WHERE role_id = 3) THEN
        DELETE FROM public.t_role_menu_access WHERE role_id = 3;
        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        )
        SELECT
            3, m.menu_id, TRUE, v.c_add, v.c_edit, v.c_del,
            'migration-000053', NOW(), 'migration-000053', NOW()
        FROM public.t_menu m
        JOIN (VALUES
            -- Master operasional
            ('frmproduk',               TRUE,  TRUE,  FALSE),
            ('frmmasterkategori',       TRUE,  TRUE,  FALSE),
            ('frmmasterpaketbundling',  TRUE,  TRUE,  FALSE),
            ('frmprinttagprice',        TRUE,  TRUE,  FALSE),
            ('frmmastermember',         TRUE,  TRUE,  FALSE),
            ('frmmastermembership',     TRUE,  TRUE,  FALSE),
            ('frmmasterwiraniaga',      FALSE, FALSE, FALSE),
            ('frmmastersuplier',        FALSE, FALSE, FALSE),
            -- Transaksi & Persediaan
            ('frmpenjualanpameran',     FALSE, TRUE,  FALSE),
            ('frmreturpameran',         TRUE,  TRUE,  FALSE),
            ('frmstokopname',           TRUE,  TRUE,  FALSE),
            -- Promosi & Event
            ('frmmasterpromosinew',     TRUE,  TRUE,  FALSE),
            ('frmmasterevent',          TRUE,  TRUE,  FALSE),
            ('frmmasterpic',            TRUE,  TRUE,  FALSE),
            ('frmeventcalendar',        TRUE,  TRUE,  FALSE),
            ('frmeventapprovals',       TRUE,  TRUE,  FALSE),
            -- Laporan & Pengawasan
            ('frmdashboard',            FALSE, FALSE, FALSE),
            ('frmreportpenjualan',      FALSE, FALSE, FALSE),
            ('frmreportpenjualandetail',FALSE, FALSE, FALSE),
            ('frmreportpenjualantotal', FALSE, FALSE, FALSE),
            ('frmreportpenjualanavg',   FALSE, FALSE, FALSE),
            ('frmreportstok',           FALSE, FALSE, FALSE),
            ('frmhistorystok',          FALSE, FALSE, FALSE),
            ('frmreportsuppliersales',  FALSE, FALSE, FALSE),
            ('frmmonitorshifteod',      FALSE, TRUE,  FALSE),
            ('frmreportkomisipic',      FALSE, FALSE, FALSE),
            ('frmreportfraudalerts',    FALSE, FALSE, FALSE),
            -- Pengaturan Toko & Perangkat non-sensitif
            ('frmsettingtoko',          FALSE, TRUE,  FALSE),
            ('frmsettingcfd',           TRUE,  TRUE,  FALSE),
            ('frmsettinghardware',      FALSE, TRUE,  FALSE),
            ('frmchangepassword',       FALSE, TRUE,  FALSE)
        ) AS v(fname, c_add, c_edit, c_del)
          ON LOWER(COALESCE(m.form_name, '')) = v.fname
        WHERE COALESCE(m.is_web_enabled, FALSE) = TRUE
          AND LOWER(COALESCE(m.form_name, '')) <> ALL(v_dev_forms)
          AND LOWER(COALESCE(m.form_name, '')) <> ALL(v_admin_forms);
    END IF;

    -- =========================================================================
    -- ROLE 4: Staf Gudang (Warehouse Staff — Master Produk, SCM Hub & Stok)
    -- =========================================================================
    IF EXISTS (SELECT 1 FROM public.t_user_role WHERE role_id = 4) THEN
        DELETE FROM public.t_role_menu_access WHERE role_id = 4;
        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        )
        SELECT
            4, m.menu_id, TRUE, v.c_add, v.c_edit, v.c_del,
            'migration-000053', NOW(), 'migration-000053', NOW()
        FROM public.t_menu m
        JOIN (VALUES
            ('frmdashboard',            FALSE, FALSE, FALSE),
            ('frmproduk',               TRUE,  TRUE,  FALSE),
            ('frmmasterkategori',       TRUE,  TRUE,  FALSE),
            ('frmmasterpaketbundling',  TRUE,  TRUE,  FALSE),
            ('frmprinttagprice',        TRUE,  TRUE,  FALSE),
            ('frmmastersuplier',        TRUE,  TRUE,  FALSE),
            ('frmpembelian',            TRUE,  TRUE,  FALSE),
            ('frmreturpameran',         FALSE, FALSE, FALSE),
            ('frmstokopname',           TRUE,  TRUE,  FALSE),
            ('frmscmhub',               TRUE,  TRUE,  FALSE),
            ('frmreportstok',           FALSE, FALSE, FALSE),
            ('frmhistorystok',          FALSE, FALSE, FALSE),
            ('frmreportsuppliersales',  FALSE, FALSE, FALSE),
            ('frmsettinghardware',      FALSE, TRUE,  FALSE),
            ('frmchangepassword',       FALSE, TRUE,  FALSE)
        ) AS v(fname, c_add, c_edit, c_del)
          ON LOWER(COALESCE(m.form_name, '')) = v.fname
        WHERE COALESCE(m.is_web_enabled, FALSE) = TRUE
          AND LOWER(COALESCE(m.form_name, '')) <> ALL(v_dev_forms)
          AND LOWER(COALESCE(m.form_name, '')) <> ALL(v_admin_forms);
    END IF;

    -- =========================================================================
    -- ROLE 5: Manajer Toko (Operasional Penuh Non-Admin/Non-Dev)
    -- =========================================================================
    IF EXISTS (SELECT 1 FROM public.t_user_role WHERE role_id = 5) THEN
        DELETE FROM public.t_role_menu_access WHERE role_id = 5;
        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        )
        SELECT
            5, m.menu_id, TRUE,
            CASE WHEN m.parent_id = 7 THEN FALSE ELSE TRUE END,
            CASE
                WHEN LOWER(COALESCE(m.form_name, '')) IN ('frmmonitorshifteod', 'frmreportkomisipic') THEN TRUE
                WHEN m.parent_id = 7 THEN FALSE
                ELSE TRUE
            END,
            CASE WHEN m.parent_id IN (5, 6, 35) THEN TRUE ELSE FALSE END,
            'migration-000053', NOW(), 'migration-000053', NOW()
        FROM public.t_menu m
        WHERE COALESCE(m.is_web_enabled, FALSE) = TRUE
          AND m.parent_id IS NOT NULL
          AND m.parent_id > 0
          AND LOWER(COALESCE(m.form_name, '')) <> ALL(v_dev_forms)
          AND LOWER(COALESCE(m.form_name, '')) <> ALL(v_admin_forms);
    END IF;

    -- =========================================================================
    -- ROLE 6: Akuntan (Finance/Accounting — Laporan Keuangan, Deduksi, Konsinyasi)
    -- =========================================================================
    IF EXISTS (SELECT 1 FROM public.t_user_role WHERE role_id = 6) THEN
        DELETE FROM public.t_role_menu_access WHERE role_id = 6;
        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        )
        SELECT
            6, m.menu_id, TRUE, v.c_add, v.c_edit, v.c_del,
            'migration-000053', NOW(), 'migration-000053', NOW()
        FROM public.t_menu m
        JOIN (VALUES
            ('frmdashboard',            FALSE, FALSE, FALSE),
            -- Master keuangan & referensi read-only
            ('frmmastermember',         FALSE, FALSE, FALSE),
            ('frmmastersuplier',        FALSE, FALSE, FALSE),
            ('frmmasterwiraniaga',      FALSE, FALSE, FALSE),
            ('frmmasterbank',           TRUE,  TRUE,  FALSE),
            ('frmsettingpayment',       TRUE,  TRUE,  FALSE),
            -- Audit transaksi (View-only)
            ('frmpenjualanpameran',     FALSE, FALSE, FALSE),
            ('frmpembelian',            FALSE, FALSE, FALSE),
            ('frmreturpameran',         FALSE, FALSE, FALSE),
            -- Seluruh Laporan & Analitik (+ Edit settlement Komisi PIC)
            ('frmreportpenjualan',      FALSE, FALSE, FALSE),
            ('frmreportpenjualandetail',FALSE, FALSE, FALSE),
            ('frmreportpenjualantotal', FALSE, FALSE, FALSE),
            ('frmreportpenjualanavg',   FALSE, FALSE, FALSE),
            ('frmreportprofit',         FALSE, FALSE, FALSE),
            ('frmreporthutang',         FALSE, FALSE, FALSE),
            ('frmreportstok',           FALSE, FALSE, FALSE),
            ('frmhistorystok',          FALSE, FALSE, FALSE),
            ('frmreportsuppliersales',  FALSE, FALSE, FALSE),
            ('frmmonitorshifteod',      FALSE, FALSE, FALSE),
            ('frmreportkomisipic',      FALSE, TRUE,  FALSE),
            ('frmreportfraudalerts',    FALSE, FALSE, FALSE),
            ('frmchangepassword',       FALSE, TRUE,  FALSE)
        ) AS v(fname, c_add, c_edit, c_del)
          ON LOWER(COALESCE(m.form_name, '')) = v.fname
        WHERE COALESCE(m.is_web_enabled, FALSE) = TRUE
          AND LOWER(COALESCE(m.form_name, '')) <> ALL(v_dev_forms)
          AND LOWER(COALESCE(m.form_name, '')) <> ALL(v_admin_forms);
    END IF;

    -- =========================================================================
    -- ROLE 7: SPV Acara / Event (Promosi, Event, Wisata Quran CMS & CRM)
    -- =========================================================================
    IF EXISTS (SELECT 1 FROM public.t_user_role WHERE role_id = 7) THEN
        DELETE FROM public.t_role_menu_access WHERE role_id = 7;
        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        )
        SELECT
            7, m.menu_id, TRUE, v.c_add, v.c_edit, v.c_del,
            'migration-000053', NOW(), 'migration-000053', NOW()
        FROM public.t_menu m
        JOIN (VALUES
            ('frmdashboard',            FALSE, FALSE, FALSE),
            ('frmproduk',               FALSE, FALSE, FALSE),
            ('frmmasterpaketbundling',  FALSE, FALSE, FALSE),
            ('frmmastermember',         TRUE,  TRUE,  FALSE),
            ('frmmastermembership',     TRUE,  TRUE,  FALSE),
            ('frmpenjualanpameran',     FALSE, FALSE, FALSE),
            -- Modul Promosi, Event & Wisata Quran lengkap
            ('frmmasterpromosinew',     TRUE,  TRUE,  FALSE),
            ('frmmasterevent',          TRUE,  TRUE,  FALSE),
            ('frmmasterpic',            TRUE,  TRUE,  FALSE),
            ('frmeventcalendar',        TRUE,  TRUE,  FALSE),
            ('frmwisataqurancms',       TRUE,  TRUE,  FALSE),
            ('frmeventapprovals',       TRUE,  TRUE,  FALSE),
            ('frmeventscheduleconfig',  TRUE,  TRUE,  FALSE),
            -- Laporan event & CFD
            ('frmreportpenjualan',      FALSE, FALSE, FALSE),
            ('frmreportkomisipic',      FALSE, FALSE, FALSE),
            ('frmsettingcfd',           TRUE,  TRUE,  FALSE),
            ('frmchangepassword',       FALSE, TRUE,  FALSE)
        ) AS v(fname, c_add, c_edit, c_del)
          ON LOWER(COALESCE(m.form_name, '')) = v.fname
        WHERE COALESCE(m.is_web_enabled, FALSE) = TRUE
          AND LOWER(COALESCE(m.form_name, '')) <> ALL(v_dev_forms)
          AND LOWER(COALESCE(m.form_name, '')) <> ALL(v_admin_forms);
    END IF;

    -- =========================================================================
    -- 6. Pastikan semua Folder Induk (parent_id) otomatis memiliki can_view = TRUE
    --    bagi setiap role yang memiliki minimal 1 sub-menu aktif di bawahnya
    -- =========================================================================
    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT DISTINCT
        rma.role_id,
        m.parent_id,
        TRUE, FALSE, FALSE, FALSE,
        'migration-000053', NOW(), 'migration-000053', NOW()
    FROM public.t_role_menu_access rma
    JOIN public.t_menu m ON m.menu_id = rma.menu_id
    WHERE COALESCE(rma.can_view, FALSE) = TRUE
      AND m.parent_id IS NOT NULL
      AND m.parent_id > 0
      AND NOT EXISTS (
          SELECT 1
          FROM public.t_role_menu_access ex
          WHERE ex.role_id = rma.role_id
            AND ex.menu_id = m.parent_id
      );

    UPDATE public.t_role_menu_access p
    SET can_view   = TRUE,
        updated_by = 'migration-000053',
        updated_at = NOW()
    WHERE COALESCE(p.can_view, FALSE) = FALSE
      AND EXISTS (
          SELECT 1
          FROM public.t_role_menu_access c
          JOIN public.t_menu m ON m.menu_id = c.menu_id
          WHERE c.role_id = p.role_id
            AND m.parent_id = p.menu_id
            AND COALESCE(c.can_view, FALSE) = TRUE
      );
END $$;

COMMIT;