# 02. Panduan Supervisor, Manajer Toko & Keamanan Terminal

Panduan operasional untuk **Supervisor (`role_id = 3`)** dan **Manajer Toko (`role_id = 5`)** dalam pengamanan 2-lapis POS Enterprise, otorisasi PIN harian, pengawasan shift EOD, serta pemantauan anomali.

## 1. Arsitektur Penguncian Terminal 2-Lapis
* **Lapis 1 — Device Allowlist (`/backoffice/settings/device-allowlist`):** Hanya perangkat berstatus `ACTIVE` yang diizinkan login Kasir (`role_id = 2`) saat kebijakan `STRICT` aktif.
* **Lapis 2 — Single Active Session (`/backoffice/users?tab=sessions`):** 1 akun Kasir hanya aktif di 1 perangkat pada satu waktu. Admin (`1`) dan Developer (`99`) bebas multi-perangkat untuk pemantauan.

## 2. Aktivasi Perangkat Kasir Baru (PIN & Kode 6-Karakter)
* **Jalur 1 — Di Lokasi (PIN 6-Digit Supervisor):** Pada modal merah `403 DEVICE_NOT_REGISTERED` di layar `/login`, pilih tab **PIN Supervisor**, pilih Outlet, isi Nama Terminal (mis. `Kasir Meja 02`), lalu ketik PIN 6-Digit Supervisor.
* **Jalur 2 — Jarak Jauh / Pameran (Kode Aktivasi 6-Karakter):** Minta Admin/Supervisor membuat kode sekali pakai (default berlaku 15 menit, contoh `A7K-92P`) di **Device Allowlist**, lalu kirimkan kode ke staf di lokasi (jangan pernah membagikan PIN 6-Digit via chat).

## 3. Takeover Sesi (`409`), Force Logout & Revoke Perangkat
* **Takeover (`409`):** Bila PC kasir lama mati lampu/hang saat shift berjalan, masukkan **PIN 6-Digit Supervisor** pada modal konflik kuning di PC pengganti untuk memindahkan sesi kasir.
* **Force Logout & Cabut Izin (`Revoke`):** Jika perangkat pameran hilang atau ditarik, segera laporkan ke Admin untuk mencabut izin perangkat di **Device Allowlist** sehingga sesi langsung terputus permanen.

## 4. Otorisasi PIN 6-Digit Harian (Tercatat di Audit Trail)
1. **Void / Pembatalan Transaksi** (otomatis mengembalikan stok).
2. **Override Harga / Diskon Manual** melebihi batas kasir.
3. **Safe Drop** (setoran uang tunai brankas di tengah shift).
4. **Cetak Ulang Struk (`Copy #2` ke atas)**.
5. **Fallback Mode Lokal Darurat** saat Payment Gateway mengalami gangguan.

## 5. Monitor Shift EOD, Fraud Alerts & Bantuan Cepat
* **Monitor Shift & EOD Outlet (`/backoffice/reports/shifts`):** Pantau seluruh shift `OPEN`/`CLOSED`, cek selisih uang fisik dan non-tunai, serta jalankan **Force Close Shift** bila kasir lupa menutup shift.
* **Deteksi Fraud & Anomali (`/backoffice/reports?tab=fraud`):** Pantau pola void tinggi, diskon manual ekstrem, atau selisih kas berulang.
* **Komisi PIC Event (`/backoffice/reports?tab=commissions`):** Tinjau faktur per PIC/sesi dan koordinasikan status pencairan.
* **Perbedaan Cakupan Supervisor (`3`) vs Manajer Toko (`5`):** Berdasarkan optimasi RBAC `000053`, Manajer Toko memiliki akses penuh operasional non-admin (termasuk SCM Hub, Pembelian, CMS Wisata Quran, dan seluruh laporan analitik), sedangkan Supervisor fokus pada operasional harian toko & shift.

---

<!-- UPDATE-2026-12-09 -->
## Pembaruan Otorisasi PIN Atasan & Kode Error Kebijakan (Desember 2026)

### 1. Aturan Ketat PIN Atasan (Role Atas)
* Otorisasi PIN 6-Digit pada kasir hanya menerima akun **Supervisor (`role_id = 3`)**, **Manajer/Kepala Toko (`role_id = 5`)**, **SPV Event (`role_id = 7`)**, **Administrator (`role_id = 1`)**, dan **Developer (`role_id = 99`)**.
* PIN akun **Kasir (`role_id = 2`)** ditolak otomatis oleh sistem.
* Otorisasi PIN Atasan berlaku sementara untuk transaksi berjalan (maksimal 15 menit) dan **langsung direset setelah checkout selesai**, sehingga transaksi berikutnya wajib otorisasi baru.

### 2. Tindakan Kasir yang Memerlukan PIN Atasan
1. **Diskon Manual Item, Diskon Nota Global, & Ubah Harga Satuan** ketika kebijakan `Izinkan Diskon Manual di Layar Kasir` tidak dicentang, atau nominal diskon melampaui **Batas Maksimum Diskon Manual Kasir (%)**.
2. **Paksa Jual Stok Kosong / Minus** ketika kebijakan `Izinkan Transaksi Saat Stok Kosong / Minus` tidak dicentang.
3. **Tandai Sebagai Hadiah (Complimentary)**, **Void Transaksi**, **Cetak Ulang `COPY #2+`**, **Safe Drop**, dan **Takeover Sesi Kasir Ganda**.

### 3. Kode Error Kebijakan Baru (403 Forbidden)
| Kode Error | Arti & Penyebab | Tindakan Supervisor |
| :--- | :--- | :--- |
| `SUPERVISOR_PIN_REQUIRED` | Kasir mencoba diskon manual / ubah harga tanpa otorisasi PIN Atasan atau melebihi batas `%` kasir. | Verifikasi kebutuhan transaksi lalu masukkan PIN Atasan di layar kasir. |
| `SHIFT_REQUIRED` | Kasir mencoba checkout tanpa shift `OPEN` saat kebijakan wajib shift aktif. | Minta kasir membuka shift (`F10`) dan mengisi modal awal terlebih dahulu. |
| `NEGATIVE_STOCK_FORBIDDEN` | Qty keranjang melebihi stok aktual di `t_stok_lokasi` saat kebijakan stok minus nonaktif. | Cek fisik barang; sesuaikan qty ke stok tersedia atau masukkan PIN Atasan bila memang barang tersedia secara fisik (segera lakukan Stok Opname). |
