# SYSPro Mobile POS & Backoffice WFA (PWA Responsif HP & Tablet)

Implementasi **SYSPro Mobile POS** dibangun sebagai **Progressive Web App (PWA) Offline-First** terpadu di dalam `web-pos/`, sehingga seluruh logika harga (`Best-Price Rule`, Auto-Split Kuota Karyawan 40%/30%, Promo BOGO, Member CRM, Deduksi Potong Gaji) dan hak akses numerik (`role_id`) langsung berjalan di **Smartphone (Android/iOS)**, **Tablet (Portrait & Landscape)**, maupun **PC Kasir** tanpa instalasi SDK tambahan.

---

## 1. Fitur Utama Mobile POS & WFA

1. **Instalasi ke Layar Utama (Add to Home Screen / Standalone PWA)**
   - Manifest PWA mendukung orientasi **Portrait & Landscape** (`orientation: "any"`), ikon vektor tajam (`/pwa-icon.svg`), serta shortcut langsung ke **Kasir POS**, **Backoffice (WFA)**, dan **Laporan Penjualan**.
   - Banner **Install Aplikasi** muncul otomatis di halaman Login maupun Header.

2. **Layar Kasir Adaptif (HP, Tablet & Desktop)**
   - **HP & Tablet Portrait (`< 1024px`)**:
     - Navigasi 3-Tab ramah jempol: **Katalog** (grid sentuh dengan indikator jumlah di keranjang), **Keranjang** (kartu item sentuh tanpa geser horizontal), dan **Member & Promo** (CRM, Tipe Penjualan Store/Event + PIC, Voucher, Hold/Recall).
     - **Sticky Checkout Bar**: tombol **BAYAR** dan Grand Total selalu tampil di atas tab bawah dari tab mana pun.
   - **Pemindai Barcode Kamera (`CameraBarcodeModal`)**:
     - Mendukung kamera belakang/depan, lampu flash (*torch*), getar (*haptic*), mode scan beruntun (*continuous scan*), serta input manual `qty*barcode`.
   - **Offline-First Transaction Queue**:
     - Jika sinyal pameran/lapangan terputus, transaksi tetap tersimpan di antrean lokal dan otomatis tersinkron ke `backend-go` saat kembali online.

3. **Backoffice WFA (Work From Anywhere)**
   - Sidebar otomatis berubah menjadi **Off-Canvas Slide Drawer** di HP & Tablet.
   - **Bottom Navigation WFA**: akses cepat 1 ketukan ke **Dashboard**, **Laporan**, **Stok**, **Kasir POS**, dan **Semua Menu**.
   - **Mobile Card DataGrid**: seluruh tabel di Backoffice otomatis berubah menjadi daftar **Kartu Responsif** saat dibuka di layar HP (`< 768px`), lengkap dengan pencarian cepat serta tombol **Export Excel (`.xlsx`) & PDF**.

4. **3 Jalur Cetak Struk Mobile (Print Bridge LAN + Bluetooth + E-Receipt)**
   - **Printer Thermal Bluetooth (`Web Bluetooth ESC/POS`)**: cetak langsung dari Chrome Android/Tablet ke printer portable 58mm / 80mm (RPP02N, Eppos, Panda, VSC, Xprinter, dll.) tanpa aplikasi perantara.
   - **Print Bridge LAN (`:9100`) & Server Spooler**: Print Bridge kini mendengarkan jaringan lokal (`0.0.0.0:9100`) sehingga HP/Tablet di WiFi toko dapat mencetak langsung ke printer PC Kasir terdekat.
   - **Paperless E-Receipt**: menampilkan **QR Code E-Receipt & Rating Pelanggan** langsung di layar selesai bayar, tombol **1-Klik WhatsApp**, dan tombol **Share E-Receipt** (`navigator.share`).

---

## 2. Cara Mengakses dari HP & Tablet

### A. Jaringan WiFi / LAN Toko
1. Jalankan `.\start-dev.ps1` di PC utama. Terminal akan menampilkan alamat IP LAN (mis. `http://192.168.1.8:5173/login`).
2. Pastikan port `5173` (dan `9100` bila memakai Print Bridge LAN langsung) diizinkan pada Windows Firewall jaringan *Private*:
   ```powershell
   New-NetFirewallRule -DisplayName "SYSPro Mobile POS" -Direction Inbound -Protocol TCP -LocalPort 5173,9100 -Action Allow -Profile Private,Domain
   ```

### B. Akses dari Luar / WFA (HTTPS — Direkomendasikan untuk Kamera & Bluetooth)
Agar fitur **Kamera Scan Barcode** dan **Web Bluetooth** aktif penuh di browser HP, gunakan koneksi HTTPS seperti **Cloudflare Tunnel** atau **Tailscale**:
```powershell
cloudflared tunnel --url http://localhost:5173
```
Buka URL `https://xxxx.trycloudflare.com` di Chrome Android / Safari iPad, lalu ketuk **Install** untuk memasang ikon **SYSPro POS** di layar utama perangkat.
