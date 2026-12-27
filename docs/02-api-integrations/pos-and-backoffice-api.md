# Kontrak REST API & WebSocket — SYSPro Point of Sales

**Base URL:** `/api/v1`  
Seluruh endpoint terproteksi mewajibkan header `Authorization: Bearer <access_token>` (Compact JWT `< 4 KB` dengan bitmask 4-bit `mp` dan konteks multi-tenant `tenant_id`).  
Pemisahan hak akses mengikuti **Role Isolation numerik**:
* **`role_id = 99` (Developer / Super Admin):** Akses penuh lintas-tenant, System Log, Developer Console, dan pengelolaan role `99`.
* **`role_id = 1` (Administrator):** Akses operasional & manajemen user/role/menu non-developer **di dalam tenant miliknya**.
* **`role_id = 2` (Kasir):** Akses penuh endpoint `/api/v1/pos/*`, ditolak (`403 FORBIDDEN`) dari manajemen user, role, menu, organisasi, dan pengaturan teknis.

---

## 1. Health Check, Autentikasi & RBAC

| Method | Endpoint | Auth | Keterangan |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | Status server & latency `pgxpool.Ping` (menyembunyikan `app_env` & `database.name` saat `APP_ENV=production`). |
| `POST` | `/api/v1/auth/login` | Public | Login kredensial `t_user`, mengembalikan `access_token`, `refresh_token`, `is_super_admin`, `role`, `scopes`, `menus`, `accessible_outlets`, dan `accessible_pameran`. |
| `POST` | `/api/v1/auth/refresh` | Public | Validasi refresh token dan penerbitan pasangan token baru. |
| `GET` | `/api/v1/auth/me` | JWT | Profil user aktif terbaru, `tenant_id`, `scopes`, `menus` RBAC, dan unit akses. |
| `POST` | `/api/v1/auth/verify-pin` | JWT | Verifikasi `pin_code` 6-digit supervisor/admin aktif beserta izin `t_user_role` (mis. `can_cancel_transaction`). |

---

## 2. Sesi Kasir (`public.t_sesi_kasir`) & Customer Display WebSocket

| Method | Endpoint Utama | Alias | Keterangan |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/pos/session/current` | `/api/v1/sessions/active` | Cek sesi `OPEN` user (`strconv.FormatInt(userID, 10)`) + aturan `use_sesi_kasir`. |
| `POST` | `/api/v1/pos/session/open` | `/api/v1/sessions/open` | Buka sesi kasir baru (`kode_cabang`, `modal_awal`), anti-duplikasi dengan `FOR UPDATE`. |
| `POST` | `/api/v1/pos/session/close` | `/api/v1/sessions/:id/close` | Tutup sesi atomik (`FOR UPDATE`), hitung `expected_cash`, `selisih`, dan payload `closing_receipt`. |
| `WS` | `/ws/display/:terminal_id` | — | Saluran real-time Customer Display (`CONNECTED`, `UPDATE_CART`, `SHOW_QRIS`, `HIDE_QRIS`, `TX_DONE`). |

---

## 3. Core POS Operasional (`/api/v1/pos/*`)

| Method | Endpoint | Otorisasi | Keterangan |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/pos/products/scan` | JWT | Scan ketat 100% via `t_produk.kode_barcode` (`status_aktif = 'Y'`), mendukung multiplier `qty*barcode`. |
| `GET` | `/api/v1/pos/products/search` | JWT | Pencarian katalog produk aktif & stok lokasi (`t_stok_lokasi`). |
| `GET` | `/api/v1/pos/customers/search` | JWT | Cari member/pelanggan/karyawan via No. HP (`08...` ↔ `628...`), kode/NIK, atau nama + tier `t_membership`. |
| `POST` | `/api/v1/pos/customers/quick-add` | JWT | Normalisasi HP `08`→`628`, cek duplikat, generate `CST-yyMMxxxxx`, simpan ke `t_customer` + tier `Basic`. |
| `GET` | `/api/v1/pos/payment-config` | JWT | Metode bayar aktif (`t_pay_methode.payment_active='Y'`), bank/QRIS aktif (`t_bank`), & 111 kode bank (`t_bank_kode`). |
| `GET` | `/api/v1/pos/sales-context` | JWT | `sales_types` (`Store` default, `Event`, `Exhibition`), event aktif (`event_end_date >= CURRENT_DATE`), PIC (`t_sales`), & promo aktif. |
| `POST` | `/api/v1/pos/events/check-session` | JWT | Aktifkan event `Perencanaan` yang sudah masuk `event_start_date` dan belum melewati `event_end_date`. |
| `POST` | `/api/v1/pos/cart/reprice` | JWT | Repricing idempoten & *order-independent* 2-tahap (Item-level, kuota karyawan `40%/30%`, Tier 2/slab, BOGO, Cross-Sell, Invoice compounding, & `upsell_prompts`). |
| `POST` | `/api/v1/pos/qris/generate` | JWT | Generator QRIS EMVCo dinamis (Tag `01=12`, Tag `54`, CRC16-CCITT) + broadcast `SHOW_QRIS`. |
| `POST` | `/api/v1/pos/transactions` | JWT + `X-Idempotency-Key` | Checkout atomik (`WithTx`): single/split payment, validasi karyawan untuk `deduksi`, potong stok (`FOR UPDATE`), simpan faktur `PJL-yyMMxxxxx`, snapshot komisi PIC, & poin loyalty. |
| `POST` / `GET` | `/api/v1/pos/transactions/hold` | JWT | Simpan dan muat kembali transaksi tunda (`status = 'H'`). |
| `POST` | `/api/v1/pos/transactions/:id/void` | JWT | Pembatalan transaksi (`status = 'C'`), audit `t_transaction_cancel`, & *rollback* stok atomik. |
| `POST` | `/api/v1/pos/transactions/:id/reprint` | JWT | Cetak ulang struk berurutan (`COPY #1` tanpa PIN; `COPY #2+` wajib PIN Supervisor). |
| `GET` | `/api/v1/pos/transactions/:id/receipt` | JWT | Payload JSON struk untuk Print Bridge & Mobile POS Bluetooth. |

---

## 4. Backoffice Dinamis, Master Data, Promo & Laporan (`/api/v1/backoffice/*`)

| Modul | Method & Endpoint | Otorisasi | Keterangan |
| :--- | :--- | :--- | :--- |
| **Dashboard & Pameran** | `GET /backoffice/dashboard`, `/penjualan-pameran`, `/penjualan-pameran/:id/details` | JWT | Ringkasan omzet & master-detail transaksi pameran dengan filter `NullMeansAll`. |
| **Navigasi & RBAC** | `GET /backoffice/menus/navigation`, `GET/POST/DELETE /backoffice/menus`, `GET/PUT /backoffice/roles/:id/menus` | JWT / `role_id IN (99, 1)` | Pohon menu dinamis `t_menu` (`web_route`) & matriks `t_role_menu_access`. |
| **Organisasi & User** | `GET /backoffice/org-hierarchy`, `POST /org/tenants|entities|branches`, `GET/POST /outlets`, `/pameran`, `GET/POST/DELETE /users` | `role_id IN (99, 1)` / `can_manage_users` | Hierarki 4-tingkat Multi-Tenant, `t_user` (`bcrypt` + PIN 6 digit), & `t_user_scope` (`NullMeansAll`). |
| **Master & Pembayaran** | `GET/POST/PATCH /products`, `/paket`, `/customers`, `/categories`, `/suppliers`, `/banks`, `/payment-methods`, `/bank-codes` | JWT / `can_manage_inventory` / `role_id IN (99, 1)` | Master produk + gambar, paket bundling, pelanggan/karyawan, bank QRIS, & metode bayar dinamis. |
| **Promo & Event** | `GET/POST/PATCH /promotion-programs`, `/promos`, `/events` | JWT / `can_give_discount` | Skema promosi 6-tabel (`t_promotion*`), aturan diskon Tier 2 (`t_discount_rules`), & event multi-sesi (`t_event`). |
| **Stok & Laporan** | `GET/POST /stock-report`, `/stock-opname`, `/stock-history`, `/purchases`, `/returns`, `/reports/sales`, `/reports/deduksi`, `/reports/commissions` | JWT / `can_view_reports` / `role_id IN (99, 1)` | Stok lokasi, opname, pembelian, retur, laporan profit/HPP, rekap potong gaji HRD, & settlement komisi PIC. |
| **CFD & Sistem** | `GET/POST /cfd`, `/cfd/ads`, `/cfd/tickers`, `/broadcasts`, `/audit-logs`, `/terminals`, `/system-logs`, `POST /change-password` | `role_id IN (99, 1)` / **`role_id = 99`** | Smart CFD Signage, Audit Trail (`t_audit_log`), dan `system-logs` khusus Developer (`role_id = 99`). |

---

## 5. Penyimpanan Media & Hardcopy Dinamis (`/api/v1/backoffice/media-storage/*` & `/api/v1/erp/attachments`)

| Method | Endpoint | Otorisasi | Keterangan |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/media/:uuid` | Public / Token | Serving media/hardcopy terpadu berdasarkan UUID lampiran aktif. |
| `GET` | `/uploads/*filepath` | Public (Legacy) | Kompatibilitas mundur URL upload lokal lama. |
| `GET` / `POST` | `/api/v1/backoffice/media-storage/profiles` | `role_id IN (99, 1)` | Daftar & simpan profil provider (`LOCAL`, `MINIO`, `RUSTFS`, `S3`, `R2`, `GCS`, `GOOGLE_DRIVE`) dengan enkripsi secret AES-256-GCM. |
| `POST` | `/api/v1/backoffice/media-storage/profiles/:id/activate` | `role_id IN (99, 1)` | Mengaktifkan profil storage sebagai target default tenant. |
| `DELETE` | `/api/v1/backoffice/media-storage/profiles/:id` | `role_id IN (99, 1)` | Menghapus profil storage non-aktif. |
| `POST` | `/api/v1/backoffice/media-storage/profiles/:id/test` | `role_id IN (99, 1)` | Uji koneksi tulis/baca ke profil storage tersimpan. |
| `POST` | `/api/v1/backoffice/media-storage/test-draft` | `role_id IN (99, 1)` | Uji koneksi draft konfigurasi sebelum disimpan ke database. |
| `POST` | `/api/v1/backoffice/media-storage/migrate` | `role_id IN (99, 1)` | Migrasi massal objek/lampiran antar provider tanpa *downtime*. |
| `GET` / `POST` | `/api/v1/erp/attachments` | JWT (Protected) | Daftar & unggah lampiran hardcopy ke dokumen ERP (`doc_type`, `doc_id`). |
| `DELETE` | `/api/v1/erp/attachments/:uuid` | `role_id IN (99, 1)` | Hapus metadata & objek lampiran ERP. |

---

## 6. ERP Fase 1 — Workflow, Approval, DocFlow & Partner Credit (`/api/v1/erp/workflow/*`)

Seluruh endpoint berada di balik middleware **`RequireBackofficeAccess()`** (Kasir `role_id = 2` ditolak `403`).

| Method | Endpoint | Otorisasi Tambahan | Keterangan |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/erp/workflow/matrix` | Backoffice | Daftar aturan persetujuan (`t_erp_approval_matrix`). |
| `POST` | `/api/v1/erp/workflow/matrix` | `role_id IN (99, 1)` | Buat/ubah aturan matriks persetujuan. |
| `DELETE` | `/api/v1/erp/workflow/matrix/:id` | `role_id IN (99, 1)` | Hapus aturan matriks persetujuan. |
| `POST` | `/api/v1/erp/workflow/matrix/simulate` | Backoffice | Simulasi pencocokan rule approval berdasarkan tipe dokumen & nominal. |
| `GET` / `POST` | `/api/v1/erp/workflow/approvals` | Backoffice | Inbox antrean persetujuan & pengajuan permintaan approval baru. |
| `GET` | `/api/v1/erp/workflow/approvals/:id` | Backoffice | Detail pengajuan beserta log histori approval. |
| `POST` | `/api/v1/erp/workflow/approvals/:id/action` | Backoffice | Eksekusi keputusan (`APPROVE` / `REJECT`). |
| `GET` / `POST` | `/api/v1/erp/workflow/doc-links` | Backoffice | Daftar & tambah tautan relasi antar dokumen (`t_erp_doc_link`). |
| `DELETE` | `/api/v1/erp/workflow/doc-links/:id` | `role_id IN (99, 1)` | Hapus tautan relasi dokumen. |
| `GET` | `/api/v1/erp/workflow/doc-flow` | Backoffice | Graf keterkaitan dokumen hulu–hilir untuk `DocumentFlowDrawer`. |
| `GET` | `/api/v1/erp/workflow/partners/customers` | Backoffice | Daftar profil kredit, TOP, dan NPWP pelanggan. |
| `PUT` | `/api/v1/erp/workflow/partners/customers/:id/credit` | `role_id IN (99, 1)` | Perbarui limit kredit, TOP, *credit hold*, dan NPWP pelanggan. |
| `POST` | `/api/v1/erp/workflow/partners/customers/credit-check` | Backoffice | Cek kelayakan kredit pelanggan terhadap nilai transaksi B2B. |
| `GET` | `/api/v1/erp/workflow/partners/suppliers` | Backoffice | Daftar profil pajak & rekening bank pemasok. |
| `PUT` | `/api/v1/erp/workflow/partners/suppliers/:code/tax-bank` | `role_id IN (99, 1)` | Perbarui NPWP/PKP dan data rekening bank pemasok. |

---

## 7. ERP Fase 2 — Order-to-Cash (O2C) B2B (`/api/v1/erp/o2c/*`)

Seluruh endpoint berada di balik middleware **`RequireBackofficeAccess()`** (Kasir `role_id = 2` ditolak `403`).

| Method | Endpoint | Keterangan |
| :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/erp/o2c/quotations` | Daftar & buat Penawaran Harga B2B (`SQ`). |
| `GET` | `/api/v1/erp/o2c/quotations/:id` | Detail penawaran beserta item. |
| `PATCH` | `/api/v1/erp/o2c/quotations/:id/status` | Perbarui status penawaran (`SENT`, `ACCEPTED`, `REJECTED`, dll.). |
| `POST` | `/api/v1/erp/o2c/quotations/:id/convert-to-so` | Konversi `SQ` menjadi Sales Order (`SO`). |
| `GET` / `POST` | `/api/v1/erp/o2c/orders` | Daftar & buat Sales Order (`SO`). |
| `GET` | `/api/v1/erp/o2c/orders/:id` | Detail Sales Order beserta status pemenuhan. |
| `POST` | `/api/v1/erp/o2c/orders/:id/confirm` | Konfirmasi `SO` (validasi limit kredit pelanggan). |
| `POST` | `/api/v1/erp/o2c/orders/:id/cancel` | Batalkan Sales Order. |
| `GET` / `POST` | `/api/v1/erp/o2c/delivery-orders` | Daftar & buat Surat Jalan Pengiriman (`DO`). |
| `GET` | `/api/v1/erp/o2c/delivery-orders/:id` | Detail Delivery Order. |
| `POST` | `/api/v1/erp/o2c/delivery-orders/:id/ship` | Kirim `DO` & potong stok gudang secara atomik. |
| `POST` | `/api/v1/erp/o2c/delivery-orders/:id/deliver` | Tandai `DO` telah diterima pelanggan (`DELIVERED`). |
| `POST` | `/api/v1/erp/o2c/delivery-orders/:id/create-invoice` | Terbitkan Faktur Piutang (`t_fin_ar_invoice`) terhubung ke `so_id` & `do_id`. |
| `GET` / `POST` | `/api/v1/erp/o2c/returns` | Daftar & buat Retur Penjualan / Credit Note (`CN`). |
| `GET` | `/api/v1/erp/o2c/returns/:id` | Detail Retur Penjualan / CN. |
| `POST` | `/api/v1/erp/o2c/returns/:id/post` | Posting Retur Penjualan / CN (mengembalikan stok bila berlaku). |

---

## 8. ERP Fase 3 — Procure-to-Pay (P2P) Lengkap (`/api/v1/erp/p2p/*`)

Seluruh endpoint berada di balik middleware **`RequireBackofficeAccess()`** (Kasir `role_id = 2` ditolak `403`).

| Method | Endpoint | Keterangan |
| :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/erp/p2p/prs` | Daftar & buat Purchase Requisition (`PR`). |
| `GET` | `/api/v1/erp/p2p/prs/:id` | Detail PR beserta item permintaan. |
| `POST` | `/api/v1/erp/p2p/prs/:id/approve` | Setujui `PR`. |
| `POST` | `/api/v1/erp/p2p/prs/:id/cancel` | Batalkan `PR`. |
| `POST` | `/api/v1/erp/p2p/prs/:id/convert-to-po` | Konversi `PR` langsung menjadi Purchase Order (`PO`). |
| `POST` | `/api/v1/erp/p2p/prs/:id/convert-to-rfq` | Konversi `PR` menjadi permintaan penawaran (`RFQ`). |
| `GET` / `POST` | `/api/v1/erp/p2p/rfqs` | Daftar & buat `RFQ`. |
| `GET` | `/api/v1/erp/p2p/rfqs/:id` | Detail `RFQ`, daftar item, dan matriks komparasi penawaran vendor. |
| `POST` | `/api/v1/erp/p2p/rfqs/:id/quotes` | Tambah penawaran harga vendor pada `RFQ`. |
| `POST` | `/api/v1/erp/p2p/rfqs/:id/award` | Tetapkan vendor pemenang & terbitkan `PO` otomatis. |
| `GET` / `POST` | `/api/v1/erp/p2p/returns` | Daftar & buat Retur Pembelian / AP Debit Note (`RTV / DN`). |
| `GET` | `/api/v1/erp/p2p/returns/:id` | Detail `RTV / DN`. |
| `POST` | `/api/v1/erp/p2p/returns/:id/post` | Posting `RTV / DN` (opsi potong stok gudang). |
| `GET` / `POST` | `/api/v1/erp/p2p/landed-costs` | Daftar & buat voucher alokasi Landed Cost (`LC`) pada GRN. |
| `GET` | `/api/v1/erp/p2p/landed-costs/:id` | Detail voucher Landed Cost & rincian alokasi per item. |
| `POST` | `/api/v1/erp/p2p/landed-costs/:id/post` | Posting alokasi Landed Cost (`BY_VALUE` / `BY_QTY`) eksak hingga sen. |

---

## 9. ERP Fase 4 — WMS Enterprise (`/api/v1/erp/wms/*`)

Seluruh endpoint berada di balik middleware **`RequireBackofficeAccess()`** (Kasir `role_id = 2` ditolak `403`).

| Method | Endpoint | Keterangan |
| :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/erp/wms/lots` | Daftar lot/batch/expiry (urut FEFO) & tambah/sesuaikan saldo lot. |
| `PATCH` | `/api/v1/erp/wms/lots/:id/qc` | Ubah status QC lot (`AVAILABLE`, `QUARANTINE`, `BLOCKED`, `EXPIRED`). |
| `GET` | `/api/v1/erp/wms/atp` | Ringkasan Available-to-Promise (ATP) per gudang & SKU. |
| `GET` / `POST` | `/api/v1/erp/wms/reservations` | Daftar & kunci reservasi stok ATP untuk dokumen sumber. |
| `POST` | `/api/v1/erp/wms/reservations/:id/release` | Lepas/selesaikan reservasi kembali ke ATP. |
| `GET` / `POST` | `/api/v1/erp/wms/putaway` | Daftar & buat antrean Putaway & pemeriksaan QC barang masuk. |
| `POST` | `/api/v1/erp/wms/putaway/:id/complete` | Selesaikan Putaway/QC (`PASSED`, `QUARANTINE`, `REJECTED`). |
| `GET` / `POST` | `/api/v1/erp/wms/bin-moves` | Histori & eksekusi mutasi stok antar rak/bin (`MOVE`). |
| `GET` / `POST` | `/api/v1/erp/wms/waves` | Daftar & buat Wave Pick/Pack dengan alokasi otomatis `FEFO` / `FIFO`. |
| `GET` | `/api/v1/erp/wms/waves/:id` | Detail Wave beserta alokasi batch/bin dan item `SHORT`. |
| `POST` | `/api/v1/erp/wms/waves/:id/confirm` | Konfirmasi aksi wave (`PICK`, `PACK`, `COMPLETE`). |
| `GET` / `POST` | `/api/v1/erp/wms/replenishment/rules` | Daftar & simpan aturan Min/Max/Reorder per SKU/gudang. |
| `DELETE` | `/api/v1/erp/wms/replenishment/rules/:id` | Hapus aturan replenishment. |
| `GET` | `/api/v1/erp/wms/replenishment/suggestions` | Scan SKU dengan ATP di bawah `min_qty`. |
| `POST` | `/api/v1/erp/wms/replenishment/generate-pr` | 1-klik terbitkan dokumen `PR` (`DRAFT`) dari saran replenishment. |

---

## 10. ERP Fase 5 — Finance & Controlling (`/api/v1/erp/controlling/*`)

Seluruh endpoint berada di balik middleware **`RequireBackofficeAccess()`** (Kasir `role_id = 2` ditolak `403`).

| Method | Endpoint | Keterangan |
| :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/erp/controlling/budgets` | Daftar & buat anggaran tahunan per entitas/akun COA. |
| `GET` | `/api/v1/erp/controlling/budgets/:id` | Detail anggaran beserta alokasi bulanan `m01`–`m12`. |
| `PATCH` | `/api/v1/erp/controlling/budgets/:id/status` | Ubah status anggaran (`APPROVED`, `LOCKED`, `CANCELLED`). |
| `GET` | `/api/v1/erp/controlling/budgets/:id/variance` | Laporan realisasi GL vs Budget & persentase utilisasi. |
| `GET` | `/api/v1/erp/controlling/bank-statements` | Daftar statement rekening koran terimpor. |
| `GET` | `/api/v1/erp/controlling/bank-statements/:id` | Detail mutasi rekening koran & status pencocokan. |
| `POST` | `/api/v1/erp/controlling/bank-statements/import` | Impor statement bank format `CSV` atau `SWIFT MT940`. |
| `POST` | `/api/v1/erp/controlling/bank-statements/:id/auto-reconcile` | Jalankan pencocokan otomatis terhadap jurnal kas/bank GL (skor `>= 80`). |
| `POST` | `/api/v1/erp/controlling/bank-statements/lines/:line_id/match` | Tandai baris statement (`MANUAL_MATCHED`, `IGNORED`, `UNMATCHED`). |
| `GET` / `POST` | `/api/v1/erp/controlling/intercompany` | Daftar & buat transaksi Inter-Company antar PT (auto-mirror outbox). |
| `POST` | `/api/v1/erp/controlling/intercompany/:id/settle` | Catat pelunasan (`PARTIAL` / `SETTLED`) transaksi Inter-Company. |
| `GET` | `/api/v1/erp/controlling/consolidation` | Laporan konsolidasi holding per PT dengan eliminasi otomatis IC. |
| `GET` | `/api/v1/erp/controlling/tax-center` | Ringkasan PPN Keluaran/Masukan, PPh 21/23/4(2), & referensi omzet POS. |
| `GET` | `/api/v1/erp/controlling/tax-center/export-csv` | Unduh CSV Tax Center / e-Faktur sesuai filter periode & entitas. |

---

## 11. ERP Fase 6 — POS ↔ ERP ATP Sync (`/api/v1/pos/atp/*`) & Executive BI (`/api/v1/erp/bi/*`)

| Method | Endpoint | Otorisasi | Keterangan |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/pos/atp/check` | JWT (**Kasir Diizinkan**) | Cek ATP real-time 1 SKU (`kode_cabang`, `kode_produk`, `qty`). |
| `POST` | `/api/v1/pos/atp/check-batch` | JWT (**Kasir Diizinkan**) | Cek ATP batch banyak SKU sebelum checkout POS. |
| `GET` | `/api/v1/erp/bi/overview` | Backoffice (`role_id != 2`) | Ringkasan KPI eksekutif lintas modul, alert prioritas, tren harian POS vs B2B, & rincian per entitas. |
| `GET` / `POST` | `/api/v1/erp/bi/snapshots` | Backoffice (`role_id != 2`) | Daftar histori & simpan snapshot KPI eksekutif hari ini (idempoten per tenant/entity/hari). |
| `GET` | `/api/v1/erp/bi/atp-sync/drift` | Backoffice (`role_id != 2`) | Deteksi selisih (drift) stok kasir `t_stok_lokasi` vs ATP gudang `t_wms_stock_lot`. |
| `POST` | `/api/v1/erp/bi/atp-sync/run` | Backoffice (`role_id != 2`) | Jalankan sinkronisasi `WMS → POS ATP` atomik dan catat audit log. |
| `GET` | `/api/v1/erp/bi/atp-sync/logs` | Backoffice (`role_id != 2`) | Histori 50 eksekusi sinkronisasi ATP terakhir. |