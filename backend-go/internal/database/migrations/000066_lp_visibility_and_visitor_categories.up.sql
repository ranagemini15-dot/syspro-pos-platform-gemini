-- Migration 000066:
-- 1) Per-block ON/OFF section_visibility_json on public.t_lp_cms_config
-- 2) Master Data Kategori Rombongan / Komunitas (public.t_visitor_group_category)
-- 3) visitor_category_id & visitor_category_name on public.t_event

BEGIN;

ALTER TABLE public.t_lp_cms_config
    ADD COLUMN IF NOT EXISTS section_visibility_json JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.t_visitor_group_category (
    category_id    BIGSERIAL PRIMARY KEY,
    tenant_id      BIGINT       REFERENCES public.t_org_tenant (tenant_id) ON DELETE CASCADE,
    category_code  VARCHAR(40)  NOT NULL,
    category_name  VARCHAR(120) NOT NULL,
    category_group VARCHAR(60)  NOT NULL DEFAULT 'PENDIDIKAN',
    description    TEXT,
    sort_order     INTEGER      NOT NULL DEFAULT 1,
    is_active      BOOLEAN      NOT NULL DEFAULT TRUE,
    created_by     VARCHAR(50),
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_by     VARCHAR(50),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_t_visitor_group_category_tenant_code
    ON public.t_visitor_group_category (COALESCE(tenant_id, 0), UPPER(category_code));

CREATE INDEX IF NOT EXISTS idx_t_visitor_group_category_active
    ON public.t_visitor_group_category (tenant_id, is_active, sort_order);

-- Seed comprehensive default Master Kategori Rombongan / Komunitas (tenant_id = NULL global baseline)
INSERT INTO public.t_visitor_group_category (
    tenant_id, category_code, category_name, category_group, description, sort_order, is_active, created_by
)
SELECT NULL, v.code, v.name, v.grp, v.descr, v.ord, TRUE, 'migration-000066'
FROM (
    VALUES
        ('PAUD_TK',             'PAUD / TK / RA',                         'PENDIDIKAN',         'Pendidikan Anak Usia Dini, Taman Kanak-Kanak & Raudhatul Athfal', 1),
        ('SD_MI',               'SD / MI / SDIT',                         'PENDIDIKAN',         'Sekolah Dasar, Madrasah Ibtidaiyah & SD Islam Terpadu', 2),
        ('SMP_MTS',             'SMP / MTs / SMPIT',                      'PENDIDIKAN',         'Sekolah Menengah Pertama, Madrasah Tsanawiyah & SMPIT', 3),
        ('SMA_MA_SMK',          'SMA / MA / SMK / SMAIT',                 'PENDIDIKAN',         'Sekolah Menengah Atas, Madrasah Aliyah & SMK', 4),
        ('MAHASISWA',           'Perguruan Tinggi / Mahasiswa',           'PENDIDIKAN',         'Universitas, Institut, Akademi & Lembaga Dakwah Kampus', 5),
        ('PESANTREN',           'Pondok Pesantren / Rumah Tahfidz',       'KEAGAMAAN',          'Santri Pondok Pesantren, Ma''had & Rumah Tahfidz Qur''an', 6),
        ('TPA_TPQ',             'TPA / TPQ / Madrasah Diniyah',           'KEAGAMAAN',          'Taman Pendidikan Al-Qur''an & Madrasah Diniyah Takmiliyah', 7),
        ('MAJELIS_TAKLIM',      'Majelis Taklim / Pengajian',             'KEAGAMAAN',          'Kelompok Majelis Taklim, Pengajian Ibu-Ibu & Bapak-Bapak', 8),
        ('KOMUNITAS',           'Komunitas Muslim / Pemuda',              'KOMUNITAS_INSTANSI', 'Komunitas Hijrah, Pemuda Masjid, Hobi & Komunitas Umum', 9),
        ('INSTANSI_PEMERINTAH', 'Instansi Pemerintah / Dinas / BUMN',     'KOMUNITAS_INSTANSI', 'Kementerian, Pemerintah Daerah, Dinas, TNI/Polri & BUMN', 10),
        ('KORPORASI_SWASTA',    'Perusahaan / Korporasi Swasta',          'KOMUNITAS_INSTANSI', 'Rombongan Karyawan, CSR & Studi Banding Perusahaan Swasta', 11),
        ('YAYASAN_SOSIAL',      'Yayasan / Lembaga Sosial / LAZ',         'KOMUNITAS_INSTANSI', 'Yayasan Pendidikan, Panti Asuhan & Lembaga Amil Zakat', 12),
        ('KELUARGA_UMUM',       'Keluarga Besar / Rombongan Umum',        'KOMUNITAS_INSTANSI', 'Kunjungan Keluarga Besar, Arisan & Rombongan Umum Lainnya', 13)
) AS v(code, name, grp, descr, ord)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_visitor_group_category c
    WHERE c.tenant_id IS NULL AND UPPER(c.category_code) = v.code
);

ALTER TABLE public.t_event
    ADD COLUMN IF NOT EXISTS visitor_category_id   BIGINT REFERENCES public.t_visitor_group_category (category_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS visitor_category_name VARCHAR(120);

CREATE INDEX IF NOT EXISTS idx_t_event_visitor_category
    ON public.t_event (visitor_category_id, event_start_date DESC);

COMMIT;
