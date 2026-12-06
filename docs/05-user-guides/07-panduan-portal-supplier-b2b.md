# 07. Panduan Portal Supplier B2B (VMI, PO, ASN QR, GRN & Settlement)

Panduan resmi untuk **Mitra Pemasok / Distributor (`role_id = 10` · `SUPPLIER_ONLY`)** dalam memantau stok konsinyasi/VMI, mengonfirmasi Purchase Order, menerbitkan Surat Jalan ASN ber-QR, serta menyetujui Closing Pembayaran.

## 1. Login Portal Supplier & 4 Sub-Role Mitra
1. Buka halaman login khusus mitra di **`/supplier/login`** lalu masukkan Username & Password akun B2B yang dibuat oleh Admin toko.
2. Akun Portal Supplier terisolasi penuh (`role_id = 10`): mitra hanya melihat data produk, stok, penjualan, PO, dan settlement milik perusahaannya sendiri.
3. Terdapat **4 sub-role B2B** yang dapat diatur Admin per akun staf pemasok:
   * **`OWNER` (Owner / Admin B2B):** Akses penuh seluruh tab portal supplier.
   * **`SALES_OPS` (Sales & VMI Ops):** Pantau stok, tren penjualan, dan kebutuhan restock.
   * **`FINANCE` (Finance & Billing):** Rekap penjualan, HPP/net retail, dan persetujuan closing/penagihan.
   * **`WAREHOUSE` (Gudang / Logistik):** Pantau stok gudang, konfirmasi PO, dan buat pengiriman ASN/GRN.

## 2. Tab 1 — Ringkasan & VMI (`overview`)
* Menampilkan KPI real-time: total SKU aktif, unit stok tersedia di toko/gudang, omzet & qty terjual pada periode terpilih, jumlah PO terbuka, serta GRN yang sudah diposting.
* Membantu tim pemasok menjalankan *Vendor Managed Inventory (VMI)* agar produk terlaris tidak kehabisan stok.

## 3. Tab 2 & 3 — Posisi Stok Real-Time (`stock`) & Laporan Penjualan (`sales`)
* **Posisi Stok:** Cek sisa stok fisik setiap SKU per gudang/outlet secara langsung dan cetak laporan posisi stok standar ERP.
* **Laporan Penjualan:** Filter rentang tanggal untuk memantau pergerakan jual setiap SKU (qty terjual, omzet, dan pokok/HPP) lengkap dengan fitur cetak.

## 4. Tab 4 — PO, ASN Pengiriman & GRN (`orders`)
1. **Konfirmasi Purchase Order (PO):** Review daftar PO masuk dari toko, lalu pilih **Konfirmasi Penuh**, **Konfirmasi Parsial** (sesuai kesiapan stok), atau **Tolak PO** beserta catatan.
2. **Buat ASN (*Advance Shipping Notice*) + Cetak QR:** Sebelum mengirim barang ke gudang toko, klik **Buat ASN** dari PO yang dikonfirmasi, masukkan jumlah kirim per item, lalu cetak **Surat Jalan ASN ber-QR**. Tim gudang toko cukup memindai QR tersebut untuk mempercepat proses GRN.
3. **Pantau GRN (*Goods Receipt Note*):** Setelah barang diterima gudang toko, periksa perbandingan `Qty Dikirim` vs `Qty Diterima` dan selisih (*discrepancy*) beserta cetakan dokumen GRN resmi.

## 5. Tab 5 — Closing & Pembayaran Settlement (`settlements`)
1. Setiap akhir periode konsinyasi/tagihan, toko menerbitkan dokumen **Closing Settlement** berstatus **`CLOSED` (Menunggu Konfirmasi Anda)**.
2. Klik detail dokumen untuk memeriksa daftar SKU terjual, jumlah unit, basis perhitungan (HPP atau Net Retail), dan total hak tagihan.
3. Jika sudah sesuai, klik **Setujui Settlement** sehingga status berubah menjadi **`SUPPLIER_CONFIRMED` (Disetujui — Menunggu Transfer)**.
4. Setelah pembayaran ditransfer oleh Finance toko, status otomatis berubah menjadi **`LUNAS (PAID)`** dan bukti settlement resmi dapat dicetak langsung dari portal.