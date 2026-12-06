# 04. Panduan Gudang, SCM Hub & Laporan Analitik

Panduan untuk tim Gudang, Purchasing, dan Finance dalam mengendalikan arus barang serta membaca laporan kinerja.

## 1. Manajemen Gudang & Rak (`/backoffice/warehouses`)
* Daftarkan gudang pusat, gudang cabang, maupun stok lokasi pameran.
* Atur status **Gudang Aktif**, kebijakan stok negatif (`allow_negative_stock`), serta struktur lokasi rak penyimpanan.

## 2. Supply Chain Hub (`/backoffice/scm`)
Modul rantai pasok terpadu dalam 5 tab kerja:
1. **Permintaan Stok (Inventory Request):** Pengajuan permintaan barang dari outlet/cabang ke gudang pusat.
2. **Purchase Order (PO):** Pembuatan pesanan pembelian resmi ke supplier.
3. **Penerimaan Barang (GRN):** Pencatatan barang datang dari PO beserta pembaruan stok otomatis.
4. **Transfer Antar Gudang:** Mutasi pengiriman dan penerimaan stok antar-gudang/outlet.
5. **Stok & Penjualan Supplier:** Pemantauan pergerakan barang per pemasok untuk kebutuhan konsinyasi dan restock.

## 3. Operasional Persediaan Harian
* **Pembelian Stok Masuk (`/backoffice/transaksi/pembelian`):** Input faktur pembelian langsung ke stok cabang.
* **Retur Penjualan (`/backoffice/transaksi/retur`):** Proses pengembalian barang pelanggan dan penyesuaian stok.
* **Stok Opname (`/backoffice/transaksi/stok-opname`):** Hitung fisik berkala dan penyesuaian selisih stok tercatat di kartu stok.

## 4. Laporan & Analitik Bisnis
* **Dashboard Analitik (`/backoffice`):** KPI omzet harian/bulanan, tren penjualan, produk terlaris, dan peringatan cepat.
* **Laporan Penjualan & Profit (`/backoffice/reports`):**
  * Tab **Penjualan & Profit** lengkap dengan *drilldown* 2-level (Rekap → Daftar Faktur → Rincian Item) dan ekspor Excel/PDF.
  * Tab **Rekap Deduksi HRD** untuk pemotongan gaji bulanan karyawan per periode payroll.
  * Tab **Komisi PIC Event** dan **Deteksi Fraud**.
* **Laporan Penjualan Supplier (`/backoffice/reports/supplier-sales`):** Rekap penjualan per supplier lengkap dengan detail item terjual.
* **Posisi & Riwayat Mutasi Stok (`/backoffice/reports/stok` & `/backoffice/reports/history-stok`):** Audit setiap perubahan stok (penjualan, void, retur, pembelian, transfer, opname).