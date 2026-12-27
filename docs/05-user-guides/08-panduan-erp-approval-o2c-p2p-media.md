# 08. Panduan ERP: Approval, O2C B2B, P2P Lengkap & Media Storage

Panduan operasional modul ekspansi ERP (migrasi `000099`–`000102`) untuk **Administrator (`1`)**, **Manajer Toko (`5`)**, **Staf Gudang (`4`)**, **Akuntan / Finance (`6`)**, dan **Developer (`99`)**. Seluruh menu ERP di bawah ini terisolasi dari akun Kasir (`role_id = 2`).

---

## 1. Pengaturan Penyimpanan Media & Arsip Hardcopy Dinamis (`/backoffice/settings/media-storage`)

Digunakan oleh **Administrator / Developer** untuk mengelola server penyimpanan lampiran dokumen hardcopy (invoice scan, surat jalan, bukti bayar, media produk) agar mudah berpindah provider tanpa *downtime*.

* **Provider yang Didukung:** Local Filesystem (`LOCAL`), MinIO (`MINIO`), RustFS (`RUSTFS`), AWS S3 (`S3`), Cloudflare R2 (`R2`), Google Cloud Storage (`GCS`), dan Google Drive (`GOOGLE_DRIVE`).
* **Langkah Konfigurasi & Perpindahan Server:**
  1. Buka **Pengaturan → Penyimpanan Media & Hardcopy** (`/backoffice/settings/media-storage`).
  2. Klik **Tambah Profil**, pilih tipe provider, lalu isi endpoint/bucket/kredensial (secret otomatis dienkripsi **AES-256-GCM** di server).
  3. Klik **Tes Koneksi** pada draft untuk memastikan izin tulis & baca berhasil sebelum menyimpan.
  4. Simpan profil, lalu klik **Aktifkan** agar unggahan dokumen baru langsung mengarah ke provider tersebut.
  5. Bila memindahkan file lama ke server baru, gunakan tombol **Migrasi Massal** untuk menyalin seluruh objek antar profil aktif secara aman tanpa memutus URL `/api/v1/media/:uuid`.

> **Catatan:** Jangan menghapus profil storage yang masih aktif atau masih menjadi rujukan objek lama sebelum proses migrasi massal selesai dan terverifikasi.

---

## 2. ERP Approval Matrix, Inbox Persetujuan, Document Flow & Master Kredit/Pajak (`/backoffice/approvals`)

Pusat kendali persetujuan lintas modul dan parameter kredit/pajak mitra bisnis.

1. **Tab Inbox Persetujuan:** Pantau seluruh pengajuan dokumen yang menunggu keputusan (`PENDING`). Klik detail untuk meninjau nominal/alasan lalu eksekusi **Setujui (Approve)** atau **Tolak (Reject)** beserta catatan.
2. **Tab Matriks Persetujuan (Admin/Dev):** Definisikan aturan approval berjenjang berdasarkan tipe dokumen (`PR`, `PO`, `SO`, dll.) dan rentang nominal. Gunakan fitur **Simulasi Rule** untuk menguji aturan mana yang otomatis terpanggil sebelum dipakai produksi.
3. **Tab Document Flow:** Telusuri keterkaitan dokumen hulu–hilir (`PR → RFQ → PO → GRN → AP` atau `SQ → SO → DO → AR → CN`) menggunakan visualisasi graf maupun tombol **Flow Dokumen** (`DocumentFlowDrawer`) di halaman transaksi.
4. **Tab Kredit & Pajak Mitra:**
   * **Pelanggan (Admin/Dev):** Atur **Limit Kredit**, **Term of Payment (TOP)**, status **Credit Hold**, dan **NPWP** pelanggan B2B.
   * **Supplier (Admin/Dev):** Lengkapi status pajak (**PKP / NPWP**) dan nomor rekening bank resmi pemasok.

---

## 3. Order-to-Cash (O2C) B2B (`/backoffice/sales-o2c`)

Alur penjualan korporasi / grosir lengkap yang terintegrasi dengan stok gudang, batas kredit pelanggan, dan piutang (`AR Invoice`).

1. **Sales Quotation (`SQ`):** Buat penawaran harga resmi untuk pelanggan B2B, atur tanggal berlaku & harga per SKU, lalu cetak PDF/A4 melalui tombol **Cetak**.
2. **Sales Order (`SO`):** Konversi langsung `SQ` yang disetujui menjadi `SO` (atau buat `SO` baru). Saat klik **Konfirmasi**, sistem otomatis melakukan **Credit Check** terhadap limit kredit & status *hold* pelanggan.
3. **Delivery Order (`DO`):** Buat surat jalan dari `SO` yang terkonfirmasi. Klik **Kirim (Ship)** untuk memotong stok gudang secara atomik, cetak Surat Jalan resmi, lalu tandai **Terkirim (Delivered)** setelah diterima pelanggan.
4. **Faktur Piutang (`AR Invoice`) & Retur / Nota Kredit (`CN`):**
   * Dari `DO`, klik **Buat AR Invoice** agar faktur piutang otomatis tertaut ke `so_id` dan `do_id`.
   * Untuk pengembalian barang atau koreksi nilai faktur, gunakan tab **Retur Penjualan / CN**, simpan draft, lalu **Posting** untuk mengembalikan stok (bila berlaku) dan menerbitkan Nota Kredit resmi.

---

## 4. Procure-to-Pay (P2P) Lengkap (`/backoffice/procurement-p2p`)

Mengatur siklus pengadaan formal mulai dari permintaan internal hingga alokasi biaya tambahan (*Landed Cost*) pada barang masuk.

1. **Purchase Requisition (`PR`):** Staf/departemen membuat permintaan pembelian barang beserta gudang tujuan & tanggal dibutuhkan. Setelah disetujui (`APPROVE`), `PR` dapat dikonversi langsung menjadi **`PO`** maupun dikirim ke proses **`RFQ`**.
2. **RFQ & Komparasi Vendor:** Tambahkan beberapa penawaran harga vendor pada satu `RFQ` (membandingkan total harga, *lead time* hari, dan *payment term*). Klik **Award** pada vendor pemenang untuk menerbitkan **`PO`** otomatis.
3. **Retur Pembelian / AP Debit Note (`RTV / DN`):** Catat barang rusak/selisih yang dikembalikan ke supplier, pilih opsi **Potong Stok** bila barang fisik keluar dari gudang, lalu **Posting** dan cetak Nota Debit resmi.
4. **Landed Cost Allocation (`LC`):**
   * Tambahkan biaya angkut, bongkar muat, asuransi, atau bea masuk terhadap satu dokumen **GRN**.
   * Pilih metode alokasi **`BY_VALUE`** (proporsional nilai barang) atau **`BY_QTY`** (proporsional jumlah unit) — pembulatan dihitung presisi hingga sen terakhir agar total alokasi selalu 100% cocok dengan nilai voucher.
   * Klik **Posting** untuk membebankan tambahan HPP per unit dan cetak Lembar Alokasi Landed Cost resmi.

---

## 5. Praktik Terbaik & Keamanan

* Gunakan tombol **Cetak Dokumen** (`PrintDocumentViewer`) agar seluruh cetakan `SQ`, `SO`, `DO`, `CN`, `PR`, `RFQ`, `RTV/DN`, dan `Landed Cost` otomatis memakai kop surat hierarki organisasi resmi.
* Pantau perubahan status kredit dan profil storage melalui menu **Audit Trail** (`/backoffice/settings/audit-logs`).
* Untuk alur gudang dasar (`PO → GRN → Transfer → Opname → Settlement Konsinyasi`), tetap rujuk **[Modul 04: Panduan Gudang, SCM & Laporan](04-panduan-gudang-scm-dan-laporan.md)**.
