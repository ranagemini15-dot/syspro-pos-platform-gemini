# 03. Panduan Master Data, Promo 3-Level & Wisata Quran

Panduan pengelolaan data induk, strategi promosi bertingkat, kontrol rilis outlet, hingga reservasi & CMS Wisata Quran.

## 1. Master Produk, Tag Price & Paket Bundling
* **Data Barang (`/backoffice/produk`):** Tambah/edit SKU, harga jual, HPP, diskon bawaan, gambar produk, dan generate barcode EAN-8 otomatis.
* **Cetak Label Harga (`/backoffice/print-tag-price`):** Cetak label barcode & harga massal ke printer label Xprinter (preset 33x15mm 2-kolom TSPL/ZPL via Local Print Bridge).
* **Paket Bundling (`/backoffice/transaksi/paket`):** Susun produk paket kombo beserta harga bundling khusus yang langsung tampil di katalog kasir.

## 2. Master Pelanggan, Membership, Karyawan & Pembayaran
* **Pelanggan & Member (`/backoffice/master/pelanggan`):** Kelola data member, impor massal Excel/CSV, saldo poin, dan saldo cashback.
* **Master Membership & Loyalty (`/backoffice/master/membership`):** Atur tier keanggotaan, persentase poin, dan aturan cashback.
* **Karyawan & Wiraniaga (`/backoffice/master/karyawan`):** Kelola data karyawan (`is_employee`) yang berhak memakai diskon karyawan dan metode **Deduksi Potong Gaji** (tersinkronisasi otomatis dengan HRIS).
* **Master Bank & Metode Pembayaran (`/backoffice/master/bank` & `/backoffice/master/payment`):** Kelola rekening merchant, string QRIS lokal (auto-parse NMID/MCC), serta aktif/nonaktif metode bayar di kasir (`t_pay_methode`).

## 3. Arsitektur Promo 3-Level (`/backoffice/promos`)
1. **Level 1 — Aturan Diskon (`Discount Rules`):** Buat rumus potongan (persentase, nominal tetap, BOGO, diskon bertingkat) pada level Item (Tahap 1) atau Invoice (Tahap 2 *compounding*) beserta prioritas dan pengecualian produk.
2. **Level 2 — Program Promo (`Promotion Programs`):** Ikat aturan diskon ke jadwal tanggal, hari aktif (mis. Jumat/Weekend), jam *Flash Sale*, atau kode voucher.
3. **Level 3 — Master Event & PIC (`/backoffice/promos?tab=events` & `?tab=pics`):** Buat event pameran/bazaar harian (mendukung *All Day* atau multi-sesi jam), kaitkan promo khusus event, dan tetapkan PIC penerima komisi.

## 4. Kontrol Rilis & Payment Outlet (`/backoffice/release-control`)
Atur distribusi produk, promo, dan kanal pembayaran yang dirilis ke masing-masing cabang/outlet agar kebijakan antar-toko tetap terkontrol dari pusat.

## 5. Kalender Event & CMS Wisata Quran (`/backoffice/event-calendar`)
* **Kalender Kunjungan & Bazaar:** Lihat jadwal kunjungan rombongan Wisata Quran, event toko, dan bazaar dalam tampilan kalender bulanan/mingguan.
* **Jadwal, Sesi & Paket (`?tab=slots`):** Atur kuota peserta per sesi jam, jadwal dinamis, dan paket VIP/reguler.
* **Approval Reservasi (`?tab=approvals`):** Setujui, jadwalkan ulang (*reschedule*), atau tolak reservasi masuk dari halaman publik `/wisata-quran`.
* **CMS Landing Page (`?tab=cms`):** Perbarui konten promo, galeri, jadwal, dan informasi halaman publik **`/wisata-quran`** tanpa perlu mengubah kode.