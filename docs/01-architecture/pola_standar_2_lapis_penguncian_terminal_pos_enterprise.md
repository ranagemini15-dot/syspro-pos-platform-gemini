# Pola Standar 2-Lapis Penguncian Terminal — POS Enterprise

**Aplikasi:** SYSPro Point of Sales  
**Topik:** Arsitektur Keamanan Terminal, Device Provisioning, dan Kontrol Sesi Kasir  
**Referensi Standar Industri:** Oracle Micros Simphony, Square, Shopify POS, Toast, SAP Customer Checkout

---

## 1. Filosofi Utama

Pada sistem **POS Enterprise**, standar industri adalah **mengunci Perangkat/Terminal ke Outlet (*Device Provisioning*)**, bukan mengikat satu akun kasir ke satu komputer secara kaku (*Hard Binding*).

**Alasan Operasional:**
* Kasir di toko ritel maupun booth pameran sering bergantian shift di meja yang sama.
* Kasir perlu berpindah meja dengan cepat apabila PC, printer thermal, atau mesin EDC mengalami gangguan.
* Kasir cadangan (*floating cashier*) harus dapat langsung membantu saat antrean ramai tanpa perlu mengubah konfigurasi akun di Backoffice.

---

## 2. Arsitektur Penguncian 2-Lapis

### Lapis 1 — Aktivasi Perangkat ke Outlet (*Device Allowlist / Provisioning*)
* **Target Tabel:** `public.t_pos_terminals`
* **Status di SYSPro POS:** Siap Implementasi (Tahap Berikutnya)
* **Cakupan Role:** Ketat untuk akses layar Kasir POS (`role_id = 2`); Admin (`1`) dan Developer (`99`) tetap dapat mengakses Backoffice dari perangkat mana pun dengan pencatatan audit sesi.

**Mekanisme Kerja:**
1. **Penolakan Default:** Komputer, laptop, atau tablet baru tidak dapat digunakan untuk login kasir sebelum didaftarkan secara resmi ke outlet tertentu. Percobaan login dari perangkat asing akan ditolak dengan respons `HTTP 403 DEVICE_NOT_REGISTERED` meskipun username, password, atau PIN kasir benar.
2. **Penerbitan Identitas Perangkat:** Setelah diotorisasi, server mengikat identitas perangkat (`device_id` dan `computer_name`) ke `terminal_id` dan `outlet_id` (contoh: `KASIR-01` → `OUT_DAGO`).
3. **3 Jalur Registrasi Praktis:**
   * **Self-Enrollment + PIN 6-Digit Supervisor (~15 detik):** Saat perangkat baru membuka `/login`, kasir mengisi nama terminal dan memilih outlet, lalu Supervisor memasukkan PIN 6-digit langsung di layar tersebut untuk menyetujui.
   * **Kode Aktivasi 6-Digit Sekali Pakai (*Pairing Code*, berlaku 15 menit):** Admin/Supervisor membuat kode pendek dari Backoffice (**Pengaturan → Master Terminal**, misal `PMR-84K`) untuk dikirim ke staf booth pameran luar kota agar perangkat langsung terikat ke outlet terkait.
   * **Auto-Import Perangkat Eksisting:** Saat fitur diaktifkan pertama kali, seluruh perangkat yang sudah aktif tercatat di `t_user_sessions` otomatis didaftarkan ke `t_pos_terminals` agar operasional kasir tidak terputus.
4. **Pencabutan Izin Jarak Jauh (*Remote Revoke*):** Jika tablet pameran hilang atau perangkat ditarik dari cabang, Admin cukup menekan tombol **Revoke** dari Backoffice sehingga akses perangkat langsung terputus seketika.

---

### Lapis 2 — Kontrol Sesi Tunggal & Shift Kasir di Terminal Resmi
* **Target Tabel:** `public.t_user_sessions`
* **Status di SYSPro POS:** Sudah Terpasang & Aktif
* **Cakupan Role:** Khusus Kasir (`role_id = 2` / `CASHIER_ONLY`); Admin (`1`) dan Developer (`99`) bebas multi-device.

**Mekanisme Kerja:**
1. **1 Akun Kasir = Maksimal 1 Terminal Aktif:** Kasir bebas berpindah dari `KASIR-01` ke `KASIR-02` selama keduanya merupakan terminal resmi dan akun sudah **Log Off** dari meja sebelumnya.
2. **Proteksi Login Ganda (`409 CASHIER_ALREADY_ONLINE`):** Jika akun kasir masih aktif di PC lama, login di PC kedua ditolak otomatis. Kasir harus Log Off di PC lama atau meminta **Takeover via PIN 6-Digit Supervisor** jika PC lama mati/hang.
3. **Pengikatan Laci Kas (*Cash Drawer / Shift*):** Shift `OPEN` tercatat bersama `terminal_id` tempat kasir membuka laci, sehingga audit selisih uang fisik mudah dilacak per meja dan per kasir.
4. **Kebersihan Sesi Otomatis:**
   * **Heartbeat:** Pembaruan status aktif berkala melalui `/api/v1/auth/heartbeat`.
   * **Isolasi Tab:** Menggunakan `sessionStorage` sehingga menutup tab/browser mewajibkan login ulang.
   * **Idle Auto-Logout:** Otomatis keluar setelah 15 menit tanpa aktivitas.
   * **Force Logout Backoffice:** Admin/Supervisor dapat memutus paksa sesi kasir yang menggantung dari Backoffice.

---

## 3. Perbandingan 3 Model Penguncian di Lapangan

| Model Penguncian | Cara Kerja | Cocok Untuk | Kelemahan |
| :--- | :--- | :--- | :--- |
| **Device Allowlist + Single Session** *(Standar Enterprise)* | Terminal dikunci ke Outlet via Pairing Code / PIN SPV; Kasir bebas pindah antar-terminal resmi (maks. 1 aktif). | Toko ritel multi-cabang, F&B, dan booth pameran. | Membutuhkan registrasi 15–30 detik saat pertama kali menambah perangkat baru. |
| **Hard Binding Kasir ↔ Terminal** | Akun Kasir A dikunci khusus di `KASIR-01`, ditolak di `KASIR-02` walau perangkat resmi. | Loket khusus dengan 1 kasir 1 laci permanen (mis. loket bank/valas). | Operasional langsung terhenti jika PC rusak atau kasir bertukar shift/meja. |
| **IP Whitelist / VPN Kantor** | Hanya mengizinkan login dari IP publik toko atau jaringan VPN. | Kantor/toko tetap dengan koneksi fiber ber-IP statis. | Sulit diterapkan di pameran/event dengan tethering atau IP seluler dinamis. |

---

## 4. Peta Jalan Implementasi Lapis 1 di SYSPro POS

Untuk melengkapi standar penuh POS Enterprise di atas Lapis 2 yang sudah berjalan:

1. **Inspeksi Skema DB DEV:** Memeriksa struktur eksisting `public.t_pos_terminals` dan `public.t_user_sessions`.
2. **Migrasi Database:** Menambahkan kolom `device_id`, `computer_name`, `pairing_code`, `pairing_expires_at`, `is_revoked`, serta *auto-import* perangkat aktif.
3. **Backend Go:** Menambahkan validasi perangkat terdaftar di `AuthService.Login` (khusus kasir), endpoint *Self-Enrollment* (PIN Supervisor), endpoint *Pairing Code*, dan tombol *Revoke* di Backoffice.
4. **Frontend React:** Menampilkan dialog aktivasi perangkat 15 detik pada `LoginPage.tsx` saat menerima `403 DEVICE_NOT_REGISTERED` dan panel manajemen *Pairing Code* / *Revoke* di **Pengaturan → Master Terminal**.