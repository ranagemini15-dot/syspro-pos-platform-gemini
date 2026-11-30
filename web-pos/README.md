# SYSPro Web POS & Customer Display (`web-pos/`)

Aplikasi **Web POS Kasir & Real-Time Customer Display** berbasis **React + TypeScript + Vite (PWA) + Tailwind CSS + TanStack Query + Zustand**.

## Fitur Utama Tahap 3
- **Autentikasi & Multi-Scope Outlet/Pameran:** Login ke `/api/v1/auth/login` dengan auto-refresh JWT dan switcher outlet/pameran berdasarkan `t_user_scope`.
- **Manajemen Sesi Kasir (`F10`):** Otomatis menampilkan modal Buka Sesi Kasir saat `use_sesi_kasir = true` & belum ada sesi `OPEN`, serta Tutup Sesi + cetak rekap *closing*.
- **Keyboard-First & USB/HID Barcode Scanner:** Global listener `useBarcodeScanner` mendukung sintaks `qty*barcode` (mis. `5*20004224`) dan shortcut penuh `F2`, `F3`, `F6`–`F12`.
- **Reactive Cart Repricing & Pop-up Upsell Promo:** Evaluasi ulang keranjang ke `/api/v1/pos/cart/reprice`, menampilkan baris bonus BOGO otomatis (`[GRATIS B1G1]`) dan kartu aksi cepat (`+1 Gratis` / `Input Member`).
- **Pembayaran Tunai & QRIS Dinamis (`F12`):** Mendukung tombol uang cepat, QRIS dinamis EMVCo, serta header `X-Idempotency-Key` (UUID v4) anti double-submit.
- **Real-Time Customer Display (`/display/:terminalId`):** Layar kedua terhubung via WebSocket `WS /ws/display/:terminalId` (`UPDATE_CART`, `SHOW_QRIS`, `HIDE_QRIS`, `TX_DONE`).
- **Local Print Bridge (`print-bridge/server.mjs`):** Service ringan PC kasir di `http://127.0.0.1:9100` untuk cetak raw ESC/POS & pulse laci kasir (dengan fallback cetak browser 80mm).

## Menjalankan Lokal
```bash
# 1. Instal dependensi
npm install

# 2. Jalankan Web POS dev server (proxy otomatis ke backend-go localhost:8080)
npm run dev

# 3. (Opsional) Jalankan Local Print Bridge di PC Kasir
npm run print-bridge
```
