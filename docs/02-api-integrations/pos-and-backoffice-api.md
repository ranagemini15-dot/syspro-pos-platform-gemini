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