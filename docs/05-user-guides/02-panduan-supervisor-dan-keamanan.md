# 02. Panduan Otorisasi Supervisor & Keamanan Terminal

Panduan bagi Supervisor, Kepala Toko, dan PIC Event dalam menjaga keamanan 2-lapis POS Enterprise dan mengawasi shift harian.

## 1. Penguncian Terminal 2-Lapis (Standar POS Enterprise)
* **Lapis 1 — Device Allowlist (`/backoffice/settings/device-allowlist`):** Hanya perangkat yang terdaftar pada `public.t_terminal` dan berstatus `ACTIVE` yang boleh dipakai login Kasir (`role_id = 2`).
* **Lapis 2 — Single Active Session (`/backoffice/users?tab=sessions`):** Satu akun Kasir hanya boleh aktif pada 1 perangkat dalam waktu bersamaan. Admin (`1`) dan Developer (`99`) bebas login multi-perangkat untuk memantau Backoffice.

## 2. Aktivasi Perangkat Kasir Baru
* **Cara A — Di Lokasi (15 Detik via PIN Supervisor):** Pada modal merah `Perangkat Belum Terdaftar` di layar `/login`, pilih tab **PIN Supervisor**, pilih Outlet, isi Nama Terminal (mis. `Kasir Meja 02`), lalu masukkan **PIN 6-Digit Supervisor**.
* **Cara B — Jarak Jauh / Booth Pameran (Kode Aktivasi 6-Karakter):**
  1. Buka Backoffice → **Pengaturan → Device Allowlist & Aktivasi** (atau tab **Device Allowlist** di **Master Terminal POS**).
  2. Pilih Outlet tujuan, tentukan masa berlaku (default 15 menit), lalu klik **Buat Kode**.
  3. Kirim kode sekali pakai (contoh: `K8M-42P`) ke staf pameran untuk diinput di tab **Kode Aktivasi 6-Karakter** pada layar Login.

## 3. Mengambil Alih Sesi Kasir (Takeover) & Force Logout
* Jika PC kasir lama mati lampu/hang saat sesi masih aktif, login kasir di PC baru memunculkan modal konflik kuning (`CASHIER_ALREADY_ONLINE`). Masukkan **PIN 6-Digit Supervisor** untuk memutus sesi PC lama dan memindahkan kasir ke PC baru.
* Untuk memutus sesi jarak jauh dari Backoffice, buka **Administrator → Sesi Online & Terminal** (`/backoffice/users?tab=sessions`) lalu klik **Force Logout**.

## 4. Mencabut Izin Perangkat Hilang/Rusak (Revoke)
1. Buka **Pengaturan → Device Allowlist & Aktivasi** (`/backoffice/settings/device-allowlist`).
2. Klik **Cabut Izin** pada perangkat terkait dan tuliskan alasan pencabutan.
3. Sesi aktif pada perangkat tersebut langsung terputus seketika dan tidak bisa digunakan login kasir hingga Admin menekan **Aktifkan** kembali.

## 5. Otorisasi Harian dengan PIN 6-Digit Supervisor
PIN Supervisor digunakan pada aksi sensitif berikut (seluruhnya tercatat di **Audit Trail**):
* Pembatalan transaksi (**Void** + rollback stok otomatis).
* Override harga / diskon manual di atas batas maksimal kasir.
* **Safe Drop** (pengambilan uang tunai di tengah shift).
* **Fallback Mode Lokal Darurat** pada Payment Gateway apabila jaringan provider sedang gangguan.
* Cetak ulang (**Reprint / Copy Struk**) faktur.

## 6. Monitor Shift, EOD Outlet & Fraud Alerts
* **Monitor Shift & EOD (`/backoffice/reports/shifts`):** Pantau seluruh shift `OPEN` / `CLOSED` per outlet secara real-time, cek selisih uang fisik, atau jalankan **Force Close Shift** bila kasir lupa menutup shift.
* **Deteksi Fraud & Anomali (`/backoffice/reports?tab=fraud`):** Pantau lonjakan void, diskon manual ekstrem, dan selisih kas berulang.
* **Laporan Komisi PIC Event (`/backoffice/reports?tab=commissions`):** Review komisi per event/sesi dan catat status pencairan (*settlement*).