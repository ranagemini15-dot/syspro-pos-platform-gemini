# 08. Panduan ERP Suite: Approval, O2C, P2P, WMS, Finance, Executive BI & Media Storage

Panduan operasional modul ekspansi ERP lengkap (migrasi `000099`–`000105`) untuk **Administrator (`1`)**, **Supervisor (`3`)**, **Staf Gudang (`4`)**, **Manajer Toko (`5`)**, **Akuntan / Finance (`6`)**, dan **Developer (`99`)**. Seluruh menu Backoffice ERP terisolasi dari akun Kasir (`role_id = 2`), sementara kasir tetap dapat memanfaatkan pengecekan stok ATP real-time melalui `/api/v1/pos/atp/*`.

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

## 5. WMS Enterprise (`/backoffice/wms-enterprise`)

Mengelola persediaan gudang tingkat enterprise dengan pelacakan kedaluwarsa, kontrol ketersediaan jual (ATP), antrean QC, pemindahan antar rak, dan pengisian ulang otomatis.

1. **Tab Lot / Batch & ATP:**
   * Pantau saldo per batch/expiry (urut **FEFO** — barang mendekati kedaluwarsa `<= 30 hari` diberi tanda peringatan merah).
   * Ubah status QC lot (`AVAILABLE`, `QUARANTINE`, `BLOCKED`, `EXPIRED`) agar lot bermasalah tidak terpakai oleh Wave Pick maupun reservasi.
   * Gunakan tombol **Reservasi Stok (ATP)** untuk mengunci kuantitas bagi dokumen `SO`/`DO`/`TRF`/`MANUAL`, dan klik **Release** untuk mengembalikannya ke ATP.
2. **Tab Putaway / QC & Bin Move:**
   * Catat barang masuk ke antrean Putaway/QC, lalu selesaikan dengan **Lolos QC** (masuk sebagai `AVAILABLE` di bin tujuan), **Karantina**, atau **Reject**.
   * Gunakan formulir **Bin-to-Bin Move** untuk memindahkan stok antar rak di dalam gudang (tercatat otomatis di histori dan dapat dicetak tiket pindahnya).
3. **Tab Wave Pick / Pack:**
   * Pilih strategi **`FEFO`** (kedaluwarsa terdekat) atau **`FIFO`** (masuk terdahulu), masukkan daftar SKU & qty, lalu klik **Alokasikan Wave**. Sistem otomatis memecah lintas lot/bin dan menandai item kurang sebagai **`SHORT`**.
   * Konfirmasi tahap **Pick**, **Pack**, **Selesai**, dan cetak Daftar Pick List resmi.
4. **Tab Auto-Replenishment (Min/Max → PR):**
   * Daftarkan aturan `min_qty`, `max_qty`, `reorder_qty`, dan `supplier utama` per SKU/gudang.
   * Klik **Scan Ulang** untuk mendeteksi seluruh SKU dengan `ATP < Min`, pilih item (opsional), lalu klik **1-Klik Buat PR Otomatis** agar draft `PR` langsung diterbitkan di modul Pengadaan ERP.

---

## 6. Finance & Controlling ERP (`/backoffice/finance-controlling`)

Pusat pengendalian anggaran, rekonsiliasi bank otomatis, laporan grup multi-entitas, dan pelaporan pajak terintegrasi.

1. **Tab Budget & Variance:**
   * Buat rencana anggaran tahunan per Entitas (PT), Tahun Fiskal, dan akun COA (nilai dibagi merata otomatis per bulan bila hanya mengisi `Total/Tahun`).
   * Setujui anggaran (**Approve**) lalu klik **Variance** untuk membandingkan realisasi General Ledger (`POSTED`) terhadap anggaran beserta persentase utilisasi (ditandai merah bila `OVER`).
2. **Tab Bank Auto-Reconcile:**
   * Pilih Entitas & Akun Kas/Bank, pilih format **`CSV`** atau **`SWIFT MT940`**, tempel isi rekening koran, lalu klik **Impor Statement**.
   * Klik **Auto-Match / Auto-Reconcile** agar sistem mencocokkan mutasi bank (`CREDIT` ↔ GL `DEBIT`, `DEBIT` ↔ GL `CREDIT`) secara otomatis berdasarkan nominal, tanggal, dan referensi (skor `>= 80`). Baris sisa dapat ditandai **Ignore**.
3. **Tab Inter-Company & Konsolidasi:**
   * Catat transaksi antar entitas (`PT Penjual → PT Pembeli`) untuk membuat dokumen *mirror* (`IC ↔ ICB`) serta antrean jurnal *outbox*, lalu klik **Settle** saat dilunasi.
   * Tinjau tabel **Laporan Konsolidasi Holding** yang otomatis mengeliminasi pendapatan/HPP dan saldo terbuka Inter-Company untuk menghasilkan angka **Net Konsolidasi Holding**.
4. **Tab Tax Center (PPN / PPh):**
   * Filter berdasarkan Entitas, Tahun, dan Bulan untuk melihat ringkasan **PPN Keluaran (AR)**, **PPN Masukan (AP)**, **PPN Netto (Kurang/Lebih Bayar)**, **Total PPh 21/23/4(2)**, serta referensi omzet POS ritel.
   * Klik **Export CSV e-Faktur** untuk mengunduh berkas siap olah atau **Cetak SPT Summary** untuk arsip resmi.

---

## 7. Executive BI & POS ↔ ERP ATP Command Center (`/backoffice/executive-bi`)

Pusat pemantauan eksekutif lintas modul ERP sekaligus kontrol keselarasan stok antara gudang WMS dan terminal kasir POS.

1. **Tab Executive Overview:**
   * Filter berdasarkan **Entitas (PT)** dan rentang tanggal (default MTD).
   * Tinjau **8 KPI utama**: Total Omzet (POS + B2B & porsi B2B %), Piutang B2B Open/Overdue (AR), Utang Supplier Open/Overdue (AP), Nilai Persediaan WMS & Lot Exp ≤ 30h, SKU Kurang & Putaway/Wave, PR/RFQ Terbuka, Pending Approval & Bank Unreconciled, serta Drift POS vs WMS ATP.
   * Klik kartu **Peringatan Eksekutif** (`CRITICAL` / `WARNING` / `INFO`) untuk langsung menuju modul tindak lanjut.
   * Pantau grafik batang tren harian **POS vs B2B** serta tabel kinerja per entitas. Gunakan **Cetak Executive Brief** untuk laporan rapat manajemen (A4 Landscape).
2. **Tab POS ↔ WMS ATP Sync:**
   * Pilih gudang yang terhubung ke outlet/toko lalu tinjau tabel **Drift** (perbedaan antara stok kasir `t_stok_lokasi` dan ATP gudang `t_wms_stock_lot`).
   * Klik **Sinkronkan WMS → POS ATP** untuk menyelaraskan stok kasir secara atomik dan mencatat histori audit (`t_erp_pos_atp_sync_log`).
3. **Tab Histori Snapshot KPI:**
   * Klik **Capture Snapshot Hari Ini** kapan saja (atau dari tab Overview) untuk membekukan capaian KPI MTD harian ke `t_erp_bi_kpi_snapshot` guna evaluasi tren historis.

---

## 8. Praktik Terbaik & Keamanan

* Gunakan tombol **Cetak Dokumen** (`PrintDocumentViewer`) agar seluruh cetakan `SQ`, `SO`, `DO`, `CN`, `PR`, `RFQ`, `RTV/DN`, `Landed Cost`, `Pick List`, `Putaway`, `Bin Move`, `Replenishment`, `Budget Variance`, `Konsolidasi`, `Tax Center`, dan `Executive Brief` otomatis memakai kop surat hierarki organisasi resmi.
* Pantau perubahan status kredit, profil storage, dan transaksi controlling melalui menu **Audit Trail** (`/backoffice/settings/audit-logs`).
* Untuk alur gudang dasar (`PO → GRN → Transfer → Opname → Settlement Konsinyasi`), tetap rujuk **[Modul 04: Panduan Gudang, SCM & Laporan](04-panduan-gudang-scm-dan-laporan.md)**.
