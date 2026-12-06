export type HelpIconKey =
  | 'cart'
  | 'shield'
  | 'store'
  | 'package'
  | 'gateway'
  | 'printer';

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
  role: 'Kasir' | 'Supervisor' | 'Admin / IT';
  text: string;
  guideSlug: string;
}

export interface HelpQuizQuestion {
  id: string;
  role: 'Kasir' | 'Supervisor' | 'Admin';
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export const HELP_GUIDES: HelpGuideModule[] = [
  {
    slug: 'kasir-pos',
    order: '01',
    title: 'Panduan Operasional Kasir POS',
    shortTitle: 'Kasir POS',
    roleBadge: 'Kasir (role_id = 2)',
    readTime: '6 menit',
    icon: 'cart',
    accent: 'from-emerald-500 to-teal-600',
    routeHint: '/pos',
    description:
      'Alur kerja harian kasir: login PIN 6-digit, buka/tutup shift ERP & safe drop, scan barcode, promo/event, pembayaran lokal & gateway, hingga mode offline.',
    keywords: [
      'kasir', 'login', 'pin', 'shift', 'safe drop', 'z-report', 'barcode', 'qty',
      'diskon', 'promo', 'event', 'hold', 'recall', 'qris', 'deduksi', 'split payment',
      'struk', 'whatsapp', 'offline', 'f12', 'f10', 'f8', 'f9',
    ],
    sections: [
      {
        id: 'login-dan-aktivasi',
        heading: '1. Login PIN 6-Digit & Keamanan Sesi',
        summary: 'Masuk cepat ke layar kasir dengan perlindungan 2-lapis dan auto-logout saat idle.',
        steps: [
          'Buka /login lalu masukkan PIN 6-Digit kasir (atau beralih ke tab Username & Password).',
          'Bila muncul modal merah Perangkat Belum Terdaftar (403), minta Supervisor mengaktifkan perangkat dengan PIN 6-Digit Supervisor atau Kode Aktivasi 6-Karakter.',
          'Bila muncul modal kuning Akun Kasir Sedang Aktif di Perangkat Lain (409), lakukan Logout di komputer lama atau minta Supervisor melakukan Ambil Alih Sesi (Takeover).',
        ],
        warning:
          'Menutup tab browser atau meninggalkan layar tanpa aktivitas melewati batas Idle Timeout (default 15 menit) akan otomatis logout. Selalu klik Logout saat selesai bertugas.',
      },
      {
        id: 'shift-erp-dan-safe-drop',
        heading: '2. Buka Shift, Safe Drop & Tutup Shift (Z-Report)',
        summary: 'Pencatatan modal laci, penyetoran uang di tengah shift, dan rekonsiliasi akhir shift standar ERP.',
        steps: [
          'Tekan F10 (atau tombol Shift di header) → pilih Buka Shift dan masukkan jumlah uang tunai Modal Awal di laci.',
          'Jika uang tunai di laci sudah menumpuk di tengah hari, buka Arus Kas / Safe Drop → catat nominal setoran brankas dengan otorisasi PIN Supervisor.',
          'Saat pergantian shift atau tutup toko, tekan F10 → Tutup Shift → input uang fisik aktual & rekonsiliasi non-tunai (EDC/QRIS), lalu cetak Z-Report Thermal.',
        ],
        tip: 'Anda bisa mengecek rekap transaksi berjalan kapan saja melalui X-Report sebelum menutup shift.',
      },
      {
        id: 'scan-keranjang-promo',
        heading: '3. Scan Barcode, Diskon 2-Tahap, Member & Event',
        summary: 'Input barang cepat dengan repricing real-time untuk promo item, promo invoice, member, dan sesi event.',
        steps: [
          'Tekan F2 untuk fokus ke kotak scan. Ketik format perkalian seperti 5*20004224 lalu Enter untuk langsung menambahkan 5 pcs.',
          'Tekan F3 untuk mencari barang di katalog cepat (mendukung filter kategori, produk promo, dan paket bundling).',
          'Tekan F6 untuk mencari atau mendaftarkan cepat Member agar poin & cashback terhitung. Tekan F7 untuk mode Diskon Karyawan.',
          'Pada penjualan Event/Pameran, pastikan mode Event dan slot sesi jam aktif sudah dipilih agar promo event dan komisi PIC tercatat akurat.',
          'Tekan F8 untuk menahan keranjang pelanggan (Hold) dan F9 untuk memanggilnya kembali (Recall).',
        ],
      },
      {
        id: 'pembayaran-dan-struk',
        heading: '4. Pembayaran Dual-Mode (Lokal vs Gateway), Deduksi & Struk',
        summary: 'Menangani pembayaran Tunai, QRIS/EDC Lokal, Payment Gateway otomatis, Potong Gaji Karyawan, dan Split Payment.',
        steps: [
          'Tekan F12 untuk membuka modal Pembayaran & Penyelesaian. Cek rincian diskon 2-tahap dan opsi tukar Poin/Cashback member.',
          'Tunai: masukkan uang diterima (pembulatan otomatis hanya berlaku pada porsi tunai).',
          'Mode Lokal (QRIS / Debit / Kredit / Transfer): QRIS dinamis EMVCo langsung tampil di Customer Display; untuk EDC pilih bank dan masukkan nomor referensi/approval.',
          'Mode Payment Gateway (Midtrans / Xendit / Simulator): klik Buat Tagihan Gateway → pelanggan scan QR di Customer Display → status otomatis terverifikasi PAID dan faktur langsung tersimpan.',
          'Deduksi Potong Gaji: wajib memilih pelanggan berstatus Karyawan; sistem otomatis mencetak slip transaksi dan bukti potong gaji HRD.',
          'Tekan Ctrl+Enter untuk menyelesaikan transaksi. Kirim struk digital via WhatsApp 1-klik atau QR E-Receipt, dan gunakan F4 untuk riwayat shift / copy struk.',
        ],
        tip: 'Jika koneksi internet terputus, transaksi tunai tetap bisa diproses ke antrean Offline Queue dan disinkronkan otomatis saat jaringan pulih.',
      },
    ],
  },
  {
    slug: 'supervisor-keamanan',
    order: '02',
    title: 'Otorisasi Supervisor & Keamanan Terminal',
    shortTitle: 'Supervisor & Keamanan',
    roleBadge: 'Supervisor & Kepala Toko',
    readTime: '5 menit',
    icon: 'shield',
    accent: 'from-amber-500 to-orange-600',
    routeHint: '/backoffice/settings/device-allowlist',
    description:
      'Prosedur otorisasi PIN 6-Digit Supervisor, pendaftaran perangkat baru (PIN & Kode 6-Karakter), pencabutan izin (Revoke), Takeover, dan EOD Monitor.',
    keywords: [
      'supervisor', 'pin', 'allowlist', 'device', 'pairing code', 'kode aktivasi',
      'revoke', 'cabut izin', 'takeover', 'force logout', 'force close', 'eod',
      'shift monitor', 'void', 'fraud', 'komisi pic', '403', '409',
    ],
    sections: [
      {
        id: 'pola-2-lapis',
        heading: '1. Arsitektur Keamanan Terminal 2-Lapis',
        summary: 'Melindungi layar POS dari akses luar kantor tanpa menghambat rotasi shift kasir di dalam toko.',
        bullets: [
          'Lapis 1 — Device Allowlist: Perangkat baru wajib diaktivasi ke Outlet oleh Supervisor/Admin sebelum boleh dipakai login Kasir (role_id = 2).',
          'Lapis 2 — Single Active Session: 1 akun Kasir hanya boleh aktif di 1 terminal pada satu waktu; kasir bebas berpindah antar-terminal resmi setelah Logout.',
          'Admin (role_id = 1) dan Developer (role_id = 99) dikecualikan dari blokir perangkat agar tetap dapat memantau Backoffice dari mana saja.',
        ],
      },
      {
        id: 'aktivasi-perangkat-baru',
        heading: '2. Cara Mendaftarkan Perangkat Kasir Baru',
        summary: 'Dua jalur aktivasi cepat: 15 detik langsung di lokasi (PIN) atau jarak jauh untuk pameran (Kode 6-Karakter).',
        steps: [
          'Di Lokasi Toko (PIN Supervisor): Buka layar /login pada PC/tablet baru → saat modal aktivasi muncul, pilih tab PIN Supervisor → pilih Outlet, isi Nama Terminal, dan ketik PIN 6-Digit Supervisor.',
          'Jarak Jauh / Booth Pameran (Kode Aktivasi): Buka Backoffice → Pengaturan → Device Allowlist & Aktivasi → pilih Outlet & durasi berlaku (default 15 menit) → klik Buat Kode → kirim kode 6-karakter (mis. A7K-92P) ke staf di lokasi.',
          'Staf memilih tab Kode Aktivasi 6-Karakter pada modal login, memasukkan kode tersebut, dan perangkat langsung terikat permanen ke outlet.',
        ],
      },
      {
        id: 'takeover-dan-revoke',
        heading: '3. Takeover Sesi, Force Logout & Cabut Izin (Revoke)',
        summary: 'Penanganan cepat saat PC kasir mati mendadak atau perangkat pameran hilang/ditarik.',
        steps: [
          'Ambil Alih Sesi (Takeover): Saat kasir pindah PC karena PC lama hang/mati, masukkan PIN 6-Digit Supervisor di modal kuning konflik sesi (409).',
          'Force Logout Jarak Jauh: Buka Administrator → Sesi Online & Terminal (/backoffice/users?tab=sessions) → klik Force Logout pada sesi yang ingin dihentikan.',
          'Cabut Izin Perangkat Hilang (Revoke): Buka Device Allowlist (/backoffice/settings/device-allowlist) → klik Cabut Izin → sesi aktif langsung terputus dan perangkat diblokir permanen hingga diaktifkan ulang.',
        ],
        warning: 'Jangan pernah membagikan PIN 6-Digit Supervisor kepada kasir. Setiap otorisasi PIN (Void, Safe Drop, Takeover, Copy Struk, Fallback Gateway) dicatat dengan nama Supervisor di Audit Trail.',
      },
      {
        id: 'monitor-eod-fraud-komisi',
        heading: '4. Monitor Shift EOD, Fraud Alerts & Komisi PIC',
        summary: 'Pengawasan penutupan kasir seluruh outlet, anomali transaksi, dan settlement komisi event.',
        bullets: [
          'Monitor Shift & EOD (/backoffice/reports/shifts): Lihat seluruh shift OPEN/CLOSED, cek selisih laci, dan lakukan Force Close Shift bila diperlukan.',
          'Deteksi Fraud & Anomali (/backoffice/reports?tab=fraud): Review transaksi void tinggi, diskon manual ekstrem, atau pola selisih kas.',
          'Komisi PIC Event (/backoffice/reports?tab=commissions): Periksa rincian faktur per PIC/sesi dan tandai pembayaran komisi (Settle).',
        ],
      },
    ],
  },
  {
    slug: 'master-promo-wisata',
    order: '03',
    title: 'Master Data, Promo 3-Level & Wisata Quran',
    shortTitle: 'Master, Promo & Wisata',
    roleBadge: 'Admin Toko & Marketing',
    readTime: '6 menit',
    icon: 'store',
    accent: 'from-indigo-500 to-violet-600',
    routeHint: '/backoffice/produk',
    description:
      'Pengelolaan katalog produk, cetak label Tag Price, pelanggan/member/karyawan, skema promo bertingkat 3-level, kontrol rilis outlet, serta Kalender & CMS Wisata Quran.',
    keywords: [
      'produk', 'barcode', 'ean-8', 'tag price', 'label', 'bundling', 'paket',
      'member', 'membership', 'loyalty', 'karyawan', 'bank', 'promo', 'diskon',
      'event', 'pic', 'release control', 'wisata quran', 'kalender', 'cms', 'reservasi',
    ],
    sections: [
      {
        id: 'master-produk-label',
        heading: '1. Data Barang, Paket Bundling & Cetak Tag Price',
        summary: 'Kelola SKU produk, harga, HPP, barcode otomatis, hingga cetak label rak Xprinter.',
        steps: [
          'Buka Master Data → Data Barang (/backoffice/produk) untuk menambah produk, unggah foto, dan generate barcode EAN-8 otomatis.',
          'Gunakan Produk Set & Paket Bundling (/backoffice/transaksi/paket) untuk menyusun paket kombo yang otomatis muncul di tab Paket kasir.',
          'Buka Cetak Label Harga (/backoffice/print-tag-price) untuk memilih produk, jumlah salinan, lalu cetak langsung ke printer label Xprinter (33x15mm 2-kolom).',
        ],
      },
      {
        id: 'pelanggan-bank-payment',
        heading: '2. Pelanggan, Membership, Karyawan, Bank & Payment',
        summary: 'Pondasi CRM loyalti pelanggan, data karyawan HRD, serta daftar rekening & metode pembayaran POS.',
        bullets: [
          'Pelanggan & Member (/backoffice/master/pelanggan): Tambah manual atau Import Massal, kelola saldo poin dan cashback.',
          'Master Membership (/backoffice/master/membership): Atur tier loyalitas dan benefit poin belanja.',
          'Karyawan & Wiraniaga (/backoffice/master/karyawan): Penandaan karyawan (is_employee) untuk hak diskon karyawan dan Deduksi Gaji.',
          'Master Bank (/backoffice/master/bank) & Metode Pembayaran (/backoffice/master/payment): Simpan string QRIS lokal (auto-parse NMID/MCC) dan saklar aktif/nonaktif metode bayar di POS.',
        ],
      },
      {
        id: 'promo-3-level',
        heading: '3. Skema Promo 3-Level & Kontrol Rilis Outlet',
        summary: 'Menyusun promo modular dari aturan diskon hingga penjadwalan event harian multi-sesi.',
        steps: [
          'Level 1 — Aturan Diskon (/backoffice/promos): Buat rumus potongan Item (Tahap 1) atau Invoice (Tahap 2) seperti %, nominal, BOGO, atau syarat qty minimum.',
          'Level 2 — Program Promo: Atur rentang tanggal, hari aktif berulang (mis. Jumat/Weekend), jam Flash Sale, atau kode voucher.',
          'Level 3 — Master Event & PIC (?tab=events & ?tab=pics): Daftarkan event/pameran, atur slot jam sesi, kaitkan promo event, dan pilih PIC.',
          'Kontrol Rilis & Payment Outlet (/backoffice/release-control): Tentukan cabang/outlet mana saja yang menerima rilis promo dan saluran pembayaran tertentu.',
        ],
      },
      {
        id: 'wisata-quran-cms',
        heading: '4. Kalender Event, Approval Reservasi & CMS Wisata Quran',
        summary: 'Kelola jadwal kunjungan Wisata Quran, persetujuan booking, dan konten landing page publik /wisata-quran.',
        bullets: [
          'Kalender Event (/backoffice/event-calendar): Pantau seluruh jadwal kunjungan rombongan, VIP booking, dan bazaar dalam satu kalender.',
          'Jadwal, Sesi & Paket (?tab=slots): Atur sesi kunjungan harian, kapasitas rombongan, dan paket layanan.',
          'Approval Reservasi (?tab=approvals): Review, setujui, atau jadwalkan ulang (reschedule) reservasi masuk.',
          'CMS Landing Page (?tab=cms): Perbarui banner promo, teks, dan informasi pada halaman publik /wisata-quran secara langsung.',
        ],
      },
    ],
  },
  {
    slug: 'gudang-scm-laporan',
    order: '04',
    title: 'Gudang, SCM Hub & Laporan Analitik',
    shortTitle: 'Gudang, SCM & Laporan',
    roleBadge: 'Gudang, Purchasing & Finance',
    readTime: '5 menit',
    icon: 'package',
    accent: 'from-sky-500 to-blue-600',
    routeHint: '/backoffice/scm',
    description:
      'Kontrol gudang multi-lokasi, alur Supply Chain (Request → PO → GRN → Transfer), stok opname, serta laporan penjualan, laba kotor, deduksi HRD, dan supplier.',
    keywords: [
      'gudang', 'warehouse', 'rak', 'scm', 'po', 'purchase order', 'grn',
      'transfer', 'mutasi', 'pembelian', 'retur', 'stok opname', 'laporan',
      'profit', 'laba rugi', 'drilldown', 'deduksi hrd', 'supplier', 'excel',
    ],
    sections: [
      {
        id: 'gudang-dan-scm',
        heading: '1. Manajemen Gudang & Supply Chain Hub (SCM)',
        summary: 'Alur terstruktur pengadaan barang dari permintaan outlet hingga penerimaan dan transfer stok.',
        steps: [
          'Daftarkan gudang pusat/outlet dan rak penyimpanan di Struktur Organisasi → Gudang & Rak (/backoffice/warehouses).',
          'Buka Transaksi & Persediaan → Supply Chain Hub (/backoffice/scm) untuk mengajukan Inventory Request dari outlet.',
          'Buat Purchase Order (PO) ke supplier, lalu catat barang masuk melalui tab Goods Receipt (GRN) agar stok bertambah otomatis.',
          'Gunakan tab Transfer untuk memindahkan stok antar-gudang/lokasi pameran dengan jejak audit lengkap.',
        ],
      },
      {
        id: 'persediaan-opname',
        heading: '2. Pembelian Langsung, Retur Penjualan & Stok Opname',
        summary: 'Menjaga akurasi stok fisik terhadap saldo sistem di seluruh cabang.',
        bullets: [
          'Pembelian Stok Masuk (/backoffice/transaksi/pembelian): Pencatatan pembelian langsung di luar alur PO.',
          'Retur Penjualan (/backoffice/transaksi/retur): Pengembalian barang dari pelanggan dengan pencatatan penyesuaian stok.',
          'Stok Opname (/backoffice/transaksi/stok-opname): Input hasil hitung fisik berkala untuk menyelaraskan stok sistem.',
        ],
      },
      {
        id: 'laporan-drilldown',
        heading: '3. Laporan Penjualan, Laba Rugi, Deduksi HRD & Supplier',
        summary: 'Analisis keuangan real-time dengan drilldown 2-level hingga rincian item per faktur.',
        bullets: [
          'Laporan Penjualan & Profit (/backoffice/reports): Analisis omzet, HPP, margin laba kotor, rincian per metode bayar, dan klik baris untuk membuka laci Drilldown Faktur → Item.',
          'Rekap Deduksi HRD (/backoffice/reports?view=hutang): Ekspor daftar potongan gaji karyawan per periode payroll untuk diserahkan ke HRD/Finance.',
          'Laporan Penjualan Supplier (/backoffice/reports/supplier-sales): Rekap penjualan per pemasok untuk rekonsiliasi konsinyasi/beli putus.',
          'Posisi & Riwayat Mutasi Stok (/backoffice/reports/stok & /backoffice/reports/history-stok): Telusuri setiap pergerakan stok keluar/masuk.',
        ],
      },
    ],
  },
  {
    slug: 'admin-gateway-rbac',
    order: '05',
    title: 'Admin, Payment Gateway, HRIS & RBAC',
    shortTitle: 'Admin, Gateway & RBAC',
    roleBadge: 'Admin (1) & Developer (99)',
    readTime: '6 menit',
    icon: 'gateway',
    accent: 'from-fuchsia-500 to-purple-600',
    routeHint: '/backoffice/settings/payment-gateway',
    description:
      'Pengaturan Payment Gateway Dual-Mode (Midtrans/Xendit/Simulator), kebijakan Device Allowlist & Idle Timeout, Open API + HRIS Auto-Sync, serta isolasi hak akses RBAC.',
    keywords: [
      'payment gateway', 'midtrans', 'xendit', 'simulator', 'webhook', 'dual-mode',
      'hris', 'api key', 'integrasi', 'rbac', 'role', 'menu', 'user', 'scope',
      'nullmeansall', 'idle timeout', 'tenant', 'audit trail', 'system log',
    ],
    sections: [
      {
        id: 'payment-gateway-dual-mode',
        heading: '1. Konfigurasi Payment Gateway Dual-Mode',
        summary: 'Kendalikan per metode pembayaran apakah diproses secara Lokal atau via Payment Gateway (Midtrans / Xendit / Simulator).',
        steps: [
          'Buka Pengaturan → Payment Gateway (Dual-Mode) (/backoffice/settings/payment-gateway) atau tab Payment Gateway di Kebijakan Kasir.',
          'Pilih cakupan Default Tenant atau khusus Outlet tertentu, lalu centang Aktifkan Integrasi Payment Gateway.',
          'Pilih provider (Sandbox Simulator, Midtrans, atau Xendit), masukkan kredensial API (terenkripsi AES-256-GCM di DB), lalu klik Tes Koneksi Provider.',
          'Salin Webhook Callback URL (/api/v1/webhooks/payment/midtrans atau /xendit) ke dashboard vendor agar status PAID otomatis masuk ke kasir.',
          'Atur saklar LOKAL vs GATEWAY per metode (QRIS, Kartu Kredit, Kartu Debit, E-Wallet) lalu klik Simpan Konfigurasi.',
        ],
        tip: 'Pantau seluruh tagihan gateway dan nomor faktur POS yang tertaut melalui tab Log Transaksi Gateway.',
      },
      {
        id: 'kebijakan-keamanan-sistem',
        heading: '2. Device Allowlist & Pengaturan Idle Timeout Dinamis',
        summary: 'Transisi aman menuju penguncian terminal penuh dan pengaturan durasi sesi.',
        steps: [
          'Pada Device Allowlist (/backoffice/settings/device-allowlist), mulai dari mode AUDIT_ONLY, klik Auto-Import dari Sesi Aktif agar PC kasir eksisting terdaftar otomatis, lalu aktifkan mode STRICT.',
          'Pada Kebijakan Kasir (/backoffice/settings/kasir), atur batas diskon manual kasir, kewajiban buka shift, serta durasi Idle Timeout (menit) yang berlaku di seluruh portal.',
        ],
      },
      {
        id: 'integrasi-hris-dan-rbac',
        heading: '3. Integrasi HRIS, Multi-Tenant & Matriks RBAC',
        summary: 'Isolasi data per tenant, sinkronisasi karyawan HRIS otomatis, dan pengaturan hak akses granular.',
        bullets: [
          'Open Integration Hub & HRIS (/backoffice/settings/integrations): Kelola X-API-Key per tenant, jadwal HRIS Auto-Sync karyawan aktif/resign, dan log integrasi.',
          'Manajemen Pengguna (/backoffice/users): Kelola akun staf/outsource (valid_until), PIN 6-digit, serta Scope organisasi (NullMeansAll).',
          'Hak Akses & Role Matrix (/backoffice/role-access): Tentukan Portal Access Mode (CASHIER_ONLY / BACKOFFICE_ONLY / BOTH), 9 izin transaksi, dan izin CRUD per menu.',
          'Audit Trail (/backoffice/settings/audit) & Developer Tools (role_id = 99): Pantau seluruh perubahan data penting, System Error Log, SQL Console, dan Backup DB.',
        ],
      },
    ],
  },
  {
    slug: 'hardware-cfd-troubleshooting',
    order: '06',
    title: 'Hardware, Print Bridge, CFD & Troubleshooting',
    shortTitle: 'Hardware & Troubleshooting',
    roleBadge: 'Staf Toko & Tim IT',
    readTime: '5 menit',
    icon: 'printer',
    accent: 'from-rose-500 to-pink-600',
    routeHint: '/backoffice/settings/hardware',
    description:
      'Instalasi Local Print Bridge Windows/macOS, kalibrasi printer thermal 58/80mm & label Xprinter, pairing Customer Display (CFD), shortcut keyboard, dan solusi error.',
    keywords: [
      'print bridge', 'printer', 'thermal', '58mm', '80mm', 'xprinter', 'cash drawer',
      'laci', 'cfd', 'customer display', 'websocket', 'shortcut', 'f1', 'alt+p',
      'ctrl+k', 'troubleshooting', 'error', 'cache', 'sw', 'windows', 'macos',
    ],
    sections: [
      {
        id: 'print-bridge-setup',
        heading: '1. Instalasi Local Print Bridge (Windows & macOS)',
        summary: 'Menghubungkan browser Web POS ke printer thermal, printer label Xprinter, dan laci kasir lokal pada port 127.0.0.1:9100.',
        steps: [
          'Buka Pengaturan → Printer & Perangkat Lokal (/backoffice/settings/hardware) lalu unduh paket Local Print Bridge sesuai OS (Windows .zip atau macOS .zip).',
          'Ekstrak dan jalankan layanan Print Bridge; pastikan badge Print Bridge di footer layar Kasir menyala hijau (Online).',
          'Pilih nama printer struk (58mm/78mm/80mm), printer label barcode (TSPL/ZPL), dan aktifkan Auto-Print serta Auto-Open Cash Drawer.',
          'Klik tombol Test Print 58mm atau Test Print 80mm untuk memverifikasi cetakan logo toko, lebar kolom, dan auto-cut.',
        ],
      },
      {
        id: 'customer-display-cfd',
        heading: '2. Pairing & Studio Layar Pelanggan (CFD)',
        summary: 'Menampilkan keranjang belanja, QRIS real-time, iklan promo, dan survei kepuasan di monitor kedua.',
        steps: [
          'Dari layar Kasir tekan F11, atau buka URL /display/<KODE_TERMINAL> (mis. /display/WEB-POS-01) pada monitor kedua / tablet pelanggan.',
          'Kelola konten iklan (gambar/video YouTube), running text ticker, pesan broadcast, dan interval standby melalui Layar Pelanggan (CFD) di /backoffice/settings/cfd.',
          'QR E-Receipt dan tautan penilaian pelanggan (/rate/<kode_penjualan>) otomatis aktif setelah transaksi selesai.',
        ],
      },
      {
        id: 'solusi-gangguan-umum',
        heading: '3. Tips Pemeliharaan & Pembaruan Versi PWA',
        summary: 'Langkah cepat ketika aplikasi baru diperbarui atau perangkat mengalami kendala ringan.',
        bullets: [
          'Jika baru ada pembaruan aplikasi dan tampilan terasa belum berubah, tekan Ctrl + Shift + R untuk hard reload Service Worker.',
          'Pastikan jam komputer kasir selaras dengan waktu WIB (Indonesia) agar validasi waktu sesi, promo Flash Sale, dan kode aktivasi 15 menit akurat.',
          'Gunakan daftar Troubleshooting Error di bagian bawah halaman Pusat Bantuan untuk mencari solusi berdasarkan kode error.',
        ],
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
      'Minta Supervisor mengaktifkan perangkat dengan PIN 6-Digit Supervisor atau Kode Aktivasi 6-Karakter di modal login. Jika berstatus REVOKED, aktifkan ulang dari Backoffice → Device Allowlist.',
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
    code: 'SESSION_IDLE_OR_REVOKED',
    symptom: 'Aplikasi otomatis kembali ke halaman /login dengan notifikasi sesi berakhir.',
    cause: 'Batas Idle Timeout tercapai, tab browser sempat ditutup, atau sesi di-Force Logout oleh Admin.',
    solution:
      'Login ulang seperti biasa menggunakan PIN 6-digit atau username/password. Jika kasir sedang di PC yang sama, tidak akan terjadi bentrok sesi.',
    relatedSlug: 'kasir-pos',
  },
  {
    code: 'SHIFT_REQUIRED',
    symptom: 'Kasir diminta membuka shift sebelum bisa melakukan checkout.',
    cause: 'Outlet mengaktifkan kebijakan wajib Buka Kasir (use_sesi_kasir / require_shift_open).',
    solution:
      'Tekan F10 untuk membuka shift baru dan masukkan modal awal uang tunai di laci.',
    relatedSlug: 'kasir-pos',
  },
];

export const ONBOARDING_CHECKLIST: OnboardingChecklistItem[] = [
  { id: 'c1', role: 'Kasir', text: 'Bisa login dengan PIN 6-Digit dan paham cara membuka & menutup Shift (F10 + Z-Report).', guideSlug: 'kasir-pos' },
  { id: 'c2', role: 'Kasir', text: 'Mampu scan barcode termasuk perkalian qty*barcode (F2) dan mencari produk/paket (F3).', guideSlug: 'kasir-pos' },
  { id: 'c3', role: 'Kasir', text: 'Mampu memilih Member (F6), Mode Event/Sesi, serta melakukan Hold (F8) & Recall (F9).', guideSlug: 'kasir-pos' },
  { id: 'c4', role: 'Kasir', text: 'Paham alur Bayar Tunai, QRIS/EDC Lokal, Payment Gateway (cek status PAID), Deduksi Karyawan & Split Payment.', guideSlug: 'kasir-pos' },
  { id: 'c5', role: 'Supervisor', text: 'Mampu mengaktivasi perangkat baru via PIN Supervisor & membuat Kode Aktivasi 6-Karakter di Backoffice.', guideSlug: 'supervisor-keamanan' },
  { id: 'c6', role: 'Supervisor', text: 'Mampu melakukan Takeover sesi kasir (409), otorisasi Safe Drop, Void, dan Cabut Izin (Revoke) perangkat hilang.', guideSlug: 'supervisor-keamanan' },
  { id: 'c7', role: 'Admin / IT', text: 'Sudah menginstal Local Print Bridge (:9100), lulus Test Print 58/80mm, dan pairing Customer Display (F11).', guideSlug: 'hardware-cfd-troubleshooting' },
  { id: 'c8', role: 'Admin / IT', text: 'Sudah mengonfigurasi Device Allowlist (Auto-Import → STRICT) dan Payment Gateway Dual-Mode sesuai SOP outlet.', guideSlug: 'admin-gateway-rbac' },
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
    question: 'Apa yang harus dilakukan kasir jika komputer lama mati lampu dan saat login di komputer cadangan muncul error 409 CASHIER_ALREADY_ONLINE?',
    options: [
      'Memakai akun kasir milik teman lain',
      'Menghapus seluruh data browser',
      'Meminta Supervisor memasukkan PIN 6-Digit di modal konflik untuk Ambil Alih Sesi (Takeover)',
      'Menunggu sampai besok pagi',
    ],
    correctIndex: 2,
    explanation: 'Kunci sesi tunggal melindungi akun kasir. Jika PC lama tidak bisa di-logout, Supervisor cukup mengotorisasi Takeover dengan PIN 6-Digit.',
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
    question: 'Sebuah tablet pameran luar kota hilang saat event berakhir. Apa tindakan paling cepat untuk mencegah penyalahgunaan?',
    options: [
      'Cukup mengganti wallpaper tablet lain',
      'Buka Device Allowlist di Backoffice dan klik Cabut Izin (Revoke) pada perangkat tersebut',
      'Menghapus seluruh data produk',
      'Mematikan fitur QRIS',
    ],
    correctIndex: 1,
    explanation: 'Tombol Cabut Izin (Revoke) langsung memutus sesi aktif perangkat tersebut di t_user_sessions dan memblokir login kasir secara permanen.',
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
    question: 'Urutan aktivasi Device Allowlist yang paling aman agar kasir toko tidak terkunci massal saat pertama kali diterapkan adalah...',
    options: [
      'Langsung ubah ke STRICT tanpa mendaftarkan perangkat apa pun',
      'Biarkan AUDIT_ONLY → klik Auto-Import dari Sesi Aktif → verifikasi daftar → aktifkan STRICT',
      'Nonaktifkan seluruh akun kasir lalu buat ulang',
      'Hapus tabel t_user_sessions',
    ],
    correctIndex: 1,
    explanation: 'Auto-Import mendaftarkan seluruh PC kasir yang sudah beroperasi dari riwayat sesi sebelum mode STRICT diaktifkan.',
  },
];