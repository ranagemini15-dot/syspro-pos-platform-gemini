# Cetak Biru Database Multi-Tenant ERP, POS & SCM (SYSPro Platform)

Dokumen ini menjadi **standar baku pondasi database PostgreSQL** untuk platform **SYSPro Multi-Tenant ERP, Point of Sales (POS), dan Supply Chain Management (SCM)**. Rancangan ini selaras dengan pola ERP enterprise modern (SAP S/4HANA, Odoo Multi-Company, NetSuite OneWorld) sekaligus menjaga 100% kompatibilitas aditif terhadap tabel operasional warisan.

---

## 1. Arsitektur 6 Domain Database

```mermaid
flowchart TB
    ORG["1. Organization & RBAC Core<br/>t_org_tenant -> t_org_entity -> t_org_branch -> t_org_outlet<br/>t_user, t_user_role, t_user_scope"]
    MDM["2. Master Data & Pricing (Hierarchical Scope)<br/>t_produk, t_kategori, t_suplier, t_paket, t_bank<br/>t_price_list, t_price_list_item, t_customer, t_membership"]
    SCM["3. Supply Chain & Multi-Warehouse (WMS/SCM)<br/>t_inv_warehouse, t_inv_location, t_inv_stock_on_hand<br/>t_scm_purchase_order, t_scm_goods_receipt, t_scm_stock_transfer<br/>t_scm_stock_opname, t_inv_movement, t_inv_transaction"]
    POS["4. Point of Sales & Omnichannel Retail<br/>t_penjualan_master/detail, t_payment, t_sesi_kasir, t_arus_kas<br/>t_discount_rules, t_promotion, t_event, t_retur_master, t_cfd_feedback"]
    FIN["5. Finance, Inter-Company & GL Outbox<br/>t_erp_doc_sequence, t_erp_intercompany_tx, t_erp_journal_outbox<br/>t_fin_profile, t_fin_bank_account, t_org_cost_center, t_pengeluaran"]
    GOV["6. Governance, Integration & Observability<br/>t_audit_log, t_integration_clients, t_integration_logs<br/>t_hris_sync_config, t_system_log, t_log_system"]

    ORG --> MDM
    ORG --> SCM
    ORG --> POS
    ORG --> FIN
    MDM --> SCM
    MDM --> POS
    SCM <--> POS
    POS --> FIN
    SCM --> FIN
    ORG --> GOV
```

---

## 2. Aturan Isolasi Berdasarkan Sifat Transaksi & Data

Setiap tabel diklasifikasikan secara ketat menurut **sifat datanya** agar tidak terjadi kebocoran lintas tenant/PT maupun duplikasi data yang tidak perlu:

| Sifat Data | Kolom Isolasi Wajib | Semantik Bisnis (UI) | Contoh Tabel |
| :--- | :--- | :--- | :--- |
| **A. Referensi Global Sistem** | *Tanpa `tenant_id`* | Standar Sistem | `t_menu`, `t_bank_kode`, `t_lookup`, `t_app_version`, `t_org_type`, `t_discount_type`, `t_promotion_type` |
| **B. Ekosistem Holding Bersama** | `tenant_id` (`NOT NULL`) | Berlaku di seluruh Holding | `t_customer`, `t_customer_membership`, `t_customer_loyalty_points`, `t_membership`, `t_satuan`, `t_pay_methode`, `t_app_config`, `t_cfd_ads`, `t_cfd_ticker`, `t_cfd_template`, `t_hris_sync_config`, `t_integration_clients` |
| **C. Master Katalog & Keuangan Berjenjang** | `tenant_id` (`NOT NULL`) + `entity_id` (opsional) | `NULL` = **Semua PT (Holding)**<br>`Non-NULL` = **Khusus PT tertentu** | `t_produk`, `t_kategori`, `t_suplier`, `t_paket`, `t_bank`, `t_fin_profile`, `t_document_settings` |
| **D. Harga, Promo & Event Berjenjang** | `tenant_id` + `entity_id`, `branch_id`, `outlet_id` (opsional) | **Semua PT / Khusus PT / Khusus Cabang / Khusus Outlet** | `t_price_list`, `t_discount_rules`, `t_promotion`, `t_event` |
| **E. Peran & Akses RBAC** | `tenant_id` (opsional pada `t_user_role`) | `NULL` = Template Role Sistem<br>`Non-NULL` = Role Custom Tenant | `t_user_role`, `t_user`, `t_user_scope` |
| **F. Gudang & Bin WMS** | `tenant_id` + **`entity_id` (Wajib)** + `branch_id`, `outlet_id` (opsional) | Aset neraca selalu milik 1 PT (`CENTRAL_DC`, `BRANCH_WH`, `STORE_STOCK`, `EXHIBITION_STOCK`) | `t_inv_warehouse`, `t_inv_location`, `t_inv_stock_on_hand` |
| **G. Transaksi Operasional POS & SCM** | **4-Level Wajib** (`tenant_id`, `entity_id`, `branch_id`, `outlet_id`) + **`warehouse_id`** | *Immutable Snapshot* (historinya tidak berubah jika outlet pindah cabang) | `t_penjualan_master`, `t_sesi_kasir`, `t_arus_kas`, `t_pembelian`, `t_retur_master`, `t_pengeluaran`, `t_stok_lokasi`, `t_stok_histori`, `t_stok_pameran`, `t_so_master`, `t_pindah_out_master`, `t_pindah_in_master`, `t_transaction_cancel`, `t_sales_event_commission`, `t_qris_log`, `t_cfd_feedback`, `t_scm_*`, `t_inv_movement`, `t_inv_transaction` |
| **H. Tabel Detail / Baris Item** | Ikut Header via FK + `tenant_id` (siap **PostgreSQL RLS**) | Terikat kuat ke dokumen induk | `t_penjualan_detail`, `t_payment`, `t_pembelian_detail`, `t_retur_detail`, `t_scm_*_item` |

---

## 3. Pondasi SCM (Supply Chain Management) & Multi-Warehouse Modern

### A. Alur Siklus Pengadaan & Logistik (*Procure-to-Pay & Stock Lifecycle*)

```mermaid
flowchart LR
    PO["1. Purchase Order<br/>t_scm_purchase_order<br/>(DRAFT -> APPROVED -> PARTIAL -> RECEIVED)"]
    GRN["2. Goods Receipt (GRN)<br/>t_scm_goods_receipt<br/>(Batch / Expiry / Landed Cost)"]
    WH_DC["3. Gudang Pusat / Cabang<br/>t_inv_warehouse + t_inv_location<br/>t_inv_stock_on_hand (Avg Cost)"]
    TRF["4. Stock Transfer / Dispatch<br/>t_scm_stock_transfer<br/>(INTERNAL atau INTER_COMPANY)<br/>DRAFT -> IN_TRANSIT -> RECEIVED"]
    WH_ST["5. Stok Toko / Pameran<br/>STORE_STOCK / EXHIBITION_STOCK<br/>(t_org_outlet.default_warehouse_id)"]
    POS_TX["6. POS Checkout / Retur<br/>t_penjualan_master / t_retur_master"]
    LEDGER["7. Immutable Stock Ledger<br/>t_inv_movement + t_inv_transaction"]
    GL["8. Finance & GL Outbox<br/>t_erp_intercompany_tx<br/>t_erp_journal_outbox"]

    PO --> GRN --> WH_DC --> TRF --> WH_ST --> POS_TX
    GRN --> LEDGER
    TRF --> LEDGER
    POS_TX --> LEDGER
    TRF -. "Jika beda PT" .-> GL
    POS_TX --> GL
    GRN --> GL
```

### B. Tabel ERP & SCM Baru (Ditambahkan di Migrasi `000033`)

1. **Procurement (Pengadaan Pembelian):**
   * `public.t_scm_purchase_order` & `public.t_scm_purchase_order_item` — PO resmi ke supplier (`kode_suplier`) dengan target `warehouse_id`, 4-level org snapshot, status approval (`DRAFT`, `SUBMITTED`, `APPROVED`, `PARTIAL_RECEIVED`, `RECEIVED`, `CLOSED`, `CANCELLED`), subtotal, pajak, dan grand total.
2. **Receiving (Penerimaan Barang / GRN):**
   * `public.t_scm_goods_receipt` & `public.t_scm_goods_receipt_item` — Berita Acara Penerimaan Barang (terhubung ke `po_id` opsional, `warehouse_id`, `location_id`), mendukung **`batch_no`**, **`expiry_date`** (krusial untuk PT F&B / Sayur / FMCG), dan **`landed_cost`** per unit untuk akurasi HPP (*Moving Average Cost*).
3. **Multi-Warehouse & Inter-Company Stock Transfer:**
   * `public.t_scm_stock_transfer` & `public.t_scm_stock_transfer_item` — Transfer stok terpadu dari `from_entity_id / from_warehouse_id` ke `to_entity_id / to_warehouse_id`, dengan kolom **`transfer_mode`** (`INTERNAL` vs `INTER_COMPANY`), status *in-transit* (`DRAFT`, `APPROVED`, `IN_TRANSIT`, `PARTIAL_RECEIVED`, `RECEIVED`, `CANCELLED`), serta pencatatan `qty_requested`, `qty_shipped`, `qty_received`, dan selisih pengiriman (`qty_discrepancy`).
4. **Stock Opname / Cycle Count Terstruktur:**
   * `public.t_scm_stock_opname` & `public.t_scm_stock_opname_item` — Sesi penghitungan fisik per gudang (`warehouse_id`) dan rak (`location_id`) lengkap dengan `qty_system`, `qty_counted`, `qty_variance`, `unit_cost_hpp`, `variance_value`, dan approval supervisor.
5. **Penomoran Dokumen Multi-Entity (`t_erp_doc_sequence`):**
   * Mengatur format nomor dokumen independen per Tenant / PT / Outlet (`POS_INV`, `PO`, `GRN`, `TRF`, `OPN`, `RET`, `IC_INV`) sehingga PT A dan PT B tidak bentrok nomor faktur pajak atau PO.
6. **Settlement Antar-PT (`t_erp_intercompany_tx`):**
   * Mencatat otomatis hubungan jual-beli antar entitas hukum (`seller_entity_id` → `buyer_entity_id`) ketika `t_scm_stock_transfer` melintasi PT berbeda, lengkap dengan referensi faktur jual, tagihan beli, PPN, dan status pelunasan (`OPEN` / `PARTIAL` / `SETTLED`).
7. **Accounting / GL Integration Outbox (`t_erp_journal_outbox`):**
   * Pola *Transactional Outbox* agar setiap transaksi POS, GRN, HPP/COGS, Arus Kas, dan *Inter-Company* siap diposting ke modul General Ledger internal maupun ERP eksternal (Accurate / SAP / Odoo / Jurnal.id) secara idempoten.

---

## 4. Kontrol Rilis Terpusat (*Central Release*) & Channel Pembayaran/QRIS (`000034`)

Untuk mendukung kontrol pusat lintas lokasi tanpa duplikasi data (seperti Promo Nasional dengan pengecualian toko tertentu, Promo khusus Pameran, atau konfigurasi QRIS/Bank per outlet), diterapkan pola **Hybrid Scoping**:

1. **Release Mode pada Master Transaksi (`t_discount_rules`, `t_promotion`, `t_event`, `t_price_list`, `t_paket`, `t_bank`, `t_pay_methode`):**
   * `release_scope`: `ALL_TENANT` (Nasional / Seluruh Holding), `BY_OUTLET_TYPE` (berdasarkan tipe lokasi via `target_outlet_types`, mis. `['PAMERAN']` atau `['STORE']`), atau `SPECIFIC_TARGETS` (target multi-pilih).
2. **Tabel Target Assignment Multi-Pilih (`public.t_org_scope_target`):**
   * Mendukung penugasan multi-PT, multi-Cabang, multi-Outlet, atau multi-Tipe Outlet dengan flag `rule_effect` (`INCLUDE` / `EXCLUDE`) sehingga satu promo nasional dapat mengecualikan lokasi tertentu secara presisi.
3. **Kontrol Channel Pembayaran, Bank/EDC & QRIS per Outlet (`public.t_payment_channel_config`):**
   * Mengatur metode pembayaran apa yang aktif (`is_enabled`), rekening bank/EDC default, MDR/fee, hingga override NMID/MID/Raw QRIS per PT, Cabang, maupun Outlet/Pameran.
4. **Metadata WMS Rak/Bin (`public.t_inv_location`):**
   * Dilengkapi `aisle`, `rack`, `bin`, `description`, `is_default`, serta registrasi menu Backoffice **Gudang & Rak (Warehouse)** (`/backoffice/warehouses`).

---

## 5. Strategi Migrasi & Kesiapan PostgreSQL RLS

* Seluruh perubahan dilakukan melalui migrasi simetris **`000033_erp_pos_scm_database_foundation.{up,down}.sql`** dan **`000034_central_release_and_payment_channel_scoping.{up,down}.sql`** secara aditif (`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`).
* Seluruh tabel operasional utama ditautkan ke `warehouse_id` (`t_penjualan_master`, `t_stok_lokasi`, `t_stok_histori`, `t_pembelian`, `t_retur_master`, `t_so_master`, `t_pindah_out_master`, `t_pindah_in_master`, `t_stok_pameran`) dan di-backfill otomatis dari `t_org_outlet.default_warehouse_id`.
* Setiap gudang di `t_inv_warehouse` otomatis dibuatkan bin default **`MAIN`** (`location_type = 'STORAGE'`, `is_default = TRUE`) di `t_inv_location`.
* Indeks komposit `(tenant_id, entity_id, ...)` dan `(tenant_id, warehouse_id, ...)` disiapkan di seluruh tabel transaksi agar performa query tetap sub-10ms pada skala jutaan baris sekaligus siap mengaktifkan **PostgreSQL Row-Level Security (RLS)** di masa depan.

---

## 6. Ekspansi ERP Aditif Lanjutan (Migrasi `000099`–`000105`)

Pada branch **`erp`**, pondasi database diperluas secara aditif dengan 7 migrasi simetris (`.up.sql` & `.down.sql`) yang seluruhnya terikat ke `tenant_id` dan menjaga kompatibilitas penuh dengan tabel warisan:

| Migrasi | Domain / Modul | Tabel & Perubahan Utama |
| :--- | :--- | :--- |
| **`000099`** | Dynamic Media & Hardcopy Storage | `t_media_storage_profile` (seed `LOCAL-DEFAULT`), `t_erp_document_attachment`, menu `frmMediaStorage` (`/backoffice/settings/media-storage`). |
| **`000100`** | ERP Fase 1 — Workflow, DocFlow & Partner Credit | Ekspansi `t_erp_doc_sequence` (`PR,RFQ,SQ,SO,DO,PICK,PUT,CN,DN,BUD,APR`), `t_erp_approval_matrix`, `t_erp_approval_request`, `t_erp_approval_log`, `t_erp_doc_link`, kolom kredit/pajak aditif pada `t_customer` & `t_suplier`, menu `frmERPApprovals` (`/backoffice/approvals`). |
| **`000101`** | ERP Fase 2 — Order-to-Cash (O2C) B2B | `t_sls_quotation*`, `t_sls_order*`, `t_wms_delivery_order*`, `t_sls_return_cn*`, kolom `so_id`/`do_id` pada `t_fin_ar_invoice`, menu `frmSalesO2C` (`/backoffice/sales-o2c`). |
| **`000102`** | ERP Fase 3 — Procure-to-Pay (P2P) Lengkap | Sequence `LC`, `t_pur_requisition*`, `t_pur_rfq*`, `t_pur_return_dn*`, `t_pur_landed_cost*`, kolom `pr_id`/`rfq_id`/`dp_amount`/`dp_paid_amount` pada `t_scm_purchase_order` dan `debit_note_id`/`dp_applied_base` pada `t_fin_ap_bill`, menu `frmProcurementP2P` (`/backoffice/procurement-p2p`). |
| **`000103`** | ERP Fase 4 — WMS Enterprise | Sequence `PICK`/`PUT`/`MOVE`, `t_wms_stock_lot` (backfill dari `t_inv_stock_on_hand`), `t_wms_stock_reservation`, `t_wms_putaway_task`, `t_wms_bin_move`, `t_wms_pick_wave*`, `t_wms_replenishment_rule`, menu `frmWMSEnterprise` (`/backoffice/wms-enterprise`). |
| **`000104`** | ERP Fase 5 — Finance & Controlling | Sequence `BST`, `t_fin_budget*`, `t_fin_bank_statement*`, kolom aditif pada `t_erp_intercompany_tx` (`seller_ar_invoice_id`, `buyer_ap_bill_id`, `eliminated_in_consolidation`), menu `frmFinanceControlling` (`/backoffice/finance-controlling`). |
| **`000105`** | ERP Fase 6 — POS ↔ ERP ATP Sync & Executive BI | `t_erp_pos_atp_sync_log`, `t_erp_bi_kpi_snapshot` (unique harian per tenant/entity), menu `frmExecutiveBI` (`/backoffice/executive-bi`, parent `7`). |

Rincian arsitektur, diagram alur dokumen, dan pemisahan RBAC lengkap tersedia di [`erp-expansion-media-o2c-p2p-architecture.md`](erp-expansion-media-o2c-p2p-architecture.md).
