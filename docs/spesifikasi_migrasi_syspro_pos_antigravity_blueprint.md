# SYSPro Point of Sales — Blueprint Migrasi Web & Mobile (Golang Backend)

Dokumen ini adalah spesifikasi arsitektur, aturan bisnis, kontrak API, dan panduan *scaffolding* untuk memigrasikan **SYSPro Point of Sales** dari aplikasi desktop VB.NET ke ekosistem **Web POS, Mobile POS, dan Backoffice** menggunakan **Golang + PostgreSQL**.

---

## 1. Tujuan & Prinsip Arsitektur

1. **API-First & Single Source of Truth:** Seluruh logika bisnis (autentikasi, RBAC, sesi kasir, repricing keranjang/promo, perhitungan stok, faktur, dan QRIS) dipindahkan ke **Backend Golang** agar hasil perhitungan 100% konsisten antara Web POS, Mobile POS, maupun aplikasi desktop selama masa transisi.
2. **Kompatibel dengan Database PostgreSQL Eksisting:** Menggunakan skema PostgreSQL yang sudah berjalan (`t_user`, `t_user_role`, `t_user_scope`, `t_menu`, `t_role_menu_access`, `t_org_outlet`, `t_pameran`, `t_sesi_kasir`, `t_produk`, `t_customer`, `t_customer_membership`, `t_penjualan_master`, `t_penjualan_detail`, `t_payment`, `t_promotion`, `t_promotion_rule`, `t_event`, `t_discount_rules`) dengan penambahan minimal (misalnya `idempotency_key` dan indeks pencarian).
3. **Order-Independent Reactive Repricing:** Kasir bebas melakukan scan produk terlebih dahulu lalu menginput member, event, atau kode promo belakangan—server mengevaluasi ulang seluruh baris keranjang secara deterministik.
4. **Offline-Resilient untuk Pameran/Bazaar:** Aplikasi Mobile POS mendukung antrean transaksi lokal (SQLite) saat sinyal lokasi pameran terputus, dan melakukan sinkronisasi idempoten saat koneksi pulih.

---

## 2. Tech Stack Target

### A. Backend (`syspro-pos-api`)
- **Bahasa:** Go (Golang 1.23+)
- **HTTP Router:** `chi` (`go-chi/chi/v5`) atau `gin`
- **Database Driver & Pool:** `pgx/v5` (`jackc/pgx/v5/pgxpool`)
- **Database Migration:** `goose` atau `golang-migrate`
- **Autentikasi:** JWT (Access Token + Refresh Token) dengan klaim `user_id`, `role_id`, `tenant_id`, `branch_id`, `outlet_id`, `pameran_id`
- **Real-Time Customer Display:** WebSocket (`nhooyr.io/websocket` atau `gorilla/websocket`) berbasis *room* `outlet_code` / `terminal_id`

### B. Web POS & Backoffice (`syspro-pos-web`)
- **Framework:** React + TypeScript + Vite (PWA)
- **Styling & Komponen:** Tailwind CSS + shadcn/ui
- **State & Data Fetching:** TanStack Query + Zustand (untuk *cart state* lokal yang responsif)
- **Hardware Bridge (PC Kasir):**
  - *Barcode Scanner USB/HID:* Global `keydown` burst listener (mendukung format `qty*barcode`, contoh `5*20004224`, serta shortcut `F3`, `F6`–`F12`).
  - *Thermal Printer & Cash Drawer:* **Local Print Bridge** (service kecil di PC kasir Windows/Linux yang menerima payload JSON struk lalu mengirim perintah raw ESC/POS & pulse laci kasir).
  - *Customer Display:* Halaman `/display/:terminalId` yang dibuka di monitor kedua/tablet via browser dan terhubung ke WebSocket backend.

### C. Mobile POS (`syspro-pos-mobile`)
- **Framework:** Flutter (Android & iOS)
- **Fitur Native:**
  - Scan barcode cepat via kamera (Google ML Kit) + dukungan scanner Bluetooth HID.
  - Cetak struk langsung ke printer thermal Bluetooth 58mm/80mm (ESC/POS + raster logo outlet/pameran).
  - *Offline Queue* menggunakan SQLite (`drift` / `sqflite`) dengan `idempotency_key` (UUID v4).

---

## 3. Struktur Direktori Backend Golang

```text
syspro-pos-api/
├── cmd/
│   └── api/
│       └── main.go                  # Entry point server, graceful shutdown, router setup
├── internal/
│   ├── config/
│   │   └── config.go                # Env loader (DB_URL, JWT_SECRET, PORT, QRIS_CONFIG)
│   ├── database/
│   │   ├── postgres.go              # Inisialisasi pgxpool & helper transaksi atomik
│   │   └── migrations/              # File SQL migrasi (indeks, idempotency_key, dll.)
│   ├── middleware/
│   │   ├── auth.go                  # Verifikasi JWT & injeksi UserContext
│   │   ├── rbac.go                  # Validasi hak akses menu & role (can_view/add/edit/delete)
│   │   └── idempotency.go           # Pencegahan double-submit transaksi POS
│   ├── domain/                      # Struct entity & interface repository/service
│   │   ├── auth.go
│   │   ├── session.go
│   │   ├── product.go
│   │   ├── promo.go
│   │   └── sales.go
│   ├── repository/                  # Query SQL pgx teroptimasi
│   │   ├── auth_repo.go
│   │   ├── session_repo.go
│   │   ├── product_repo.go
│   │   ├── promo_repo.go
│   │   └── sales_repo.go
│   ├── service/                     # Logika bisnis inti (porting dari VB.NET)
│   │   ├── auth_service.go
│   │   ├── session_service.go       # Validasi use_sesi_kasir, buka/tutup shift & rekap
│   │   ├── repricing_engine.go      # Porting ModPromoEngine (BOGO, Member, Event, Upsell)
│   │   ├── qris_service.go          # Porting QRISHelper.BuildDynamicQRIS (EMVCo CRC16)
│   │   └── sales_service.go         # Nomor faktur PJL-yyMMxxxxx, simpan/hold/void, potong stok
│   ├── handler/                     # HTTP JSON handlers & WebSocket hub
│   │   ├── auth_handler.go
│   │   ├── session_handler.go
│   │   ├── pos_handler.go
│   │   ├── sales_handler.go
│   │   └── display_ws_handler.go
│   └── pkg/
│       ├── response/                # Standar envelope JSON response
│       └── validator/               # Validasi payload request
├── docker-compose.yml
├── Dockerfile
└── go.mod
```

---

## 4. Aturan Bisnis Inti (Porting dari Desktop VB.NET)

### 4.1 Autentikasi, Scope & RBAC
- User login menggunakan kredensial di `t_user`, memuat peran dari `t_user_role` dan cakupan akses dari `t_user_scope` (`tenant_id`, `branch_id`, `outlet_id`, `pameran_id`).
- Hak akses per modul mengikuti matriks `t_menu` dan `t_role_menu_access` (`can_view`, `can_add`, `can_edit`, `can_delete`).
- Role Super Admin / Developer (`role_id = 99` atau `branch_id = 0`) memiliki akses penuh dan konsol pemeliharaan.

### 4.2 Manajemen Sesi Kasir (`t_sesi_kasir`)
- Sebelum kasir membuka layar transaksi POS, backend memeriksa konfigurasi outlet (`t_org_outlet.use_sesi_kasir`).
- Jika `use_sesi_kasir = TRUE` dan belum ada sesi berstatus `OPEN` untuk kasir/terminal terkait, API mengembalikan status agar klien menampilkan modal **Buka Sesi Kasir** (input modal awal).
- Pada akhir shift, kasir melakukan **Tutup Sesi** yang menghitung selisih kas fisik vs sistem, lalu menghasilkan payload rekap struk *closing*.

### 4.3 Pencarian Produk & Barcode
- Pencarian scan barcode utama mencocokkan kolom `kode_barcode` pada produk dengan `status_aktif = 'Y'`.
- Parser input mendukung prefix pengali `qty*barcode` (contoh: `5*20004224` otomatis menambah `qty = 5`).
- Pencarian manual (modal cari barang) mendukung filter berdasarkan `kode_barcode`, `kode_produk`, atau `nama_produk`.

### 4.4 Reactive Cart Repricing Engine (`repricing_engine.go`)
Setiap perubahan pada keranjang (tambah/ubah/hapus item, ganti `cust_kode`/member, toggle karyawan, pilih `event_code`, atau input `promo_code`) memicu evaluasi ulang seluruh keranjang:
1. **Hapus baris bonus otomatis sebelumnya** (`is_promo_bonus = true`) agar tidak terjadi duplikasi saat konteks berubah.
2. **Evaluasi baris demi baris (Baris 1..N):**
   - Ambil aturan aktif dari `t_promotion_rule` dan `t_discount_rules` yang sesuai tanggal, `kode_produk`, status member (`member_only`), `event_code`, dan `min_qty`.
   - Bandingkan potongan promo aktif dengan diskon karyawan (jika berlaku) dan diskon master produk (`t_produk.diskon`).
   - Terapkan aturan **Best-Price / Priority** (potongan terbaik untuk pelanggan sesuai prioritas aturan; tidak terjadi *double discount* tidak disengaja).
3. **Penanganan BOGO (Beli X Gratis Y) & Pop-up Kasir:**
   - Jika syarat BOGO terpenuhi (misal `qty >= 2` untuk Beli 1 Gratis 1), tambahkan baris bonus terpisah (`harga = 0`, `diskon = 100%`, `is_promo_bonus = true`, label `[GRATIS B1G1]`) agar stok tetap terpotong akurat saat simpan.
   - Jika syarat BOGO **hampir terpenuhi** (misal `qty = 1` pada produk BOGO khusus member), kembalikan objek `upsell_prompts` dalam respons API sehingga UI memunculkan **Pop-up Notifikasi Promo** ke kasir (dengan tombol aksi cepat `+1 Gratis`).
4. **Sinkronisasi Customer Display:** Hasil kalkulasi (`items`, `subtotal`, `total_discount`, `grand_total`, `total_saved`) langsung dikirim ke WebSocket *room* terminal terkait.

### 4.5 Transaksi Penjualan, Hold, Void & QRIS Dinamis
- **Simpan Transaksi:** Dijalankan dalam satu **PostgreSQL Transaction (`BEGIN ... COMMIT`)**:
  - Cek `idempotency_key` (jika sudah pernah sukses, kembalikan data transaksi sebelumnya).
  - Generate nomor faktur atomik berformat `PJL-yyMMxxxxx`.
  - Simpan ke `t_penjualan_master`, `t_penjualan_detail` (termasuk baris bonus BOGO), dan `t_payment`.
  - Jalankan mutasi pengurangan stok ke kartu/master stok.
- **Hold & Recall:** Menyimpan transaksi sementara ke server agar dapat dilanjutkan oleh kasir atau perangkat lain.
- **Void / Pembatalan:** Mengubah status transaksi menjadi `'C'`, mencatat alasan & otorisasi ke `t_transaction_cancel`, dan mengembalikan stok (*rollback* stok) secara atomik.
- **QRIS Dinamis:** Backend membentuk string EMVCo QRIS dinamis dari `bank_qris_raw` milik outlet/pameran dan nominal `grand_total` beserta checksum CRC16-CCITT, lalu mengirimkannya ke layar kasir & Customer Display.

5. Aturan Kritis Implementasi & Integrasi

* **Konvensi `NullMeansAll`:** Ikuti perilaku referensi `D:\Rana Nugraha\Documents\Visual Studio 2022\PointOfSales2022WebApiCorlabVer2NullMeansAll` ketika parameter filter wilayah/cabang/outlet/event/kategori bernilai `NULL` atau kosong—artinya tidak membatasi ke satu entitas spesifik melainkan mencakup seluruh scope yang diizinkan untuk user tersebut.
* **Keamanan & Konsistensi Tipe Data PostgreSQL:** Selaraskan tipe kolom PostgreSQL aktual (misalnya `INTEGER` vs `VARCHAR(50)` pada `user_id` di berbagai tabel, kolom `NUMERIC` untuk nominal/pajak/pembulatan, dan status transaksi) agar tidak terjadi *type mismatch* maupun *race condition*.
* **Kompatibilitas Transisi:** Backend Golang harus mampu berjalan berdampingan dengan database PostgreSQL yang sama tanpa merusak tabel/kolom yang masih dipakai modul eksisting.
---

## 5. Kontrak API Utama (MVP Endpoints)

| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login` | Login user, mengembalikan JWT + daftar outlet/pameran yang diizinkan |
| `GET` | `/api/v1/auth/me` | Profil user aktif, scope, dan daftar menu RBAC |
| `GET` | `/api/v1/pos/session/current` | Cek status sesi kasir aktif & aturan `use_sesi_kasir` outlet |
| `POST` | `/api/v1/pos/session/open` | Buka sesi kasir baru (modal awal) |
| `POST` | `/api/v1/pos/session/close` | Tutup sesi kasir & generate ringkasan shift |
| `GET` | `/api/v1/pos/products/scan?code=...` | Lookup cepat produk via `kode_barcode` (mendukung `qty*barcode`) |
| `GET` | `/api/v1/pos/products/search?q=...` | Pencarian katalog produk untuk modal pilih barang |
| `GET` | `/api/v1/pos/customers/search?q=...` | Pencarian member/pelanggan (`cust_kode`, nama, no. HP) |
| `POST` | `/api/v1/pos/cart/reprice` | **Reactive Repricing Engine:** hitung ulang seluruh keranjang, promo, BOGO, dan pop-up kasir |
| `POST` | `/api/v1/pos/qris/generate` | Generate string payload QRIS dinamis sesuai nominal tagihan |
| `POST` | `/api/v1/pos/transactions` | Simpan transaksi final secara atomik (wajib header `X-Idempotency-Key`) |
| `POST` | `/api/v1/pos/transactions/hold` | Simpan transaksi sementara (Hold) |
| `GET` | `/api/v1/pos/transactions/hold` | Daftar transaksi Hold yang siap dilanjutkan |
| `POST` | `/api/v1/pos/transactions/{id}/void` | Pembatalan transaksi (`status = 'C'`) & pengembalian stok |
| `GET` | `/api/v1/pos/transactions/{id}/receipt` | Data JSON terstruktur untuk cetak ulang struk (Web Print Bridge & Mobile Bluetooth) |
| `WS` | `/ws/display/{terminal_id}` | Saluran real-time Customer Display (`UPDATE_CART`, `SHOW_QRIS`, `HIDE_QRIS`, `TX_DONE`) |

---

## 6. Roadmap Eksekusi Bertahap (Checklist untuk Antigravity)

- [ ] **Tahap 1 — Fondasi Backend Golang & Schema Validation**
  - Inisialisasi proyek `syspro-pos-api` dengan `chi` + `pgxpool`.
  - Validasi DDL PostgreSQL (`t_user*`, `t_org_outlet`, `t_sesi_kasir`, `t_produk`, `t_penjualan*`, `t_promotion*`) dan tambahkan migrasi `idempotency_key` serta indeks `kode_barcode`.
  - Implementasi `/auth/login`, `/auth/me`, dan manajemen `/pos/session/*`.
- [ ] **Tahap 2 — Core POS Engine (Scan, Repricing & Checkout)**
  - Implementasi `/pos/products/scan` dan `/pos/cart/reprice` (termasuk aturan BOGO, member, event, dan `upsell_prompts`).
  - Implementasi `/pos/qris/generate` dan transaksi atomik `/pos/transactions` (simpan, hold, void, mutasi stok).
  - Implementasi WebSocket `/ws/display/{terminal_id}`.
- [ ] **Tahap 3 — Web POS Kasir & Customer Display**
  - Bangun layar kasir cepat (keyboard-first, auto-capture scanner, pop-up promo interaktif, modal pembayaran tunai/QRIS).
  - Bangun halaman `/display/:terminalId` untuk layar kedua dan **Local Print Bridge** untuk printer thermal & cash drawer.
- [ ] **Tahap 4 — Mobile POS App (Flutter)**
  - Bangun aplikasi mobile untuk kasir pameran/bazaar (kamera barcode, cetak Bluetooth ESC/POS, dan antrean transaksi offline SQLite).
- [ ] **Tahap 5 — Backoffice Web**
  - Migrasi modul master produk, manajemen promo/event, manajemen user/RBAC, dan laporan penjualan ke antarmuka web.

---

## 7. Prompt Awal untuk Dijalankan di Antigravity

> **Instruksi ke Agent Antigravity:**
> "Gunakan spesifikasi pada file `SYSPro_POS_Antigravity_Spec.md` sebagai acuan arsitektur. Mulailah dari **Tahap 1**: buatkan struktur folder proyek backend Golang `syspro-pos-api` menggunakan `go-chi/chi/v5` dan `jackc/pgx/v5/pgxpool`, lengkap dengan konfigurasi environment, koneksi database PostgreSQL, middleware JWT + RBAC, serta endpoint `POST /api/v1/auth/login` dan `GET /api/v1/pos/session/current`. Tunggu DDL tabel PostgreSQL dari saya sebelum menulis query SQL final untuk tiap modul."  