# 01. Panduan Operasional Kasir POS (`/pos`)

Panduan harian untuk Kasir (`role_id = 2`) mulai dari login, buka shift, melayani transaksi cepat, pembayaran lokal maupun Payment Gateway, hingga tutup shift Z-Report.

## 1. Login & Aktivasi Perangkat
1. Buka aplikasi Web POS (`/login`).
2. Pilih metode **PIN 6-Digit** (tercepat untuk kasir) atau **Username & Password**.
3. Jika muncul layar merah **Perangkat Belum Terdaftar (`403 DEVICE_NOT_REGISTERED`)**, minta Supervisor memasukkan **PIN 6-Digit Supervisor** atau **Kode Aktivasi 6-Karakter** langsung di modal tersebut.
4. Jika muncul peringatan kuning **Akun Kasir Sedang Aktif di Perangkat Lain (`409 CASHIER_ALREADY_ONLINE`)**, lakukan **Logout** di PC lama atau minta Supervisor mengotorisasi **Ambil Alih Sesi (Takeover)**.

> **Keamanan Sesi:** Menutup tab/browser atau diam selama batas *Idle Timeout* (default 15 menit) akan mengeluarkan sesi otomatis demi keamanan laci kasir.

## 2. Buka Shift Kasir & Safe Drop (ERP Shift)
1. Tekan **`F10`** atau klik tombol **Shift** di topbar untuk membuka shift baru (`Buka Kasir`).
2. Masukkan nominal **Modal Awal** uang tunai fisik di laci.
3. Saat laci terlalu penuh di tengah shift, buka menu **Arus Kas / Safe Drop** — setor sebagian uang tunai ke brankas dengan otorisasi **PIN 6-Digit Supervisor** agar tercatat rapi di X-Report dan Z-Report.

## 3. Memindai Barang & Mengelola Keranjang
* **Scan Barcode (`F2`):** Arahkan scanner ke barcode produk. Gunakan format perkalian **`5*<barcode>`** (contoh: `5*20004224`) untuk langsung memasukkan 5 pcs.
* **Cari Produk (`F3`):** Buka katalog cepat untuk mencari berdasarkan nama, kode, kategori, promo aktif, atau paket bundling.
* **Member & Diskon Karyawan (`F6` / `F7`):** Pilih pelanggan/member (`F6`) agar poin & promo member aktif, atau aktifkan mode karyawan (`F7`).
* **Mode Store vs Event/Pameran:** Jika sedang berjaga di booth/event, pastikan tipe penjualan dan **Event / Sesi Jam Aktif** sudah dipilih agar promo dan komisi PIC tercatat otomatis.
* **Tahan & Panggil Antrean (`F8` / `F9`):** Tekan **`F8`** untuk menahan transaksi pelanggan yang belum selesai, dan **`F9`** untuk memanggilnya kembali.

## 4. Pembayaran & Penyelesaian (`F12`)
1. Tekan **`F12`** untuk membuka modal pembayaran. Sistem menampilkan rincian diskon 2-tahap (Tahap 1 Item + Tahap 2 Invoice) serta opsi tukar **Poin** dan **Cashback** member.
2. Pilih metode bayar:
   * **Tunai (Cash):** Pembulatan otomatis (*Cash-Only Rounding*) berlaku khusus porsi tunai.
   * **QRIS / Debit / Kredit / E-Wallet (Mode Lokal):** QRIS dinamis EMVCo otomatis tampil di Customer Display, atau pilih bank EDC dan isi nomor approval manual.
   * **QRIS / Kartu / E-Wallet (Mode Payment Gateway):** Klik **Buat Tagihan Gateway**. Status dicek otomatis setiap 3 detik — begitu pelanggan selesai bayar (**`PAID`**), faktur otomatis tersimpan dan struk tercetak.
   * **Deduksi (Potong Gaji):** Wajib memilih pelanggan berstatus **Karyawan** (menghasilkan slip transaksi + bukti HRD).
   * **Split Payment:** Aktifkan toggle **Split Payment** untuk menggabungkan beberapa metode (mis. Tunai + QRIS).
3. Tekan **`Ctrl + Enter`** atau klik **Konfirmasi & Selesaikan Transaksi**. Struk tercetak otomatis (58mm/78mm/80mm) dan dapat dikirim via **WhatsApp** atau **QR E-Receipt**.
4. **Cetak Ulang Struk (Copy Struk):** Buka Riwayat Shift (`F4`), pilih faktur, lalu cetak ulang (memerlukan PIN Supervisor sesuai kebijakan audit copy struk).

## 5. Transaksi Saat Internet Putus (Offline Queue)
Jika koneksi internet terputus, indikator topbar berubah menjadi **Offline**. Transaksi tunai tetap dapat disimpan ke antrean lokal browser dan disinkronkan otomatis (atau klik **Sinkronkan**) begitu jaringan kembali online tanpa duplikasi faktur.

## 6. Tutup Shift & Cetak Z-Report
1. Tekan **`F10`** → pilih **Tutup Shift**.
2. Hitung uang tunai fisik di laci dan masukkan angka aktual pada form (termasuk rekonsiliasi total non-tunai EDC/QRIS bila diaktifkan).
3. Konfirmasi penutupan shift dan cetak **Z-Report Thermal** untuk diserahkan bersama setoran kas ke Supervisor.