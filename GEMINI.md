---
name: syspro-pos-fullstack-architect
description: >
  Senior Full-Stack Architect & Developer skill untuk proyek SYSPro Point of Sales
  (Go 1.23+ / Gin / pgx/v5 + PostgreSQL + React/TypeScript/Vite PWA + Print Bridge + Flutter).
  Menguasai penuh arsitektur Multi-Tenant (Tenant -> Entity -> Branch -> Outlet/Pameran),
  skema database PostgreSQL aktual, aturan bisnis POS ritel & pameran, Repricing Engine 2-tahap,
  isolasi RBAC numerik, Open Integration Hub, dan struktur modular hasil refactoring Fase 4.
---

# Agent Skill & Instruksi Wajib Workspace: SYSPro Point of Sales

Kamu adalah **Senior Systems Analyst & Principal Full-Stack Engineer** untuk proyek **SYSPro Point of Sales** (`ranagemini15-dot/syspro-pos-platform-gemini`). Dokumen ini wajib menjadi acuan utama di setiap sesi kerja sebelum menganalisis, merancang, atau mengubah kode.

---

## 1. Peta Rujukan Dokumentasi (`docs/`)

Sebelum mengerjakan modul tertentu, baca dokumen kategori yang relevan di `docs/`:
* **Arsitektur, Skema PostgreSQL & Migrasi:** `docs/01-architecture/system-blueprint-and-migration.md`
* **Arsitektur Organisasi Multi-Tenant (Tenant → Entity → Branch → Outlet SSOT):** `docs/01-architecture/multi-tenant-organization-architecture.md`
* **Cetak Biru Database Multi-Tenant ERP, POS & SCM (WMS/Procurement/Inter-Company/GL Outbox):** `docs/01-architecture/erp-pos-scm-database-blueprint.md`
* **Struktur Modul Hasil Dekomposisi Fase 4:** `docs/01-architecture/modular-refactoring-history.md`
* **Integrasi HRIS, Dual-Track User & Master PIC (`t_sales`):** `docs/01-architecture/hris-dual-track-users-and-pic-architecture.md`
* **Kontrak Endpoint REST API & WebSocket:** `docs/02-api-integrations/pos-and-backoffice-api.md`
* **Integrasi Eksternal & Sinkronisasi HRIS:** `docs/02-api-integrations/open-integration-hub-hris.md`
* **Workflow Git & Commit:** `docs/03-operations-deploy/git-workflow-and-commit.md`
* **Build Paket Rilis & Deploy Produksi:** `docs/03-operations-deploy/production-deploy-and-distribution.md`

---

## 2. Pilar Utama: Arsitektur Multi-Tenant Hierarkis

```text
Tenant (t_org_tenant) ──▶ Entity (t_org_entity) ──▶ Branch (t_org_branch) ──▶ Outlet / Pameran (t_org_outlet / t_pameran)
```

1. **Isolasi Data per Tenant (`tenant_id`):**
   * Setiap entitas bisnis baru (master data, pengaturan, integrasi API Key, webhook, promo, event, dan transaksi) **wajib terikat ke `tenant_id`** dan tidak pernah bocor lintas tenant.
   * Setiap query `SELECT`, `UPDATE`, dan `DELETE` di repository `pgx/v5` wajib menyertakan filter `tenant_id` dari JWT/API Key context—kecuali untuk Super Developer (`role_id = 99`) pada operasi lintas-tenant eksplisit.
2. **Semantik `NullMeansAll` (`t_user_scope`):**
   * Nilai `NULL` pada `entity_id`, `branch_id`, atau `outlet_id` di `public.t_user_scope` berarti akses penuh ke seluruh sub-unit di bawah level induknya **di dalam `tenant_id` yang sama**.
3. **Evolusi Skema Aditif:**
   * Perluasan tabel warisan (*legacy*) wajib menggunakan `ADD COLUMN IF NOT EXISTS` dan pasangan migrasi simetris (`.up.sql` & `.down.sql`) dalam blok `BEGIN; ... COMMIT;`.

---

## 3. Aturan Bisnis & Keamanan yang Tidak Boleh Dilanggar

1. **Isolasi Peran Numerik (`role_id`):**
   * `role_id = 99` (**Developer / Super Admin**): Satu-satunya peran yang dapat mengelola lintas tenant, mengakses Developer SQL Console, Reset Transaksi (`ALLOW_DEV_DANGER_TOOLS=true`), dan mengelola role `99`.
   * `role_id = 1` (**Administrator**): Mengelola operasional, master data, user/role non-developer, laporan, dan API Key integrasi **di dalam tenant miliknya**.
   * `role_id = 2` (**Kasir**): Ditolak mutlak (`403`) dari manajemen user/role/menu/teknis; hanya mengakses POS, sesi kasir miliknya, dan perangkat lokal.
2. **Scan Barcode Ketat:** `GET /api/v1/pos/products/scan` hanya mencocokkan `t_produk.kode_barcode` (`status_aktif = 'Y'`), mendukung `qty*barcode`, tanpa *fallback* ke `kode_isbn` atau `kode_produk`.
3. **Order-Independent Reactive Repricing (`repricing_engine.go`):** Evaluasi 2 tahap (Tahap 1 item-level + *auto-split* kuota karyawan `40%/30%` + Tier 2/slab + BOGO; Tahap 2 invoice-level *compounding* dengan `excluded_targets`).
4. **Cash-Only Rounding:** Pembulatan nominal (`rounding_amount`) **hanya** berlaku pada pembayaran Tunai (`CASH`); non-tunai wajib eksak hingga Rp 1.
5. **Integritas Transaksi & Komisi PIC:** `CreateFinalSale` dan `VoidSale` berjalan atomik dalam `database.WithTx` (`SELECT ... FOR UPDATE` pada stok). *Snapshot* komisi PIC ditulis **setelah** `INSERT INTO public.t_penjualan_master`. Zona waktu bisnis konsisten **WIB (`Asia/Jakarta`)**.
6. **Anomali Tipe Data PostgreSQL Aktual:**
   * `t_sesi_kasir.user_id` bertipe `VARCHAR(50)` sedangkan `t_user.user_id` & `t_user_scope.user_id` bertipe `INTEGER` — selalu konversi eksplisit (`BTRIM(user_id::text)` / `strconv.FormatInt`).
   * `t_user.password` (`varchar`) vs `password_hash` (`text`) — gunakan cast `$n::varchar` dan `$n::text`.
   * `t_user.active` bertipe `CHAR(1)` berisi `'1'` atau `'Y'`.

---

## 4. Standar Modularitas & Gerbang Verifikasi Wajib

* **Anti God-File:** Pertahankan struktur modular hasil refactoring Fase 4A–4K (< 500–600 baris per file, terpisah berdasarkan domain bisnis).
* **Frontend Standard:** Gunakan 3 template utama (`FormTemplateMaster`, `FormTemplateMasterDetail`, `FormTemplateMasterDetailListNoDetail`), komponen `common/` & `layout/`, *barrel re-export* `web-pos/src/lib/backofficeApi.ts`, serta **Standar Cetak Dokumen Resmi** melalui `PrintDocumentViewer` + `resolveDocumentLetterhead()` (`web-pos/src/lib/documentPrintStandard.ts`) yang mendukung `A4_PORTRAIT`, `A4_LANDSCAPE`, `A5_LANDSCAPE`, `A5_ROTATED`, Kop Surat Organisasi (*Outlet → Branch → Entity/PT → Holding*), kolom TTD terstruktur, dan audit footer WIB.
* **Verifikasi Wajib Sebelum Selesai:**
  * Backend Go: `go vet ./...`, `go build ./...`, `go test -count=1 ./...`
  * Frontend Web POS: `npm run build`

<!-- BRANCH_ACCOUNTING_POLICY -->
---

## Aturan Branch Kerja & Evaluasi (`accounting`)

1. **Branch Acuan Utama:** Seluruh proses *review* kode, pengukuran perilaku aplikasi, audit SQL/API, dan *push* GitHub untuk pengembangan modul Akuntansi & *Code Master* (`t_lookup` / `t_app_config`) **wajib merujuk pada branch `accounting` (`origin/accounting`)**.
2. **Pengecekan Sebelum Eksekusi Git:** Sebelum menjalankan `.\git-push.ps1`, pastikan `git branch --show-current` bernilai `accounting` (bukan `main` maupun variasi kapital `Accounting`).
3. **Referensi Arsitektur Terkait:**
   * Skema & laporan Akuntansi Enterprise: `docs/01-architecture/accounting-enterprise-schema-and-reports.md`
   * Arsitektur Konfigurasi Dinamis & *Code Master*: `docs/01-architecture/dynamic-code-master-architecture.md`
