# Indeks Dokumentasi Teknis — SYSPro Point of Sales

Seluruh dokumentasi proyek diklasifikasikan ke dalam **3 kategori utama** agar mudah dirawat oleh tim developer maupun dirujuk otomatis oleh agen AI (**Antigravity**).

---

## 01. Arsitektur, Skema Database & Refactoring (`docs/01-architecture/`)

* **[`system-blueprint-and-migration.md`](01-architecture/system-blueprint-and-migration.md)**
  Spesifikasi arsitektur target (`backend-go`, `web-pos`, `mobile-pos`, `print-bridge`), referensi migrasi `PointOfSales2022WebApiCorlabVer2NullMeansAll`, catatan anomali tipe data PostgreSQL aktual, daftar migrasi SQL aditif (`000001`–`000024`), serta pemetaan lengkap menu `public.t_menu` → `web_route`.
* **[`modular-refactoring-history.md`](01-architecture/modular-refactoring-history.md)**
  Peta dekomposisi modular (*god-file refactoring* Fase 4A–4K) untuk `repricing_engine.go`, `backoffice_repo.go`, `sales_repo.go`, `POSCashierPage.tsx`, `PaymentModal.tsx`, `UsersRbacPage.tsx`, `SalesReportPage.tsx`, `InventoryOpsPage.tsx`, `backofficeApi.ts`, `RoleAccessMatrixPage.tsx`, dan `CFDSettingsStudio.tsx`.
* **[`hris-dual-track-users-and-pic-architecture.md`](01-architecture/hris-dual-track-users-and-pic-architecture.md)**
  Dokumentasi lengkap implementasi sinkronisasi otomatis HRIS (`emp_mstr` → `t_customer`), manajemen pengguna *Dual-Track* (`EMPLOYEE` / `OUTSOURCE` / `SYSTEM` di `t_user`), standarisasi skema & CRUD Master PIC Event / Pembawa Rombongan (`t_sales`), serta rekap migrasi `000020`–`000024`.
* **[`event-calendar-wisata-quran-cms-and-promo-architecture.md`](01-architecture/event-calendar-wisata-quran-cms-and-promo-architecture.md)**
  Kompilasi lengkap arsitektur **Kalender Event & Promosi Terpadu**, **Landing Page Publik Wisata Qur'an (`/wisata-quran`)**, **CMS Konten LP**, publikasi promo `t_promotion` (BOGO/Diskon/Voucher), *Reschedule* 2 arah, *Blackout Dates*, hari operasional & sesi malam dinamis, serta mode **Reservasi VIP** (migrasi `000043`–`000046`).
* **[`ui-design-system-and-audit.md`](01-architecture/ui-design-system-and-audit.md)**
  Audit menyeluruh 24 dokumen Markdown & 87 file UI Backoffice serta standar resmi **SYSPro UI Design System** (`web-pos/src/components/ui/`): katalog ikon semantik (`AppIcon`), kontrol CRUD & aksi baris (`CrudButton`, `RowActionGroup`, `ConfirmDialog`), `StatusBadge`, `FeedbackAlert`, `StatCard`, `ModalDialog`, `FilterToolbar`, `DataGridTable`, dan peta jalan migrasi bertahap.
* **[`erp-expansion-media-o2c-p2p-architecture.md`](01-architecture/erp-expansion-media-o2c-p2p-architecture.md)**
  Arsitektur ekspansi ERP pada branch `erp` (migrasi `000099`–`000104`): **Dynamic Multi-Provider Media Storage**, **ERP Fase 1** (Approval/DocFlow/Credit), **Fase 2 O2C B2B**, **Fase 3 P2P Lengkap**, **Fase 4 WMS Enterprise** (Lot/FEFO, ATP, Putaway/QC, Bin Move, Wave & Auto-PR), serta **Fase 5 Finance & Controlling** (Budget/Variance, Bank CSV/MT940 Auto-Reconcile, Inter-Company/Konsolidasi & Tax Center).

---

## 02. Kontrak API & Integrasi Eksternal (`docs/02-api-integrations/`)

* **[`pos-and-backoffice-api.md`](02-api-integrations/pos-and-backoffice-api.md)**
  Kontrak lengkap seluruh endpoint REST API dan WebSocket:
  * **Bagian 1:** Pondasi, Auth, Compact JWT (`mp` bitmask), RBAC, Sesi Kasir (`t_sesi_kasir`), & Customer Display WS (`/ws/display/:terminal_id`).
  * **Bagian 2:** Core POS Engine (Scan Barcode `qty*barcode`, Reactive Repricing 6-tabel, QRIS EMVCo CRC16-CCITT, Checkout Atomik, Hold/Recall, Void + Rollback Stok).
  * **Bagian 3:** Backoffice Dinamis (`t_menu`), `frmPenjualanPameran`, Company Setup (`NullMeansAll`), Pembayaran Dinamis (`t_pay_methode`), Bank/QRIS (`t_bank`), Stok, Laporan, & System Logs.
* **[`open-integration-hub-hris.md`](02-api-integrations/open-integration-hub-hris.md)**
  Spesifikasi arsitektur **Open Integration Hub (Multi-Tenant API-First)** untuk menghubungkan sistem pihak ketiga (HRIS, ERP, E-Commerce, CRM) melalui autentikasi `X-API-Key` per `tenant_id`, idempotensi `X-Idempotency-Key`, sinkronisasi karyawan aktif/resign HRIS (`POST /api/v1/integrations/hris/employees/sync`), dan *outbound webhook* transaksi deduksi potong gaji.

---

## 03. Operasional, Git & Rilis Produksi (`docs/03-operations-deploy/`)

* **[`git-workflow-and-commit.md`](03-operations-deploy/git-workflow-and-commit.md)**
  Aturan keamanan `.gitignore`, standar *Conventional Commits*, perintah Git harian, dan skrip PowerShell otomatis untuk verifikasi + *staging guard* + *push* ke GitHub.
* **[`production-deploy-and-distribution.md`](03-operations-deploy/production-deploy-and-distribution.md)**
  Pemisahan environment `DEV` vs `PROD`, skrip PowerShell lengkap 6-tahap untuk kompilasi binary Go (`linux/amd64`), Print Bridge Windows & macOS (`.zip` berizin `0755`), build frontend `web-pos`, pengemasan `dist/`, serta aktivasi rilis di server Linux Virtualmin (`syspropos.sygmacorp.com`).

### 05. Panduan Pengguna & Help Center (`docs/05-user-guides/`)
* **[Panduan Pengguna Final — 8 Modul (Migrasi s/d `000104`)](05-user-guides/README.md)** — Kasir POS, Supervisor & Keamanan 2-Lapis, Master/Promo ROI 7-Tab/Wisata Quran CMS, Gudang/SCM/Settlement, Admin/Gateway/Desainer Dokumen/RBAC 9-Role (`000053`), Hardware/CFD/Badge Versi, **[Portal Supplier B2B](05-user-guides/07-panduan-portal-supplier-b2b.md)**, serta **[ERP: Approval, O2C, P2P, WMS, Finance Controlling & Media Storage](05-user-guides/08-panduan-erp-approval-o2c-p2p-media.md)** — tersinkronisasi 1:1 dengan `/help/`.

---

<!-- UPDATE-2026-12-09 -->
## Pembaruan Dokumentasi & Kebijakan (9 Desember 2026)

* **[01-architecture/changelog-2026-12-09-thermal-receipt-and-cashier-policy.md](01-architecture/changelog-2026-12-09-thermal-receipt-and-cashier-policy.md)** — Dokumentasi teknis lengkap: Printout Thermal Metode Pembayaran + Bank, Template Struk Global Audit, Penyatuan `frmSettingToko`, Modal Diskon/Ubah Harga, dan Middleware Kebijakan Kasir.
* **[04-security/kebijakan-operasional-kasir-dan-audit-struk.md](04-security/kebijakan-operasional-kasir-dan-audit-struk.md)** — Kebijakan resmi operasional kasir (`frmSettingCashier`), otorisasi PIN Atasan, dan standar audit dokumen struk.
* **[05-user-guides/](05-user-guides/README.md)** — Modul 01, 02, 05, dan 06 telah diperbarui mengikuti alur aplikasi per 9 Desember 2026.
