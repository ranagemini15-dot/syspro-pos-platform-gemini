# Spesifikasi Teknis: Customer Display (CFD) Layar Kedua & Full Screen (F11)

**Proyek:** SYSPro Point of Sales (`syspro-pos-platform-gemini`)  
**Modul:** Customer Display (CFD) · Web POS (`web-pos/`) & Local Print Bridge (`print-bridge/`)  
**Target Perilaku:** Deteksi Layar Kedua → Buka **Window Baru** (Bukan Tab Baru) → Pindah ke **Layar Kedua** → Masuk Mode **Full Screen (F11)**

---

## 1. Latar Belakang & Akar Masalah

Pada implementasi sebelumnya di `web-pos/src/lib/cfdDisplay.ts` dan `POSCashierPage.tsx`, aktivasi CFD masih memiliki tiga celah teknis yang menyebabkan perilaku tidak konsisten di browser modern (Chrome/Edge):

1. **Terbuka sebagai Tab Baru:** Jika `targetBounds` belum tersedia (mis. izin *Window Management* belum diberikan), `window.open(url, name, undefined)` otomatis dibuka browser sebagai **tab baru**, bukan *window* terpisah.
2. **Putusnya *User Gesture*:** Pemanggilan `await detectSecondDisplay()` sebelum `window.open()` memutus *transient user activation* dari klik kasir, sehingga popup berisiko diblokir atau diturunkan menjadi tab biasa.
3. **Keterbatasan Full Screen (F11) Lintas-Window di Browser:** JavaScript browser tidak diizinkan menekan tombol fisik **F11** secara paksa, dan `win.document.documentElement.requestFullscreen()` dari jendela kasir ditolak oleh kebijakan keamanan browser pada jendela baru.

---

## 2. Arsitektur Hybrid (Prioritas 2-Jalur)

Karena PC kasir Windows di lingkungan **SYSPro Point of Sales** sudah menjalankan agen lokal **`print-bridge.exe`** pada port `127.0.0.1:9100`, solusi terbaik adalah **Arsitektur Hybrid 2-Jalur** yang otomatis memilih jalur paling optimal tanpa mengubah alur klik kasir:

| Aspek | Jalur 1 (Prioritas Utama): Hybrid `print-bridge` Lokal | Jalur 2 (Fallback Otomatis): Browser Murni (Chrome/Edge) |
| :--- | :--- | :--- |
| **Target Lingkungan** | PC Kasir Windows dengan `print-bridge.exe` aktif (`:9100`) | Browser biasa (tanpa `print-bridge` / macOS / pengujian web) |
| **Deteksi Layar Kedua** | Windows API `EnumDisplayMonitors` via `user32.dll` (*silent*, tanpa kedipan konsol) | `window.getScreenDetails()` (Window Management API) + fallback `window.screen.isExtended` |
| **Buka Window Baru** | Wajib window baru terpisah via `--new-window --app=<URL>` & profil terpisah | Wajib window baru via `features` yang **selalu menyertakan `popup=yes`** + dimensi |
| **Pindah ke Layar Kedua** | Presisi 100% via `--window-position=<Left>,<Top>` & `--window-size=<W>,<H>` | Presisi via `left,top,width,height` + `moveTo`/`resizeTo` (butuh izin *Window Management*) |
| **Mode Full Screen (F11)** | **100% Otomatis F11 Penuh** via `--start-fullscreen` (atau `--kiosk`) tanpa klik tambahan | Mencoba `requestFullscreen()` via `?autofs=1`; jika diblokir browser, tampilkan tombol 1-klik *"Full Screen (F11)"* |
| **Peringatan Layar Tunggal** | Tetap membuka CFD + mengembalikan `has_second_display: false` agar POS menampilkan peringatan | Tetap membuka window terpisah + menampilkan peringatan layar kedua tidak terdeteksi |

---

## 3. Alur Kerja (End-to-End Flow)

1. **Kasir mengaktifkan CFD** (klik tombol **Buka CFD** atau tekan shortcut **`F11`** di `POSCashierPage.tsx`).
2. **Cek Jendela Existing (Jika Dibuka via Browser):** Jika referensi `cfdWindowRef` masih terbuka (`!closed`), cukup fokuskan dan reposisi ke koordinat layar kedua.
3. **Prioritas 1 — Panggil Local Print Bridge (`POST http://127.0.0.1:9100/cfd/open`):**
   * Timeout cepat (`~900ms`) agar tidak menahan UI jika `print-bridge` sedang mati.
   * `print-bridge` membaca daftar monitor lewat `EnumDisplayMonitors`:
     * Jika ditemukan monitor non-primer (`dwFlags & MONITORINFOF_PRIMARY == 0`), ambil `rcMonitor` (`Left`, `Top`, `Width`, `Height`).
     * Jika hanya 1 monitor, gunakan koordinat monitor utama dan tandai `has_second_display: false`.
   * `print-bridge` meluncurkan `msedge.exe` (prioritas) atau `chrome.exe` dengan `CREATE_NO_WINDOW` (`0x08000000`) dan argumen:
     * `--user-data-dir=%LOCALAPPDATA%\SYSProCFDProfile` *(wajib agar tidak bergabung ke proses browser kasir)*
     * `--new-window`
     * `--window-position=<Left>,<Top>`
     * `--window-size=<Width>,<Height>`
     * `--start-fullscreen`
     * `--app=<URL_CFD>`
   * Jika sukses (`HTTP 200 OK`), frontend menampilkan notifikasi status (sukses di layar kedua, atau peringatan jika hanya 1 layar).
4. **Prioritas 2 — Fallback Browser Murni (Jika `print-bridge` Offline):**
   * Jalankan `detectSecondDisplay(true)` untuk mengambil koordinat layar kedua (`getScreenDetails()` / cache).
   * Bangun string `features` yang **selalu menyertakan `popup=yes,left=...,top=...,width=...,height=...,menubar=no,toolbar=no,location=no,status=no`**.
   * Buka `window.open('/display/<terminalId>?autofs=1', 'syspro-cfd-<terminalId>', features)`.
   * Di sisi `CustomerDisplayPage.tsx`, baca parameter `?autofs=1`:
     * Coba `document.documentElement.requestFullscreen()`.
     * Jika browser menolak karena butuh gestur langsung di jendela baru, tampilkan tombol melayang **"Klik untuk Full Screen (F11)"** yang langsung hilang begitu masuk mode layar penuh.

---

## 4. Kontrak API Lokal (`print-bridge` · Port `9100`)

### 4.1. `GET /cfd/displays` (Opsional / Diagnostik)
Mengembalikan daftar monitor yang terdeteksi oleh Windows OS.

**Response `200 OK`:**
```json
{
  "ok": true,
  "screen_count": 2,
  "has_second_display": true,
  "displays": [
    { "index": 0, "is_primary": true, "left": 0, "top": 0, "width": 1920, "height": 1080 },
    { "index": 1, "is_primary": false, "left": 1920, "top": 0, "width": 1366, "height": 768 }
  ]
}
```

### 4.2. `POST /cfd/open`
Membuka jendela baru CFD pada layar kedua dalam mode Full Screen (F11).

**Request Body:**
```json
{
  "url": "https://syspropos.sygmacorp.com/display/WEB-POS-01?autofs=1",
  "fullscreen": true,
  "kiosk": false
}
```

**Response `200 OK`:**
```json
{
  "ok": true,
  "has_second_display": true,
  "screen_count": 2,
  "browser": "msedge",
  "target": {
    "left": 1920,
    "top": 0,
    "width": 1366,
    "height": 768
  },
  "warning": ""
}
```

> **Keamanan Lokal:** Endpoint `/cfd/open` wajib memvalidasi bahwa `url` hanya menggunakan skema `http://` atau `https://` serta mengarah ke path `/display/` agar tidak bisa disalahgunakan untuk membuka URL sembarang.

---

## 5. Daftar File yang Akan Dibuat / Diperbarui

| Lapisan | File | Perubahan Utama |
| :--- | :--- | :--- |
| **Print Bridge (Go)** | `print-bridge/cfd_windows.go` *(baru)* | Implementasi `EnumDisplayMonitors` (`user32.dll`), deteksi path `msedge.exe`/`chrome.exe`, dan peluncuran proses *silent* (`CREATE_NO_WINDOW`) ke layar kedua + `--start-fullscreen`. |
| **Print Bridge (Go)** | `print-bridge/cfd_other.go` *(baru)* | Stub non-Windows (`!windows`) agar kompilasi macOS/Linux tetap bersih. |
| **Print Bridge (Go)** | `print-bridge/main.go` | Registrasi route `GET /cfd/displays` dan `POST /cfd/open` beserta CORS header yang konsisten dengan endpoint print yang sudah ada. |
| **Frontend Utility** | `web-pos/src/lib/cfdDisplay.ts` | Tambah `tryLaunchViaPrintBridge`, pastikan `popup=yes` selalu aktif (anti tab baru), cache koordinat layar kedua, dan kembalikan status `launchedViaBridge`. |
| **Frontend Kasir** | `web-pos/src/pages/POSCashierPage.tsx` | Perbarui `handleOpenCustomerDisplay` (dan shortcut `F11`) agar memanggil `openCustomerDisplayWindow` serta menampilkan toast status/peringatan layar kedua. |
| **Frontend CFD** | `web-pos/src/pages/CustomerDisplayPage.tsx` | Tambah penanganan query `?autofs=1`, deteksi status fullscreen (`fullscreenchange` & rasio layar), dan tombol 1-klik *"Full Screen (F11)"* untuk fallback browser murni. |

---

## 6. Skenario Pengujian & Checklist Verifikasi

1. **Mode 2 Monitor (Windows `Extend`) + `print-bridge` Aktif:**
   * Klik **Buka CFD** (atau tekan `F11`) di kasir.
   * **Hasil diharapkan:** Terbuka **window baru** terpisah (bukan tab), langsung berada di **Monitor 2**, dalam kondisi **Full Screen (F11)** penuh tanpa *address bar* maupun *title bar*.
2. **Mode 1 Monitor + `print-bridge` Aktif:**
   * Klik **Buka CFD**.
   * **Hasil diharapkan:** Muncul peringatan *"Layar kedua tidak terdeteksi"*, namun jendela CFD tetap terbuka terpisah agar operasional tidak terblokir.
3. **Mode 2 Monitor + `print-bridge` Mati (Fallback Browser Murni):**
   * Pastikan izin situs Chrome/Edge: **Pop-ups and redirects = Allow** & **Window management = Allow**.
   * Klik **Buka CFD**.
   * **Hasil diharapkan:** Terbuka **window baru** (`popup=yes`, bukan tab baru) tepat di koordinat **Monitor 2**. Jika browser menahan auto-fullscreen, tombol 1-klik *"Full Screen (F11)"* muncul di pojok atas layar CFD dan hilang otomatis setelah diklik.
4. **Build & Kompilasi:**
   * `go build` di `print-bridge/` (0 error, tanpa konsol berkedip saat dijalankan).
   * `npm run build` (`tsc -b && vite build`) di `web-pos/` (0 error).