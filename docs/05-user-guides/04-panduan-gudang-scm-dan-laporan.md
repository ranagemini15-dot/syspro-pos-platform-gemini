# 04. Panduan Gudang, SCM Hub, Settlement & Laporan Keuangan

Panduan lengkap untuk **Staf Gudang (`role_id = 4`)**, **Manajer Toko (`5`)**, dan **Akuntan / Finance (`role_id = 6`)** dalam mengelola arus persediaan, konsinyasi/settlement supplier, dan laporan keuangan.

## 1. Manajemen Gudang & Rak (`/backoffice/warehouses`)
Struktur gudang pusat, gudang cabang, lokasi pameran, dan rak penyimpanan dikelola oleh Admin di `/backoffice/warehouses`, lalu digunakan oleh Staf Gudang sebagai lokasi stok di seluruh transaksi persediaan.

## 2. Supply Chain Hub (`/backoffice/scm`) — 6 Alur Kerja Terpadu
1. **Permintaan Stok (Inventory Request):** Pengajuan kebutuhan barang dari outlet ke gudang pusat.
2. **Purchase Order (PO):** Penerbitan PO resmi ke pemasok (otomatis terhubung ke **Portal Supplier B2B** untuk konfirmasi PO).
3. **Penerimaan Barang (GRN):** Pencatatan barang datang berdasarkan PO atau **scan QR ASN** dari supplier beserta pencatatan selisih qty (*discrepancy*) dan penambahan stok otomatis.
4. **Transfer Antar Gudang:** Mutasi pengiriman dan penerimaan stok antar-gudang/outlet.
5. **Stok & Penjualan Supplier (`SCMSupplierStockSalesTab`):** Pemantauan omzet bersih, HPP, dan sisa stok real-time per pemasok.
6. **Closing & Pembayaran Supplier / Settlement (`SCMSupplierSettlementTab`):**
   * Pilih supplier, periode tanggal, dan **basis perhitungan tagihan** (HPP/pokok vs nilai jual bersih).
   * Saat klik **Closing**, setiap baris penjualan di **`t_penjualan_detail.supplier_settlement_id`** dikunci permanen agar tidak pernah terbayar ganda.
   * Pantau siklus status: **`CLOSED`** (menunggu konfirmasi supplier) → **`SUPPLIER_CONFIRMED`** (disetujui mitra di Portal B2B) → **`PAID`** (lunas dibayar) atau **`VOIDED`** (dibatalkan).
   * Cetak dokumen resmi **Bukti Closing Settlement** melalui Print Studio (menggunakan template dari Desainer Dokumen).

## 3. Transaksi Persediaan Harian
* **Pembelian Stok Masuk (`/backoffice/transaksi/pembelian`):** Input faktur pembelian langsung.
* **Retur Penjualan (`/backoffice/transaksi/retur`):** Pengembalian barang pelanggan dan penyesuaian stok.
* **Stok Opname (`/backoffice/transaksi/stok-opname`):** Hitung fisik berkala dan penyesuaian selisih kartu stok.

## 4. Laporan & Analitik Keuangan (`/backoffice/reports`)
* **Penjualan & Profit (`sales`):** KPI omzet, HPP, margin laba kotor, rincian metode bayar, tren harian, dan **Drilldown 2-Level** (Rekap → Daftar Faktur → Rincian Item + ekspor Excel/PDF).
* **Rekap Deduksi HRD (`deduksi`):** Daftar potongan gaji karyawan per periode payroll untuk Finance/HRD.
* **Komisi PIC Event (`commissions`) & Deteksi Fraud (`fraud`):** Akuntan berhak meninjau dan menandai *settlement* komisi PIC.
* **Laporan Penjualan Supplier (`/backoffice/reports/supplier-sales`):** Rekap penjualan, diskon, omzet bersih, dan total HPP per pemasok.
* **Posisi & Riwayat Mutasi Stok (`/backoffice/reports/stok` & `/history-stok`):** Audit setiap mutasi keluar/masuk barang.