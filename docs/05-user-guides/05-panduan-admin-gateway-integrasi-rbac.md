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
* **Penyimpanan Media & Hardcopy Dinamis (`/backoffice/settings/media-storage`, `000099`):** Konfigurasi multi-provider (Local, MinIO, RustFS, AWS S3, Cloudflare R2, GCS, Google Drive) dengan enkripsi kredensial AES-256-GCM, Tes Koneksi, dan migrasi massal antar server — lihat panduan lengkap di **[Modul 08: Panduan ERP, Approval, O2C, P2P & Media Storage](08-panduan-erp-approval-o2c-p2p-media.md)**.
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

---

<!-- UPDATE-2026-12-09 -->
## Pengaturan Toko Terpadu (`frmSettingToko`) & Kebijakan Kasir (`frmSettingCashier`)

### 1. Identitas, Logo Struk & Template Struk Global (`/backoffice/settings/toko`)
Seluruh pengaturan identitas dan tata letak struk kini disatukan pada halaman **Pengaturan -> Toko (`frmSettingToko`)** lengkap dengan **1 Live Preview 1:1** (`58mm`/`80mm`):
1. **Identitas & Logo Struk Global (Default Semua Terminal):** Unggah logo default toko (`store.logo_url`), isi Nama Toko, Alamat, Telepon, Sub-Header, dan Footer lalu klik **Simpan Pengaturan**.
2. **Override Opsional per Terminal:** Pilih terminal pada dropdown bila ada meja kasir/booth pameran yang membutuhkan logo, nama header, alamat, atau footer berbeda. **Kosongkan field** jika ingin mewarisi nilai Default Global, atau klik **Reset ke Default Global**.
3. **Kustomisasi Template Struk Global (Standar Audit):**
   * **7 Elemen Wajib Audit** (Nama Toko, No. Faktur & Waktu, Daftar Item, Diskon/Pembulatan `!= 0`, GRAND TOTAL, Metode Bayar, Watermark COPY & TTD Deduksi) **terkunci ON** dan tidak bisa dimatikan demi keseragaman audit.
   * Gunakan 3 preset cepat (**Standar Audit**, **Hemat Kertas**, **Audit Lengkap**) atau atur toggle opsional satu per satu (termasuk toggle *Nama Bank pada Metode Pembayaran* yang disarankan tetap ON).
   * Setiap penyimpanan otomatis tercatat di **Pengaturan -> Audit Log (`t_audit_log`)**.

### 2. Pengaturan Kebijakan Kasir (`/backoffice/settings/kasir`)
Admin dapat mengaktifkan/menonaktifkan 6 kebijakan kasir yang ditegakkan secara serentak di Web POS dan Backend Go:
* `Izinkan Transaksi Saat Stok Kosong / Minus`
* `Wajibkan Buka Shift Kasir Sebelum Transaksi`
* `Cetak Struk Otomatis Setelah Pembayaran`
* `Buka Laci Kasir Otomatis (Transaksi Tunai)`
* `Izinkan Diskon Manual di Layar Kasir`
* `Batas Maksimum Diskon Manual Kasir (%)`

*(Acuan lengkap tersedia di `docs/04-security/kebijakan-operasional-kasir-dan-audit-struk.md`.)*
