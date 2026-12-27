# Arsitektur Ekspansi ERP Lengkap: Media Storage, Approval/DocFlow, O2C, P2P, WMS, Finance Controlling & Executive BI

Dokumen ini merangkum arsitektur teknis lengkap, skema database aditif (migrasi `000099`–`000105`), kontrak modul backend Go, dan antarmuka Web POS pada branch **`erp`** untuk memperluas SYSPro POS menjadi platform **ERP Enterprise (O2C, P2P, WMS, Finance & Controlling, POS ↔ ERP ATP Sync, dan Executive BI)** terpadu.

---

## 1. Gambaran Arsitektur Terintegrasi (Fase 1–6 Selesai)

```mermaid
flowchart LR
    MS["Media & Hardcopy Storage\n(000099)\nLocal / MinIO / RustFS / S3\nR2 / GCS / Google Drive"]
    WF["ERP Fase 1: Workflow & Master\n(000100)\nApproval Matrix + Inbox\nDocument Flow + Credit/Tax"]
    O2C["ERP Fase 2: Order-to-Cash B2B\n(000101)\nSQ -> SO -> DO -> AR Invoice\n& Sales Return / CN"]
    P2P["ERP Fase 3: Procure-to-Pay\n(000102)\nPR -> RFQ -> PO -> GRN\nRTV / DN & Landed Cost"]
    WMS["ERP Fase 4: WMS Enterprise\n(000103)\nLot/FEFO, ATP, Putaway/QC\nBin Move, Wave & Auto-PR"]
    FIN["ERP Fase 5: Finance & Controlling\n(000104)\nBudget/Variance, Bank CSV/MT940\nInter-Co, Konsolidasi & Tax"]
    BI["ERP Fase 6: ATP Sync & BI\n(000105)\nPOS <-> WMS ATP Sync\nExecutive BI & KPI Snapshots"]

    WF --> O2C
    WF --> P2P
    P2P --> WMS
    O2C <--> WMS
    O2C --> FIN
    P2P --> FIN
    WMS --> BI
    FIN --> BI
    O2C --> BI
    P2P --> BI
    MS -. "Lampiran Hardcopy\n(/api/v1/erp/attachments)" .-> WF
    MS -. "Lampiran Hardcopy" .-> O2C
    MS -. "Lampiran Hardcopy" .-> P2P
```

Seluruh modul baru wajib menjaga **isolasi multi-tenant (`tenant_id`)**, pembatasan akses RBAC numerik (**Kasir `role_id = 2` ditolak mutlak `403`** pada seluruh endpoint ERP & administrasi media storage), serta evolusi skema aditif (`.up.sql` / `.down.sql` dalam blok `BEGIN; ... COMMIT;`).

---

## 2. Dynamic Multi-Provider Media & Hardcopy Storage (Migrasi `000099`)

Mendukung perpindahan server penyimpanan media dan arsip dokumen hardcopy antar provider tanpa *downtime* maupun perubahan kode aplikasi.

* **Provider yang Didukung (`internal/storage/`):**
  * `LOCAL` (Filesystem server lokal)
  * `MINIO` / `RUSTFS` / `S3` / `R2` (Protokol S3-compatible melalui `s3.go`)
  * `GCS` / `GOOGLE_DRIVE` (Google Cloud Storage & Google Drive melalui `google.go`)
* **Skema Database (`000099_dynamic_media_storage.{up,down}.sql`):**
  * `public.t_media_storage_profile`: Menyimpan konfigurasi provider per `tenant_id`, status `is_active`, serta kredensial/secret terenkripsi **AES-256-GCM** (`internal/gateway/crypto.go`). Dilengkapi seed awal `LOCAL-DEFAULT`.
  * `public.t_erp_document_attachment`: Indeks universal lampiran hardcopy/media lintas dokumen ERP (`doc_type`, `doc_id`, `uuid`, `storage_profile_id`, `object_key`, `mime_type`, `size_bytes`).
  * Registrasi menu `frmMediaStorage` → `/backoffice/settings/media-storage` (induk menu `8`, `role_id = 2` diblokir).
* **Keamanan & Serving Terpadu:**
  * Serving media menggunakan endpoint tunggal `GET /api/v1/media/:uuid` (serta kompatibilitas legacy `GET /uploads/*filepath`).
  * Admin/Developer dapat melakukan **Tes Koneksi** (`test-draft` / `:id/test`), **Aktivasi Profil** (`:id/activate`), dan **Migrasi Massal Antar Provider** (`POST /api/v1/backoffice/media-storage/migrate`).
* **Frontend Web POS:**
  * `web-pos/src/lib/backoffice/mediaStorageApi.ts`
  * `web-pos/src/components/backoffice/MediaStorageProfileForm.tsx`
  * `web-pos/src/components/backoffice/MediaStorageSettingsPanel.tsx` (dirutekan pada `SettingsToolsPage.tsx` di `/backoffice/settings/media-storage`).

---

## 3. ERP Fase 1 — Workflow Approval, Document Flow & Master Kredit/Pajak Mitra (Migrasi `000100`)

Membangun fondasi tata kelola dokumen lintas modul sebelum transaksi B2B dan pengadaan formal dijalankan.

* **Ekspansi Penomoran Dokumen (`t_erp_doc_sequence`):** Menambahkan tipe sequence `PR`, `RFQ`, `SQ`, `SO`, `DO`, `PICK`, `PUT`, `CN`, `DN`, `BUD`, dan `APR`.
* **Skema Database (`000100_erp_phase1_workflow_docflow_credit.{up,down}.sql`):**
  * `public.t_erp_approval_matrix`: Aturan persetujuan berjenjang per `tenant_id`, tipe dokumen, dan ambang nominal.
  * `public.t_erp_approval_request` & `public.t_erp_approval_log`: Antrean pengajuan aktif beserta riwayat jejak keputusan (*approve/reject*).
  * `public.t_erp_doc_link`: Graf relasi dokumen hulu–hilir (`source_doc_type/id/no` ↔ `target_doc_type/id/no`).
  * Kolom aditif profil kredit/pajak pada `public.t_customer` (limit kredit, TOP, status *hold*, NPWP) dan `public.t_suplier` (pajak/PKP, rekening bank).
  * Registrasi menu `frmERPApprovals` → `/backoffice/approvals` (induk menu `6`, `role_id = 2` diblokir).
* **Komponen Utama:**
  * Backend: `domain/erp_workflow.go`, `repository/postgres/erp_workflow_repo.go`, `repository/postgres/erp_partner_credit_repo.go`, `service/erp_workflow_service.go`, `handler/erp_workflow_handler.go`.
  * Frontend: `erpWorkflowApi.ts`, `ERPApprovalsPage.tsx`, 4 tab (`ERPApprovalInboxTab`, `ERPApprovalMatrixTab`, `ERPPartnerCreditTab`, `ERPDocumentFlowTab`), serta komponen reusable **`DocumentFlowDrawer.tsx`**.

---

## 4. ERP Fase 2 — Order-to-Cash (O2C) B2B (Migrasi `000101`)

Mengelola siklus penjualan B2B/grosir secara terstruktur dan terintegrasi langsung dengan stok gudang, kredit pelanggan, dan faktur piutang (`AR Invoice`).

```mermaid
flowchart LR
    SQ["Sales Quotation\n(t_sls_quotation)"] --> SO["Sales Order\n(t_sls_order)\n+ Credit Check"]
    SO --> DO["Delivery Order\n(t_wms_delivery_order)\nShip = Potong Stok Atomik"]
    DO --> AR["AR Invoice\n(t_fin_ar_invoice)\nso_id / do_id"]
    AR --> CN["Sales Return / CN\n(t_sls_return_cn)"]
```

* **Skema Database (`000101_erp_phase2_o2c_sq_so_do_cn.{up,down}.sql`):**
  * `public.t_sls_quotation` & `_item` (Penawaran Harga / SQ).
  * `public.t_sls_order` & `_item` (Pesanan Penjualan / SO dengan pengecekan limit kredit pelanggan).
  * `public.t_wms_delivery_order` & `_item` (Surat Jalan Pengiriman / DO — aksi *ship* memotong stok gudang secara atomik).
  * `public.t_sls_return_cn` & `_item` (Retur Penjualan & Nota Kredit / CN).
  * Kolom aditif `so_id` dan `do_id` pada `public.t_fin_ar_invoice`.
  * Registrasi menu `frmSalesO2C` → `/backoffice/sales-o2c` (induk menu `6`, `role_id = 2` diblokir).
* **Komponen Utama:**
  * Backend: `domain/sales_o2c.go`, `repository/postgres/sales_o2c_quote_order_repo.go`, `repository/postgres/sales_o2c_do_return_repo.go`, `service/sales_o2c_service.go`, `handler/sales_o2c_handler.go`.
  * Frontend: `salesO2CApi.ts`, `SalesO2CHubPage.tsx`, 4 tab (`SalesQuotationTab`, `SalesOrderTab`, `DeliveryOrderTab`, `SalesReturnCNTab`), dan template cetak resmi `o2cPrintDocs.ts` (`PrintDocumentViewer` + `resolveDocumentLetterhead()`).

---

## 5. ERP Fase 3 — Procure-to-Pay (P2P) Lengkap (Migrasi `000102`)

Melengkapi alur pengadaan formal dari permintaan internal, perbandingan penawaran banyak vendor, penerbitan PO, retur ke pemasok, hingga alokasi biaya perolehan (*Landed Cost*).

```mermaid
flowchart LR
    PR["Purchase Requisition\n(t_pur_requisition)"] --> RFQ["RFQ & Vendor Compare\n(t_pur_rfq / quotes)"]
    PR --> PO["Purchase Order\n(t_scm_purchase_order)"]
    RFQ -- "Award Vendor" --> PO
    PO --> GRN["Goods Receipt (GRN)\n(t_scm_goods_receipt)"]
    GRN --> LC["Landed Cost Voucher\n(t_pur_landed_cost)\nBY_VALUE / BY_QTY"]
    GRN --> RTV["RTV / AP Debit Note\n(t_pur_return_dn)"]
```

* **Skema Database (`000102_erp_phase3_p2p_pr_rfq_rtv_dn_landed_cost.{up,down}.sql`):**
  * Penambahan sequence dokumen `LC` pada `t_erp_doc_sequence`.
  * `public.t_pur_requisition` & `_item` (PR internal; mendukung konversi langsung ke RFQ maupun PO).
  * `public.t_pur_rfq`, `_item`, & `_quote` (RFQ & komparasi penawaran banyak vendor termasuk *lead time*, TOP, dan *award* otomatis ke PO).
  * `public.t_pur_return_dn` & `_item` (Retur Pembelian / AP Debit Note dengan opsi potong stok gudang).
  * `public.t_pur_landed_cost` & `_item` (Voucher alokasi biaya perolehan tambahan ke GRN).
  * Kolom aditif `pr_id`, `rfq_id`, `dp_amount`, `dp_paid_amount` pada `t_scm_purchase_order`, serta `debit_note_id`, `dp_applied_base` pada `t_fin_ap_bill`.
  * Registrasi menu `frmProcurementP2P` → `/backoffice/procurement-p2p` (induk menu `6`, `menu_order = 17`, `role_id = 2` diblokir).
* **Logika Alokasi Landed Cost Eksak (`service.AllocateLandedCost`):**
  * Mendukung metode `BY_VALUE` (proporsional nilai dasar baris GRN) dan `BY_QTY` (proporsional kuantitas terima).
  * Selisih pembulatan (*rounding residual*) dialokasikan presisi hingga sen terakhir agar total alokasi selalu 100% sama dengan `total_cost` voucher.
* **Komponen Utama:**
  * Backend: `domain/procurement_erp.go`, `repository/postgres/pur_pr_rfq_repo.go`, `repository/postgres/pur_rtv_landed_cost_repo.go`, `service/procurement_erp_service.go`, `handler/procurement_erp_handler.go`.
  * Frontend: `procurementP2PApi.ts`, `ProcurementP2PHubPage.tsx`, 4 tab (`PurchaseRequisitionTab`, `RFQComparisonTab`, `PurchaseReturnDNTab`, `LandedCostTab`), dan template cetak resmi `p2pPrintDocs.ts`.

---

## 6. ERP Fase 4 — WMS Enterprise (Migrasi `000103`)

Menghadirkan kendali gudang presisi tinggi berbasis **lot/batch/expiry**, **Available-to-Promise (ATP)**, antrean **Putaway & QC**, mutasi **Bin-to-Bin**, **Wave Pick/Pack (FEFO/FIFO)**, dan **Auto-Replenishment Min/Max → 1-Klik PR**.

* **Skema Database (`000103_erp_phase4_wms_enterprise.{up,down}.sql`):**
  * Ekspansi `t_erp_doc_sequence` (`PICK`, `PUT`, `MOVE`).
  * `public.t_wms_stock_lot`: Saldo stok per `(tenant_id, warehouse_id, location_id, kode_produk, batch_no)` beserta `expiry_date`, `qc_status` (`AVAILABLE`, `QUARANTINE`, `BLOCKED`, `EXPIRED`), dan *backfill* idempoten dari `t_inv_stock_on_hand`.
  * `public.t_wms_stock_reservation`: Penguncian stok ATP per dokumen sumber (`SO`, `DO`, `TRF`, `POS`, `MANUAL`).
  * `public.t_wms_putaway_task`: Antrean penempatan & pemeriksaan QC barang masuk.
  * `public.t_wms_bin_move`: Histori pemindahan stok antar rak/bin di dalam gudang.
  * `public.t_wms_pick_wave` & `t_wms_pick_wave_item`: Wave Pick/Pack otomatis dengan pencatatan baris `SHORT` bila ATP kurang.
  * `public.t_wms_replenishment_rule`: Aturan `min_qty`, `max_qty`, `reorder_qty`, dan `preferred_supplier` per SKU/gudang.
  * Registrasi menu `frmWMSEnterprise` → `/backoffice/wms-enterprise` (induk menu `6`, `menu_order = 18`, akses `role_id IN (1, 4, 5, 6, 99)`, kasir `role_id = 2` diblokir).
* **Engine Logika Murni (`internal/service/wms_enterprise_service.go`):**
  * `ComputeATP(onHand, reserved)`: menghitung ATP non-negatif (`max(0, onHand - reserved)`).
  * `PlanPickAllocation(strategy, qty, lots)`: menyaring lot `AVAILABLE`, mengurutkan **`FEFO`** (*expiry* terdekat; kosong di akhir) atau **`FIFO`** (*received_at* terawal), memecah kuantitas lintas banyak lot, dan melaporkan `shortQty`.
  * `ComputeReplenishmentSuggestion(atp, min, max, reorder)`: mendeteksi `atp < min` dan menghitung saran kuantitas order.
* **Komponen Utama:**
  * Backend: `domain/wms_enterprise.go`, `repository/postgres/wms_lot_atp_repo.go`, `repository/postgres/wms_wave_replenish_repo.go`, `service/wms_enterprise_service.go`, `handler/wms_enterprise_handler.go`.
  * Frontend: `wmsEnterpriseApi.ts`, `WMSEnterpriseHubPage.tsx`, 4 tab (`WMSLotATPTab`, `WMSPutawayBinMoveTab`, `WMSWavePickPackTab`, `WMSReplenishmentTab`), dan `wmsPrintDocs.ts`.

---

## 7. ERP Fase 5 — Finance & Controlling (Migrasi `000104`)

Melengkapi kendali keuangan grup multi-entitas dengan **Budget vs Actual Variance**, **Impor Rekening Koran CSV/SWIFT MT940 & Auto-Reconcile**, **Inter-Company Auto-Mirroring & Konsolidasi Holding**, serta **Tax Center PPN/PPh + Export CSV e-Faktur**.

* **Skema Database (`000104_erp_phase5_finance_controlling.{up,down}.sql`):**
  * Ekspansi `t_erp_doc_sequence` (`BST`) & seed `BUD`, `BST`, `IC_INV`.
  * `public.t_fin_budget` & `t_fin_budget_line`: Rencana anggaran tahunan (`m01`–`m12` & `annual_total`) per akun COA dan *cost center*.
  * `public.t_fin_bank_statement` & `t_fin_bank_statement_line`: Header & mutasi rekening koran hasil impor `CSV` / `MT940` beserta status & skor pencocokan ke `t_acc_journal_line`.
  * Kolom aditif pada `public.t_erp_intercompany_tx`: `seller_ar_invoice_id`, `buyer_ap_bill_id`, `eliminated_in_consolidation`.
  * Registrasi menu `frmFinanceControlling` → `/backoffice/finance-controlling` (induk menu `6`, `menu_order = 19`, akses `role_id IN (1, 5, 6, 99)`, kasir `role_id = 2` diblokir).
* **Engine Parser & Rekonsiliasi (`internal/service/finance_controlling_service.go`):**
  * `ParseBankStatementCSV(raw)`: mendukung skema `date,direction,amount,reference,description` maupun `date,debit,credit,reference,description`.
  * `ParseBankStatementMT940(raw)`: parsing tag SWIFT `:61:` dan `:86:`.
  * `ScoreBankReconcileMatch(...)`: mencocokkan `CREDIT` bank ↔ `DEBIT` GL (dan sebaliknya) dengan bobot nominal (70) + kedekatan tanggal (10–20) + referensi (10); *auto-match* bila skor `>= 80`.
  * `ComputeBudgetVariance` & `ComputeTaxNetPPN`.
* **Komponen Utama:**
  * Backend: `domain/finance_controlling.go`, `repository/postgres/fin_budget_bank_repo.go`, `repository/postgres/fin_interco_tax_repo.go`, `service/finance_controlling_service.go`, `handler/finance_controlling_handler.go`.
  * Frontend: `financeControllingApi.ts`, `FinanceControllingHubPage.tsx`, 4 tab (`BudgetVarianceTab`, `BankReconcileTab`, `InterCompanyConsolidationTab`, `TaxCenterTab`), dan `controllingPrintDocs.ts`.

---

## 8. ERP Fase 6 — POS ↔ ERP ATP Sync & Executive BI Command Center (Migrasi `000105`)

Menyatukan operasional ritel kasir (`POS`) dengan ketersediaan stok gudang modern (`WMS ATP`) serta menyajikan *Executive Command Center* lintas seluruh modul ERP (POS, B2B O2C, P2P, WMS FEFO, AR/AP, Bank Reconcile, dan Approval).

* **Skema Database (`000105_erp_phase6_pos_atp_sync_and_executive_bi.{up,down}.sql`):**
  * `public.t_erp_pos_atp_sync_log`: Audit trail setiap eksekusi sinkronisasi stok `WMS → POS` (`skus_checked`, `skus_updated`, `total_variance`, `triggered_by`, `synced_at`).
  * `public.t_erp_bi_kpi_snapshot`: Snapshot KPI eksekutif harian (unique per `(tenant_id, COALESCE(entity_id, 0), snapshot_date)`).
  * Registrasi menu `frmExecutiveBI` → `/backoffice/executive-bi` (induk menu `7`, `menu_order = 2`, akses `role_id IN (1, 3, 5, 6, 99)`, kasir `role_id = 2` diblokir dari `/erp/bi/*`).
* **Pemisahan Keamanan Endpoint Kasir vs Eksekutif:**
  * `/api/v1/pos/atp/*` (JWT): **Diizinkan untuk Kasir (`role_id = 2`)** guna melakukan cek ATP real-time sebelum checkout (`GET /check`, `POST /check-batch`).
  * `/api/v1/erp/bi/*` (`RequireBackofficeAccess()`): **Ditolak (`403`) untuk Kasir (`role_id = 2`)**.
* **Engine Logika Murni (`internal/service/executive_bi_service.go`):**
  * `EvaluatePOSATP(...)`: memakai ATP WMS (`AVAILABLE on_hand - reserved`) sebagai sumber otoritatif bila lot WMS tersedia, dengan *fallback* ke `t_stok_lokasi` bila tidak ada lot.
  * `ComputeB2BSharePct(posRev, b2bRev)`: persentase porsi pendapatan B2B terhadap total pendapatan.
  * `BuildExecutiveAlerts(ov)`: menghasilkan peringatan terprioritas (`CRITICAL` / `WARNING` / `INFO`) beserta tautan langsung ke modul terkait.
* **Komponen Utama:**
  * Backend: `domain/executive_bi.go`, `repository/postgres/executive_bi_repo.go`, `service/executive_bi_service.go`, `handler/executive_bi_handler.go`.
  * Frontend: `executiveBIApi.ts`, `ExecutiveBIHubPage.tsx`, 3 tab (`ExecutiveOverviewTab`, `POSATPSyncTab`, `KPISnapshotsTab`), dan cetak resmi `executiveBIPrintDocs.ts`.

---

## 9. Isolasi RBAC & Multi-Tenant

| Kelompok Endpoint | Middleware Utama | Kasir (`role_id = 2`) | Admin (`1`) / Dev (`99`) |
| :--- | :--- | :--- | :--- |
| `/api/v1/pos/atp/*` | JWT Protected | **Diizinkan (`200`)** | Diizinkan (`200`) |
| `/api/v1/backoffice/media-storage/*` | `RequireAdminOrDeveloper()` | Ditolak (`403`) | Penuh (terisolasi per `tenant_id` untuk Admin) |
| `/api/v1/erp/attachments` (`DELETE`) | `RequireAdminOrDeveloper()` | Ditolak (`403`) | Penuh |
| `/api/v1/erp/workflow/*` | `RequireBackofficeAccess()` + Admin pada mutasi matrix/credit/tax/delete link | Ditolak (`403`) | Penuh |
| `/api/v1/erp/o2c/*` | `RequireBackofficeAccess()` | Ditolak (`403`) | Penuh |
| `/api/v1/erp/p2p/*` | `RequireBackofficeAccess()` | Ditolak (`403`) | Penuh |
| `/api/v1/erp/wms/*` | `RequireBackofficeAccess()` | Ditolak (`403`) | Penuh |
| `/api/v1/erp/controlling/*` | `RequireBackofficeAccess()` | Ditolak (`403`) | Penuh |
| `/api/v1/erp/bi/*` | `RequireBackofficeAccess()` | Ditolak (`403`) | Penuh |

---

## 10. Status Roadmap ERP

Seluruh **Fase 1–6 ERP** (beserta Dynamic Multi-Provider Media Storage `000099`) telah selesai diimplementasikan dan terverifikasi pada branch **`erp`** (migrasi `000099`–`000105`).
