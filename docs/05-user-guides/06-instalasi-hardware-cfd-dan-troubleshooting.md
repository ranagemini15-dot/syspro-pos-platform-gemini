# 06. Instalasi Hardware, Print Bridge, CFD, Versi PWA & Troubleshooting

Panduan pemasangan perangkat kasir, pengaturan Layar Pelanggan (CFD), pengecekan versi aplikasi interaktif, daftar shortcut keyboard, dan solusi kendala harian.

## 1. Local Print Bridge (Windows & macOS · `:9100`)
1. Unduh paket installer melalui **Printer & Perangkat Lokal (`/backoffice/settings/hardware`)**.
2. Jalankan layanan `SYSPro-PrintBridge` di PC kasir hingga badge **Print Bridge** di footer kasir menyala hijau (**Online**).
3. Pilih printer struk thermal (58mm/78mm/80mm), printer label Xprinter (TSPL/ZPL 33×15mm 2-kolom), lalu uji melalui **Test Print 58mm** / **Test Print 80mm** dan **Tes Buka Laci (Cash Drawer)**.

## 2. Layar Pelanggan / Customer Display (CFD)
1. Tekan **`F11`** dari layar kasir atau buka `/display/<KODE_TERMINAL>` pada monitor kedua / tablet pelanggan.
2. Kelola iklan gambar/YouTube, *running text ticker*, pesan *broadcast*, dan *QR Feedback* (`/rate/<kode_penjualan>`) di **Layar Pelanggan (CFD Studio)** (`/backoffice/settings/cfd`).

## 3. Cek Versi Aplikasi & Refresh Update (Badge di Bawah `? F1`)
Di pojok kanan header Kasir POS dan Backoffice (tepat di bawah tombol **`? F1`**) terdapat **badge versi kecil** (mis. `v2.11.6`):
* **Warna Netral (Abu-abu):** Aplikasi sudah sinkron. Klik badge untuk membuka **modal status versi** yang mengecek langsung ke server dan menampilkan pesan **"Anda menggunakan versi terbaru"** beserta versi Web, Server API, dan jam cek WIB.
* **Warna Amber Menyala (*Pulse* + Ikon `↻`):** Versi baru sudah tersedia di server dan browser belum memuat ulang. Cukup **klik 1x badge amber tersebut** untuk membersihkan cache lama dan memuat ulang ke rilis terbaru tanpa mengganggu transaksi yang belum selesai.

## 4. Daftar Shortcut Keyboard Resmi

| Shortcut | Area | Fungsi |
| :--- | :--- | :--- |
| **`F1`** | Seluruh Aplikasi | Buka Pusat Bantuan kontekstual (tab baru saat di Kasir POS) |
| **`F2`** | Kasir POS | Fokus cepat ke kolom Scan Barcode (`qty*barcode`) |
| **`F3`** | Kasir POS | Buka Katalog & Pencarian Produk Cepat |
| **`F4`** | Kasir POS | Buka Riwayat Transaksi Shift & Copy Struk |
| **`F6`** | Kasir POS | Cari / Tambah Cepat Pelanggan & Member |
| **`F7`** | Kasir POS | Toggle Diskon Karyawan |
| **`F8`** | Kasir POS | Tahan Transaksi (*Hold*) |
| **`F9`** | Kasir POS | Panggil Kembali Transaksi Ditahan (*Recall*) |
| **`F10`** | Kasir POS | Buka / Tutup Shift Kasir & Cetak Z-Report |
| **`F11`** | Kasir POS | Buka Layar Pelanggan (Customer Display / CFD) |
| **`F12`** | Kasir POS | Buka Modal Pembayaran & Penyelesaian |
| **`Ctrl + Enter`** | Modal Pembayaran | Konfirmasi & Selesaikan Transaksi Cepat |
| **`Alt + P`** | Kasir / Backoffice | Pindah cepat antara Portal Kasir POS dan Backoffice |
| **`Ctrl + K`** | Backoffice | Buka Command Palette untuk lompat ke menu mana saja |

## 5. Solusi Cepat Error & Kendala Umum
* **`403 DEVICE_NOT_REGISTERED`:** Perangkat belum terdaftar / `REVOKED` pada mode `STRICT` → aktivasi via PIN Supervisor atau Kode 6-Karakter.
* **`409 CASHIER_ALREADY_ONLINE`:** Akun kasir masih aktif di PC lain → logout di PC lama atau Takeover via PIN Supervisor.
* **`PRINT_BRIDGE_OFFLINE`:** Jalankan ulang `print-bridge` lokal (`127.0.0.1:9100`) lalu uji Test Print.
* **`GATEWAY_PENDING_TIMEOUT`:** Klik **Cek Status** di modal pembayaran; bila provider gangguan, Supervisor dapat klik **Alihkan ke Mode Lokal (PIN)**.
* **`SUPPLIER_PORTAL_REDIRECT`:** Akun B2B Supplier (`role_id = 10`) otomatis diarahkan ke `/supplier` dan tidak dapat membuka `/pos` atau `/backoffice`.
* **`SETTLEMENT_LOCKED`:** Transaksi yang sudah masuk dokumen Closing Settlement terkunci di database agar tidak terbayar ganda; batalkan (*Void*) dokumen closing jika perlu revisi.

---

<!-- UPDATE-2026-12-09 -->
## Pembaruan Hardware, Print Bridge & Troubleshooting (Desember 2026)

### 1. Pemindahan Pengaturan Identitas & Logo Struk
* Pengaturan **Identitas, Logo Struk, Override Opsional per Terminal, Template Struk Audit, dan Live Preview** kini dipindahkan dari *Pengaturan Hardware* ke **Pengaturan -> Toko (`frmSettingToko`)**.
* Tab **Printer Struk** di **Pengaturan Hardware (`/backoffice/settings/hardware`)** kini difokuskan khusus untuk konfigurasi perangkat fisik: driver printer lokal, ukuran kertas (`58mm`/`78mm`/`80mm`), auto-cut, Cash Drawer, koneksi Print Bridge (`:9100`), dan tombol uji cetak.

### 2. Rebuild Print Bridge untuk Format Metode Pembayaran + Nama Bank
Jika PC kasir memakai executable `print-bridge.exe` lokal yang di-build sebelum 9 Desember 2026, lakukan rebuild singkat dari `backend-go/` (`go build -o print-bridge.exe ./cmd/print-bridge`) agar fallback cetak tanpa `rendered_lines` juga mencetak format `Cash`, `CC (Nama Bank)`, `Debit (Nama Bank)`, `QRIS`, dan `Deduksi`.

### 3. Troubleshooting Cepat Kode Error Kebijakan
* **`SUPERVISOR_PIN_REQUIRED (403)`:** Kebijakan diskon manual nonaktif atau diskon melampaui batas kasir -> masukkan PIN Atasan (SPV/Kepala Toko/Admin/ID 99).
* **`SHIFT_REQUIRED (403)`:** Belum ada shift kasir `OPEN` -> buka shift lewat tombol `F10`.
* **`NEGATIVE_STOCK_FORBIDDEN (403)`:** Stok `t_stok_lokasi` tidak mencukupi -> sesuaikan qty atau gunakan otorisasi PIN Atasan.
* **Laci kasir tidak terbuka padahal transaksi Tunai:** Pastikan **Buka Laci Kasir Otomatis** aktif di *Pengaturan Kebijakan Kasir* DAN *Pengaturan Hardware* terminal, serta Print Bridge `:9100` berstatus **ON**.
