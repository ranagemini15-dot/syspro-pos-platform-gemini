# 05. Panduan Admin, Payment Gateway, Desainer Dokumen & RBAC

Panduan khusus **Administrator (`role_id = 1`)** dan **Developer / Super Admin (`role_id = 99`)** untuk tata kelola multi-tenant, pembayaran digital, desain dokumen cetak, keamanan, dan isolasi RBAC.

## 1. Struktur Organisasi Multi-Tenant & Profil Enterprise (`000063`)
Kelola hierarki 4-level: **Tenant** (`/backoffice/company/tenant`) → **Entitas** (`/company/entity`) → **Cabang** (`/company/branch`) → **Outlet & Pameran** (`/outlets`) + **Gudang & Rak** (`/warehouses`). Lengkapi alamat lengkap, NPWP, kontak, dan logo profil enterprise karena otomatis dipakai pada kop dokumen cetak (PO, GRN, Settlement, Faktur).

## 2. Desainer Dokumen Cetak (`/backoffice/document-designer`, `000064`)
Menu khusus Admin/Developer untuk mengatur tata letak dokumen cetak standar ERP tanpa mengubah kode:
* Kustomisasi kop perusahaan, logo, warna aksen, kolom tabel, catatan kaki, dan blok tanda tangan (*Prepared / Approved / Received*).
* Berlaku langsung pada pencetakan **Purchase Order (PO)**, **Goods Receipt Note (GRN)**, **Surat Jalan ASN**, **Bukti Settlement Supplier**, dan dokumen transaksi Backoffice lainnya.

## 3. Payment Gateway Dual-Mode (`/backoffice/settings/payment-gateway`)
* Konfigurasi per **Default Tenant** atau override per **Outlet**.
* Provider didukung: **Sandbox Simulator**, **Midtrans (Core API QRIS + Snap)**, dan **Xendit (QR Codes + Invoices)** dengan penyimpanan kredensial terenkripsi **AES-256-GCM**.
* Saklar **LOKAL vs GATEWAY** independen per kanal (QRIS, Kartu Kredit, Kartu Debit, E-Wallet). Pantau seluruh pembayaran di tab **Log Transaksi Gateway**.

## 4. Keamanan Terminal, Idle Timeout & Integrasi HRIS
* **Device Allowlist (`/backoffice/settings/device-allowlist`):** Mulai dari `AUDIT_ONLY` → klik **Auto-Import dari Sesi Aktif** → aktifkan **`STRICT`**.
* **Kebijakan Kasir & Idle Timeout (`/backoffice/settings/kasir`):** Batas diskon manual kasir, wajib buka shift, dan durasi auto-logout saat idle (menit).
* **Open Integration Hub & HRIS (`/backoffice/settings/integrations`):** Kelola `X-API-Key` per tenant dan sinkronisasi otomatis karyawan HRIS.
* **Komunikasi (`/backoffice/settings/communication`):** Atur konfigurasi Email/WhatsApp/Telegram termasuk nomor kontak Supervisor & Helpdesk IT untuk dukungan cepat.

## 5. Matriks 9 Role Optimal (Pasca Migrasi `000053`)
| Role ID | Nama Role | Portal Mode | Cakupan Utama |
| :--- | :--- | :--- | :--- |
| **`99`** | Developer / Super Admin | `BOTH` → Backoffice | Akses penuh lintas-tenant + 5 *Developer Tools* (`System Log`, `SQL Console`, `Updater`, `Backup`, `Restore`). |
| **`1`** | Administrator | `BOTH` → Backoffice | Akses penuh operasional tenant termasuk 18 menu `ADMIN_ONLY`; tidak melihat *Developer Tools* & `role_id = 99`. |
| **`2`** | Kasir | `BOTH` → POS | Layar `/pos` + terisolasi hanya ke `Printer & Perangkat Lokal` dan `Ganti Password & PIN`. |
| **`3`** | Supervisor | `BOTH` → Backoffice | Kasir + Master operasional, Retur/Opname, Promo/Event/Approval, Shift EOD, Fraud, Komisi PIC, Laporan. |
| **`4`** | Staf Gudang | `BACKOFFICE_ONLY` | Produk/Tag Price/Supplier, **SCM Hub**, Pembelian, Opname, Posisi & Mutasi Stok, Penjualan Supplier (View). |
| **`5`** | Manajer Toko | `BOTH` → Backoffice | Seluruh operasional non-Admin/non-Dev (termasuk SCM, Wisata CMS, dan seluruh Laporan Analitik). |
| **`6`** | Akuntan (Finance) | `BACKOFFICE_ONLY` | Master Bank/Payment, seluruh Laporan Keuangan/Profit/Deduksi/Supplier/EOD/Fraud, & settlement Komisi PIC. |
| **`7`** | SPV Acara / Event | `BACKOFFICE_ONLY` | Member/Membership, seluruh modul Promosi & Event + Wisata Quran CMS/Approval/Slots, CFD Studio, Komisi PIC. |
| **`10`** | B2B Supplier Portal | `SUPPLIER_ONLY` | Terisolasi penuh di `/supplier` (0 menu Backoffice). Akun dikelola lewat tombol akun B2B di Master Supplier. |