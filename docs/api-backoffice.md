# Kontrak API Tahap 5 — POS Operasional, Backoffice Dinamis `t_menu`, Pembayaran, Event/CRM & Promo 6-Tabel

Semua endpoint di bawah prefix `/api/v1/pos` dan `/api/v1/backoffice` mewajibkan header `Authorization: Bearer <access_token>` (compact JWT `< 4 KB` dengan bitmask `mp`).  
Pemisahan hak akses mengikuti **Role Isolation numerik (`README §3`)**:
- **`role_id = 99` (Developer / Super Admin):** Akses penuh termasuk Maintenance/System Log dan pengelolaan role `99`.
- **`role_id = 1` (Administrator):** Akses operasional & manajemen user/role/menu non-developer (dilarang mengelola `role_id = 99`).
- **`role_id = 2` (Kasir):** Akses penuh endpoint operasional `/api/v1/pos/*`, ditolak (`403 FORBIDDEN`) dari manajemen user, role, menu, organisasi, dan pengaturan teknis sistem.

---

## 1. Endpoint Operasional POS Kasir (`/api/v1/pos/*`)
| Method | Endpoint | Otorisasi | Keterangan |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/pos/products/scan` | JWT | Scan 100% via `t_produk.kode_barcode` (`status_aktif = 'Y'`), mendukung `qty*barcode`. |
| `GET` | `/api/v1/pos/products/search` | JWT | Pencarian cepat & Quick-Pick Catalog produk aktif + stok cabang. |
| `GET` | `/api/v1/pos/customers/search` | JWT | Cari member/pelanggan via No. HP (otomatis cocokkan `08...` ↔ `628...`), kode, atau nama + tier `t_membership`. |
| `POST` | `/api/v1/pos/customers/quick-add` | JWT (semua kasir) | Porting `frmMemberQuickAdd.vb`: normalisasi HP `08`→`628`, cek duplikat, generate `CST-yyMMxxxxx`, simpan ke `t_customer` + aktivasi tier `Basic` di `t_customer_membership`. |
| `GET` | `/api/v1/pos/payment-config` | JWT (semua kasir) | Mengembalikan metode bayar aktif (`t_pay_methode WHERE payment_active='Y'`), bank/QRIS aktif (`t_bank` beserta `bank_qris_raw`), & 111 kode bank (`t_bank_kode`). |
| `GET` | `/api/v1/pos/sales-context` | JWT (semua kasir) | Mengembalikan `sales_types` (`Store` default, `Event`, `Exhibition`), event aktif yang belum lewat `t_event.event_end_date` (`>= CURRENT_DATE` & belum ditutup) beserta PIC (`t_sales`) & Promo Event (`t_event_promotion`), daftar PIC aktif, dan promo/voucher aktif. |
| `POST` | `/api/v1/pos/events/check-session` | JWT (semua kasir) | Porting **"Cek Sesi Event"**: mengaktifkan event `Perencanaan` yang sudah masuk `event_start_date` dan belum melewati `event_end_date`. |
| `POST` | `/api/v1/pos/cart/reprice` | JWT | Repricing idempoten & order-independent: evaluasi 6-tabel `t_promotion*` (Produk Mandiri, Cross-Sell Beli A → Diskon B, Benefit Member Stacking, Promo Event, BOGO), kuota karyawan 40%/30% (`status <> 'C'`), `alerts`, & `upsell_prompts` untuk `PromoOfferModal`. |
| `POST` | `/api/v1/pos/qris/generate` | JWT | Generator QRIS EMVCo dinamis (Tag `01=12`, Tag `54`, CRC16-CCITT) + broadcast WebSocket Customer Display. |
| `POST` | `/api/v1/pos/transactions` | JWT + `X-Idempotency-Key` | Checkout atomik (single & split payment, validasi karyawan untuk `deduksi`, potong stok `t_stok_lokasi`, simpan `t_penjualan_master`/`detail`/`t_payment`, update `t_sesi_kasir`, dan akumulasi poin loyalty `t_customer_membership` + `t_customer_loyalty_points`). |

---

## 2. Dashboard & `frmPenjualanPameran`
| Method | Endpoint | Otorisasi | Keterangan |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/backoffice/dashboard` | JWT | Ringkasan omzet, jumlah faktur, rata-rata keranjang, breakdown pembayaran (`?tgl_awal=&tgl_akhir=&kode_pameran=`). |
| `GET` | `/api/v1/backoffice/penjualan-pameran` | JWT | Master Grid transaksi pameran dengan filter `NullMeansAll` (`tgl_awal`, `tgl_akhir`, `kode_pameran`, `status`, `q`, `limit`, `offset`) + agregasi `sum_total`, `sum_diskon`, `sum_grand_total` + label metode bayar (`t_lookup` / `t_pay_methode`). |
| `GET` | `/api/v1/backoffice/penjualan-pameran/:id/details` | JWT | Detail Grid baris barang (`t_penjualan_detail`) untuk satu faktur. |
| `GET` | `/api/v1/backoffice/reports/sales` | `can_view_reports` | Laporan penjualan lengkap (tren harian, breakdown metode bayar termasuk `deduksi` & `qris`, produk terlaris). |

---

## 3. Navigasi Dinamis `t_menu`, `frmMasterMenu`, & `frmSettingAkses`
| Method | Endpoint | Otorisasi | Keterangan |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/backoffice/menus/navigation` | JWT | Pohon menu aktif dari `public.t_menu` (`web_route`, `is_web_enabled`) + `public.t_role_menu_access` difilter ketat sesuai `role_id` JWT. |
| `GET` | `/api/v1/backoffice/menus` | `role_id IN (99, 1)` | Seluruh baris `public.t_menu` (termasuk non-aktif) untuk `frmMasterMenu`. |
| `POST` | `/api/v1/backoffice/menus` | `role_id IN (99, 1)` | Tambah/ubah menu `public.t_menu` beserta `menu_url`, `web_route`, dan `is_web_enabled`. |
| `DELETE` | `/api/v1/backoffice/menus/:id` | `role_id IN (99, 1)` | Hapus atomik menu beserta sub-menu dan relasi `t_role_menu_access`. |
| `GET` | `/api/v1/backoffice/roles` | `role_id IN (99, 1)` | Daftar role dari `public.t_user_role` (role `99` disembunyikan bila pemanggil bukan `role_id = 99`). |
| `GET` | `/api/v1/backoffice/roles/:id/menus` | `role_id IN (99, 1)` | Matriks `can_view/add/edit/delete` per menu untuk role tertentu (`frmSettingAkses`). |
| `PUT` | `/api/v1/backoffice/roles/:id/menus` | `role_id IN (99, 1)` | Simpan atomik matriks hak akses ke `public.t_role_menu_access`. |

---

## 4. Manajemen User (`frmMasterUser`) & Company Setup (`NullMeansAll`)
| Method | Endpoint | Otorisasi | Keterangan |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/backoffice/org-hierarchy` | `role_id IN (99, 1)` | Memuat 4 level hierarki aktif (`tenants`, `entities`, `branches`, `outlets`). |
| `POST` | `/api/v1/backoffice/org/tenants`, `/entities`, `/branches` | `role_id IN (99, 1)` | Tambah/ubah `t_org_tenant`, `t_org_entity`, `t_org_branch`. |
| `GET` / `POST` | `/api/v1/backoffice/outlets` | JWT / `can_manage_users` | Daftar & upsert `public.t_org_outlet` (`frmMasterOutlet`). |
| `GET` / `POST` | `/api/v1/backoffice/pameran` | JWT / `can_manage_inventory` | Daftar & upsert `public.t_pameran`. |
| `GET` / `POST` / `DELETE` | `/api/v1/backoffice/users`, `/users/:id`, `/users/:id/scopes` | `role_id IN (99, 1)` | CRUD atomik `t_user` + `t_user_scope`, enkripsi `bcrypt`, validasi PIN 6 digit, perlindungan akun `admin` & `role_id = 99`. |

---

## 5. Master Data, Pembayaran Dinamis, Bank/QRIS, Promo 6-Tabel, Stok & Pengaturan
| Method | Endpoint | Otorisasi | Keterangan |
| :--- | :--- | :--- | :--- |
| `GET` / `POST` / `PATCH` | `/api/v1/backoffice/products`, `/products/:code/image`, `/products/:code/status` | JWT / `can_manage_inventory` | Daftar, upsert `t_produk` (+ stok awal & `image_url`), upload foto produk (`/uploads/products/`), & toggle `status_aktif` (`Y`/`N`). |
| `GET` / `POST` / `DELETE` | `/api/v1/backoffice/paket`, `/paket/:code` | JWT / `can_manage_inventory` | CRUD Paket Bundling (`t_paket` + `t_paket_detail`). |
| `GET` / `POST` | `/api/v1/backoffice/stock-report`, `/stock-opname`, `/stock-history`, `/purchases`, `/returns`, `/returns/:nomor/details` | JWT / `can_manage_inventory` / `can_issue_refund` | Laporan stok lokasi (`t_stok_lokasi` + fallback `t_stok_pameran`), Stok Opname (hitung selisih + `t_stok_histori`), Pembelian (`t_pembelian`), dan Retur Penjualan (`t_retur_master` + `t_retur_detail`). |
| `GET` / `POST` | `/api/v1/backoffice/reports/sales`, `/reports/deduksi`, `/reports/commissions`, `/reports/commissions/settle` | `can_view_reports` / `role_id IN (99, 1)` | Laporan Penjualan & Profit (HPP), Rekap Potong Gaji HRD (`deduksi`), dan Perhitungan/Pelunasan Komisi PIC Event (`t_sales_event_commission`). |
| `GET` / `POST` | `/api/v1/pos/cfd-signage`, `/backoffice/cfd`, `/cfd/ads`, `/cfd/tickers`, `/broadcasts` | Public (GET) / `role_id IN (99, 1)` | Smart Customer Facing Display Signage (`t_cfd_ads`, `t_cfd_ticker`, `t_broadcast_msg`). |
| `GET` | `/api/v1/backoffice/audit-logs` | `role_id IN (99, 1)` | Enterprise Audit Trail (`t_audit_log`) merekam aksi sensitif beserta `old_value`, `new_value`, dan `ip_address`. |
| `GET` / `POST` | `/api/v1/backoffice/customers` | JWT / `can_manage_inventory` | Daftar (`t_customer` + `t_customer_membership` + `t_membership`) & upsert (`frmMasterMember` & `frmMasterWiraniaga`). |
| `GET` / `POST` | `/api/v1/backoffice/categories`, `/suppliers` | JWT / `can_manage_inventory` | Daftar & upsert `t_kategori` dan `t_suplier`. |
| `GET` | `/api/v1/backoffice/bank-codes` | JWT | Referensi 111 kode bank Indonesia dari `public.t_bank_kode`. |
| `GET` / `POST` / `PATCH` | `/api/v1/backoffice/banks`, `/banks/:id/status` | JWT / `role_id IN (99, 1)` | CRUD rekening & template `bank_qris_raw` (`t_bank`, `frmMasterBank`) + toggle aktif di POS. |
| `GET` / `POST` / `PATCH` | `/api/v1/backoffice/payment-methods`, `/payment-methods/:id/status` | JWT / `role_id IN (99, 1)` | CRUD & toggle dinamis `t_pay_methode.payment_active` (`'Y'`/`'N'`, sinkron `pay_mstr`, `frmSettingPayment`). |
| `GET` / `POST` / `PATCH` | `/api/v1/backoffice/promotion-programs`, `/promotion-programs/:id/status` | JWT / `can_give_discount` | CRUD atomik skema promosi 6-tabel (`t_promotion`, `t_promotion_type`, `t_promotion_benefits`, `t_promotion_products`, `t_promotion_customers`, `t_promotion_assignment`, `t_event_promotion`) + toggle `is_active`. |
| `GET` / `POST` / `PATCH` | `/api/v1/backoffice/promos`, `/promos/:id/status` | JWT / `can_give_discount` | Kelola aturan diskon `t_discount_rules` (`frmMasterPromosiNew`). |
| `GET` / `POST` | `/api/v1/backoffice/events` | JWT / `can_give_discount` | Kelola `t_event` (`frmMasterEvent`). |
| `GET` | `/api/v1/backoffice/stock-report`, `/stock-history`, `/purchases`, `/returns` | JWT | Laporan posisi stok, histori mutasi stok, pembelian, dan retur. |
| `GET` | `/api/v1/backoffice/terminals` | `role_id IN (99, 1)` | Daftar terminal kasir `t_terminal` (`frmMasterTerminal`). |
| `GET` | `/api/v1/backoffice/system-logs` | **`role_id = 99` (Developer)** | Log sistem `t_system_log` (`frmSystemLog`). |
| `POST` | `/api/v1/backoffice/change-password` | JWT (semua role) | Ganti password akun sendiri secara aman (`bcrypt`, `frmChangePassword`). |
