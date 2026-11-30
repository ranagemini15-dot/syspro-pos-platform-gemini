# Dokumentasi API — Tahap 1 (Pondasi, Auth, RBAC, Sesi Kasir & Customer Display WS)

Diselaraskan dengan [spesifikasi_migrasi_syspro_pos_antigravity_blueprint.md](../spesifikasi_migrasi_syspro_pos_antigravity_blueprint.md).

Base URL: `/api/v1`

## 1. Health Check
- **Endpoint:** `GET /api/v1/health`
- **Auth:** Public
- **Response (`200 OK` / `503 Service Unavailable`):** Memverifikasi status server & latency `pgxpool.Ping`.

## 2. Autentikasi & RBAC
### `POST /api/v1/auth/login` (Public)
- Verifikasi user aktif di `public.t_user` (dukungan bcrypt, SHA-256/MD5 hex, dan fallback legacy VB.NET).
- Mengembalikan `access_token`, `refresh_token`, `expires_at`, `refresh_expires_at`, `is_super_admin` (`role_id = 99` atau `branch_id = 0`), `user`, `role` (`t_user_role`), `scopes` (`t_user_scope`), `menus` (`t_menu` + `t_role_menu_access`), `accessible_outlets` (`t_org_outlet`), dan `accessible_pameran` (`t_pameran`).
- Klaim JWT memuat: `user_id`, `user_name`, `role_id`, `role_name`, `tenant_id`, `branch_id`, `outlet_id`, `pameran_id`, `user_scope_level`, `is_super_admin`, `permissions`, dan `menu_access`.

### `POST /api/v1/auth/refresh` (Public)
- Request: `{ "refresh_token": "<token>" }`
- Memvalidasi refresh token (`token_type = "refresh"`), mengecek ulang status aktif user, dan menerbitkan pasangan token baru.

### `GET /api/v1/auth/me` (Bearer JWT)
- Mengembalikan profil user aktif terbaru, flag `is_super_admin`, `role`, `scopes`, daftar `menus` RBAC (`can_view`, `can_add`, `can_edit`, `can_delete`), `accessible_outlets`, dan `accessible_pameran`.

### `POST /api/v1/auth/verify-pin` (Bearer JWT)
- Request: `{ "pin_code": "123456", "required_permission": "can_cancel_transaction", "supervisor_user_name": "spv01" }`
- Verifikasi `pin_code` supervisor/admin aktif beserta izin `t_user_role` (Super Admin otomatis lolos otorisasi izin).

## 3. Sesi Kasir (`public.t_sesi_kasir`)
Mendukung kedua konvensi route secara identik:
- `/api/v1/sessions/*` (Kontrak Tahap 1)
- `/api/v1/pos/session/*` (Kontrak Blueprint §5)

| Method | Endpoint Tahap 1 | Alias Blueprint §5 | Keterangan |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/sessions/active` | `/api/v1/pos/session/current` | Cek sesi `OPEN` user (`strconv.FormatInt(userID, 10)`) + `use_sesi_kasir` & `must_open_session` |
| `POST` | `/api/v1/sessions/open` | `/api/v1/pos/session/open` | Buka sesi kasir baru (`kode_cabang`, `modal_awal`), anti-duplikasi dengan `FOR UPDATE` |
| `POST` | `/api/v1/sessions/:id/close` | `/api/v1/pos/session/close` | Tutup sesi atomik (`FOR UPDATE`), hitung `expected_cash`, `selisih`, dan hasilkan payload `closing_receipt` |

## 4. Real-Time Customer Display (WebSocket)
- **Endpoint:** `WS /ws/display/:terminal_id`
- Menerima koneksi per *room* `terminal_id` / `outlet_code` untuk broadcast event `CONNECTED`, `UPDATE_CART`, `SHOW_QRIS`, `HIDE_QRIS`, dan `TX_DONE`.

## 5. Idempotency & Migrasi SQL
- Middleware `X-Idempotency-Key` tersedia di `internal/middleware/idempotency.go` untuk mencegah *double-submit* transaksi POS (siap digunakan pada Tahap 2 `POST /api/v1/pos/transactions`).
- Migrasi non-breaking tersedia di `backend-go/internal/database/migrations/000001_pos_platform_extensions.up.sql` (tabel `t_api_idempotency`, kolom `idempotency_key` pada `t_penjualan_master`, indeks `kode_barcode` pada `t_produk`, dan indeks sesi kasir).
