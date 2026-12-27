# 09. Panduan ERP Modernisasi & Flow Process End-to-End (Fase 7A–7E)

Panduan operasional dan peta alur proses bisnis (*flow process*) terpadu untuk **ERP Modernisasi Fase 7A–7E** (migrasi `000106`–`000110`, branch `erp`). Seluruh modul ini dirancang untuk **Administrator (`1`)**, **Supervisor (`3`)**, **Staf Gudang / PPIC (`4`)**, **Manajer Operasional/Toko (`5`)**, **Akuntan / Finance (`6`)**, dan **Developer (`99`)**. Akun **Kasir (`role_id = 2`)** diblokir otomatis (`403`) dari seluruh endpoint dan halaman backoffice ini.

> Untuk modul dasar ERP Fase 1–6 (Media Storage, Approval Matrix, O2C, P2P, WMS Enterprise, Finance & Controlling, Executive BI), lihat **[Modul 08: Panduan ERP Suite](08-panduan-erp-approval-o2c-p2p-media.md)**.

---

## 1. Peta Alur Proses Bisnis End-to-End (Fase 7A–7E)

Diagram berikut menggambarkan bagaimana seluruh siklus **Komersial & Percetakan**, **Perencanaan–Pengadaan–Manufaktur**, serta **Kontrol Keuangan & Tata Kelola Dokumen** saling terhubung dari hulu ke hilir.

```mermaid
flowchart TD
    subgraph S1["A. Commercial & Printing Flow"]
        EST["Estimasi Cetak Buku (EST)"] --> SQ["Sales Quotation (SQ) + Cek Pricelist"]
        SQ --> SO["Sales Order (SO) + Jadwal Pengiriman"]
        SO --> DO["Multi Delivery Order (DO)"]
        DO --> AR["1 AR Invoice Konsolidasi"]
        AR --> TI["Seri Faktur Pajak (NSFP) & CoreTax XML"]
        AR --> GIR["Giro / Cek Mundur (Clearing)"]
        MKT["Marketplace Settlement (CSV)"] --> GL1["Auto-Jurnal Fee & PPh 22"]
    end

    subgraph S2["B. Planning, Procurement & Manufacturing Flow"]
        MRP["Closed-Loop MRP Netting"] --> CRP["CRP Capacity Heatmap"]
        MRP --> PR["1-Klik Rilis PR (BUY)"]
        MRP --> WO["1-Klik Rilis WO (MAKE)"]
        PR --> PO["PO + Blanket / Schedule"]
        PO --> GRN["Multi Goods Receipt (GRN)"]
        GRN --> AP["1 AP Bill (3-Way Match PPV)"]
        BOM["Multi-Level BOM & Routing"] --> WO
        WO --> WOCI["Issue Bahan (WOCI)"]
        WOCI --> WOR["Terima Hasil (WOR) + WIP Variance"]
        WOR --> OEE["Shop-Floor OEE (LBRF)"]
        PM["Machine CMMS & PM Schedule"] --> MWO["Maint. Work Order (MWO)"]
    end

    subgraph S3["C. Internal Ops, Finance Control & Governance"]
        PB["Permintaan & Packing Internal (PB)"]
        RIU["Unplanned Receipt/Issue & Sample (RIU)"]
        ASM["Assembly / Disassembly (ASM)"]
        SCT["Standard Cost Review & Rollup (SCT)"]
        CRQ["Cash Request (CRQ) + Budget Hard-Limit"]
        MATRIX["44-Key Product Line GL + Sub-Account 3-Segmen"]
        DMS["DMS Revision Control (v1 -> vN)"]
        CMT["Universal Document Comment Thread"]
    end

    SO --> MRP
    WOR --> DO
    TI --> GL1
    GIR --> GL1
    AP --> MATRIX
    WOR --> MATRIX
    PB --> MATRIX
    RIU --> MATRIX
    ASM --> MATRIX
    SCT --> MATRIX
    CRQ --> MATRIX
    DMS -. "Arsip & Revisi" .-> SQ
    CMT -. "Diskusi Lintas Dokumen" .-> CRQ
    CMT -. "Diskusi Lintas Dokumen" .-> DMS
```

---

## 2. Fase 7A — Core DNA & Pricing (`/backoffice/erp-core-dna`)

Pusat konfigurasi inti ERP untuk pemetaan akun otomatis, strategi harga bertingkat, tata kelola gudang/perakitan, dan revaluasi HPP standar.

```mermaid
flowchart LR
    SA["Sub-Account GL (3-Segmen)"] --> PL["44-Key Product Line Posting Matrix"]
    PRICE["Multi-Tier Pricelist & Simulator"] --> SQC["Tombol Cek Pricelist di SQ"]
    WHG["Warehouse Governance Flags"] --> ASM["Assembly / Disassembly (ASM)"]
    SCT["Generate Std Cost Run (SCT)"] --> REV["Review & Approve / Reject"]
    REV --> POST["Post Revaluasi HPP & Jurnal GL"]
```

### Tab 1: `44-Key GL & Sub-Account`
* **Tujuan:** Menghubungkan setiap lini produk (*Product Line*) ke 44 kunci akun standar ERP (Persediaan, WIP, HPP, Pendapatan, Retur, Diskon, PPV, Variance Produksi, dll.) serta mengelola **Sub-Account GL 3-Segmen** (Entitas / Departemen / Cost Center).
* **Langkah Operasional (Admin / Developer):**
  1. Buka **Sub-Account** dan daftarkan kode segmen (aktif/non-aktif).
  2. Pilih **Product Line**, lengkapi pemetaan akun GL per *posting key* dari katalog 44 kunci.
  3. Klik **Simpan Batch** agar transaksi berikutnya otomatis memakai akun yang sesuai.

### Tab 2: `Pricelist Engine & Simulator`
* **Tujuan:** Mengatur harga jual bertingkat berdasarkan segmen pelanggan, kanal, mata uang, periode berlaku, dan *tier* kuantitas (qty break).
* **Langkah Operasional:**
  1. Buat header Pricelist, lalu tambahkan item SKU beserta harga/diskon per rentang kuantitas.
  2. Gunakan panel **Simulator Pricelist** untuk menguji harga efektif akhir sebelum berlaku ke tim penjualan.
  3. Di halaman **Order-to-Cash (`SalesQuotationTab`)**, gunakan tombol **Cek Pricelist** agar penawaran harga (`SQ`) otomatis mengambil harga terbaik sesuai aturan aktif.

### Tab 3: `WH Governance & Assembly`
* **Tujuan:** Mengaktifkan bendera tata kelola per gudang (izinkan stok minus, wajib QC, wajib lokasi/bin, gudang transit/konsinyasi) dan mencatat perakitan/pembongkaran paket (`ASM`).
* **Langkah Operasional:**
  1. Sesuaikan *governance flags* pada daftar gudang yang relevan.
  2. Untuk merakit atau membongkar barang, buat dokumen **Assembly / Disassembly (`ASM`)**, pilih gudang & daftar komponen, simpan draft, lalu klik **Post** (eksekusi atomik dengan kunci idempoten dan pembaruan stok serta lot otomatis).
  3. Cetak Bukti Perakitan melalui tombol **Cetak** (`PrintDocumentViewer`).

### Tab 4: `Standard Cost Review (SCT)`
* **Tujuan:** Meninjau usulan perubahan biaya standar produk (*Standard Cost Rollup*) dan memposting selisih revaluasi HPP secara terkontrol.
* **Langkah Operasional (Admin / Developer):**
  1. Klik **Generate Run** untuk membuat *draft* `SCT` perbandingan biaya lama vs biaya usulan per SKU.
  2. Tetapkan keputusan per baris (**Approve / Reject / Adjust**).
  3. Klik **Post Run** untuk memperbarui biaya standar dan mencatat jurnal revaluasi persediaan secara atomik.

---

## 3. Fase 7B — Commercial, Marketplace, Giro & CoreTax (`/backoffice/erp-commercial`)

Menyempurnakan siklus penagihan B2B, pengadaan termin, rekonsiliasi e-commerce, warkat giro/cek mundur, serta pelaporan faktur pajak elektronik.

```mermaid
flowchart LR
    SCH["Jadwal Kirim SO / PO (Blanket)"] --> MDO["Multi-DO Terkirim"]
    SCH --> MGRN["Multi-GRN Diterima"]
    MDO --> AR1["1 AR Invoice Konsolidasi"]
    MGRN --> AP1["1 AP Bill (3-Way Match + PPV)"]
    MKT["Import CSV Marketplace"] --> MPOST["Post Settlement + Fee + PPh 22"]
    GIR1["Giro RECEIVED / ISSUED"] --> GIR2["DEPOSITED"]
    GIR2 --> GIR3["CLEARED / BOUNCED"]
    AR1 --> NSFP["Assign NSFP & Export CoreTax XML"]
```

### Tab 1: `Multi-DO/GRN Billing & Termin`
* **Jadwal SO/PO & Blanket PO:** Tambahkan jadwal pengiriman parsial (`so-schedules`, `po-schedules`) agar pesanan besar dapat dikirim/diterima bertahap sesuai tanggal komitmen.
* **Konsolidasi Multi-DO → 1 AR Invoice (Admin/Dev):** Centang beberapa `DO` milik pelanggan yang sama dari daftar *Unbilled DOs*, lalu klik **Konsolidasi ke AR Invoice** untuk menerbitkan 1 faktur piutang (`AR_INV`).
* **Konsolidasi Multi-GRN → 1 AP Bill 3-Way Match (Admin/Dev):** Centang beberapa `GRN` dari supplier yang sama dari daftar *Unbilled GRNs*, lalu klik **Konsolidasi ke AP Bill** (`AP_BIL`). Sistem otomatis membandingkan **PO vs GRN vs Bill** dan mencatat selisih harga beli (**PPV — Purchase Price Variance**).

### Tab 2: `Marketplace Settlement`
* **Langkah Operasional (Admin/Dev):**
  1. Buat batch settlement (`MKS`) manual atau unggah/tempel data rekonsiliasi melalui **Import CSV** (Shopee/Tokopedia/TikTok/dll.).
  2. Tinjau total penjualan kotor, potongan komisi/biaya admin platform, subsidi/ongkir, dan potongan **PPh 22**.
  3. Klik **Post Batch** untuk membentuk jurnal akuntansi otomatis yang seimbang dan cetak laporan batch (`PrintDocumentViewer`).

### Tab 3: `Giro / Cek Mundur`
* **Siklus Status:** `RECEIVED / ISSUED` → **`DEPOSITED`** (disetor ke bank) → **`CLEARED`** (cair, posting kas/bank) atau **`BOUNCED`** (ditolak/kosong, kembalikan saldo piutang/utang).
* **Catatan Audit:** Aksi pencairan (`clear`) dilindungi kunci `X-Idempotency-Key` sehingga pencairan ganda dicegah otomatis. Cetak bukti warkat dari tombol **Cetak**.

### Tab 4: `NSFP & CoreTax XML`
* **Langkah Operasional (Admin/Dev):**
  1. Daftarkan rentang **Seri Faktur Pajak (NSFP)** aktif sesuai kuota DJP.
  2. Terbitkan Faktur Pajak (`TI`) dari faktur penjualan (`Issue Tax Invoice`). Gunakan **Replace** untuk Faktur Pajak Pengganti (`011`) atau **Cancel** bila transaksi dibatalkan.
  3. Klik **Export CoreTax XML** untuk mengunduh berkas XML sesuai struktur unggah CoreTax DJP.

---

## 4. Fase 7C — Estimasi Cetak Buku, `PB` & `RIU` (`/backoffice/erp-printing-ops`)

Mengotomatiskan kalkulasi HPP percetakan penerbitan, permintaan bahan internal gudang, serta pencatatan keluar/masuk stok non-transaksi reguler.

```mermaid
flowchart LR
    EST["Estimasi Cetak (EST)"] --> APP["Approve (Admin/Dev)"]
    APP --> CSQ["1-Klik Konversi ke SQ"]
    PB1["Buat PB (Draft)"] --> PB2["Approve"]
    PB2 --> PB3["Pack"]
    PB3 --> PB4["Issue (Potong Stok Atomik)"]
    RIU1["Buat RIU (In / Out / Sample)"] --> RIU2["Post + Jurnal GL"]
```

### Tab 1: `Kalkulator Cetak Buku`
* **Parameter:** Format buku, oplah, ukuran plano & imposisi, jenis kertas isi/cover, jumlah plat, biaya cetak/BOP/BTKL, finishing, dan target margin.
* **Alur Kerja:**
  1. Isi spesifikasi lalu lihat hasil **Live Preview** kalkulasi HPP per eksemplar dan total penawaran.
  2. Simpan sebagai dokumen **`EST`**, ajukan persetujuan (**Approve** oleh Admin/Dev).
  3. Klik **Konversi ke SQ** untuk menerbitkan `Sales Quotation` di modul O2C secara otomatis tanpa ketik ulang.

### Tab 2: `Permintaan & Packing (PB)`
* **Alur Kerja:** Staf/produksi membuat dokumen **`PB`** (kebutuhan bahan baku/barang antar unit) → **Approve** (Admin/Dev) → **Pack** (gudang menyiapkan paket) → **Issue** (pengeluaran stok atomik dilindungi idempotency). Dokumen siap cetak melalui tombol **Cetak PB**.

### Tab 3: `Unplanned & Sample (RIU)`
* **Alur Kerja:** Digunakan untuk penerimaan/pengeluaran stok di luar `PO`/`SO` (seperti *sample* promosi, hibah, barang temuan, atau pemakaian internal khusus).
* Buat draft **`RIU`** beserta jenis transaksi & alasan, lalu **Post** (Admin/Dev) agar mutasi stok dan jurnal GL otomatis tercatat rapi.

---

## 5. Fase 7D — Manufaktur Core, OEE & CMMS (`/backoffice/erp-manufacturing`)

Mengelola struktur resep produksi bertingkat, stasiun kerja, siklus eksekusi *Work Order*, efisiensi mesin (OEE), hingga pemeliharaan preventif dan perbaikan mesin (CMMS).

```mermaid
flowchart LR
    WC["Work Center & Routing"] --> WO["Buat Work Order (WO)"]
    BOM["Multi-Level BOM (Insheet/Scrap)"] --> WO
    WO --> REL["Release WO"]
    REL --> WOCI["Issue Bahan Baku (WOCI)"]
    WOCI --> WOR["Terima Hasil (WOR) + WIP Variance"]
    WOR --> OEE["Shop-Floor Log (OEE / LBRF)"]
    MAC["Daftar Mesin CMMS"] --> PMS["PM Schedule"]
    PMS --> MWO["Maint. WO (MWO) -> Complete"]
```

### Tab 1: `BOM & Work Center`
* Definisikan **Work Center** (tarif BTKL & BOP per jam, kapasitas jam harian, efisiensi `%`).
* Buat **Multi-Level BOM** (`BOM`) lengkap dengan *base qty*, *yield `%`*, komponen, *insheet/scrap `%`*, *lead time offset*, dan opsi *phantom*.
* Susun **Routing** urutan operasi produksi (`setup minutes`, `run minutes/unit`, `ideal rate/hour`).

### Tab 2: `Work Order (WOCI/WOR)`
* **Buat WO:** Pilih gudang produksi, BOM (opsional — otomatis *explode* bahan baku), SKU jadi, kuantitas rencana, dan tanggal jatuh tempo.
* **Release:** Mengubah status `DRAFT` → `RELEASED`.
* **WOCI (Issue Materials):** Mengeluarkan bahan baku dari stok gudang secara atomik dan mendebit akun **WIP**.
* **WOR (Receive Output):** Menerima kuantitas hasil jadi (`qty_good`) dan reject (`qty_scrapped`), mengkredit WIP, menghitung **WIP Variance** otomatis, dan mencetak **SPK** melalui tombol **SPK**.

### Tab 3: `Shop-Floor OEE (LBRF)`
* Operator mencatat hasil shift (`planned minutes`, `run minutes`, `downtime + alasan`, `qty good`, `qty defect`).
* Sistem menghitung otomatis:
  * **Availability `%`**, **Performance `%`**, **Quality `%`**, dan **OEE `%`**
  * Beban biaya tenaga kerja & BOP (`labor_bop_cost`).

### Tab 4: `Mesin & CMMS (PM/MWO)`
* Daftarkan aset mesin (`machine_code`, Work Center, `meter_hours`, status operasional).
* Atur jadwal pemeliharaan berkala (**PM Schedule**) dengan interval hari.
* Terbitkan **Maintenance Work Order (`MWO`)** untuk PM atau *breakdown*, lalu klik **Complete** dengan *downtime*, biaya suku cadang, dan biaya teknisi untuk menutup tiket serta mencetak kartu MWO (`A5_LANDSCAPE`).

---

## 6. Fase 7E — Closed-Loop MRP, CRP, Cash Request & DMS (`/backoffice/erp-planning-dms`)

Fase penutup yang menyatukan perencanaan material/kapasitas tertutup (*closed-loop*), disiplin plafon anggaran kas, kontrol revisi dokumen, dan kolaborasi catatan lintas modul.

```mermaid
flowchart LR
    POL["MRP Item Policy (LFL/MOQ/FOQ)"] --> RUN["Jalankan MRP Netting"]
    DEM["Permintaan SO + Safety Stock"] --> RUN
    RUN --> POPL["Planned Orders (BUY / MAKE)"]
    POPL --> RPR["1-Klik Rilis ke PR"]
    POPL --> RWO["1-Klik Rilis ke WO"]
    RUN --> CRP["CRP Capacity Heatmap"]
    CRQ1["Ajukan Cash Request (CRQ)"] --> BG{"Budget Hard-Limit Gate"}
    BG -- "OK / Warn" --> CRQ2["Approve (Admin/Dev)"]
    CRQ2 --> CRQ3["Disburse (Idempotent)"]
    BG -- "Over + Hard Limit" --> BLK["Ditolak Otomatis (400)"]
    DMS1["DMS Document (v1)"] --> DMS2["Tambah Revisi (v2..vN)"]
    DMS2 --> CMT["Universal Comment Panel"]
```

### Tab 1: `MRP & CRP Heatmap`
1. Klik **Atur Kebijakan Item** untuk menetapkan aturan per SKU: `make_or_buy` (`BUY` / `MAKE`), `lot_rule` (`LFL` / `MOQ` / `FOQ`), `moq_qty`, `foq_qty`, `safety_stock`, `lead_time_days`, dan supplier utama.
2. Pilih horizon (`14`, `30`, `60`, atau `90` hari) lalu klik **Jalankan MRP Netting**.
   * Engine otomatis memperhitungkan *independent-demand roots* (`GrossReq > 0`) lebih dulu agar proteksi **BOM Cycle Guard** mencegah loop siklik.
   * Perhitungan *backward lead-time scheduling* menentukan **Tgl Rilis (`release_date`)** untuk setiap *planned order*.
3. Pantau **CRP Work Center Capacity Load**:
   * **Hijau (`NORMAL`)**: Utilisasi `< 80%`
   * **Amber (`HIGH`)**: Utilisasi `80%–100%`
   * **Merah (`OVERLOADED`)**: Utilisasi `> 100%` (pertimbangkan penyesuaian jadwal atau kapasitas shift).
4. Pada daftar **Planned Orders**, klik **Rilis ke PR** (`BUY`) atau **Rilis ke WO** (`MAKE`) untuk menerbitkan dokumen eksekusi secara langsung (dilindungi `X-Idempotency-Key`). Cetak hasil netting via **Cetak Hasil MRP** (`A4_LANDSCAPE`).

### Tab 2: `Cash Request & Budget Gate`
1. Klik **Ajukan Kas Baru**, isi pemohon, departemen, *cost center*, nominal, keperluan, dan (opsional) tautkan **Anggaran (`t_fin_budget`)**.
2. **Budget Hard-Limit Gate:**
   * Jika anggaran aktif memakai `enforce_hard_limit = true` dan nominal melebihi sisa anggaran, pengajuan **otomatis ditolak** dengan pesan sisa anggaran aktual.
   * Jika tidak *hard-limit*, pengajuan disimpan dengan badge **`OVER_BUDGET_WARN`** untuk tinjauan khusus Approver.
3. Admin/Dev memproses **`SUBMITTED` → `Approve`** (atau **`Reject`** dengan alasan wajib) → **`Disburse`** (idempoten).
4. Klik **Voucher** untuk mencetak bukti pengajuan kas (`A5_LANDSCAPE`) dan klik nomor **`CRQ`** untuk membuka panel diskusi/audit dokumen (`DocumentCommentPanel`).

### Tab 3: `DMS & Catatan Dokumen`
1. Klik **Dokumen Baru** untuk mendaftarkan arsip terkontrol (`SOP`, `CONTRACT`, `SPEC`, `DRAWING`, `LEGAL`, `GENERAL`) beserta tautan dokumen terkait dan `media_uuid` file (dari Media Storage `/api/v1/media/:uuid`).
2. Pilih dokumen untuk meninjau riwayat revisi (`v1`, `v2`, dst.), klik **Tambah Revisi** setiap kali ada pembaruan agar jejak perubahan tetap utuh.
3. Gunakan **Catatan & Diskusi Dokumen (`DocumentCommentPanel`)** di bagian bawah untuk mencatat review internal (centang *Catatan internal saja*) atau komunikasi eksternal.

---

## 7. Matriks Hak Akses (RBAC) & Standar Cetak Dokumen

| Modul / Route | Kasir (`2`) | Backoffice (`3/4/5/6`) | Admin (`1`) / Dev (`99`) | Dokumen Cetak (`PrintDocumentViewer`) |
| :--- | :--- | :--- | :--- | :--- |
| `/backoffice/erp-core-dna` | Ditolak (`403`) | Lihat + Pricelist/WH/ASM* | Penuh (44-Key, Sub-Account, SCT) | `ASM`, `SCT` |
| `/backoffice/erp-commercial` | Ditolak (`403`) | Lihat + Jadwal SO/PO* | Penuh (Billing, MKT, Giro, CoreTax) | `MKS`, `GIR`, `TI` |
| `/backoffice/erp-printing-ops` | Ditolak (`403`) | Lihat + EST/PB/RIU* | Penuh (Approve EST/PB, Post RIU) | `EST`, `PB`, `RIU` |
| `/backoffice/erp-manufacturing` | Ditolak (`403`) | Lihat + BOM/WO/OEE/CMMS* | Penuh (Work Center, Semua Aksi) | `WO` (SPK), `MWO` (`A5_LANDSCAPE`) |
| `/backoffice/erp-planning-dms` | Ditolak (`403`) | Lihat + CRQ + Komentar + MRP/DMS* | Penuh (Approve/Disburse/Reject CRQ) | Hasil `MRP` (`A4_LANDSCAPE`), Voucher `CRQ` (`A5_LANDSCAPE`) |

> `*` Aksi tulis operasional memerlukan izin `can_manage_inventory` sesuai matriks role. Seluruh aksi posting/pencairan/rilis kritikal dilindungi header `X-Idempotency-Key` untuk mencegah duplikasi akibat klik ganda atau *retry* jaringan.

---

## 8. Troubleshooting Operasional Fase 7A–7E

| Kode / Gejala | Penyebab Umum | Solusi Cepat |
| :--- | :--- | :--- |
| **Permintaan CRQ ditolak (Hard-Limit)** | Nominal Cash Request melebihi sisa `t_fin_budget` yang berstatus `enforce_hard_limit = true`. | Turunkan nominal sesuai sisa anggaran, atau ajukan revisi plafon anggaran di **Finance & Controlling → Budget & Variance**. |
| **CRP berstatus `OVERLOADED` (`> 100%`)** | Beban jam operasi terbuka melebihi kapasitas efektif Work Center pada horizon terpilih. | Tambah kapasitas jam harian/efisiensi Work Center atau geser jadwal jatuh tempo WO ke periode berikutnya. |
| **BOM Cycle Guard / Hasil MRP tidak terduga** | Terdapat relasi BOM siklik (produk A memakai B dan B menunjuk kembali ke A). | Periksa struktur BOM di `/backoffice/erp-manufacturing` dan hapus *edge* balik agar BOM kembali menjadi DAG murni. |
| **3-Way Match AP Bill memunculkan PPV** | Harga beli pada tagihan supplier berbeda dari harga PO/GRN. | Ini normal untuk pencatatan akuntansi akurat; verifikasi apakah selisih disetujui supplier lalu pastikan akun PPV pada **44-Key Matrix** sudah terisi. |
| **Seri Faktur Pajak (NSFP) habis** | Seluruh nomor pada rentang aktif di tab `NSFP & CoreTax XML` telah terpakai. | Tambahkan rentang NSFP baru dari DJP di `/backoffice/erp-commercial?tab=tax` sebelum menerbitkan Faktur Pajak berikutnya. |
| **WOCI gagal karena stok bahan kurang** | Saldo gudang produksi (`t_inv_stock_on_hand` / lot) lebih kecil dari `qty_required`. | Lakukan transfer stok / penerimaan GRN / `PB` terlebih dahulu ke gudang produksi, lalu ulangi aksi **WOCI**. |
