# 03. Panduan Master Data, Promo ROI 7-Tab & Wisata Quran CMS

Panduan untuk **Admin Toko (`1`)**, **Manajer Toko (`5`)**, dan **SPV Acara / Event (`7`)** dalam mengelola katalog produk, suite promosi & ROI, kontrol rilis outlet, hingga ekosistem Wisata Quran.

## 1. Master Produk, Paket Bundling & Cetak Tag Price
* **Data Barang (`/backoffice/produk`):** Kelola SKU, harga jual, HPP, diskon bawaan, supplier utama, foto produk, dan generate barcode EAN-8 otomatis.
* **Paket Bundling (`/backoffice/transaksi/paket`):** Susun kombo produk beserta harga paket yang langsung tampil di katalog kasir.
* **Cetak Label Harga (`/backoffice/print-tag-price`):** Cetak label barcode massal 2-kolom (33×15mm TSPL/ZPL) ke printer label Xprinter melalui Local Print Bridge.
* **CRM, Membership, Karyawan, Bank & Payment:** Dikelola terpusat di `/backoffice/master/pelanggan`, `/membership`, `/karyawan`, `/bank` (auto-parse QRIS NMID/MCC), dan `/payment`.

## 2. Suite Promosi, Event & Analitik ROI 7-Tab (`/backoffice/promos`)
Modul Promosi & Event kini diperluas menjadi **7 tab kerja terpadu** (migrasi `000070`):
1. **Aturan Diskon (`promos`):** Rumus potongan Item (Tahap 1) & Invoice (Tahap 2 *compounding*), BOGO, syarat qty/minimal belanja, dan pengecualian SKU.
2. **Program Promo (`programs`):** Jadwal tanggal, hari aktif berulang (`Sen–Min`), jam *Flash Sale*, dan target segmen member/outlet.
3. **Master Event (`events`):** Event toko/bazaar/rombongan multi-sesi (`Sesi 1 10:00–13:00`, `Sesi 2 13:00–15:00`, `Sesi 3 15:00–17:00`, atau `All Day`), klasifikasi event, dan pembatalan dini.
4. **Master PIC & Rombongan (`pics`):** Pengelolaan PIC (karyawan/mitra eksternal) beserta tarif komisi.
5. **Voucher & Kode Promo (`vouchers`):** Pembuatan kode voucher sekali pakai/kuota terbatas, batas diskon, dan pemantauan pemakaian.
6. **Simulator Promo (`simulator`):** Uji coba keranjang belanja, member, voucher, dan event secara *dry-run* sebelum promo dirilis ke kasir.
7. **Analitik & ROI Promo (`analytics`):** Evaluasi efektivitas promo — bandingkan total diskon yang dikeluarkan terhadap omzet bersih dan margin laba yang dihasilkan.

## 3. Kontrol Rilis & Payment Outlet (`/backoffice/release-control`)
Khusus Admin/Developer: atur rilis produk, promo, dan kanal pembayaran yang aktif pada masing-masing cabang/outlet.

## 4. Kalender Event, Wisata Quran CMS & Cek Status Reservasi Publik
* **Kalender Kunjungan & Bazaar (`/backoffice/event-calendar`):** Pantau seluruh jadwal kunjungan Wisata Quran, rombongan, dan bazaar lengkap dengan **kategori pengunjung** serta **breakdown kendaraan** (bus besar, medium, minibus, mobil pribadi).
* **Jadwal, Sesi & Paket (`?tab=slots`):** Atur kuota peserta per sesi jam, paket kunjungan, dan jadwal buka/tutup.
* **Approval Reservasi (`?tab=approvals`):** Setujui, jadwalkan ulang (*reschedule*), atau tolak reservasi masuk dari publik.
* **CMS & Landing Page Wisata (`?tab=cms`):** Integrasi profil brand, pengaturan visibilitas modul, dan **pengurutan seksi (*section order*)** halaman publik **`/wisata-quran`** tanpa perlu edit kode.
* **Cek Status Reservasi Publik (`/wisata-quran/:reservSlug`):** Setiap rombongan yang mendaftar memperoleh tautan unik untuk memantau status persetujuan dan jadwal kunjungan secara mandiri.