# Arsitektur Konfigurasi Dinamis & Code Master (`t_lookup` + `t_app_config`) — SYSPro POS

Dokumen ini menetapkan standar pengembangan **SYSPro Point of Sales** (`backend-go/`, `web-pos/`, `mobile-pos/`, dan PostgreSQL) agar seluruh nilai referensi, parameter kebijakan, kode klasifikasi, pemetaan akun, dan aturan bisnis yang berpotensi berubah dikelola secara **dinamis melalui database**, bukan di-*hardcode* di dalam kode program.

## 1. Pembagian Tanggung Jawab Resmi (Single Source of Truth)

| Lapisan Dinamis | Tabel Resmi | Peran & Jenis Data |
| :--- | :--- | :--- |
| **Master Kode & Dropdown** | `public.t_lookup` *(diperluas aditif)* | Daftar pilihan berulang per `category` (`COMP_REASON`, `GI_REASON`, `COST_BEARER`, `SHIFT_CASH_REASON`, `VOID_REASON`, `OPNAME_REASON`, `PIC_TYPE`, `TAX_CODE`, `RECON_TYPE`, `ADJ_REASON`, ditambah 9 kategori eksisting seperti `payment_method`, `sales_type`, `EVENT_SESI`, `EVENT_TYPE`). |
| **Parameter Kebijakan Skalar** | `public.t_app_config` | Nilai kebijakan tunggal (`pos.*`, `global.*`, `store.*`, `event.dp_cutoff_days`, `scm.packing_list_lead_days`, `acc.allow_backdate_days`, `receipt.template_json`). |
| **Pemetaan Akun Jurnal GL** | `public.t_acc_mapping` | Matriks pemetaan kejadian transaksi (`mapping_key`, `ref_code`, `outlet_id` *NullMeansAll*) ke akun COA `public.t_acc_coa` per `entity_id`. |

## 2. Struktur Kolom Aditif `public.t_lookup`

* Kolom eksisting dipertahankan 100% demi keamanan Foreign Key `t_payment.fk_payment_method -> t_lookup(lookup_code)`.
* Kolom tambahan aditif: `tenant_id`, `entity_id`, `extra_value` (kode kanonis transaksi saat `lookup_code` berawalan), `meta_json JSONB` (atribut dinamis seperti `mapping_key`, `require_pin`, `rate`, `badge_color`), `sort_order`, dan `is_system` (melindungi kode inti sistem dari penghapusan).

## 3. Batas Dinamis vs Invarian Arsitektur

* **Wajib Dinamis (via DB):** Alasan hadiah/complimentary, jenis *Goods Issue*, alasan *void*/opname, tarif & kode pajak, batas hari *cutoff* DP Event & *packing list*, toleransi selisih kas, tipe PIC, pemetaan akun COA, dan matriks menu (`t_menu` + `t_role_menu_access`).
* **Tetap Invarian (di Kode/Skema):** Keseimbangan *double-entry* (`Debit = Kredit`), *immutability* jurnal *posted* (koreksi via *reversal*), isolasi `tenant_id`, semantik *NullMeansAll*, otorisasi numerik `role_id` (blokir mutlak Kasir `role_id = 2` dari Backoffice/Akuntansi), dan snapshot nilai historis saat transaksi.