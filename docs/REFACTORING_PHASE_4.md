# Dokumentasi Dekomposisi Modular (*God-File Refactoring*) — SYSPro POS

**Proyek:** SYSPro Point of Sales (`backend-go` + `web-pos`)  
**Cakupan:** Fase 4A s/d Fase 4K (Penuntasan seluruh *god-file* Tier S, Tier A, serta sebagian Tier B)  
**Tanggal Kompilasi:** 30 November 2026

---

## 1. Prinsip Arsitektur & Standar Refactoring

Seluruh dekomposisi dijalankan bertahap per file dengan empat aturan ketat untuk mencegah regresi pada jalur transaksi kasir, stok, dan hak akses:

* **Nol *Breaking Change*:** Di sisi Go, pemecahan dilakukan dalam *package* yang sama (`package service` dan `package postgres`) tanpa mengubah *method signature* publik. Di sisi TypeScript/React, komponen halaman/modal tetap mempertahankan nama ekspor dan *props* semula, sementara `backofficeApi.ts` diubah menjadi *barrel re-export* sehingga seluruh import lintas halaman tetap valid.
* **Pemisahan Berdasarkan Domain Bisnis:** Modul dipecah menurut tanggung jawab fungsional (misal *checkout* vs *hold/void* vs *query*, atau *tab* vs *modal* vs *helpers*), bukan berdasarkan urutan sprint pengerjaan.
* **Pembersihan Kode Mati:** Blok kode lama yang dikomentari dihapus penuh karena riwayat kode sudah terlindungi oleh Git, memangkas ukuran file dan mempercepat *language server* TypeScript/Go.
* **Verifikasi & Checkpoint Git per Fase:** Setiap fase wajib lolos kompilasi (`go vet ./...`, `go build ./...`, `go test -count=1 ./...` untuk backend; `npm run build` untuk frontend) dan dikunci dalam satu commit terpisah sebelum membuka target berikutnya.

---

## 2. Peta Dekomposisi Backend Go (`backend-go/`)

| Fase | File Asal (Sebelum) | File Modular Hasil Pemecahan | Tanggung Jawab Utama |
| :--- | :--- | :--- | :--- |
| **4A** | `internal/service/repricing_engine.go` (2.271 baris / 78,5 KB) | • `repricing_engine.go`<br>• `repricing_tier2.go`<br>• `repricing_bogo.go`<br>• `repricing_helpers.go` | Orkestrator `Reprice` & fiskal/CFD; pemecahan segmen *slab/quota* & pemicu Tier 2 dinamis; matcher produk/pelanggan/BOGO/*cross-sell*/prompt upsell; kandidat diskon, *compounding*, audit log, dan *cash-only rounding*. |
| **4B** | `internal/repository/postgres/backoffice_repo.go` (2.372 baris / 81,5 KB) | • `backoffice_repo.go`<br>• `dashboard_report_repo.go`<br>• `product_backoffice_repo.go`<br>• `outlet_pameran_repo.go`<br>• `discount_event_repo.go`<br>• `user_role_repo.go` | Struct inti `BackofficeRepository`; dashboard, penjualan pameran, laporan penjualan & supplier; CRUD produk & gambar; CRUD pameran & outlet; aturan diskon (termasuk kolom Tier 2) & event multi-sesi; hierarki organisasi, user/scope/kredensial, dan CRUD role RBAC. |
| **4H** | `internal/repository/postgres/sales_repo.go` (1.498 baris / 44,3 KB) | • `sales_repo.go`<br>• `sales_checkout_repo.go`<br>• `sales_hold_void_repo.go`<br>• `sales_query_repo.go` | Struct `SalesRepository`, nomor faktur atomik (`pg_advisory_xact_lock`), mutasi stok `FOR UPDATE` & utilitas; `CreateFinalSale` + helper *snapshot* komisi PIC, log diskon, CRM loyalty & sesi kasir; `CreateHoldSale`, `ListHeldSales`, `VoidSale` (+ *rollback* stok); `GetSaleByCode` & loader detail/payment/diskon. |

---

## 3. Peta Dekomposisi Frontend Web POS (`web-pos/`)

| Fase | File Asal (Sebelum) | Struktur Modular Baru | Tanggung Jawab Utama |
| :--- | :--- | :--- | :--- |
| **4C** | `src/pages/POSCashierPage.tsx` (5.747 baris / 260,3 KB; 3.447 baris kode mati) | • `src/hooks/useCartRepricingSync.ts`<br>• `src/components/pos/CashierTopBar.tsx`<br>• `src/components/pos/CashierBottomBars.tsx`<br>• `src/pages/POSCashierPage.tsx` | Pembersihan 3.447 baris komentar lama; ekstraksi sinkronisasi `reprice` *debounced* & *abort-safe*; header kokpit kasir; *sticky checkout bar* mobile/tablet & *shortcut footer* desktop (melengkapi panel katalog, tabel keranjang, sidebar, dan modal utilitas). |
| **4D** | `src/components/PaymentModal.tsx` (1.791 baris / 83,6 KB) | `src/components/pos/payment/`:<br>• `paymentHelpers.ts`<br>• `PaymentLeftSummaryColumn.tsx`<br>• `PaymentMethodPanels.tsx`<br>• `PostCheckoutReceiptView.tsx`<br>• `src/components/PaymentModal.tsx` | Kalkulasi *cash-only rounding* (`applyCashRoundingClient`) & label metode; ringkasan 2-tahap, *redeem* poin/cashback & daftar *split legs*; 4 panel kanan (Tunai/numpad, Deduksi potong gaji, QRIS dinamis, Bank/EDC/Transfer); struk pasca-checkout, bukti HRD, QR E-Receipt & WhatsApp 1-klik. |
| **4E** | `src/pages/backoffice/UsersRbacPage.tsx` (1.854 baris / 87,6 KB) | `src/components/backoffice/users/`:<br>• `usersRbacHelpers.ts`<br>• `UsersMasterGrid.tsx`<br>• `UserDetailAndRolesSection.tsx`<br>• `UserFormSection.tsx`<br>• `ResetCredentialsModal.tsx`<br>• `src/pages/backoffice/UsersRbacPage.tsx` | Generator PIN 6 digit & *password strength*; 5 kartu KPI interaktif, filter & master grid responsif; panel detail `t_user_scope` & matriks 9 izin `t_user_role`; form tambah/edit user + builder scope *NullMeansAll*; modal mandiri reset password/PIN. |
| **4F** | `src/pages/backoffice/SalesReportPage.tsx` (1.614 baris / 87,8 KB) | `src/components/backoffice/reports/`:<br>• `salesReportHelpers.ts`<br>• `SalesProfitTab.tsx`<br>• `DeduksiReportTab.tsx`<br>• `EventCommissionsTab.tsx`<br>• `SalesReportDrilldownDrawer.tsx`<br>• `src/pages/backoffice/SalesReportPage.tsx` | Tipe & pencocokan alias metode bayar; tab Penjualan & Profit (KPI, metode bayar, tren harian, Top 20 produk); tab Rekap Potong Gaji HRD; tab Komisi PIC Event + *settlement*; *slide-over drawer* drilldown 2-level (daftar faktur → rincian item + sorotan `PRODUK TARGET` + ekspor Excel). |
| **4G** | `src/pages/backoffice/InventoryOpsPage.tsx` (1.597 baris / 81,1 KB) | • `src/pages/backoffice/InventoryOpsPage.tsx` (46 baris bersih) | Pembersihan ~95% kode lama yang dikomentari; mempertahankan dispatcher `lazy()` ke 5 sub-komponen di `components/backoffice/inventory/`. |
| **4I** | `src/lib/backofficeApi.ts` (1.681 baris / 54,4 KB) | `src/lib/backoffice/`:<br>• `client.ts`<br>• `salesReportApi.ts`<br>• `inventoryMasterApi.ts`<br>• `promoEventApi.ts`<br>• `usersOrgRbacApi.ts`<br>• `cfdSettingsDevApi.ts`<br>• `src/lib/backofficeApi.ts` (*barrel*) | `boFetch` (auto-clear JWT > 6 KB / HTTP 431); pemisahan seluruh kontrak tipe TypeScript & endpoint HTTP ke 5 domain bisnis dengan *re-export* penuh di `backofficeApi.ts`. |
| **4J** | `src/pages/backoffice/RoleAccessMatrixPage.tsx` (1.355 baris / 58,4 KB) | `src/components/backoffice/rbac/`:<br>• `roleAccessHelpers.ts`<br>• `RolePortalModeCard.tsx`<br>• `RoleMenuTreeMatrix.tsx`<br>• `RoleEditorModal.tsx`<br>• `src/pages/backoffice/RoleAccessMatrixPage.tsx` | Konstanta `DEV_ONLY`/`ADMIN_ONLY` & preset role; kartu pemilih *Portal Access Mode* (`BOTH` / `BACKOFFICE_ONLY` / `CASHIER_ONLY`) & *default landing*; tabel hierarki tree menu `t_menu` × `t_role_menu_access` + salin role; modal CRUD role `t_user_role`. |
| **4K** | `src/components/backoffice/CFDSettingsStudio.tsx` (1.316 baris / 66,0 KB) | `src/components/backoffice/cfd/`:<br>• `CFDMediaPlaylistTab.tsx`<br>• `CFDTickerBroadcastTab.tsx`<br>• `CFDPreviewFeedbackTab.tsx`<br>• `src/components/backoffice/CFDSettingsStudio.tsx` | Form upload/YouTube/URL, targeting *NullMeansAll*, *dayparting*, & playlist *drag-and-drop*; manajemen *running text ticker* & broadcast standby; pengaturan interval/QR E-Receipt, skor rating pelanggan, & *live iframe preview* (berdampingan dengan `CFDTemplateStudioPanel.tsx`). |

---

## 4. Perbaikan Kritis, Prosedur Verifikasi & Roadmap Tersisa

### Perbaikan Bug & Kualitas yang Ikut Diselesaikan
* **Urutan *Snapshot* Komisi PIC Event (`sales_checkout_repo.go`):** Blok `SAVEPOINT sp_pic_commission` yang sebelumnya berjalan *sebelum* `INSERT INTO public.t_penjualan_master` (sehingga selalu meng-update 0 baris) telah dipindahkan ke *setelah* `INSERT` master agar `pic_event_id`, `pic_commission_pct`, dan `pic_commission_amount` tercatat permanen di transaksi.
* **Encoding UTF-8 & Alert Tier 2 (`POSCashierPage.tsx`):** Seluruh karakter *mojibake* (`â€”`, `â€¢`, `â†’`, `â†‘â†“`) dipulihkan ke UTF-8 asli (`—`, `•`, `→`, `↑↓`), serta alert bertipe `TIER_SPLIT` dari `repricing_tier2.go` kini mendapat pewarnaan khusus di layar kasir.
* **Validasi Inline Modal Reset Kredensial (`ResetCredentialsModal.tsx`):** Pesan error validasi password/PIN kini tampil langsung di dalam modal agar tidak tertutup lapisan *backdrop*.
* **Konsistensi Keamanan & Fiskal:** Isolasi peran numerik `role_id = 99` (Developer), pembatasan menu `DEV_ONLY`/`ADMIN_ONLY`, serta aturan *Cash-Only Rounding* (pembulatan hanya pada komponen tunai, non-tunai tetap eksak Rp 1) dijaga identik di seluruh pecahan modul.

### Prosedur Verifikasi Standar
```powershell
# 1. Verifikasi Backend Go
cd D:\AntiGravity\syspro-pos-platform-gemini\backend-go
go vet ./...
go build ./...
go test -count=1 ./...

# 2. Verifikasi Frontend Web POS
cd D:\AntiGravity\syspro-pos-platform-gemini\web-pos
npm run build
```

### Roadmap Sisa Tier B (Fase 4L+)
* **Frontend:** `CustomerDisplayPage.tsx` (1.277 baris aktif), `HardwareSettingsPanel.tsx` (1.241 baris aktif), `PrintTagPricePage.tsx` (897 baris), `MasterProductsPage.tsx` (897 baris), `MainLayout.tsx` (884 baris), dan `SuperAdminConsolePanel.tsx` (832 baris).
* **Backend & Kebersihan Penamaan:** Pemecahan `backend-go/internal/domain/backoffice.go` (1.000 baris aktif) sesuai domain repository, serta penggantian nama file berbasis sprint (`paket_b_handler.go`, `paket_bc_handler.go`, `paket_b_ops_repo.go`, `paket_bc_domain.go`) ke nama domain bisnis.