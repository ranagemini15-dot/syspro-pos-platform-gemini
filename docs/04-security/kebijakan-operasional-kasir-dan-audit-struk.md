# Kebijakan Operasional Kasir, Otorisasi PIN Atasan & Standar Audit Struk

Dokumen ini menjadi acuan kebijakan resmi operasional toko, otorisasi supervisor, dan kepatuhan audit dokumen pada platform **SYSPro Point of Sales**. Seluruh parameter dikelola terpusat di `public.t_app_config` dan setiap perubahannya tercatat otomatis pada `public.t_audit_log`.

---

## 1. Kebijakan Operasional Kasir (`frmSettingCashier`)

Pengaturan diakses oleh **Administrator (`role_id = 1`)** atau **Developer (`role_id = 99`)** melalui menu **Backoffice -> Pengaturan -> Kebijakan Kasir**.

| No | Parameter Kebijakan | Nilai Disarankan (Produksi) | Dampak Operasional & Kontrol Sistem |
| :---: | :--- | :---: | :--- |
| 1 | **Izinkan Transaksi Saat Stok Kosong / Minus** (`pos.allow_negative_stock`) | **Nonaktif (`false`)** | Saat stok di `t_stok_lokasi` kurang atau 0, layar kasir menampilkan peringatan stok. Paksa lanjut transaksi **wajib otorisasi PIN Atasan** (Frontend + validasi server `403 NEGATIVE_STOCK_FORBIDDEN`). |
| 2 | **Wajibkan Buka Shift Kasir Sebelum Transaksi** (`pos.require_shift_open`) | **Aktif (`true`)** | Kasir dilarang menyelesaikan transaksi sebelum memiliki shift `OPEN` di `t_sesi_kasir` (berlaku juga bila `t_org_outlet.use_sesi_kasir = true`). Server menolak checkout dengan `403 SHIFT_REQUIRED`. |
| 3 | **Cetak Struk Otomatis Setelah Pembayaran** (`pos.auto_print_receipt`) | **Aktif (`true`)** | Otomatis mencetak struk pasca-pembayaran bila setting terminal `is_auto_print` juga aktif. Jika dimatikan, kasir tetap dapat mencetak manual via tombol **Print Bridge** / **Bluetooth**. |
| 4 | **Buka Laci Kasir Otomatis (Transaksi Tunai)** (`pos.auto_kick_drawer`) | **Aktif (`true`)** | Membuka Cash Drawer otomatis khusus transaksi yang memiliki komponen **Tunai (`cash`)**. Tetap berjalan mandiri (`kickCashDrawer`) meski cetak struk otomatis dimatikan. Tidak pernah terbuka untuk transaksi murni QRIS, EDC, Transfer, atau Deduksi. |
| 5 | **Izinkan Diskon Manual di Layar Kasir** (`pos.allow_manual_discount`) | **Nonaktif (`false`)** | Jika **Nonaktif**, tombol Diskon Item, Diskon Nota Global, dan Ubah Harga tetap dapat diklik untuk kebutuhan insidental, namun **wajib otorisasi PIN Atasan** setiap transaksi. |
| 6 | **Batas Maksimum Diskon Manual Kasir (%)** (`pos.max_cashier_discount_pct`) | **0% – 15%** *(sesuai SOP toko)* | Berlaku saat `allow_manual_discount = true`. Diskon di atas batas maksimum otomatis meminta **PIN Atasan** (`403 SUPERVISOR_PIN_REQUIRED`). |

---

## 2. Kebijakan Otorisasi PIN Atasan & Anti-Fraud

1. **Hierarki Role Otorisasi PIN:**
   * **Diizinkan:** Supervisor Toko (`role_id = 3`), Manajer / Kepala Toko (`role_id = 5`), SPV Acara/Event (`role_id = 7`), Administrator (`role_id = 1`), dan Developer (`role_id = 99`).
   * **Ditolak Mutlak:** Akun Kasir (`role_id = 2`) tidak pernah dapat mengotorisasi tindakan terbatas meskipun memiliki PIN 6-digit.
2. **Tindakan yang Wajib Otorisasi PIN Atasan:**
   * Edit diskon manual item, Diskon Nota Global, dan Ubah Harga satuan saat `allow_manual_discount = false` atau melampaui `max_cashier_discount_pct`.
   * Paksa jual barang dengan stok 0/minus saat `allow_negative_stock = false`.
   * Penandaan barang **Hadiah / Free Gift (Complimentary)** — wajib Reason Code + Cost Bearer (`INTERNAL`/`SUPPLIER`) + PIN Atasan.
   * Pembatalan transaksi (**Void**), cetak ulang struk salinan ke-2 dst (`COPY #2+`), Safe Drop, dan Takeover sesi kasir ganda (`409`).
3. **Larangan Diskon 100% & Harga Rp 0 Manual:**
   * Sistem memblokir input diskon manual `100%` di `ItemDiscountModal` dan override harga `Rp 0` di `PriceOverrideModal` agar HPP barang hadiah tidak merusak laporan Gross Margin dan sengketa konsinyasi supplier.
   * Semua pemberian barang gratis di meja kasir wajib menggunakan fitur **Tandai Sebagai Hadiah (Complimentary)**; untuk sponsor/sample/CSR non-kasir wajib melalui **Goods Issue (`ISS-YYMM-XXXXX`)**.
4. **Reset Otorisasi Per Transaksi:**
   * Otorisasi PIN Atasan pada backend berlaku sementara (maksimal 15 menit) dan **otomatis hangus setelah transaksi checkout sukses**, mencegah penyalahgunaan izin pada transaksi pelanggan berikutnya.

---

## 3. Standar Audit Dokumen Struk & Identitas Toko (`frmSettingToko`)

Untuk menjamin keseragaman dokumen fisik dan digital lintas terminal (Print Bridge 58/78/80mm, Bluetooth Mobile, Preview, dan PDF Struk):

### A. Elemen Wajib Audit (Terkunci ON — Tidak Dapat Dimatikan)
1. **Nama Toko / Entitas** — identitas hukum penerbit nota.
2. **Nomor Faktur (`kode_penjualan`) & Tanggal/Waktu** — jejak kronologis & referensi retur/audit.
3. **Daftar Item (Nama, Qty, Harga, Subtotal)** — dasar rekonsiliasi omzet dan kartu stok.
4. **Nilai Diskon & Pembulatan Tunai** *(tampil otomatis bila nilai `!= 0`)* — menjaga persamaan akuntansi `Subtotal - Diskon + Pembulatan = Grand Total`.
5. **GRAND TOTAL** — nominal tagihan final.
6. **Metode Pembayaran & Nominal** — `Cash`, `CC (Nama Bank)`, `Debit (Nama Bank)`, `QRIS`, `Deduksi`, `Transfer (Nama Bank)`.
7. **Watermark `*** COPY #N ***` & Blok Tanda Tangan Deduksi** — kontrol cetak salinan dan bukti potong gaji HRD.

### B. Elemen Opsional (Dapat Diatur Terpusat oleh Admin/Owner)
* Logo Toko, Alamat/Telepon/Sub-Header, Nama Kasir, Tampilan Pelanggan (`Sembunyikan` / `Nama Saja` / `Kode + Nama`), Kode Produk/SKU, Persentase Diskon Item, Baris Total Qty Item, Rincian Diskon per Layer Promo, Nama Bank pada Metode Pembayaran *(disarankan tetap **ON** untuk rekonsiliasi settlement EDC harian)*, Pesan Penutup, QR E-Receipt di kertas, serta Gaya Garis Pemisah.

### C. Tata Kelola Identitas Global vs Override Opsional per Terminal
* **Default Global (`t_app_config`):** Logo default (`store.logo_url`), nama toko, alamat, telepon, sub-header, dan footer diatur sekali di **Pengaturan -> Toko (`frmSettingToko`)** dan otomatis diwarisi seluruh kasir.
* **Override Opsional per Terminal (`t_terminal_setting`):** Diperuntukkan khusus terminal dengan kebutuhan identitas berbeda (misalnya booth pameran sementara). Jika field override dikosongkan, sistem otomatis mewarisi nilai Global.