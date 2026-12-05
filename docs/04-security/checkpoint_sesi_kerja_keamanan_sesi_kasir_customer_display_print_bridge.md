# Checkpoint Sesi Kerja — SYSPro Point of Sales

**Tanggal:** 5 Desember 2026  
**Workspace Lokal:** `D:\AntiGravity\syspro-pos-platform-gemini`  
**Fokus Sesi:** Perbaikan Print Bridge `Xprinter XP-420B`, Proxy WebSocket Customer Display Produksi, Skrip `git-push.ps1`, dan Implementasi Penguncian Sesi Kasir (*Single-Device Lock*) + Monitor Sesi Online.

---

## 1. Ringkasan Progres yang Sudah Selesai

### A. Sistem Penguncian Sesi Kasir (*Single-Device Lock*) & Monitor Sesi Online
Kebijakan keamanan yang diterapkan:
- **Kasir (`role_id = 2`, `t_user_scope` role 2, atau role `CASHIER_ONLY`):** Maksimal **1 perangkat aktif**. Login di komputer lain ditolak dengan HTTP `409 CASHIER_ALREADY_ONLINE` (menampilkan terminal, nama komputer, IP, & status Online/Idle) — wajib **Log Off** di PC lama atau **Ambil Alih Sesi (*Takeover*)** dengan **PIN 6-Digit Supervisor**.
- **Admin (`role_id = 1`), Developer (`role_id = 99`), & Non-Kasir:** Bebas login multi-perangkat, seluruh sesi tetap tercatat dan dapat di-**Force Logout** per perangkat.

**Perubahan yang sudah ditulis & lolos kompilasi:**
- **Database (Migrasi `000037`):**
  - `backend-go/internal/database/migrations/000037_user_device_sessions.up.sql` (tabel `public.t_user_sessions` + 3 indeks).
  - `backend-go/internal/database/migrations/000037_user_device_sessions.down.sql`.
- **Backend Go (Lolos `go vet`, `go test ./...`, `go build ./...`):**
  - `internal/domain/user_session.go` & `internal/domain/auth.go` (penambahan klaim `sid` pada `AuthClaims`, `SessionConflictError`, `SessionRevokedError`).
  - `internal/repository/postgres/user_session_repo.go` (CRUD sesi + in-memory cache 5 detik + instant invalidation saat revoke).
  - `internal/service/token.go` & `internal/service/auth_service.go` (`sid` di access/refresh token, pengecekan role kasir ketat, *supervisor PIN takeover*, `Logout`, `Heartbeat`, `ListDeviceSessions`, `RevokeDeviceSession`).
  - `internal/middleware/auth.go` (validasi `sid` aktif -> kembalikan `401 SESSION_REVOKED`).
  - `internal/handler/response.go`, `internal/handler/auth_handler.go`, `internal/handler/router.go`, dan `cmd/api/main.go`.
  - **Endpoint Baru:**
    - `POST /api/v1/auth/logout`
    - `POST /api/v1/auth/heartbeat`
    - `GET /api/v1/backoffice/device-sessions` (Admin & Developer)
    - `POST /api/v1/backoffice/device-sessions/:sid/revoke` (Admin & Developer)
- **Frontend React (Lolos `npx tsc --noEmit` & `npm run build`):**
  - `web-pos/src/lib/deviceIdentity.ts` (`device_id` UUID persisten + probe `hostname` asli dari Print Bridge `:9100/health` dengan fallback `Browser / OS`).
  - `web-pos/src/store/authStore.ts` (`sessionId` + panggilan otomatis `POST /api/v1/auth/logout`).
  - `web-pos/src/lib/api.ts` & `web-pos/src/lib/backofficeApi.ts` (penanganan instan `401 SESSION_REVOKED` & `409 CASHIER_ALREADY_ONLINE`).
  - `web-pos/src/components/common/SessionHeartbeatGuard.tsx` (heartbeat tiap 45 detik, terpasang di `App.tsx`).
  - `web-pos/src/pages/LoginPage.tsx` (info perangkat terdeteksi + **Modal Konflik Sesi Kasir & Otorisasi PIN Supervisor**).
  - `web-pos/src/components/backoffice/users/DeviceSessionsPanel.tsx` (tab **Sesi Online & Terminal** di `UsersRbacPage.tsx` + tombol **Force Logout**).

### B. Print Bridge (`:9100`) & Cetak Label `Xprinter XP-420B`
- `cmd/print-bridge/main.go` & `cmd/print-bridge-mac/main.go`:
  - Memastikan payload TSPL (`raw_commands`/`raw_text`) selalu diakhiri CRLF (`\r\n`).
  - Menambahkan field `"hostname"` (`os.Hostname()`) pada endpoint `/health`.
- Verifikasi hardware Windows: `Xprinter XP-420B` terkonfirmasi di `USB001` (`winprint`, `RAW`, status `Normal`), terpisah dari `POS58 Printer` (`USB002`), pengiriman RAW langsung via `winspool.Drv` berhasil (`sent=22/22 err=0`).

### C. Customer Display (`/ws/display/:terminal_id`) di Produksi
- Ditemukan penyebab CFD tidak tampil di produksi: `.htaccess` lama di `/home/syspropos/public_html/.htaccess` belum memiliki aturan proxy WebSocket `/ws/`.
- Disiapkan aturan `.htaccess` baru dengan `RewriteCond %{HTTP:Upgrade} =websocket [NC]` dan `RewriteRule ^ws/(.*)$ ws://127.0.0.1:8080/ws/$1 [P,L]` (beserta patch untuk menguncinya di `build-deploy.ps1`).

### D. Utilitas & Catatan Operasional
- **Skrip Git:** `git-push.ps1` sudah dibuat di root workspace (mendukung `-m`, `-SkipVerify`, `-DryRun`, serta proteksi otomatis `.env` & `build-deploy.ps1`).
- **PostgreSQL `gin_trgm_ops`:** Jika muncul error `operator class "public.gin_trgm_ops" does not exist`, aktifkan ekstensi dengan `CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;`.
- **PM2 Server Bersama:** Gunakan `pm2 stop <nama-proses>` (hindari `pm2 kill`).

---

## 2. Daftar Tugas Besok (Langkah Lanjutan Saat Mulai Lagi)

### Langkah 1 — Pastikan Investigasi Login 2 Komputer Tuntas
Terakhir kali diuji, akun masih bisa masuk di 2 komputer. Saat mulai besok, jalankan 2 pengecekan cepat ini:

1. **Cek apakah backend yang dites sudah memakai kode baru (target: `401`, bukan `404`):**
   ```powershell
   foreach ($url in @(
       "http://127.0.0.1:8080/api/v1/auth/heartbeat",
       "https://syspropos.sygmacorp.com/api/v1/auth/heartbeat"
   )) {
       try { Invoke-WebRequest -Uri $url -Method Post -TimeoutSec 4 -ErrorAction Stop | Out-Null }
       catch { Write-Host "$url -> HTTP $([int]$_.Exception.Response.StatusCode)" }
   }
   ```
   - Jika `404`: restart backend lokal (`.\start-dev.ps1`) atau deploy ulang produksi (`.\build-deploy.ps1` + `pm2 restart`).
2. **Cek tabel `t_user_sessions` & role akun yang dites (di PostgreSQL DEV/PROD):**
   ```sql
   SELECT u.user_id, u.user_name, u.role_id, r.role_name, r.access_mode
   FROM public.t_user u
   LEFT JOIN public.t_user_role r ON r.role_id = u.role_id
   WHERE u.active = '1'
   ORDER BY u.user_id;

   SELECT session_id, user_name, role_id, device_id, terminal_id, computer_name, status, login_at
   FROM public.t_user_sessions
   ORDER BY login_at DESC LIMIT 10;
   ```
   - Pastikan migrasi `000037_user_device_sessions.up.sql` sudah dijalankan di database target (`go run ./cmd/runsql -file internal/database/migrations/000037_user_device_sessions.up.sql` untuk DEV, dan via pgAdmin/SSH untuk PROD).
   - Pastikan patch deteksi role kasir (`role_id = 2` + `t_user_scope` + `CASHIER_ONLY`) di `auth_service.go` sudah dijalankan lalu backend di-restart.

### Langkah 2 — Verifikasi Customer Display di Produksi
- Pastikan `.htaccess` di `/home/syspropos/public_html/.htaccess` sudah berisi aturan `ws://127.0.0.1:8080/ws/$1 [P,L]`.
- Uji *handshake* WebSocket di SSH server dengan `curl` (target: `HTTP/1.1 101 Switching Protocols`). Jika `500`/`503`, aktifkan modul Apache `a2enmod proxy_wstunnel && systemctl reload apache2`.

### Langkah 3 — Verifikasi Fisik Cetak Label `Xprinter XP-420B`
- Pastikan Print Bridge DEV (`:9100`) sudah berjalan dengan patch CRLF terbaru dan uji cetak 1 baris dari menu **Cetak Tag Price**.

### Langkah 4 — Commit GitHub & Deploy Produksi
1. Commit seluruh perubahan ke GitHub:
   ```powershell
   .\git-push.ps1 -m "feat(security): add cashier single-device session lock, supervisor takeover & session monitor"
   ```
2. Build & deploy ke produksi (`syspropos.sygmacorp.com`) via `.\build-deploy.ps1`, lalu jalankan perintah deploy di SSH server.