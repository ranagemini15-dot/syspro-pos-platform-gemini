# 06. Instalasi Hardware, Print Bridge, CFD & Troubleshooting

Panduan pemasangan perangkat kasir (printer thermal, printer label, cash drawer, customer display) serta solusi cepat gangguan harian.

## 1. Instalasi Local Print Bridge (Windows & macOS)
Browser web tidak dapat mengirim perintah ESC/POS maupun TSPL/ZPL langsung ke port printer lokal; SYSPro POS menggunakan layanan ringan **Local Print Bridge** di `http://127.0.0.1:9100`.
1. Unduh paket installer melalui menu **Printer & Perangkat Lokal (`/backoffice/settings/hardware`)** atau tautan distribusi `/downloads/`.
2. Ekstrak dan jalankan `SYSPro-PrintBridge` (pastikan indikator **Print Bridge Online** di footer kasir berwarna hijau).
3. Di menu **Printer & Perangkat Lokal (`/backoffice/settings/hardware`)**, pilih printer thermal struk (58mm/78mm/80mm), printer label Xprinter (TSPL/ZPL), dan aktifkan opsi **Auto-Print** / **Auto-Open Cash Drawer**.
4. Klik tombol **Test Print 58mm** atau **Test Print 80mm** untuk memastikan layout logo, karakter, dan pemotongan kertas (*auto-cut*) sudah presisi 1:1.

## 2. Pemasangan Customer Display (CFD)
1. Buka tab/monitor kedua (atau tablet pelanggan) pada URL **`/display/<KODE_TERMINAL>`** (contoh: `/display/WEB-POS-01`), atau tekan **`F11`** dari layar kasir.
2. Atur playlist iklan gambar/video YouTube, *running text ticker*, pesan *broadcast*, dan *QR Feedback* pelanggan melalui **Layar Pelanggan (CFD Studio)** di `/backoffice/settings/cfd`.
3. Saat kasir memindai barang atau menampilkan QRIS (Lokal maupun Payment Gateway), Customer Display otomatis menampilkan item, total, dan kode QR secara real-time via WebSocket.

## 3. Daftar Shortcut Keyboard Resmi

| Shortcut | Lokasi | Fungsi |
| :--- | :--- | :--- |
| **`F1`** | Seluruh Aplikasi | Membuka Pusat Bantuan kontekstual (tab baru saat di Kasir) |
| **`F2`** | Kasir POS | Fokus cepat ke kolom Scan Barcode |
| **`F3`** | Kasir POS | Buka Modal Pencarian & Katalog Produk |
| **`F4`** | Kasir POS | Buka Riwayat Transaksi Shift & Cetak Ulang Struk |
| **`F6`** | Kasir POS | Cari / Pilih Pelanggan & Member |
| **`F7`** | Kasir POS | Toggle Status Diskon Karyawan |
| **`F8`** | Kasir POS | Tahan Transaksi (*Hold*) |
| **`F9`** | Kasir POS | Panggil Kembali Transaksi Ditahan (*Recall*) |
| **`F10`** | Kasir POS | Buka / Tutup Shift Kasir & Z-Report |
| **`F11`** | Kasir POS | Buka Layar Customer Display (CFD) |
| **`F12`** | Kasir POS | Buka Modal Pembayaran & Penyelesaian |
| **`Ctrl + Enter`** | Modal Pembayaran | Konfirmasi & Selesaikan Transaksi Cepat |
| **`Alt + P`** | Kasir / Backoffice | Pindah cepat antara Portal Kasir POS & Backoffice |
| **`Ctrl + K`** | Backoffice | Buka Command Palette (lompat cepat ke menu mana saja) |

## 4. Matriks Troubleshooting Cepat

| Gejala / Kode Error | Penyebab Utama | Solusi Cepat |
| :--- | :--- | :--- |
| **`403 DEVICE_NOT_REGISTERED`** | Mode Device Allowlist `STRICT` aktif dan perangkat belum terdaftar/dicabut. | Aktivasi via **PIN 6-Digit Supervisor** atau **Kode Aktivasi 6-Karakter** di modal login. Jika `REVOKED`, aktifkan ulang di Backoffice. |
| **`409 CASHIER_ALREADY_ONLINE`** | Akun kasir masih login di PC lain. | Logout di PC lama, atau minta Supervisor memasukkan PIN untuk **Ambil Alih Sesi**. |
| **Print Bridge Offline / Struk tidak keluar** | Aplikasi `print-bridge` belum berjalan di PC lokal. | Jalankan `print-bridge.exe` (Windows) / `print-bridge` (macOS), pastikan port `127.0.0.1:9100` aktif, lalu uji **Test Print**. |
| **Status QRIS Gateway masih `PENDING`** | Webhook tertunda atau pelanggan belum menyelesaikan bayar di aplikasinya. | Klik tombol **Cek Status** di modal pembayaran. Bila gateway gangguan, Supervisor dapat menekan **Alihkan ke Mode Lokal (PIN)**. |
| **Layar keluar sendiri ke `/login`** | Idle Timeout tercapai, tab ditutup, atau sesi di-Force Logout Admin. | Login ulang normal menggunakan PIN/password Anda. |
| **Tampilan web terasa versi lama** | Cache browser/Service Worker lama. | Tekan **`Ctrl + Shift + R`** untuk memuat ulang versi rilis terbaru. |