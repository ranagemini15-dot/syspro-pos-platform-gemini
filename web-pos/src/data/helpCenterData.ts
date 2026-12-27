export type HelpIconKey =
  | 'cart'
  | 'shield'
  | 'store'
  | 'package'
  | 'gateway'
  | 'printer'
  | 'supplier'
  | 'layers';

export type HelpRoleCategory =
  | 'ALL'
  | 'Kasir'
  | 'Supervisor & Manajer'
  | 'Gudang & Finance'
  | 'Event & Wisata'
  | 'Admin & IT'
  | 'Supplier B2B';

export interface HelpSectionBlock {
  id: string;
  heading: string;
  summary: string;
  steps?: string[];
  bullets?: string[];
  tip?: string;
  warning?: string;
}

export interface HelpGuideModule {
  slug: string;
  order: string;
  title: string;
  shortTitle: string;
  roleBadge: string;
  roleCategories: Exclude<HelpRoleCategory, 'ALL'>[];
  readTime: string;
  icon: HelpIconKey;
  accent: string;
  routeHint: string;
  description: string;
  keywords: string[];
  sections: HelpSectionBlock[];
}

export interface ShortcutItem {
  keys: string;
  area: 'Kasir POS' | 'Pembayaran' | 'Global / Backoffice';
  action: string;
}

export interface TroubleshootItem {
  code: string;
  symptom: string;
  cause: string;
  solution: string;
  relatedSlug: string;
}

export interface OnboardingChecklistItem {
  id: string;
  role: 'Kasir' | 'Supervisor' | 'Gudang / Finance' | 'Admin / IT' | 'Supplier B2B';
  text: string;
  guideSlug: string;
}

export interface HelpQuizQuestion {
  id: string;
  role: 'Kasir' | 'Supervisor' | 'Admin' | 'Finance / B2B';
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export const HELP_ROLE_FILTERS: HelpRoleCategory[] = [
  'ALL',
  'Kasir',
  'Supervisor & Manajer',
  'Gudang & Finance',
  'Event & Wisata',
  'Admin & IT',
  'Supplier B2B',
];

export const HELP_GUIDES: HelpGuideModule[] = [
  {
    slug: 'kasir-pos',
    order: '01',
    title: 'Panduan Operasional Kasir POS',
    shortTitle: 'Kasir POS',
    roleBadge: 'Kasir (role_id = 2)',
    roleCategories: ['Kasir', 'Supervisor & Manajer'],
    readTime: '6 menit',
    icon: 'cart',
    accent: 'from-emerald-500 to-teal-600',
    routeHint: '/pos',
    description:
      'Alur kerja harian kasir: login PIN 6-digit, header profil seragam & tombol ? F1, buka/tutup shift ERP & safe drop, scan barcode, promo/voucher/event, pembayaran dual-mode, hingga offline queue.',
    keywords: [
      'kasir', 'login', 'pin', 'shift', 'safe drop', 'z-report', 'blind closing', 'barcode', 'qty',
      'diskon', 'promo', 'voucher', 'event', 'sesi', 'hold', 'recall', 'qris', 'deduksi',
      'split payment', 'struk', 'copy struk', 'whatsapp', 'offline', 'versi', 'f12', 'f10', 'f8', 'f9',
    ],
    sections: [
      {
        id: 'login-dan-aktivasi',
        heading: '1. Login PIN 6-Digit, Header Seragam & Keamanan Sesi',
        summary: 'Masuk cepat ke layar kasir dengan penguncian 2-lapis, tombol bantuan ? F1, dan badge versi interaktif.',
        steps: [
          'Buka /login lalu masukkan PIN 6-Digit kasir (atau beralih ke tab Username & Password).',
          'Bila muncul modal merah Perangkat Belum Terdaftar (403), minta Supervisor mengaktifkan perangkat dengan PIN 6-Digit Supervisor atau Kode Aktivasi 6-Karakter.',
          'Bila muncul modal kuning Akun Kasir Sedang Aktif di Perangkat Lain (409), lakukan Logout di komputer lama atau minta Supervisor melakukan Ambil Alih Sesi (Takeover).',
          'Di pojok kanan header POS tersedia tab profil kasir (menu Shift & Logout), tombol ringkas ? F1 (membuka panduan di tab baru tanpa menghapus keranjang), dan badge versi tepat di bawahnya.',
        ],
        warning:
          'Menutup tab browser atau meninggalkan layar tanpa aktivitas melewati batas Idle Timeout (default 15 menit) akan otomatis logout. Selalu klik Logout saat selesai bertugas.',
      },
      {
        id: 'shift-erp-dan-safe-drop',
        heading: '2. Buka Shift, Safe Drop & Tutup Shift (Z-Report)',
        summary: 'Pencatatan modal laci, penyetoran brankas di tengah shift, rekonsiliasi non-tunai, dan Z-Report thermal.',
        steps: [
          'Tekan F10 (atau tombol Shift di header) → pilih Buka Shift dan masukkan jumlah uang tunai Modal Awal di laci.',
          'Jika uang tunai di laci sudah menumpuk di tengah hari, buka Kas Shift / Safe Drop → catat setoran brankas dengan otorisasi PIN 6-Digit Supervisor.',
          'Saat pergantian shift atau tutup toko, tekan F10 → Tutup Shift → input uang fisik aktual & rekonsiliasi non-tunai (EDC/QRIS), lalu cetak Z-Report Thermal.',
        ],
        tip: 'Anda dapat memantau rekap transaksi berjalan kapan saja melalui X-Report sebelum menutup shift.',
      },
      {
        id: 'scan-keranjang-promo',
        heading: '3. Scan Barcode, Diskon 2-Tahap, Voucher, Member & Sesi Event',
        summary: 'Input barang cepat dengan repricing real-time untuk promo item, promo invoice, kode voucher, member, dan sesi event.',
        steps: [
          'Tekan F2 untuk fokus ke kotak scan. Ketik format perkalian seperti 5*20004224 lalu Enter untuk langsung menambahkan 5 pcs.',
          'Tekan F3 untuk mencari barang di katalog cepat (mendukung filter kategori, produk promo, dan paket bundling).',
          'Tekan F6 untuk mencari/mendaftarkan cepat Member agar poin & cashback terhitung. Tekan F7 untuk mode Diskon Karyawan.',
          'Pada penjualan Event/Pameran, pastikan mode Event dan slot sesi jam aktif (Sesi 1: 10:00–13:00, Sesi 2: 13:00–15:00, Sesi 3: 15:00–17:00, atau All Day) sudah dipilih.',
          'Bila pelanggan membawa kode voucher, masukkan pada kolom kode promo sebelum menekan F12. Gunakan F8 (Hold) dan F9 (Recall) untuk menahan/memanggil antrean.',
        ],
      },
      {
        id: 'pembayaran-dan-struk',
        heading: '4. Pembayaran Dual-Mode (Lokal vs Gateway), Copy Struk & Offline',
        summary: 'Menangani Tunai, QRIS/EDC Lokal, Payment Gateway otomatis, Deduksi Karyawan, Split Payment, dan audit Copy Struk.',
        steps: [
          'Tekan F12 untuk membuka modal Pembayaran. Cek rincian diskon 2-tahap (Item + Invoice) dan opsi tukar Poin/Cashback member.',
          'Tunai: masukkan uang diterima (pembulatan otomatis hanya berlaku pada porsi tunai; metode non-tunai tetap eksak Rp 1).',
          'Mode Lokal (QRIS / Debit / Kredit / Transfer): QRIS dinamis EMVCo otomatis tampil di Customer Display; untuk EDC pilih bank dan masukkan nomor approval.',
          'Mode Payment Gateway (Midtrans / Xendit / Simulator): klik Buat Tagihan Gateway → pelanggan scan QR di Customer Display → status otomatis PAID dan faktur tersimpan.',
          'Deduksi Potong Gaji: wajib memilih pelanggan berstatus Karyawan (mencetak slip transaksi + bukti potong gaji HRD).',
          'Tekan Ctrl+Enter untuk menyelesaikan transaksi. Kirim struk via WhatsApp 1-klik atau QR E-Receipt. Untuk cetak ulang buka F4 (Copy Struk #2 ke atas memerlukan PIN Supervisor).',
        ],
        tip: 'Saat internet putus, transaksi tunai tetap dapat disimpan ke Offline Queue browser dan disinkronkan otomatis begitu koneksi pulih.',
      },
    ],
  },
  {
    slug: 'supervisor-keamanan',
    order: '02',
    title: 'Supervisor, Manajer Toko & Keamanan 2-Lapis',
    shortTitle: 'Supervisor & Keamanan',
    roleBadge: 'Supervisor (3) & Manajer (5)',
    roleCategories: ['Supervisor & Manajer'],
    readTime: '5 menit',
    icon: 'shield',
    accent: 'from-amber-500 to-orange-600',
    routeHint: '/backoffice/reports/shifts',
    description:
      'Prosedur otorisasi PIN 6-Digit Supervisor, penguncian terminal 2-lapis (Device Allowlist & Single Session), kode aktivasi 6-karakter, Revoke, Takeover, EOD Monitor, dan Fraud Alerts.',
    keywords: [
      'supervisor', 'manajer toko', 'pin', 'allowlist', 'device', 'pairing code', 'kode aktivasi',
      'revoke', 'cabut izin', 'takeover', 'force logout', 'force close', 'eod',
      'shift monitor', 'void', 'fraud', 'komisi pic', '403', '409', 'whatsapp support',
    ],
    sections: [
      {
        id: 'pola-2-lapis',
        heading: '1. Arsitektur Keamanan Terminal 2-Lapis',
        summary: 'Melindungi POS dari akses luar kantor tanpa menghambat rotasi shift kasir di dalam toko.',
        bullets: [
          'Lapis 1 — Device Allowlist: Perangkat baru wajib diaktivasi ke Outlet oleh Supervisor/Admin sebelum boleh dipakai login Kasir (role_id = 2) pada mode STRICT.',
          'Lapis 2 — Single Active Session: 1 akun Kasir hanya boleh aktif di 1 terminal pada satu waktu; setelah Logout normal kasir bebas pindah terminal resmi lain.',
          'Administrator (1) dan Developer (99) dikecualikan dari blokir perangkat agar selalu dapat memantau Backoffice lintas perangkat.',
        ],
      },
      {
        id: 'aktivasi-perangkat-baru',
        heading: '2. Cara Mendaftarkan Perangkat Kasir Baru',
        summary: 'Dua jalur aktivasi cepat: langsung di toko via PIN 6-Digit atau jarak jauh via Kode Aktivasi 6-Karakter.',
        steps: [
          'Di Lokasi Toko (PIN Supervisor): Buka /login di PC/tablet baru → saat modal merah 403 muncul, pilih tab PIN Supervisor → pilih Outlet, isi Nama Terminal, dan ketik PIN 6-Digit Supervisor.',
          'Jarak Jauh / Booth Pameran (Kode 6-Karakter): Buat kode sekali pakai (default berlaku 15 menit, mis. A7K-92P) di Pengaturan → Device Allowlist & Aktivasi, lalu kirim kode ke staf pameran.',
          'Staf memilih tab Kode Aktivasi 6-Karakter di modal login, memasukkan kode tersebut, dan perangkat langsung terikat permanen ke outlet.',
        ],
        warning: 'Jangan pernah mengirimkan PIN 6-Digit Supervisor melalui chat WhatsApp. Untuk aktivasi jarak jauh, selalu gunakan Kode Aktivasi 6-Karakter sekali pakai.',
      },
      {
        id: 'takeover-dan-revoke',
        heading: '3. Takeover Sesi (409), Force Logout & Cabut Izin (Revoke)',
        summary: 'Penanganan cepat saat PC kasir mati mendadak atau perangkat pameran hilang/ditarik.',
        steps: [
          'Ambil Alih Sesi (Takeover): Saat kasir pindah PC karena PC lama mati/hang, masukkan PIN 6-Digit Supervisor pada modal konflik kuning (409) untuk memutus sesi PC lama.',
          'Force Logout Jarak Jauh: Admin dapat memutus sesi aktif kapan saja melalui Administrator → Sesi Online & Terminal (/backoffice/users?tab=sessions).',
          'Cabut Izin Perangkat Hilang (Revoke): Admin klik Cabut Izin pada Device Allowlist → sesi perangkat langsung terputus seketika dan login kasir ditolak permanen hingga diaktifkan ulang.',
        ],
      },
      {
        id: 'monitor-eod-fraud-komisi',
        heading: '4. Monitor Shift EOD, Fraud Alerts & Peran Manajer Toko',
        summary: 'Pengawasan tutup shift lintas outlet, deteksi anomali transaksi, dan perbedaan cakupan Role 3 vs Role 5.',
        bullets: [
          'Monitor Shift & EOD (/backoffice/reports/shifts): Pantau seluruh shift OPEN/CLOSED, cek selisih uang fisik/non-tunai, dan jalankan Force Close Shift jika kasir lupa closing.',
          'Deteksi Fraud & Anomali (/backoffice/reports?tab=fraud): Review lonjakan void, diskon manual ekstrem, atau selisih kas berulang.',
          'Komisi PIC Event (/backoffice/reports?tab=commissions): Periksa rincian faktur per PIC/sesi untuk rekonsiliasi pencairan.',
          'Cakupan Manajer Toko (role_id = 5): Memiliki akses operasional penuh non-Admin (termasuk SCM Hub, Pembelian, Wisata Quran CMS, dan seluruh Laporan Profit/Analitik), sementara Supervisor (role_id = 3) berfokus pada kontrol harian toko & shift.',
        ],
      },
    ],
  },
  {
    slug: 'master-promo-wisata',
    order: '03',
    title: 'Master Data, Promo ROI 7-Tab & Wisata Quran CMS',
    shortTitle: 'Master, Promo & Wisata',
    roleBadge: 'Admin, Manajer (5) & SPV Acara (7)',
    roleCategories: ['Event & Wisata', 'Supervisor & Manajer', 'Admin & IT'],
    readTime: '7 menit',
    icon: 'store',
    accent: 'from-indigo-500 to-violet-600',
    routeHint: '/backoffice/promos',
    description:
      'Katalog produk & Tag Price, Suite Promo 7-Tab (termasuk Voucher, Simulator & Analitik ROI Promo), Kontrol Rilis Outlet, serta Kalender, Breakdown Kendaraan, CMS Brand & Cek Status Wisata Quran.',
    keywords: [
      'produk', 'barcode', 'ean-8', 'tag price', 'label', 'bundling', 'paket',
      'member', 'membership', 'loyalty', 'karyawan', 'bank', 'promo', 'diskon',
      'voucher', 'simulator', 'roi promo', 'analytics', 'event', 'pic',
      'release control', 'wisata quran', 'kalender', 'cms', 'kendaraan', 'reservasi', 'status reservasi',
    ],
    sections: [
      {
        id: 'master-produk-label',
        heading: '1. Data Barang, Paket Bundling & Cetak Tag Price',
        summary: 'Kelola SKU produk, harga, HPP, barcode EAN-8 otomatis, hingga cetak label Xprinter.',
        steps: [
          'Buka Master Data → Data Barang (/backoffice/produk) untuk tambah/edit produk, unggah foto, tentukan supplier utama, dan generate barcode EAN-8.',
          'Susun paket kombo di Produk Set & Paket Bundling (/backoffice/transaksi/paket) agar otomatis tampil di katalog kasir.',
          'Cetak label harga & barcode massal di Cetak Label Harga (/backoffice/print-tag-price) ke printer label Xprinter (33×15mm 2-kolom TSPL/ZPL).',
        ],
      },
      {
        id: 'pelanggan-bank-payment',
        heading: '2. Pelanggan, Membership, Karyawan, Bank & Payment',
        summary: 'Pondasi CRM loyalti pelanggan, data karyawan HRD, serta daftar rekening & metode pembayaran POS.',
        bullets: [
          'Pelanggan & Member (/backoffice/master/pelanggan): Tambah manual atau Import Massal, kelola saldo poin dan cashback.',
          'Master Membership (/backoffice/master/membership): Atur tier keanggotaan dan persentase perolehan poin.',
          'Karyawan & Wiraniaga (/backoffice/master/karyawan): Penandaan karyawan (is_employee) untuk hak diskon karyawan & Deduksi Gaji.',
          'Master Bank (/backoffice/master/bank) & Metode Pembayaran (/backoffice/master/payment): Simpan string QRIS lokal (auto-parse NMID/MCC) dan saklar metode aktif di POS.',
        ],
      },
      {
        id: 'promo-roi-7-tab',
        heading: '3. Suite Promo, Voucher, Simulator & Analitik ROI (7 Tab)',
        summary: 'Kelola promosi end-to-end dari perancangan aturan diskon hingga simulasi dan pengukuran ROI (migrasi 000070).',
        steps: [
          'Tab 1–2 (Aturan Diskon & Program Promo): Susun potongan Item (Tahap 1) & Invoice (Tahap 2), BOGO, hari aktif berulang (Sen–Min), serta jam Flash Sale.',
          'Tab 3–4 (Master Event & Master PIC): Buat event/bazaar harian (Sesi 1/2/3 atau All Day), klasifikasi event, dan tetapkan PIC penerima komisi.',
          'Tab 5 (Voucher): Terbitkan kode voucher dengan batas kuota, masa berlaku, dan syarat minimal transaksi.',
          'Tab 6 (Simulator Promo): Uji kombinasi produk, member, voucher, dan event sebelum promo dipublikasikan ke kasir.',
          'Tab 7 (Analitik & ROI Promo): Pantau perbandingan nilai potongan promo terhadap omzet bersih dan margin laba untuk mengevaluasi promo paling menguntungkan.',
        ],
        tip: 'Admin dapat mengatur cabang/outlet penerima promo dan saluran bayar melalui Kontrol Rilis & Payment Outlet (/backoffice/release-control).',
      },
      {
        id: 'wisata-quran-cms',
        heading: '4. Kalender Wisata Quran, CMS Brand & Status Reservasi Publik',
        summary: 'Kelola kunjungan rombongan Wisata Quran lengkap dengan breakdown kendaraan, CMS seksi dinamis, dan pelacakan status publik.',
        bullets: [
          'Kalender Event (/backoffice/event-calendar): Tampilkan seluruh jadwal kunjungan, kategori pengunjung, dan rincian armada/kendaraan rombongan (bus, minibus, mobil).',
          'Jadwal, Sesi & Paket (?tab=slots): Atur kapasitas peserta per sesi jam dan daftar paket kunjungan.',
          'Approval Reservasi (?tab=approvals): Setujui, jadwalkan ulang (reschedule), atau tolak booking yang masuk dari publik.',
          'CMS Landing Page (?tab=cms): Integrasi identitas brand, saklar visibilitas blok, dan pengurutan seksi (section order) halaman publik /wisata-quran.',
          'Halaman Status Reservasi Publik (/wisata-quran/:reservSlug): Tautan pelacakan mandiri bagi koordinator rombongan untuk mengecek status persetujuan kunjungannya.',
        ],
      },
    ],
  },
  {
    slug: 'gudang-scm-laporan',
    order: '04',
    title: 'Gudang, SCM Hub, Settlement & Laporan Keuangan',
    shortTitle: 'Gudang, SCM & Finance',
    roleBadge: 'Staf Gudang (4) & Akuntan (6)',
    roleCategories: ['Gudang & Finance', 'Supervisor & Manajer'],
    readTime: '6 menit',
    icon: 'package',
    accent: 'from-sky-500 to-blue-600',
    routeHint: '/backoffice/scm',
    description:
      'Kontrol gudang, SCM Hub 6-tab (Request, PO, GRN scan ASN, Transfer, Stok/Penjualan Supplier, & Closing Settlement terkunci), stok opname, serta laporan Profit, Deduksi HRD & Supplier.',
    keywords: [
      'gudang', 'warehouse', 'rak', 'scm', 'po', 'purchase order', 'grn', 'asn',
      'transfer', 'mutasi', 'settlement', 'closing supplier', 'konsinyasi', 'pembelian',
      'retur', 'stok opname', 'laporan', 'profit', 'laba rugi', 'drilldown', 'deduksi hrd', 'supplier', 'excel',
    ],
    sections: [
      {
        id: 'gudang-dan-scm',
        heading: '1. Supply Chain Hub (Request, PO, GRN & Transfer)',
        summary: 'Alur pengadaan barang terstruktur yang terhubung langsung dengan Portal Supplier B2B.',
        steps: [
          'Ajukan permintaan barang dari outlet ke gudang pusat pada tab Permintaan Stok (Inventory Request) di /backoffice/scm.',
          'Terbitkan Purchase Order (PO) ke pemasok — PO otomatis tampil di Portal Supplier B2B untuk dikonfirmasi mitra.',
          'Catat kedatangan barang di tab Penerimaan Barang (GRN) berdasarkan PO atau scan QR Surat Jalan ASN dari supplier agar stok bertambah otomatis.',
          'Gunakan tab Transfer Antar Gudang untuk mutasi pengiriman dan penerimaan stok antar-cabang/lokasi pameran.',
        ],
      },
      {
        id: 'closing-settlement-supplier',
        heading: '2. Closing & Pembayaran Supplier / Settlement (Anti Bayar Ganda)',
        summary: 'Rekonsiliasi penjualan konsinyasi/supplier dengan penguncian permanen per baris transaksi (migrasi 000062).',
        steps: [
          'Buka tab Closing & Settlement Supplier di /backoffice/scm (atau pantau tren pada tab Stok & Penjualan Supplier).',
          'Pilih pemasok, rentang tanggal closing, dan basis perhitungan tagihan (HPP / Pokok atau persentase Net Retail).',
          'Klik Buat Closing Settlement — sistem mengunci permanen setiap baris t_penjualan_detail.supplier_settlement_id sehingga transaksi tidak mungkin dihitung ulang di periode berikutnya.',
          'Pantau alur persetujuan: CLOSED (menunggu review mitra di Portal B2B) → SUPPLIER_CONFIRMED (disetujui mitra) → klik Tandai Lunas (PAID) setelah transfer bank, lalu cetak Bukti Settlement resmi.',
        ],
        warning: 'Dokumen closing yang keliru tidak diedit parsial; gunakan aksi VOID pada dokumen closing agar kunci baris transaksi dilepas dengan jejak audit lengkap sebelum membuat closing ulang.',
      },
      {
        id: 'persediaan-opname',
        heading: '3. Pembelian Langsung, Retur Penjualan & Stok Opname',
        summary: 'Menjaga akurasi saldo stok sistem terhadap fisik barang di seluruh outlet.',
        bullets: [
          'Pembelian Stok Masuk (/backoffice/transaksi/pembelian): Pencatatan pembelian langsung di luar alur PO.',
          'Retur Penjualan (/backoffice/transaksi/retur): Pengembalian barang dari pelanggan dan penyesuaian stok.',
          'Stok Opname (/backoffice/transaksi/stok-opname): Input hitung fisik berkala untuk menyelaraskan kartu stok.',
        ],
      },
      {
        id: 'laporan-drilldown',
        heading: '4. Laporan Penjualan, Laba Rugi, Deduksi HRD & Supplier',
        summary: 'Analisis keuangan real-time dengan drilldown 2-level hingga rincian item per faktur.',
        bullets: [
          'Laporan Penjualan & Profit (/backoffice/reports): Analisis omzet, HPP, margin laba kotor, rincian metode bayar, dan klik baris untuk membuka laci Drilldown Faktur → Item (+ ekspor Excel/PDF).',
          'Rekap Deduksi HRD (/backoffice/reports?view=hutang): Ekspor potongan gaji karyawan per periode payroll untuk Finance/HRD.',
          'Laporan Penjualan Supplier (/backoffice/reports/supplier-sales): Rekap penjualan per pemasok lengkap dengan omzet kotor, diskon, omzet bersih, dan HPP.',
          'Posisi & Riwayat Mutasi Stok (/backoffice/reports/stok & /history-stok): Audit pergerakan setiap unit barang.',
        ],
      },
    ],
  },
  {
    slug: 'admin-gateway-rbac',
    order: '05',
    title: 'Admin, Payment Gateway, Desainer Dokumen & RBAC',
    shortTitle: 'Admin, Gateway & RBAC',
    roleBadge: 'Admin (1) & Developer (99)',
    roleCategories: ['Admin & IT'],
    readTime: '7 menit',
    icon: 'gateway',
    accent: 'from-fuchsia-500 to-purple-600',
    routeHint: '/backoffice/role-access',
    description:
      'Profil organisasi enterprise, Desainer Dokumen Print, Payment Gateway Dual-Mode, Device Allowlist, Integrasi HRIS, dan Matriks 9 Role Optimal (migrasi 000053) + 18 menu ADMIN_ONLY.',
    keywords: [
      'document designer', 'desainer dokumen', 'template cetak', 'kop surat',
      'payment gateway', 'midtrans', 'xendit', 'simulator', 'webhook', 'dual-mode',
      'hris', 'api key', 'integrasi', 'rbac', 'role', '000053', 'admin_only', 'menu',
      'user', 'scope', 'nullmeansall', 'idle timeout', 'tenant', 'audit trail', 'system log',
    ],
    sections: [
      {
        id: 'org-dan-document-designer',
        heading: '1. Organisasi Enterprise & Desainer Dokumen Cetak',
        summary: 'Kelola profil badan usaha multi-tenant (000063) dan rancang template cetak ERP langsung dari Backoffice (000064).',
        steps: [
          'Lengkapi hierarki Tenant → Entitas → Cabang → Outlet → Gudang (/backoffice/company/tenant s/d /warehouses) beserta alamat enterprise, NPWP, dan logo resmi.',
          'Buka Pengaturan → Desainer Dokumen (Print) (/backoffice/document-designer) untuk menyesuaikan tata letak kop, warna aksen, catatan kaki, dan blok tanda tangan.',
          'Simpan template untuk PO, GRN, Surat Jalan ASN, Bukti Settlement Supplier, dan dokumen Backoffice lainnya — seluruh cetakan di Backoffice & Portal Supplier otomatis mengikuti template aktif.',
        ],
      },
      {
        id: 'payment-gateway-dual-mode',
        heading: '2. Konfigurasi Payment Gateway Dual-Mode',
        summary: 'Atur saklar LOKAL vs GATEWAY per metode pembayaran secara terpisah untuk tiap tenant atau outlet.',
        steps: [
          'Buka Pengaturan → Payment Gateway (Dual-Mode) (/backoffice/settings/payment-gateway).',
          'Pilih cakupan Default Tenant atau khusus Outlet, pilih provider (Sandbox Simulator, Midtrans, atau Xendit), masukkan API Key (dienkripsi AES-256-GCM), lalu klik Tes Koneksi.',
          'Salin Webhook Callback URL (/api/v1/webhooks/payment/midtrans atau /xendit) ke dashboard vendor agar status PAID otomatis masuk ke kasir.',
          'Atur saklar LOKAL vs GATEWAY per kanal (QRIS, Kartu Kredit, Kartu Debit, E-Wallet) dan pantau seluruh tagihan pada tab Log Transaksi Gateway.',
        ],
      },
      {
        id: 'kebijakan-keamanan-dan-integrasi',
        heading: '3. Device Allowlist, Idle Timeout, Komunikasi WA & HRIS',
        summary: 'Kendali keamanan menyeluruh dan otomasi integrasi eksternal.',
        bullets: [
          'Device Allowlist (/backoffice/settings/device-allowlist): Mulai dari AUDIT_ONLY → Auto-Import Sesi Aktif → aktifkan STRICT.',
          'Kebijakan Kasir (/backoffice/settings/kasir): Batas diskon manual kasir, wajib buka shift, dan durasi Idle Auto-Logout dinamis.',
          'Komunikasi (/backoffice/settings/communication): Pengaturan Email/WhatsApp/Telegram termasuk kontak bantuan Supervisor & Helpdesk IT.',
          'Open Integration Hub & HRIS (/backoffice/settings/integrations): Kelola X-API-Key terisolasi per tenant dan jadwal HRIS Auto-Sync karyawan.',
        ],
      },
      {
        id: 'matriks-9-role-rbac',
        heading: '4. Matriks 9 Role Optimal & Isolasi Ketat (Migrasi 000053)',
        summary: 'Penyelarasan seluruh role aktif beserta proteksi 18 menu ADMIN_ONLY dan 5 menu DEV_ONLY.',
        bullets: [
          'Role Inti: Developer (99 · lintas-tenant + 5 Dev Tools), Administrator (1 · penuh dalam tenant termasuk 18 menu ADMIN_ONLY), dan Kasir (2 · layar /pos + terisolasi hanya ke Hardware & Ganti Password/PIN).',
          'Role Operasional Backoffice: Supervisor (3), Staf Gudang (4 · SCM & Stok), Manajer Toko (5 · operasional penuh non-Admin), Akuntan/Finance (6 · seluruh Laporan Keuangan & Settlement), dan SPV Acara/Event (7 · Promo, Event & Wisata Quran CMS).',
          'Role Eksternal B2B: B2B Supplier Portal (10 · SUPPLIER_ONLY) terisolasi mutlak pada /supplier dengan 0 menu Backoffice.',
          '18 Menu ADMIN_ONLY (User, Role Matrix, Menu, Audit Trail, Sesi Online, Organisasi, Gudang, Release Control, Global, Kebijakan Kasir, Terminal, Komunikasi, Integrasi HRIS, Payment Gateway, Device Allowlist) otomatis terkunci di /backoffice/role-access bagi role non-Admin.',
        ],
        tip: 'Setelah mengubah matriks hak akses role di /backoffice/role-access, minta user dengan role tersebut melakukan Logout lalu Login ulang agar daftar sidebar mereka langsung diperbarui.',
      },
    ],
  },
  {
    slug: 'hardware-cfd-troubleshooting',
    order: '06',
    title: 'Hardware, Print Bridge, CFD, Versi PWA & Troubleshooting',
    shortTitle: 'Hardware & Troubleshooting',
    roleBadge: 'Staf Toko & Tim IT',
    roleCategories: ['Admin & IT', 'Kasir', 'Supervisor & Manajer'],
    readTime: '5 menit',
    icon: 'printer',
    accent: 'from-rose-500 to-pink-600',
    routeHint: '/backoffice/settings/hardware',
    description:
      'Instalasi Local Print Bridge Windows/macOS, kalibrasi printer thermal 58/80mm & Xprinter label, pairing Customer Display (CFD), cara kerja Badge Versi interaktif, shortcut keyboard, & solusi error.',
    keywords: [
      'print bridge', 'printer', 'thermal', '58mm', '80mm', 'xprinter', 'cash drawer',
      'laci', 'cfd', 'customer display', 'websocket', 'badge versi', 'update', 'refresh',
      'shortcut', 'f1', 'alt+p', 'ctrl+k', 'troubleshooting', 'error', 'cache', 'sw', 'windows', 'macos',
    ],
    sections: [
      {
        id: 'print-bridge-setup',
        heading: '1. Instalasi Local Print Bridge (Windows & macOS)',
        summary: 'Menghubungkan browser Web POS ke printer thermal, printer label Xprinter, dan laci kasir pada port 127.0.0.1:9100.',
        steps: [
          'Buka Pengaturan → Printer & Perangkat Lokal (/backoffice/settings/hardware) lalu unduh paket Local Print Bridge (Windows .zip atau macOS .zip).',
          'Ekstrak dan jalankan Print Bridge hingga badge Print Bridge di footer layar Kasir menyala hijau (Online).',
          'Pilih printer struk (58mm/78mm/80mm), printer label Xprinter (TSPL/ZPL), dan aktifkan Auto-Print serta Auto-Open Cash Drawer.',
          'Klik Test Print 58mm atau Test Print 80mm untuk memverifikasi cetakan logo toko, lebar kolom 1:1, dan auto-cut.',
        ],
      },
      {
        id: 'customer-display-cfd',
        heading: '2. Pairing & Studio Layar Pelanggan (CFD)',
        summary: 'Menampilkan keranjang belanja, QRIS real-time, iklan promo, dan survei kepuasan di monitor kedua.',
        steps: [
          'Dari layar Kasir tekan F11, atau buka URL /display/<KODE_TERMINAL> (mis. /display/WEB-POS-01) pada monitor kedua / tablet pelanggan.',
          'Kelola playlist media (gambar/YouTube), running text ticker, pesan broadcast, dan template standby di Layar Pelanggan (CFD Studio) (/backoffice/settings/cfd).',
          'QR E-Receipt dan tautan rating pelanggan (/rate/<kode_penjualan>) otomatis muncul setelah transaksi selesai.',
        ],
      },
      {
        id: 'badge-versi-dan-update-pwa',
        heading: '3. Badge Versi Interaktif (Di Bawah ? F1) & Pembaruan PWA',
        summary: 'Memastikan browser kasir selalu menjalankan versi terbaru tanpa kehilangan keranjang transaksi.',
        steps: [
          'Lihat badge versi kecil tepat di bawah tombol ? F1 di pojok kanan header Kasir POS dan Backoffice.',
          'Saat badge berwarna abu-abu netral, klik badge untuk membuka modal informasi versi — sistem mengecek langsung ke server dan menampilkan status "Anda menggunakan versi terbaru" beserta versi Web, Server API, dan jam cek WIB.',
          'Saat ada rilis baru di server dan tab browser belum di-refresh, badge otomatis berubah menjadi warna AMBER MENYALA (pulse) dengan ikon refresh. Klik 1x badge amber tersebut untuk membersihkan cache lama dan memuat ulang ke versi terbaru.',
        ],
        tip: 'Pastikan jam komputer kasir selaras dengan waktu Indonesia (WIB / Asia/Jakarta) agar validasi sesi, jadwal Flash Sale, dan masa berlaku kode aktivasi 15 menit akurat.',
      },
    ],
  },
  {
    slug: 'supplier-b2b-portal',
    order: '07',
    title: 'Panduan Portal Supplier B2B (VMI, ASN & Settlement)',
    shortTitle: 'Portal Supplier B2B',
    roleBadge: 'Mitra Supplier (role_id = 10)',
    roleCategories: ['Supplier B2B', 'Gudang & Finance'],
    readTime: '5 menit',
    icon: 'supplier',
    accent: 'from-cyan-500 to-indigo-600',
    routeHint: '/supplier',
    description:
      'Panduan khusus Mitra Pemasok / Distributor (SUPPLIER_ONLY): login /supplier/login, 4 sub-role B2B, pantau stok VMI & penjualan, konfirmasi PO, buat Surat Jalan QR ASN, audit GRN, & setujui Closing Settlement.',
    keywords: [
      'supplier', 'b2b', 'portal supplier', 'vmi', 'po', 'purchase order', 'konfirmasi po',
      'asn', 'qr asn', 'surat jalan', 'grn', 'settlement', 'closing', 'pembayaran supplier',
      'konsinyasi', 'owner', 'sales_ops', 'finance', 'warehouse', 'role 10', 'supplier_only',
    ],
    sections: [
      {
        id: 'login-dan-sub-role',
        heading: '1. Login Portal Supplier & 4 Sub-Role Mitra B2B',
        summary: 'Akses mandiri yang terisolasi penuh (SUPPLIER_ONLY) untuk setiap perusahaan pemasok.',
        steps: [
          'Buka tautan login khusus mitra di /supplier/login lalu masukkan Username & Password akun B2B yang diberikan Admin toko.',
          'Akun supplier (role_id = 10) hanya dapat mengakses data produk, stok, penjualan, PO, dan settlement milik pemasoknya sendiri dan tidak dapat masuk ke /pos maupun /backoffice.',
        ],
        bullets: [
          'OWNER (Owner / Admin B2B): Akses penuh seluruh 5 tab portal.',
          'SALES_OPS (Sales & VMI Ops): Fokus pantau posisi stok, tren penjualan, dan rencana restock.',
          'FINANCE (Finance & Billing): Rekap penjualan, HPP/net retail, dan persetujuan Closing & Pembayaran.',
          'WAREHOUSE (Gudang / Logistik): Konfirmasi PO, pembuatan pengiriman ASN ber-QR, dan audit GRN.',
        ],
      },
      {
        id: 'vmi-stok-penjualan',
        heading: '2. Ringkasan VMI, Posisi Stok Real-Time & Laporan Penjualan',
        summary: 'Transparansi stok dan pergerakan jual harian untuk mencegah kekosongan barang (out-of-stock).',
        bullets: [
          'Tab Ringkasan & VMI: Lihat KPI total SKU aktif, stok tersedia, omzet & qty terjual, PO terbuka, dan GRN terposting.',
          'Tab Posisi Stok: Pantau saldo stok fisik setiap SKU per gudang/outlet secara real-time lengkap dengan tombol cetak laporan.',
          'Tab Laporan Penjualan: Filter rentang tanggal untuk meninjau unit terjual, omzet bersih, dan total HPP per SKU.',
        ],
      },
      {
        id: 'po-asn-grn',
        heading: '3. Konfirmasi PO, Buat Surat Jalan ASN (QR) & Cek GRN',
        summary: 'Digitalisasi penuh alur pengiriman barang dari gudang pemasok ke gudang toko.',
        steps: [
          'Buka tab PO, ASN & GRN → tinjau PO masuk lalu klik Konfirmasi Penuh, Konfirmasi Parsial (bila stok kirim sebagian), atau Tolak PO.',
          'Sebelum armada berangkat, klik Buat ASN pada PO yang dikonfirmasi, masukkan qty kirim per SKU, lalu cetak Surat Jalan ASN ber-QR.',
          'Sertakan Surat Jalan QR tersebut pada pengiriman fisik agar tim gudang toko dapat memindainya saat proses penerimaan (GRN).',
          'Pantau hasil penerimaan pada daftar GRN (Qty Dikirim vs Qty Diterima & catatan selisih) serta cetak dokumen GRN resmi.',
        ],
      },
      {
        id: 'closing-dan-pembayaran-supplier',
        heading: '4. Persetujuan Closing & Status Pembayaran (Settlement)',
        summary: 'Rekonsiliasi transparan atas setiap barang terjual hingga pelunasan transfer.',
        steps: [
          'Buka tab Closing & Pembayaran untuk melihat dokumen closing berstatus CLOSED (Menunggu Konfirmasi Anda).',
          'Klik detail dokumen untuk memeriksa daftar SKU terjual, jumlah unit, basis perhitungan, dan total tagihan.',
          'Jika rincian sudah sesuai, klik Setujui Settlement agar status berubah menjadi SUPPLIER_CONFIRMED (Menunggu Transfer).',
          'Setelah Finance toko menyelesaikan transfer, status otomatis menjadi LUNAS (PAID) dan bukti pembayaran resmi dapat dicetak langsung dari portal.',
        ],
      },
    ],
  },
  {
    slug: 'erp-o2c-p2p-media',
    order: '08',
    title: 'ERP Suite: Approval, O2C, P2P, WMS, Finance, Executive BI & Media Storage',
    shortTitle: 'ERP Suite & BI',
    roleBadge: 'Admin (1), SPV (3), Gudang (4), Manajer (5) & Finance (6)',
    roleCategories: ['Gudang & Finance', 'Supervisor & Manajer', 'Admin & IT'],
    readTime: '9 menit',
    icon: 'layers',
    accent: 'from-indigo-500 to-violet-600',
    routeHint: '/backoffice/executive-bi',
    description:
      'Media storage dinamis, Approval Matrix & DocFlow, O2C B2B, P2P lengkap, WMS Enterprise (Lot/FEFO, ATP, Wave & Auto-PR), Finance & Controlling, serta Executive BI & POS <-> ERP ATP Sync.',
    keywords: [
      'erp', 'approval', 'approval matrix', 'document flow', 'credit limit', 'npwp', 'pkp',
      'o2c', 'sales quotation', 'sq', 'sales order', 'so', 'delivery order', 'do', 'credit note', 'cn',
      'p2p', 'pr', 'purchase requisition', 'rfq', 'vendor comparison', 'award', 'rtv', 'debit note', 'dn',
      'landed cost', 'by_value', 'by_qty', 'media storage', 'minio', 'rustfs', 's3', 'r2', 'gcs', 'google drive',
      'wms', 'lot', 'batch', 'expiry', 'fefo', 'fifo', 'atp', 'reservasi', 'putaway', 'qc', 'bin move', 'wave pick', 'replenishment',
      'budget', 'variance', 'bank reconcile', 'mt940', 'csv', 'intercompany', 'konsolidasi', 'tax center', 'ppn', 'pph', 'efaktur',
      'executive bi', 'atp sync', 'drift', 'kpi snapshot', 'executive brief',
    ],
    sections: [
      {
        id: 'media-storage-dinamis',
        heading: '1. Penyimpanan Media & Arsip Hardcopy Dinamis',
        summary: 'Kelola perpindahan server lampiran hardcopy antar provider tanpa downtime dari /backoffice/settings/media-storage.',
        steps: [
          'Buka Pengaturan -> Penyimpanan Media & Hardcopy (/backoffice/settings/media-storage) dan klik Tambah Profil.',
          'Pilih provider (Local, MinIO, RustFS, AWS S3, Cloudflare R2, GCS, atau Google Drive) lalu isi endpoint/bucket/kredensial (dienkripsi AES-256-GCM).',
          'Klik Tes Koneksi sebelum menyimpan, lalu klik Aktifkan agar seluruh unggahan baru memakai profil tersebut.',
          'Gunakan tombol Migrasi Massal untuk memindahkan seluruh objek lama antar provider dengan aman tanpa memutus tautan /api/v1/media/:uuid.',
        ],
        warning:
          'Jangan menghapus profil storage lama sebelum proses migrasi massal selesai dan seluruh lampiran terverifikasi.',
      },
      {
        id: 'approval-docflow-kredit',
        heading: '2. Approval Matrix, Inbox Persetujuan, Document Flow & Master Kredit',
        summary: 'Kendali persetujuan berjenjang, pelacakan relasi dokumen hulu-hilir, dan profil kredit/pajak mitra di /backoffice/approvals.',
        steps: [
          'Atur aturan persetujuan berjenjang per tipe dokumen dan nominal pada tab Matriks Persetujuan lalu uji lewat tombol Simulasi Rule.',
          'Proses antrean dokumen berstatus PENDING pada tab Inbox Persetujuan (Approve / Reject beserta catatan).',
          'Gunakan tab Document Flow atau tombol Flow Dokumen (DocumentFlowDrawer) untuk melacak keterkaitan PR -> RFQ -> PO -> GRN maupun SQ -> SO -> DO -> AR.',
          'Kelola Limit Kredit, TOP, Credit Hold, dan NPWP pelanggan serta profil PKP/rekening bank supplier di tab Kredit & Pajak Mitra.',
        ],
      },
      {
        id: 'o2c-b2b',
        heading: '3. Order-to-Cash (O2C) B2B: SQ -> SO -> DO -> AR Invoice & CN',
        summary: 'Siklus penjualan korporasi / grosir lengkap yang terintegrasi dengan cek kredit dan potong stok otomatis di /backoffice/sales-o2c.',
        steps: [
          'Buat penawaran resmi di tab Sales Quotation (SQ) dan cetak dokumen A4 bila diperlukan.',
          'Konversi SQ menjadi Sales Order (SO) lalu klik Konfirmasi (sistem menjalankan Credit Check terhadap limit kredit pelanggan).',
          'Buat Surat Jalan di tab Delivery Order (DO) lalu klik Kirim (Ship) untuk memotong stok gudang secara atomik dan tandai Terkirim (Delivered).',
          'Klik Buat AR Invoice dari DO untuk menerbitkan faktur piutang tertaut. Gunakan tab Retur Penjualan / CN untuk memposting nota kredit.',
        ],
      },
      {
        id: 'p2p-lengkap',
        heading: '4. Procure-to-Pay (P2P): PR -> RFQ -> PO -> RTV/DN & Landed Cost',
        summary: 'Alur pengadaan formal dari permintaan internal, perbandingan penawaran vendor, retur pembelian, hingga alokasi HPP tambahan di /backoffice/procurement-p2p.',
        steps: [
          'Buat & setujui Purchase Requisition (PR), lalu konversi langsung menjadi PO atau buat RFQ untuk meminta penawaran beberapa vendor.',
          'Pada tab RFQ & Komparasi, masukkan penawaran harga/lead time/TOP beberapa supplier lalu klik Award pada pemenang untuk menerbitkan PO otomatis.',
          'Gunakan tab Retur Pembelian / DN untuk mencatat barang retur ke supplier (dengan opsi potong stok) dan menerbitkan Nota Debit resmi.',
          'Gunakan tab Landed Cost untuk mengalokasikan ongkir/bea masuk/asuransi ke GRN dengan metode BY_VALUE atau BY_QTY (eksak hingga sen terakhir).',
        ],
        tip: 'Seluruh dokumen O2C dan P2P mendukung cetak resmi ber-kop surat hierarki organisasi melalui PrintDocumentViewer.',
      },
      {
        id: 'wms-enterprise',
        heading: '5. WMS Enterprise: Lot/Batch FEFO, ATP, Putaway/QC, Wave & Auto-PR',
        summary: 'Kendali stok gudang tingkat lanjut dengan pelacakan kedaluwarsa, reservasi ATP, dan pengisian ulang otomatis di /backoffice/wms-enterprise.',
        steps: [
          'Tab Lot / Batch & ATP: Pantau stok urut FEFO (peringatan otomatis <= 30 hari), ubah status QC lot, dan kunci/lepas reservasi stok ATP.',
          'Tab Putaway / QC & Bin Move: Proses antrean barang masuk (Lolos QC / Karantina / Reject) dan catat pemindahan stok antar rak gudang.',
          'Tab Wave Pick / Pack: Alokasikan barang lintas lot/bin menggunakan strategi FEFO atau FIFO, tangani item SHORT, lalu konfirmasi Pick/Pack & cetak Pick List.',
          'Tab Auto-Replenishment: Atur Min/Max/Reorder per SKU, jalankan Scan Ulang untuk mendeteksi ATP < Min, lalu klik 1-Klik Buat PR Otomatis.',
        ],
      },
      {
        id: 'finance-controlling',
        heading: '6. Finance & Controlling: Budget, Bank Auto-Reconcile, Konsolidasi & Tax Center',
        summary: 'Pengendalian keuangan grup multi-entitas, rekonsiliasi bank otomatis CSV/MT940, dan ekspor pajak e-Faktur di /backoffice/finance-controlling.',
        steps: [
          'Tab Budget & Variance: Susun anggaran tahunan per Entitas/Akun COA, Approve anggaran, lalu pantau realisasi GL vs Budget dan utilisasi.',
          'Tab Bank Auto-Reconcile: Impor rekening koran CSV atau SWIFT MT940 lalu klik Auto-Match untuk mencocokkan mutasi bank ke jurnal kas/bank GL (skor >= 80).',
          'Tab Inter-Company & Konsolidasi: Catat transaksi antar PT (auto-mirror outbox) dan tinjau Laporan Konsolidasi Holding dengan eliminasi otomatis IC.',
          'Tab Tax Center (PPN / PPh): Tinjau PPN Keluaran/Masukan/Netto & PPh 21/23/4(2), unduh CSV e-Faktur, dan cetak SPT Summary.',
        ],
      },
      {
        id: 'executive-bi-atp-sync',
        heading: '7. Executive BI & POS <-> ERP ATP Command Center',
        summary: 'Pantau kesehatan bisnis lintas modul, peringatan eksekutif, dan selaraskan stok WMS ATP ke kasir POS di /backoffice/executive-bi.',
        steps: [
          'Tab Executive Overview: Tinjau 8 KPI lintas modul, tren harian POS vs B2B, kinerja per PT, dan klik kartu Peringatan Eksekutif untuk langsung menuju modul terkait.',
          'Tab POS <-> WMS ATP Sync: Cek daftar selisih (drift) stok kasir vs WMS ATP lalu klik Sinkronkan WMS -> POS ATP untuk menyelaraskan stok toko secara atomik.',
          'Tab Histori Snapshot KPI: Klik Capture Snapshot Hari Ini untuk merekam capaian KPI MTD harian dan cetak Executive Brief (A4 Landscape).',
        ],
      },
    ],
  },
  {
    slug: 'erp-modernisasi-flow-process',
    order: '09',
    title: 'Panduan ERP Modernisasi & Flow Process (Fase 7A–7E)',
    shortTitle: 'ERP Flow & Manufaktur',
    roleBadge: 'Admin · Gudang · Produksi · Finance',
    roleCategories: ['Supervisor & Manajer', 'Gudang & Finance', 'Admin & IT'],
    readTime: '12 menit',
    icon: 'layers',
    accent: 'from-violet-600 to-indigo-600',
    routeHint: '/backoffice/erp-planning-dms',
    description:
      'Alur proses bisnis end-to-end Fase 7A–7E: Core DNA & Pricelist, Commercial/Marketplace/Giro/CoreTax, Estimasi Cetak & PB/RIU, Manufaktur/OEE/CMMS, serta Closed-Loop MRP/CRP, Cash Request Budget Gate, DMS & Komentar Dokumen.',
    keywords: [
      'fase 7', 'flow process', 'core dna', '44-key', 'sub-account', 'pricelist', 'assembly', 'std cost', 'sct',
      'multi-do', 'multi-grn', '3-way match', 'ppv', 'marketplace settlement', 'pph 22', 'giro', 'cek mundur', 'coretax', 'nsfp',
      'estimasi cetak', 'pb', 'riu', 'unplanned', 'sample',
      'bom', 'work center', 'routing', 'work order', 'woci', 'wor', 'wip variance', 'oee', 'lbrf', 'cmms', 'mwo', 'pm',
      'mrp', 'crp', 'heatmap', 'lot rule', 'moq', 'foq', 'lfl', 'cash request', 'crq', 'budget hard limit', 'dms', 'revisi', 'komentar',
    ],
    sections: [
      {
        id: 'flow-process-e2e',
        heading: '1. Peta Alur Proses Bisnis End-to-End (Fase 7A–7E)',
        summary: 'Tiga jalur utama yang saling terintegrasi dari estimasi/penjualan hingga manufaktur, pengendalian kas, dan arsip revisi dokumen.',
        bullets: [
          'Commercial & Printing: Estimasi Cetak (EST) -> 1-Klik SQ (Cek Pricelist Multi-Tier) -> SO (+ Jadwal) -> Multi-DO -> 1 AR Invoice -> NSFP/CoreTax XML, Marketplace Settlement CSV, atau Giro Clearing.',
          'Planning, Procurement & Manufacturing: SO + Safety Stock -> MRP Netting (+ CRP Heatmap) -> 1-Klik Rilis PR/WO -> PO/GRN (Multi-GRN -> 1 AP Bill 3-Way Match PPV) -> WO -> WOCI -> WOR (WIP Variance) + OEE + CMMS.',
          'Internal Ops, Finance Control & Governance: PB (Permintaan & Packing), RIU (Unplanned/Sample), Assembly (ASM), Standard Cost Rollup (SCT), Cash Request + Budget Hard-Limit (CRQ), 44-Key GL Matrix, DMS Revision Control, dan Comment Thread.',
        ],
      },
      {
        id: 'fase-7a-core-dna',
        heading: '2. Core DNA & Pricing (Fase 7A — /backoffice/erp-core-dna)',
        summary: 'Konfigurasi Sub-Account GL 3-Segmen, matriks 44-Key Product Line, Pricelist Multi-Tier, Assembly, dan revaluasi Standard Cost.',
        steps: [
          'Tab 44-Key GL & Sub-Account: Daftarkan segmen Sub-Account dan lengkapi pemetaan 44 posting key per Product Line agar jurnal otomatis akurat.',
          'Tab Pricelist Engine & Simulator: Atur harga bertingkat per qty/kanal dan uji di Simulator; tim penjualan memanggil harga aktif lewat tombol Cek Pricelist di SQ.',
          'Tab WH Governance & Assembly: Atur flag tata kelola gudang lalu jalankan perakitan/pembongkaran (ASM) secara atomik dan idempoten.',
          'Tab Standard Cost Review (SCT): Generate usulan revaluasi HPP, tentukan Approve/Reject per baris SKU, lalu Post Run untuk jurnal revaluasi.',
        ],
      },
      {
        id: 'fase-7b-commercial',
        heading: '3. Commercial, Marketplace, Giro & CoreTax (Fase 7B — /backoffice/erp-commercial)',
        summary: 'Konsolidasi penagihan Multi-DO/Multi-GRN, settlement marketplace, siklus warkat giro/cek mundur, dan ekspor XML CoreTax DJP.',
        steps: [
          'Tab Multi-DO/GRN Billing & Termin: Kelola jadwal pengiriman SO/PO, gabung banyak DO ke 1 AR Invoice, dan banyak GRN ke 1 AP Bill (3-Way Match + PPV).',
          'Tab Marketplace Settlement: Impor CSV settlement e-commerce untuk merekonsiliasi penjualan kotor, fee admin, dan PPh 22 lalu Post Batch.',
          'Tab Giro / Cek Mundur: Lacak siklus RECEIVED/ISSUED -> DEPOSITED -> CLEARED atau BOUNCED lengkap dengan proteksi idempotency saat pencairan.',
          'Tab NSFP & CoreTax XML: Kelola rentang NSFP, terbitkan/ganti/batalkan Faktur Pajak (TI), dan unduh XML siap unggah CoreTax.',
        ],
      },
      {
        id: 'fase-7c-printing-ops',
        heading: '4. Estimasi Cetak, PB & RIU (Fase 7C — /backoffice/erp-printing-ops)',
        summary: 'Kalkulator HPP cetak buku terintegrasi ke SQ, permintaan bahan internal (PB), dan transaksi unplanned/sample (RIU).',
        steps: [
          'Tab Kalkulator Cetak Buku: Masukkan parameter oplah/plano/kertas/finishing untuk melihat live preview HPP, Approve (Admin), lalu 1-klik Konversi ke SQ.',
          'Tab Permintaan & Packing (PB): Jalankan siklus Draft -> Approve -> Pack -> Issue untuk pengeluaran barang internal yang atomik.',
          'Tab Unplanned & Sample (RIU): Catat stok masuk/keluar non-PO/SO (sample, hibah, temuan) lalu Post untuk memperbarui stok dan jurnal GL.',
        ],
      },
      {
        id: 'fase-7d-manufacturing',
        heading: '5. Manufaktur Core, OEE & CMMS (Fase 7D — /backoffice/erp-manufacturing)',
        summary: 'Multi-level BOM & Routing, siklus Work Order (WO/WOCI/WOR), kalkulasi OEE operator, serta pemeliharaan mesin CMMS.',
        steps: [
          'Tab BOM & Work Center: Daftarkan tarif BTKL/BOP & kapasitas Work Center, Multi-Level BOM (insheet/scrap), dan Routing standar.',
          'Tab Work Order (WOCI/WOR): Buat WO (auto-explode BOM), Release, keluarkan bahan (WOCI), terima hasil jadi/reject (WOR + WIP Variance), dan cetak SPK.',
          'Tab Shop-Floor OEE (LBRF): Catat run/downtime/qty good/defect per shift untuk menghitung otomatis Availability x Performance x Quality.',
          'Tab Mesin & CMMS (PM/MWO): Kelola aset mesin, jadwal Preventive Maintenance, dan tutup Maintenance WO beserta biaya suku cadang/teknisi.',
        ],
      },
      {
        id: 'fase-7e-mrp-dms',
        heading: '6. MRP/CRP, Cash Request Budget Gate, DMS & Komentar (Fase 7E — /backoffice/erp-planning-dms)',
        summary: 'Perencanaan material & kapasitas tertutup, disiplin plafon anggaran kas, arsip revisi dokumen, dan thread catatan lintas modul.',
        steps: [
          'Tab MRP & CRP Heatmap: Atur kebijakan item (LFL/MOQ/FOQ, SS, LT), jalankan MRP Netting (dengan BOM cycle guard), pantau beban CRP (NORMAL/HIGH/OVERLOADED), lalu 1-klik Rilis ke PR atau WO.',
          'Tab Cash Request & Budget Gate: Ajukan kas (CRQ) tertaut anggaran t_fin_budget; sistem menolak otomatis jika melebihi Hard-Limit, lalu Admin proses Approve/Reject/Disburse dan cetak Voucher.',
          'Tab DMS & Catatan Dokumen: Registrasi SOP/Kontrak/Spesifikasi dengan riwayat revisi (v1..vN) tertaut Media UUID serta gunakan panel Catatan & Diskusi Dokumen.',
        ],
        tip: 'Gunakan dokumen lengkap docs/05-user-guides/09-panduan-erp-modernisasi-flow-process-fase-7.md untuk diagram alur proses Mermaid dan panduan training tim.',
      },
    ],
  },
  {
    slug: 'erp-enterprise-flow-fase-8',
    order: '10',
    title: 'Panduan ERP Enterprise & Flow Process End-to-End (Fase 8A–8C)',
    shortTitle: 'ERP Enterprise Fase 8',
    roleBadge: 'Admin · Finance · Produksi · Sales',
    roleCategories: ['Supervisor & Manajer', 'Gudang & Finance', 'Admin & IT'],
    readTime: '12 menit',
    icon: 'layers',
    accent: 'from-indigo-600 to-cyan-600',
    routeHint: '/backoffice/erp-finance-enterprise',
    description:
      'Alur proses bisnis end-to-end Fase 8A–8C: Fixed Assets & Forex/ADV/Rosetta, Master Tarif Cetak/BOM Lanjut/CMMS Pro/QMS, serta Project BOQ->PR, Sales Funnel, Royalti/Insentif & Smart Logistics QR.',
    keywords: [
      'fase 8', 'fixed asset', 'fa', 'dep', 'depreciation', 'penyusutan', 'multi-currency', 'forex', 'fxr',
      'bon sementara', 'cash advance', 'adv', 'cross-budget', 'cbg', 'arus kas', 'cashflow', 'rosetta',
      'tarif cetak', 'moq', 'bom substitute', 'where-used', 'simulated pick', 'pareto', 'downtime',
      'cmms pro', 'pm template', 'meter log', 'qms', 'qci', 'iqc', 'ipqc', 'fqc', 'ncr', 'capa',
      'project', 'prj', 'boq', 'mko', 'sales plan', 'funnel', 'pipeline', 'royalti', 'ryl', 'insentif', 'inc', 'qr label', 'qrl', 'scan audit',
    ],
    sections: [
      {
        id: 'fase-8-overview',
        heading: '1. Peta Integrasi ERP Enterprise (Fase 8A–8C)',
        summary: 'Tiga hub enterprise terpadu yang melengkapi Finance, Manufaktur/Kualitas, dan Pertumbuhan Komersial.',
        bullets: [
          'Fase 8A (/backoffice/erp-finance-enterprise): Fixed Assets (FA/DEP), Multi-Currency & Forex (FXR), Bon Sementara (ADV) & Cross-Budget (CBG), serta Arus Kas & Rosetta Custom Mapper.',
          'Fase 8B (/backoffice/erp-mfg-quality): 6 Master Tarif Cetak (auto-feed ke Kalkulator Fase 7C), BOM Substitute/Where-Used/Simulated Pick & Downtime Pareto, CMMS Pro (PMT & Meter Log), serta QMS (QCI) & NCR/CAPA.',
          'Fase 8C (/backoffice/erp-commercial-growth): Project (PRJ) & BOQ->PR (MKO), Sales Plan CSV & Funnel Lead Pipeline, Royalti (RYL) & Insentif Bertingkat (INC), serta Smart Logistics Sub-Location/QR Label/Scan Audit.',
        ],
      },
      {
        id: 'fase-8a-finance',
        heading: '2. Finance Enterprise Lanjutan (Fase 8A)',
        summary: 'Kendali penuh aset tetap, multi-valuta, bon sementara/realokasi anggaran, dan pelaporan keuangan kustom.',
        steps: [
          'Tab Fixed Assets (FA/DEP): Registrasi aset tetap, jalankan mutasi atau Dispose (Admin, idempoten), dan eksekusi penyusutan bulanan (DEP) sekali per periode.',
          'Tab Multi-Currency & Forex: Kelola mata uang & kurs tukar, cek Resolve Kurs, lalu jalankan Forex Revaluation (FXR) akhir periode.',
          'Tab Bon Sementara & Cross-Budget: Ajukan ADV (Approve -> Disburse -> Settle) dan Cross-Budget Transfer (CBG) dengan validasi saldo anggaran sumber.',
          'Tab Arus Kas & Rosetta: Atur aturan pos arus kas (DIRECT/INDIRECT) serta pemetaan grup laporan keuangan Rosetta dan cetak via PrintDocumentViewer.',
        ],
      },
      {
        id: 'fase-8b-mfg-qms',
        heading: '3. Master Tarif Cetak, BOM Lanjut, CMMS Pro & QMS (Fase 8B)',
        summary: 'Standarisasi tarif estimasi cetak, ketertelusuran BOM, pemeliharaan berbasis meter, dan kontrol mutu terpadu.',
        steps: [
          'Tab Master Tarif Cetak: Kelola 6 tabel tarif (Kertas, Plat, Imposisi, Finishing, BOP/BTKL, MOQ) yang otomatis terhubung ke tab Kalkulator Cetak Buku.',
          'Tab BOM Lanjut & Pareto: Atur substitusi material, telusuri Where-Used, cetak Simulated Pick List Pre-WO, dan pantau Downtime Pareto per Reason Code.',
          'Tab CMMS Pro & Meter: Susun PM Template & checklist (PMT), catat meter jam/stroke mesin, dan pantau jadwal PM yang terpicu.',
          'Tab QMS & NCR/CAPA: Catat inspeksi IQC/IPQC/FQC (QCI); hasil gagal otomatis membuka NCR untuk tindak lanjut CAPA hingga Close (Admin, idempoten).',
        ],
      },
      {
        id: 'fase-8c-commercial-growth',
        heading: '4. Project/BOQ, Sales Funnel, Royalti & Smart Logistics QR (Fase 8C)',
        summary: 'Manajemen proyek hingga PR otomatis, peramalan penjualan, royalti/insentif, dan pelacakan QR gudang.',
        steps: [
          'Tab Project & BOQ -> PR: Buat Project (PRJ), susun BOQ & MKO, minta Admin Approve BOQ, lalu jalankan 1-klik Generate PR (idempoten).',
          'Tab Sales Plan & Funnel: Buat Sales Plan, impor target via CSV, dan perbarui stage prospek Funnel untuk menghitung Weighted Pipeline otomatis.',
          'Tab Royalti & Insentif: Konfigurasi aturan royalti/insentif, jalankan Generate RYL/INC (idempoten), Approve run royalti, dan cetak slip resmi.',
          'Tab Smart Logistics QR: Daftarkan Sub-Location rak/bin, generate & cetak batch QR Label (QRL), tandai sudah cetak, dan pantau Scan Audit Log.',
        ],
        tip: 'Lihat diagram alur proses Mermaid lengkap pada docs/05-user-guides/10-panduan-erp-enterprise-flow-process-fase-8.md.',
      },
    ],
  },
];

export const KEYBOARD_SHORTCUTS: ShortcutItem[] = [
  { keys: 'F1', area: 'Global / Backoffice', action: 'Buka Pusat Bantuan kontekstual (tab baru saat di Kasir POS)' },
  { keys: 'F2', area: 'Kasir POS', action: 'Fokus cepat ke kolom Scan Barcode (mendukung qty*barcode)' },
  { keys: 'F3', area: 'Kasir POS', action: 'Buka Katalog & Pencarian Produk Cepat' },
  { keys: 'F4', area: 'Kasir POS', action: 'Buka Riwayat Transaksi Shift & Cetak Ulang (Copy Struk)' },
  { keys: 'F6', area: 'Kasir POS', action: 'Cari / Tambah Cepat Pelanggan & Member' },
  { keys: 'F7', area: 'Kasir POS', action: 'Aktifkan / Matikan Mode Diskon Karyawan' },
  { keys: 'F8', area: 'Kasir POS', action: 'Tahan Transaksi Sementara (Hold)' },
  { keys: 'F9', area: 'Kasir POS', action: 'Panggil Kembali Transaksi yang Ditahan (Recall)' },
  { keys: 'F10', area: 'Kasir POS', action: 'Buka / Tutup Shift Kasir & Cetak Z-Report' },
  { keys: 'F11', area: 'Kasir POS', action: 'Buka Layar Pelanggan (Customer Display / CFD)' },
  { keys: 'F12', area: 'Kasir POS', action: 'Buka Modal Pembayaran & Penyelesaian' },
  { keys: 'Ctrl + Enter', area: 'Pembayaran', action: 'Konfirmasi & Selesaikan Transaksi Cepat' },
  { keys: 'Alt + P', area: 'Global / Backoffice', action: 'Pindah cepat antara Portal Kasir POS dan Backoffice' },
  { keys: 'Ctrl + K', area: 'Global / Backoffice', action: 'Buka Command Palette untuk lompat ke menu apa saja' },
];

export const TROUBLESHOOTING_ITEMS: TroubleshootItem[] = [
  {
    code: '403 DEVICE_NOT_REGISTERED',
    symptom: 'Kasir tidak bisa login di komputer/tablet baru dan muncul modal merah.',
    cause: 'Mode Device Allowlist sedang STRICT dan perangkat belum didaftarkan ke Outlet (atau berstatus REVOKED).',
    solution:
      'Minta Supervisor mengaktifkan perangkat dengan PIN 6-Digit Supervisor atau Kode Aktivasi 6-Karakter di modal login. Jika berstatus REVOKED, Admin aktifkan ulang di Backoffice → Device Allowlist.',
    relatedSlug: 'supervisor-keamanan',
  },
  {
    code: '409 CASHIER_ALREADY_ONLINE',
    symptom: 'Muncul modal kuning bahwa akun kasir sedang aktif di komputer lain.',
    cause: 'Kebijakan Single Active Session membatasi 1 akun kasir maksimal 1 perangkat aktif.',
    solution:
      'Lakukan Logout di PC lama terlebih dahulu. Jika PC lama mati/hang, minta Supervisor memasukkan PIN 6-Digit untuk Ambil Alih Sesi (Takeover).',
    relatedSlug: 'supervisor-keamanan',
  },
  {
    code: 'PRINT_BRIDGE_OFFLINE',
    symptom: 'Struk thermal atau label Xprinter tidak tercetak dan laci kasir tidak terbuka.',
    cause: 'Layanan lokal Print Bridge (127.0.0.1:9100) belum berjalan atau nama printer berubah.',
    solution:
      'Jalankan aplikasi SYSPro Print Bridge di PC kasir, pastikan indikator hijau di footer POS menyala, lalu lakukan Test Print 58mm/80mm di menu Printer & Perangkat Lokal.',
    relatedSlug: 'hardware-cfd-troubleshooting',
  },
  {
    code: 'GATEWAY_PENDING_TIMEOUT',
    symptom: 'Tagihan QRIS / E-Wallet Payment Gateway tidak otomatis berubah ke PAID.',
    cause: 'Pelanggan belum menyelesaikan bayar di aplikasinya atau notifikasi webhook tertunda.',
    solution:
      'Klik tombol Cek Status di modal pembayaran. Bila layanan payment gateway sedang gangguan, Supervisor dapat klik Alihkan ke Mode Lokal (PIN Supervisor).',
    relatedSlug: 'kasir-pos',
  },
  {
    code: 'APP_VERSION_OUTDATED',
    symptom: 'Badge versi di bawah tombol ? F1 berubah warna amber menyala atau fitur baru belum muncul.',
    cause: 'Rilis versi baru sudah aktif di server sementara browser masih memakai cache/Service Worker lama.',
    solution:
      'Klik langsung badge versi berwarna amber di bawah tombol ? F1 (atau klik badge abu-abu untuk cek manual) agar cache lama dibersihkan dan halaman dimuat ulang otomatis.',
    relatedSlug: 'hardware-cfd-troubleshooting',
  },
  {
    code: 'SESSION_IDLE_OR_REVOKED',
    symptom: 'Aplikasi otomatis kembali ke halaman /login dengan notifikasi sesi berakhir.',
    cause: 'Batas Idle Timeout tercapai, tab browser sempat ditutup, atau sesi di-Force Logout oleh Admin.',
    solution:
      'Login ulang seperti biasa menggunakan PIN 6-digit atau username/password. Jika kasir login di PC yang sama, tidak akan terjadi bentrok sesi.',
    relatedSlug: 'kasir-pos',
  },
  {
    code: 'SETTLEMENT_LOCKED',
    symptom: 'Transaksi penjualan lama tidak muncul lagi di daftar buat Closing Settlement baru.',
    cause: 'Baris t_penjualan_detail sudah terkunci pada dokumen closing sebelumnya (supplier_settlement_id) untuk mencegah bayar ganda.',
    solution:
      'Cek daftar riwayat Closing Settlement di tab Settlement SCM. Jika perlu revisi periode tersebut, lakukan VOID pada dokumen closing lama terlebih dahulu.',
    relatedSlug: 'gudang-scm-laporan',
  },
  {
    code: 'SUPPLIER_PORTAL_REDIRECT',
    symptom: 'Akun mitra supplier langsung diarahkan ke /supplier saat mencoba membuka /login atau /backoffice.',
    cause: 'Akun B2B Supplier menggunakan role_id = 10 (SUPPLIER_ONLY) yang terisolasi khusus untuk Portal Supplier.',
    solution:
      'Gunakan halaman login resmi mitra di /supplier/login untuk mengakses 5 tab VMI, Stok, Penjualan, PO/ASN/GRN, dan Settlement.',
    relatedSlug: 'supplier-b2b-portal',
  },
  {
    code: 'ERP_CREDIT_LIMIT_EXCEEDED',
    symptom: 'Konfirmasi Sales Order (SO) ditolak dengan peringatan batas kredit pelanggan terlampaui atau berstatus Credit Hold.',
    cause: 'Total nilai piutang berjalan ditambah nilai SO baru melebihi limit kredit pada profil pelanggan B2B.',
    solution:
      'Buka ERP Approvals (/backoffice/approvals) -> tab Kredit & Pajak Mitra untuk meninjau sisa limit/Credit Hold pelanggan (khusus Admin/Dev) atau selesaikan tagihan AR sebelumnya.',
    relatedSlug: 'erp-o2c-p2p-media',
  },
  {
    code: 'MEDIA_STORAGE_TEST_FAILED',
    symptom: 'Tes koneksi profil MinIO / RustFS / S3 / R2 / GCS / Google Drive gagal saat mengatur Penyimpanan Media.',
    cause: 'Endpoint, nama bucket/folder, kredensial API, atau izin tulis/CORS belum sesuai pada server penyimpanan target.',
    solution:
      'Periksa ulang URL endpoint (termasuk http/https), Access Key/Secret Key, dan hak baca-tulis bucket di /backoffice/settings/media-storage lalu ulangi Tes Koneksi sebelum mengaktifkan profil.',
    relatedSlug: 'erp-o2c-p2p-media',
  },
  {
    code: 'WMS_ATP_INSUFFICIENT',
    symptom: 'Reservasi stok atau alokasi Wave Pick menampilkan ATP tidak mencukupi / status SHORT.',
    cause: 'Sebagian lot berada pada status QUARANTINE/BLOCKED/EXPIRED atau sudah terkunci oleh reservasi aktif lain.',
    solution:
      'Buka WMS Enterprise (/backoffice/wms-enterprise) -> tab Lot / Batch & ATP untuk mengecek status QC lot dan melepas reservasi aktif yang sudah tidak diperlukan.',
    relatedSlug: 'erp-o2c-p2p-media',
  },
  {
    code: 'BANK_STATEMENT_PARSE_ERROR',
    symptom: 'Impor rekening koran CSV atau MT940 ditolak karena tidak ada mutasi valid.',
    cause: 'Format kolom CSV tidak sesuai urutan (date,direction,amount,ref,desc atau date,debit,credit,ref,desc) atau tag SWIFT :61: tidak ditemukan.',
    solution:
      'Pastikan tanggal memakai format YYYY-MM-DD / DD/MM/YYYY, nilai nominal valid, atau untuk MT940 pastikan terdapat baris diawali :61: pada file yang diimpor.',
    relatedSlug: 'erp-o2c-p2p-media',
  },
  {
    code: 'POS_WMS_ATP_DRIFT',
    symptom: 'Jumlah stok yang terlihat di kasir POS berbeda dengan ATP pada modul WMS Enterprise.',
    cause: 'Terjadi reservasi ATP, perubahan status QC lot, atau penyesuaian batch langsung di WMS yang belum disinkronkan ke t_stok_lokasi.',
    solution:
      'Buka Executive BI & ATP Command (/backoffice/executive-bi) -> tab POS <-> WMS ATP Sync, pilih gudang terkait, lalu klik Sinkronkan WMS -> POS ATP.',
    relatedSlug: 'erp-o2c-p2p-media',
  },
  {
    code: 'CRQ_BUDGET_HARD_LIMIT',
    symptom: 'Pengajuan Cash Request (CRQ) ditolak otomatis dengan pesan melebihi sisa anggaran hard-limit.',
    cause: 'Anggaran t_fin_budget yang ditautkan mengaktifkan enforce_hard_limit dan nominal pengajuan lebih besar dari sisa anggaran.',
    solution:
      'Sesuaikan nominal CRQ dengan sisa anggaran yang tersedia atau ajukan revisi plafon anggaran melalui menu Finance & Controlling -> Budget & Variance.',
    relatedSlug: 'erp-modernisasi-flow-process',
  },
  {
    code: 'CRP_WORKCENTER_OVERLOADED',
    symptom: 'Kartu kapasitas CRP Work Center berwarna merah dengan status OVERLOADED (> 100%).',
    cause: 'Total beban jam operasi terbuka pada horizon perencanaan melebihi kapasitas efektif Work Center (jam/hari x efisiensi x hari).',
    solution:
      'Tinjau ulang jadwal jatuh tempo Work Order, alihkan sebagian pekerjaan ke Work Center alternatif, atau tingkatkan kapasitas shift harian.',
    relatedSlug: 'erp-modernisasi-flow-process',
  },
  {
    code: 'CORETAX_SERIES_EXHAUSTED',
    symptom: 'Penerbitan Faktur Pajak (TI) gagal karena tidak ada Nomor Seri Faktur Pajak (NSFP) tersedia.',
    cause: 'Seluruh nomor seri pada rentang NSFP aktif sudah terpakai untuk transaksi sebelumnya.',
    solution:
      'Buka Commercial Hub (/backoffice/erp-commercial) -> tab NSFP & CoreTax XML lalu daftarkan rentang NSFP baru sesuai jatah DJP.',
    relatedSlug: 'erp-modernisasi-flow-process',
  },
  {
    code: 'WO_MATERIAL_INSUFFICIENT',
    symptom: 'Aksi Issue Materials (WOCI) pada Work Order gagal karena stok bahan baku tidak mencukupi.',
    cause: 'Saldo stok gudang produksi lebih kecil daripada total kebutuhan komponen hasil BOM explosion.',
    solution:
      'Lakukan transfer stok, penerimaan GRN, atau Permintaan Barang Internal (PB) ke gudang produksi terlebih dahulu lalu ulangi aksi WOCI.',
    relatedSlug: 'erp-modernisasi-flow-process',
  },
  {
    code: 'FA_PERIOD_ALREADY_RUN',
    symptom: 'Eksekusi penyusutan aset tetap bulanan (DEP) ditolak untuk periode yang dipilih.',
    cause: 'Run penyusutan untuk periode YYYY-MM tersebut sudah pernah dieksekusi sebelumnya.',
    solution:
      'Periksa riwayat penyusutan di tab 1. Fixed Assets (FA/DEP) (/backoffice/erp-finance-enterprise) lalu gunakan periode berikutnya atau audit run yang sudah tercatat.',
    relatedSlug: 'erp-enterprise-flow-fase-8',
  },
  {
    code: 'CBG_INSUFFICIENT_BALANCE',
    symptom: 'Persetujuan Cross-Budget Transfer (CBG) gagal karena sisa anggaran sumber tidak mencukupi.',
    cause: 'Nominal transfer melebihi sisa saldo yang tersedia pada anggaran sumber.',
    solution:
      'Sesuaikan nominal transfer dengan sisa anggaran sumber atau periksa alokasi pos terkait di menu Finance & Controlling.',
    relatedSlug: 'erp-enterprise-flow-fase-8',
  },
  {
    code: 'QMS_AUTO_NCR_OPENED',
    symptom: 'Inspeksi kualitas (QCI) otomatis membuka tiket NCR baru setelah disimpan.',
    cause: 'Hasil inspeksi IQC/IPQC/FQC tercatat gagal atau melewati batas toleransi mutu.',
    solution:
      'Buka tab 4. QMS & NCR/CAPA (/backoffice/erp-mfg-quality), lengkapi tindakan CAPA, lalu minta Admin menjalankan Close NCR.',
    relatedSlug: 'erp-enterprise-flow-fase-8',
  },
  {
    code: 'BOQ_NOT_APPROVED_FOR_PR',
    symptom: 'Tombol Generate PR pada dokumen BOQ belum bisa dijalankan atau ditolak server.',
    cause: 'Status dokumen BOQ masih DRAFT dan belum mendapatkan persetujuan Admin.',
    solution:
      'Minta Admin menekan Approve pada BOQ di tab 1. Project & BOQ -> PR (/backoffice/erp-commercial-growth), lalu ulangi aksi Generate PR.',
    relatedSlug: 'erp-enterprise-flow-fase-8',
  },
];

export const ONBOARDING_CHECKLIST: OnboardingChecklistItem[] = [
  { id: 'c1', role: 'Kasir', text: 'Bisa login PIN 6-Digit, memahami header profil seragam, tombol ? F1, dan Buka/Tutup Shift (F10 + Z-Report).', guideSlug: 'kasir-pos' },
  { id: 'c2', role: 'Kasir', text: 'Mampu scan barcode perkalian qty*barcode (F2), cari produk/paket (F3), dan input kode voucher promo.', guideSlug: 'kasir-pos' },
  { id: 'c3', role: 'Kasir', text: 'Mampu memilih Member (F6), Mode Event/Sesi (1/2/3), serta melakukan Hold (F8) & Recall (F9).', guideSlug: 'kasir-pos' },
  { id: 'c4', role: 'Kasir', text: 'Paham alur Bayar Tunai, QRIS/EDC Lokal, Payment Gateway (PAID), Deduksi Karyawan, Split Payment & Copy Struk.', guideSlug: 'kasir-pos' },
  { id: 'c5', role: 'Supervisor', text: 'Mampu mengaktivasi perangkat baru via PIN Supervisor & memakai Kode Aktivasi 6-Karakter (tanpa kirim PIN via chat).', guideSlug: 'supervisor-keamanan' },
  { id: 'c6', role: 'Supervisor', text: 'Mampu melakukan Takeover sesi (409), otorisasi Safe Drop/Void/Fallback Gateway, dan pantau Monitor Shift EOD & Fraud.', guideSlug: 'supervisor-keamanan' },
  { id: 'c7', role: 'Gudang / Finance', text: 'Menguasai alur SCM Hub (Request → PO → GRN scan QR ASN → Transfer) dan Closing Settlement Supplier anti bayar ganda.', guideSlug: 'gudang-scm-laporan' },
  { id: 'c8', role: 'Admin / IT', text: 'Sudah menginstal Local Print Bridge (:9100), lulus Test Print 58/80mm, pairing CFD (F11), dan atur Desainer Dokumen.', guideSlug: 'hardware-cfd-troubleshooting' },
  { id: 'c9', role: 'Admin / IT', text: 'Sudah mengonfigurasi Device Allowlist (STRICT), Payment Gateway Dual-Mode, serta memahami matriks 9 Role (000053).', guideSlug: 'admin-gateway-rbac' },
  { id: 'c10', role: 'Supplier B2B', text: 'Mitra bisa login /supplier/login, konfirmasi PO, cetak Surat Jalan QR ASN, dan menyetujui Closing Settlement.', guideSlug: 'supplier-b2b-portal' },
  { id: 'c11', role: 'Gudang / Finance', text: 'Memahami alur O2C B2B (SQ -> SO -> DO -> AR/CN) dan P2P Lengkap (PR -> RFQ -> PO -> RTV/DN & Landed Cost).', guideSlug: 'erp-o2c-p2p-media' },
  { id: 'c12', role: 'Admin / IT', text: 'Sudah menguji & mengaktifkan profil Media Storage serta mengonfigurasi ERP Approval Matrix dan limit kredit pelanggan.', guideSlug: 'erp-o2c-p2p-media' },
  { id: 'c13', role: 'Gudang / Finance', text: 'Menguasai WMS Enterprise: cek FEFO/QC lot, reservasi ATP, Putaway/Bin Move, Wave Pick/Pack, dan 1-klik PR Min/Max.', guideSlug: 'erp-o2c-p2p-media' },
  { id: 'c14', role: 'Gudang / Finance', text: 'Mampu menyusun Budget/Variance, impor & auto-reconcile rekening koran CSV/MT940, konsolidasi IC, dan ekspor CSV e-Faktur.', guideSlug: 'erp-o2c-p2p-media' },
  { id: 'c15', role: 'Supervisor', text: 'Mampu memantau Executive BI Command Center, menangkap snapshot KPI harian, dan menjalankan sinkronisasi WMS -> POS ATP.', guideSlug: 'erp-o2c-p2p-media' },
  { id: 'c16', role: 'Admin / IT', text: 'Memahami pengaturan 44-Key GL Matrix, Sub-Account 3-Segmen, Pricelist Multi-Tier, dan Standard Cost Review (SCT).', guideSlug: 'erp-modernisasi-flow-process' },
  { id: 'c17', role: 'Gudang / Finance', text: 'Menguasai konsolidasi Multi-DO->AR / Multi-GRN->AP (3-Way Match), Marketplace Settlement, Giro Clearing, dan CoreTax XML.', guideSlug: 'erp-modernisasi-flow-process' },
  { id: 'c18', role: 'Gudang / Finance', text: 'Menguasai siklus EST->SQ, PB/RIU, WO->WOCI->WOR + OEE/CMMS, MRP/CRP 1-klik PR/WO, CRQ Budget Gate, dan DMS Revisions.', guideSlug: 'erp-modernisasi-flow-process' },
  { id: 'c19', role: 'Gudang / Finance', text: 'Menguasai Finance Enterprise (FA/DEP, Multi-Currency/FXR, ADV/Cross-Budget CBG, Arus Kas & Rosetta Mapper).', guideSlug: 'erp-enterprise-flow-fase-8' },
  { id: 'c20', role: 'Gudang / Finance', text: 'Menguasai 6 Master Tarif Cetak, BOM Substitute/Where-Used/Pareto, CMMS Pro (PMT/Meter Log), dan QMS (QCI -> NCR/CAPA).', guideSlug: 'erp-enterprise-flow-fase-8' },
  { id: 'c21', role: 'Supervisor', text: 'Menguasai Project & BOQ->PR, Sales Plan CSV & Funnel, Royalti/Insentif (RYL/INC), dan Smart Logistics QR (QRL/Scan Audit).', guideSlug: 'erp-enterprise-flow-fase-8' },
];

export const HELP_QUIZ_QUESTIONS: HelpQuizQuestion[] = [
  {
    id: 'q1',
    role: 'Kasir',
    question: 'Bagaimana cara tercepat memasukkan 6 pcs barang dengan barcode 20004224 di layar Kasir POS?',
    options: [
      'Scan satu per satu sebanyak 6 kali lalu ubah manual',
      'Tekan F2 lalu ketik 6*20004224 dan tekan Enter',
      'Tekan F8 untuk Hold lalu edit di Backoffice',
      'Ketik 20004224+6 di kolom pencarian pelanggan',
    ],
    correctIndex: 1,
    explanation: 'Kolom scan barcode (F2) mendukung sintaks perkalian qty*barcode (contoh: 6*20004224) untuk mempercepat antrean.',
  },
  {
    id: 'q2',
    role: 'Kasir',
    question: 'Apa yang harus dilakukan kasir jika badge versi di bawah tombol ? F1 tiba-tiba berubah menjadi warna AMBER menyala?',
    options: [
      'Mengabaikannya sampai minggu depan',
      'Mengklik badge amber tersebut (setelah transaksi selesai) untuk membersihkan cache lama & memuat versi terbaru',
      'Menghapus seluruh transaksi shift hari ini',
      'Menginstal ulang sistem operasi Windows',
    ],
    correctIndex: 1,
    explanation: 'Badge versi amber menandakan ada pembaruan rilis di server. Sekali klik langsung menerapkan Service Worker baru dan me-reload ke versi terbaru.',
  },
  {
    id: 'q3',
    role: 'Kasir',
    question: 'Pembulatan otomatis (Cash-Only Rounding) di SYSPro POS berlaku untuk metode pembayaran apa?',
    options: [
      'Semua metode pembayaran termasuk QRIS dan Transfer',
      'Khusus porsi pembayaran Tunai (Cash); Non-Tunai tetap eksak sampai Rp 1',
      'Khusus pembayaran Deduksi Potong Gaji',
      'Hanya untuk transaksi di atas Rp 500.000',
    ],
    correctIndex: 1,
    explanation: 'Pembulatan otomatis hanya dikenakan pada komponen Tunai agar memudahkan uang kembalian fisik, sementara QRIS/Kartu/Transfer/Deduksi tetap eksak.',
  },
  {
    id: 'q4',
    role: 'Supervisor',
    question: 'Staf pameran di luar kota meminta aktivasi tablet kasir baru lewat WhatsApp. Cara mana yang sesuai SOP keamanan?',
    options: [
      'Mengirimkan PIN 6-Digit Supervisor melalui pesan WhatsApp',
      'Membuat Kode Aktivasi 6-Karakter sekali pakai (berlaku 15 menit) di Backoffice → Device Allowlist lalu mengirimkannya',
      'Meminjamkan akun Developer (role_id = 99)',
      'Mematikan fitur Device Allowlist untuk seluruh cabang',
    ],
    correctIndex: 1,
    explanation: 'PIN 6-Digit Supervisor tidak boleh dibagikan lewat chat. Kode Aktivasi 6-Karakter sekali pakai dirancang khusus untuk pendaftaran perangkat jarak jauh.',
  },
  {
    id: 'q5',
    role: 'Supervisor',
    question: 'Saat QRIS memakai mode Payment Gateway dan layanan vendor sedang gangguan jaringan, bagaimana toko tetap bisa melayani transaksi?',
    options: [
      'Menutup toko sementara sampai vendor pulih',
      'Supervisor memasukkan PIN 6-Digit pada tombol Alihkan ke Mode Lokal darurat di modal pembayaran',
      'Meminta pelanggan membayar dua kali',
      'Mengubah kode program secara manual',
    ],
    correctIndex: 1,
    explanation: 'Fitur Fallback Mode Lokal Darurat (PIN Supervisor) mengizinkan kasir beralih sementara ke QRIS/EDC lokal tanpa mengubah pengaturan global toko.',
  },
  {
    id: 'q6',
    role: 'Admin',
    question: 'Di mana Administrator dapat mengubah tata letak kop, warna aksen, dan blok tanda tangan untuk dokumen cetak PO, GRN, ASN & Settlement?',
    options: [
      'Di halaman Login Kasir',
      'Di menu Pengaturan → Desainer Dokumen (Print) (/backoffice/document-designer)',
      'Di modal Pembayaran Kasir (F12)',
      'Di halaman Publik Wisata Quran',
    ],
    correctIndex: 1,
    explanation: 'Desainer Dokumen (/backoffice/document-designer) memungkinkan Admin/Developer mengatur template cetak standar ERP secara terpusat.',
  },
  {
    id: 'q7',
    role: 'Finance / B2B',
    question: 'Mengapa transaksi penjualan yang sudah masuk dokumen Closing Settlement Supplier tidak bisa terhitung ulang di periode berikutnya?',
    options: [
      'Karena data penjualannya dihapus dari database',
      'Karena setiap baris t_penjualan_detail dikunci permanen pada kolom supplier_settlement_id saat closing dibuat',
      'Karena kasir mematikan komputer setiap malam',
      'Karena stok otomatis diubah menjadi nol',
    ],
    correctIndex: 1,
    explanation: 'Penguncian permanen supplier_settlement_id mencegah pembayaran ganda ke pemasok dan tetap menjaga audit trail bila dilakukan VOID.',
  },
  {
    id: 'q8',
    role: 'Finance / B2B',
    question: 'Dokumen apa yang dicetak Mitra Pemasok dari Portal Supplier B2B (/supplier) sebelum mengirim barang agar gudang toko bisa scan penerimaan (GRN) lebih cepat?',
    options: [
      'Struk Thermal Z-Report',
      'Surat Jalan ASN (Advance Shipping Notice) ber-QR',
      'Kode Voucher Promo Kasir',
      'Backup Database SQL',
    ],
    correctIndex: 1,
    explanation: 'Dari PO yang dikonfirmasi, pemasok membuat ASN dan mencetak Surat Jalan ber-QR agar tim gudang toko dapat memindai penerimaan GRN dengan cepat dan akurat.',
  },
  {
    id: 'q9',
    role: 'Finance / B2B',
    question: 'Dua metode apa yang didukung voucher Landed Cost di SYSPro ERP untuk mengalokasikan ongkos kirim/bea masuk ke baris barang GRN secara eksak hingga sen terakhir?',
    options: [
      'RANDOM dan MANUAL_ONLY',
      'BY_VALUE (proporsional nilai dasar) dan BY_QTY (proporsional kuantitas terima)',
      'FIRST_ITEM dan LAST_ITEM',
      'TAX_ONLY dan DISCOUNT_ONLY',
    ],
    correctIndex: 1,
    explanation: 'Alokasi Landed Cost mendukung metode BY_VALUE dan BY_QTY dengan distribusi pembulatan otomatis agar total alokasi selalu 100% sama dengan total biaya voucher.',
  },
  {
    id: 'q10',
    role: 'Admin',
    question: 'Apa langkah paling aman saat memindahkan server penyimpanan arsip dokumen hardcopy dari penyimpanan lokal ke MinIO, RustFS, S3, atau Google Drive?',
    options: [
      'Menghapus seluruh file lokal terlebih dahulu lalu berharap URL lama bekerja',
      'Menambah profil provider baru, klik Tes Koneksi, Aktifkan, lalu jalankan Migrasi Massal agar UUID /api/v1/media/:uuid tetap valid',
      'Mengubah langsung kode sumber backend tanpa pengujian',
      'Mematikan fitur lampiran di seluruh modul ERP',
    ],
    correctIndex: 1,
    explanation: 'Fitur Penyimpanan Media Dinamis mendukung uji koneksi draft, aktivasi tanpa downtime, dan migrasi massal objek antar provider sambil menjaga kompatibilitas UUID media.',
  },
  {
    id: 'q11',
    role: 'Finance / B2B',
    question: 'Apa perbedaan utama strategi alokasi Wave Pick FEFO dan FIFO di WMS Enterprise?',
    options: [
      'FEFO mengambil berdasarkan tanggal kedaluwarsa terdekat, sedangkan FIFO mengambil berdasarkan tanggal terima terawal',
      'FEFO hanya untuk produk digital, FIFO hanya untuk uang tunai',
      'FEFO mengabaikan status QC karantina, FIFO tidak',
      'Tidak ada perbedaan di antara keduanya',
    ],
    correctIndex: 0,
    explanation: 'FEFO (First Expired First Out) memprioritaskan lot dengan expiry date terdekat, sedangkan FIFO (First In First Out) memprioritaskan lot yang lebih dulu masuk gudang; keduanya hanya memakai lot berstatus AVAILABLE.',
  },
  {
    id: 'q12',
    role: 'Finance / B2B',
    question: 'Pada Auto-Reconcile rekening koran bank di Finance & Controlling, mutasi CREDIT (uang masuk) pada bank dicocokkan dengan sisi apa pada buku besar kas/bank GL?',
    options: [
      'GL sisi CREDIT (pengeluaran kas)',
      'GL sisi DEBIT (penerimaan kas/bank)',
      'Akun Modal Saham',
      'Akun HPP Penjualan',
    ],
    correctIndex: 1,
    explanation: 'Karena rekening bank dicatat sebagai akun ASET di pembukuan perusahaan, uang masuk (CREDIT pada mutasi bank) bersesuaian dengan sisi DEBIT pada jurnal kas/bank GL.',
  },
  {
    id: 'q13',
    role: 'Supervisor',
    question: 'Di mana Supervisor/Manajer mengecek dan memperbaiki selisih (drift) stok kasir POS terhadap ATP gudang WMS?',
    options: [
      'Menghapus seluruh baris t_stok_lokasi secara manual di SQL',
      'Di Executive BI & ATP Command (/backoffice/executive-bi) -> tab POS <-> WMS ATP Sync -> klik Sinkronkan WMS -> POS ATP',
      'Di halaman login kasir',
      'Di pengaturan warna tema aplikasi',
    ],
    correctIndex: 1,
    explanation: 'Tab POS <-> WMS ATP Sync menampilkan daftar drift per gudang/SKU dan menyelaraskan saldo POS secara atomik lengkap dengan audit log.',
  },
];