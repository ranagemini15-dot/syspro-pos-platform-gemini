# 01. Panduan Operasional Kasir POS (`/pos`)

Panduan harian untuk **Kasir (`role_id = 2`)** mulai dari login PIN 6-digit, buka/tutup shift ERP, transaksi cepat, pembayaran lokal maupun Payment Gateway Dual-Mode, hingga verifikasi versi aplikasi.

## 1. Login PIN 6-Digit, Keamanan 2-Lapis & Header Seragam
1. Buka halaman `/login` lalu pilih mode **Login PIN (6 Angka)** atau **Username & Password**.
2. Jika muncul modal merah **Perangkat Belum Terdaftar (`403 DEVICE_NOT_REGISTERED`)**, minta Supervisor mengaktivasi perangkat via **PIN 6-Digit Supervisor** atau **Kode Aktivasi 6-Karakter**.
3. Jika muncul modal kuning **Akun Kasir Sedang Aktif di Perangkat Lain (`409 CASHIER_ALREADY_ONLINE`)**, lakukan **Logout** di PC lama atau minta Supervisor mengotorisasi **Ambil Alih Sesi (Takeover)**.
4. Di pojok kanan header kasir terdapat **tab profil user (dropdown Shift & Logout)**, tombol bantuan ringkas **`? F1`** (membuka panduan di tab baru tanpa menghapus keranjang), serta **badge versi aplikasi** tepat di bawahnya.

> **Keamanan Sesi:** Menutup tab/browser atau diam melewati batas *Idle Timeout* (default 15 menit, dapat diatur Admin) akan otomatis mengeluarkan sesi demi keamanan laci kasir.

## 2. Buka Shift Kasir, Safe Drop & Tutup Shift (Z-Report)
1. Tekan **`F10`** (atau klik tombol **Shift** di header) → pilih **Buka Shift** lalu input **Modal Awal** uang tunai di laci.
2. Bila uang tunai laci terlalu penuh di tengah shift, buka **Kas Shift / Safe Drop** untuk mencatat setoran ke brankas dengan otorisasi **PIN 6-Digit Supervisor**.
3. Saat selesai shift, tekan **`F10`** → **Tutup Shift** → hitung uang tunai fisik (*blind closing* bila diaktifkan), isi rekonsiliasi non-tunai (EDC/QRIS), konfirmasi, lalu cetak **Z-Report Thermal**.

## 3. Memindai Barang, Diskon 2-Tahap, Member & Sesi Event
* **Scan Barcode (`F2`):** Mendukung format perkalian **`qty*barcode`** (contoh: `5*20004224` lalu `Enter`).
* **Katalog Cepat (`F3`):** Cari produk berdasarkan nama/kode/kategori, filter produk promo, dan paket bundling.
* **Member (`F6`) & Karyawan (`F7`):** Pilih/daftar cepat member agar poin & cashback aktif, atau aktifkan diskon karyawan (`F7`).
* **Mode Store vs Event/Pameran:** Pilih **Event** dan slot sesi jam aktif (`Sesi 1: 10:00–13:00`, `Sesi 2: 13:00–15:00`, `Sesi 3: 15:00–17:00`, atau `All Day`) agar promo event dan komisi PIC tercatat otomatis.
* **Kode Voucher:** Masukkan kode voucher/promo yang diterbitkan tim marketing di panel promo sebelum checkout.
* **Hold (`F8`) & Recall (`F9`):** Tahan keranjang sementara dan panggil kembali kapan saja.

## 4. Pembayaran Dual-Mode (`F12`), Deduksi HRD & Struk
1. Tekan **`F12`** untuk membuka modal pembayaran. Sistem menampilkan diskon 2-tahap (Tahap 1 Item + Tahap 2 Invoice) dan opsi tukar Poin/Cashback.
2. Pilih metode bayar:
   * **Tunai:** Pembulatan otomatis (*Cash-Only Rounding*) hanya berlaku untuk porsi tunai.
   * **Mode Lokal (QRIS / Debit / Kredit / Transfer):** QRIS dinamis EMVCo otomatis tampil di Customer Display; untuk EDC pilih bank dan input nomor approval.
   * **Mode Payment Gateway (Midtrans / Xendit / Simulator):** Klik **Buat Tagihan Gateway** → status diverifikasi otomatis (`PAID`) → faktur tersimpan & struk tercetak. Jika gateway vendor gangguan, Supervisor dapat menekan **Alihkan ke Mode Lokal (PIN Supervisor)**.
   * **Deduksi Potong Gaji:** Wajib memilih pelanggan berstatus **Karyawan** (menghasilkan slip transaksi + bukti HRD).
   * **Split Payment:** Gabungkan beberapa metode bayar dalam 1 transaksi.
3. Tekan **`Ctrl + Enter`** untuk menyelesaikan transaksi. Kirim struk via **WhatsApp 1-klik** atau **QR E-Receipt**.
4. **Cetak Ulang (Copy Struk):** Buka Riwayat Shift (**`F4`**). Sistem memberi penanda urutan `COPY STRUK #1`, `#2`, dst. dan meminta **PIN Supervisor** untuk Copy `#2` ke atas.
5. **Mode Offline:** Saat internet terputus, transaksi tunai tersimpan aman di antrean lokal browser dan disinkronkan otomatis saat jaringan pulih.

---

<!-- UPDATE-2026-12-09 -->
## Pembaruan Operasional Kasir (Desember 2026)

### 1. Modal Diskon Manual Item & Ubah Harga Satuan
Layar kasir kini menggunakan modal interaktif yang seragam dengan **Diskon Nota Global** (tanpa pop-up browser standar):
1. **Edit Diskon Item Baris:** Klik kolom **Diskon** pada baris keranjang -> jika kebijakan `Izinkan Diskon Manual` nonaktif (atau melewati batas kasir), masukkan **PIN Atasan (SPV / Kepala Toko / Admin / ID 99)** terlebih dahulu -> pilih mode **Persentase (%)** atau **Nominal (Rp)** -> klik preset cepat atau ketik angka -> klik **Terapkan Diskon** (atau **Reset (0%)** untuk kembali ke promo otomatis).
2. **Ubah Harga Satuan:** Klik nominal **Harga** pada baris keranjang -> lengkapi otorisasi PIN Atasan bila diminta -> ketik harga baru atau gunakan tombol cepat (`-5.000`, `-1.000`, `+1.000`, `+5.000`) -> klik **Terapkan Harga** (atau **Harga Katalog** untuk mengembalikan harga asli).
3. **Barang Gratis / Hadiah:** Diskon manual `100%` dan ubah harga `Rp 0` tidak diizinkan pada modal di atas. Gunakan tombol ikon **Hadiah (Complimentary)** pada baris item dengan Kode Alasan, Penanggung Beban, dan PIN Atasan.

### 2. Format Metode Pembayaran pada Struk Thermal
Setiap struk yang dicetak via **Print Bridge (58mm/80mm)**, **Bluetooth ESC/POS**, maupun **PDF Struk** kini menampilkan metode pembayaran beserta nama bank kartu:
* **Tunai:** `Cash` + baris `Kembali`.
* **Kartu Kredit / Debit:** `CC (Nama Bank)` / `Debit (Nama Bank)` (otomatis turun ke 2 baris pada kertas 58mm jika nama bank panjang).
* **QRIS & Potong Gaji:** `QRIS` dan `Deduksi` (diikuti blok **Bukti Potong Gaji Karyawan** khusus Deduksi).
* **Split Payment:** Setiap jalur pembayaran ditampilkan berurutan beserta baris `Total Bayar`.

### 3. Perilaku Cetak Otomatis, Cash Drawer, Shift & Stok Minus
* **Wajib Buka Shift:** Jika kebijakan `Wajibkan Buka Shift` aktif, kasir harus membuka shift (`F10`) terlebih dahulu sebelum tombol pembayaran dapat diselesaikan.
* **Stok 0 / Minus:** Jika `Izinkan Stok Minus` dimatikan, menambah item melebihi stok akan menampilkan peringatan stok; paksa lanjut hanya bisa dilakukan dengan **PIN Atasan**.
* **Cetak Otomatis Nonaktif + Auto-Drawer Aktif:** Jika admin mematikan cetak struk otomatis namun mengaktifkan buka laci otomatis, pembayaran **Tunai** tetap otomatis membuka laci kasir tanpa membuang kertas (kasir tetap bisa menekan **Print Bridge / Bluetooth** secara manual jika pelanggan meminta struk).
