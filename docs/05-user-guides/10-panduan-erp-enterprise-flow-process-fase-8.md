# Panduan ERP Enterprise & Flow Process End-to-End (Fase 8A–8C)

Dokumentasi operasional dan *flow process* resmi untuk modul **ERP Enterprise Fase 8A–8C** pada branch **`erp`** (migrasi `000111`–`000113`), tersinkronisasi 1:1 dengan Help Center di **`/help/erp-enterprise-flow-fase-8`**.

---

## 1. Peta Arsitektur & Alur Proses Bisnis End-to-End (Fase 8A–8C)

Fase 8 melengkapi seluruh siklus **Finance Enterprise**, **Printing/Manufaktur/CMMS/QMS**, dan **Commercial Growth (Project/BOQ, Sales Plan/Funnel, Royalti/Insentif & Smart Logistics QR)**.

```mermaid
flowchart TD
    subgraph F8A["Fase 8A — Finance Enterprise (/backoffice/erp-finance-enterprise)"]
        FA["Fixed Assets (FA)\nRegistrasi & Mutasi/Dispose"] --> DEP["Run Penyusutan Bulanan (DEP)\nIdempoten per Periode"]
        CUR["Multi-Currency & Kurs\n(t_fin_currency / rate)"] --> FXR["Forex Revaluation (FXR)\nUnrealized Gain/Loss"]
        ADV["Bon Sementara / Dropping (ADV)\nApprove -> Disburse -> Settle"] --> CBG["Cross-Budget Transfer (CBG)\nCek Sisa Saldo Sumber"]
        DEP --> RPT["Laporan Arus Kas (Direct/Indirect)\n& Rosetta Custom Mapper"]
        FXR --> RPT
        CBG --> RPT
    end

    subgraph F8B["Fase 8B — Printing, Mfg, CMMS & QMS (/backoffice/erp-mfg-quality)"]
        RATE["Master Tarif Cetak (6 Tabel)\nKertas, Plat, Imposisi, Finishing, BOP, MOQ"] --> EST["Auto-Feed ke Kalkulator\nEstimasi Cetak (Fase 7C)"]
        BOM["BOM Substitusi, Where-Used\n& Simulated Pick Pre-WO"] --> PAR["Tool/Dies, Reason Codes\n& Downtime Pareto"]
        PMT["PM Template & Checklist (PMT)\n+ Meter Log Mesin"] --> TRG["Trigger PM Otomatis\n& Monitoring Due"]
        QCI["QMS Inspection (QCI)\nIQC / IPQC / FQC"] --> NCR["Auto-NCR & CAPA (NCR)\nClose Idempoten"]
    end

    subgraph F8C["Fase 8C — Commercial Growth (/backoffice/erp-commercial-growth)"]
        PRJ["Project (PRJ) & BOQ (BOQ)\n+ Marketing Order (MKO)"] --> PR["Approve BOQ -> 1-Klik\nGenerate PR (P2P)"]
        PLN["Sales Plan & Import CSV\n+ Funnel Lead Pipeline"] --> WGT["Weighted Pipeline\n(Nominal x Probabilitas)"]
        RYL["Aturan & Run Royalti (RYL)\n& Insentif Bertingkat (INC)"] --> PAY["Approve Slip & Audit\nKomisi/Royalti"]
        LOC["Sub-Location Rak/Bin\n& Batch QR Label (QRL)"] --> SCN["Scan Audit Log Gudang\n(Pick/Put/Opname)"]
    end

    EST --> QCI
    PAR --> TRG
    PR --> QCI
    WGT --> RYL
    SCN --> PAY
```

---

## 2. Fase 8A — Finance Enterprise Lanjutan (`frmERPFinanceEnterprise`)

* **Route Web POS:** `/backoffice/erp-finance-enterprise`
* **Prefix API:** `/api/v1/erp/finance-enterprise/*`
* **Migrasi & Penomoran:** `000111` · `t_erp_doc_sequence`: `FA`, `DEP`, `FXR`, `ADV`, `CBG`

```mermaid
flowchart LR
    REG["Registrasi Aset (FA)"] --> MV["Mutasi Lokasi/PIC\natau Dispose Idempoten"]
    REG --> DR["Execute Depresiasi (DEP)\n1x per Periode"]
    RATE["Master Kurs"] --> FX["Execute Forex Reval (FXR)"]
    CA["Ajukan ADV"] --> APP["Approve (Admin)"]
    APP --> DIS["Disburse Idempoten"]
    DIS --> STL["Settle / Realisasi"]
```

### Tab 1 — `1. Fixed Assets (FA/DEP)`
1. Daftarkan aset tetap (`POST /assets`) beserta nilai perolehan, nilai residu, umur manfaat (bulan), dan metode penyusutan.
2. Lakukan mutasi penempatan/PIC melalui tombol **Mutasi** atau penghentian/pelepasan aset via **Dispose** (khusus Admin, diproteksi `X-Idempotency-Key`).
3. Jalankan penyusutan bulanan melalui tombol **Eksekusi Penyusutan (`DEP`)** per periode `YYYY-MM`. Sistem mencegah eksekusi ganda untuk periode yang sama.
4. Cetak berita acara/rekap bulanan menggunakan **`PrintDocumentViewer`** (`buildFADeprRunPrintDoc`).

### Tab 2 — `2. Multi-Currency & Forex`
1. Kelola daftar mata uang aktif (`IDR`, `USD`, `SGD`, `EUR`, dll.) dan catat kurs harian/bulanan (`exchange_rates`).
2. Gunakan fungsi **Resolve Kurs** untuk memeriksa nilai tukar efektif per tanggal transaksi.
3. Jalankan **Forex Revaluation (`FXR`)** akhir bulan (Admin, idempoten) untuk menghitung selisih kurs belum terealisasi (*unrealized gain/loss*).

### Tab 3 — `3. Bon Sementara & Cross-Budget`
1. Ajukan **Bon Sementara / Cash Dropping (`ADV`)** oleh staf backoffice; Admin melakukan **Approve** → **Disburse** (`[Idem]`) → **Settle** (`[Idem]`) atau **Reject**.
2. Cetak bukti kas melalui **`PrintDocumentViewer`** (`buildCashAdvancePrintDoc`).
3. Untuk realokasi anggaran lintas pos/departemen, buat **Cross-Budget Transfer (`CBG`)**; sistem memeriksa kecukupan sisa saldo anggaran sumber saat **Approve** (`[Idem]`).

### Tab 4 — `4. Arus Kas & Rosetta`
1. Konfigurasi aturan **Cash Flow Rule** (`cf-rules`) untuk memetakan akun kas/GL ke aktivitas Operasi, Investasi, atau Pendanaan.
2. Lihat & cetak **Laporan Arus Kas (`DIRECT` / `INDIRECT`)** melalui `buildCashFlowReportPrintDoc`.
3. Buat grup dan aturan **Rosetta Statement Mapper** untuk menyusun format laporan keuangan kustom (multi-pos/eksekutif) lalu cetak melalui `buildRosettaReportPrintDoc`.

---

## 3. Fase 8B — Printing Rate Masters, BOM Lanjut, CMMS Pro & QMS (`frmERPMfgQuality`)

* **Route Web POS:** `/backoffice/erp-mfg-quality`
* **Prefix API:** `/api/v1/erp/mfg-quality/*`
* **Migrasi & Penomoran:** `000112` · `t_erp_doc_sequence`: `QCI`, `NCR`, `PMT`

```mermaid
flowchart LR
    MSTR["Master Tarif Cetak\n(6 Tabel)"] --> FEED["Auto-Feed Estimator\n(/erp-printing-ops)"]
    BOM["BOM Substitute\n& Where-Used"] --> SIM["Simulated Pick List\n(Cetak Pre-WO)"]
    MTR["Meter Log Mesin"] --> DUE["PM Trigger & Checklist\n(PMT)"]
    INSP["Inspeksi QMS (QCI)\nIQC / IPQC / FQC"] --> FAIL{"Hasil FAIL?"}
    FAIL -- "Ya" --> NCR["Auto-Open NCR & CAPA\n(NCR)"]
    NCR --> CLS["Close NCR (Admin, Idem)"]
```

### Tab 1 — `1. Master Tarif Cetak`
1. Kelola 6 master tarif terstruktur (akses tulis `can_manage_inventory`): **Kertas (`papers`)**, **Plat (`plates`)**, **Imposisi (`impositions`)**, **Finishing (`finishings`)**, **BOP/BTKL (`bop-btkl`)**, dan **Tier MOQ (`moq-tiers`)**.
2. Tarif aktif otomatis tersedia melalui *auto-feed bar* pada tab **Kalkulator Cetak Buku** di `/backoffice/erp-printing-ops` (Fase 7C), sehingga tim estimasi tidak perlu mengetik biaya dasar manual.

### Tab 2 — `2. BOM Lanjut & Pareto`
1. Daftarkan **BOM Substitute** untuk menentukan bahan pengganti resmi bila stok material utama kosong.
2. Gunakan pencarian **Where-Used** untuk melacak produk jadi mana saja yang memakai suatu komponen sebelum melakukan perubahan harga/spesifikasi.
3. Jalankan **Simulated Pick List** (Pre-WO) untuk memeriksa kecukupan stok sebelum merilis Work Order, dan cetak daftar simulasi lewat `buildSimulatedPickListPrintDoc`.
4. Kelola master **Tools/Dies** dan **Reason Codes** lalu pantau grafik/tabel **Downtime Pareto** untuk prioritas perbaikan mesin.

### Tab 3 — `3. CMMS Pro & Meter`
1. Susun **PM Template (`PMT`)** beserta daftar checklist tugas pemeliharaan per kategori mesin.
2. Catat **Meter Log** berkala (jam jalan, jumlah cetak/stroke) pada mesin.
3. Pantau tab **PM Triggers** untuk melihat jadwal PM yang sudah mendekati/melewati ambang jam atau tanggal.

### Tab 4 — `4. QMS & NCR/CAPA`
1. Buat dokumen **Inspeksi Kualitas (`QCI`)** untuk tipe `IQC` (barang masuk), `IPQC` (dalam proses), atau `FQC` (produk jadi) dan cetak sertifikat via `buildQMSInspectionPrintDoc`.
2. Jika inspeksi dicatat gagal/di luar toleransi, sistem memicu pembukaan **NCR (`NCR`)** secara otomatis.
3. Tim terkait mengisi tindakan korektif/preventif (**CAPA**), lalu Admin menutup NCR melalui aksi **Close** (`[Idem]`) dan mencetak laporan via `buildQMSNCRPrintDoc`.

---

## 4. Fase 8C — Commercial Growth: Project/BOQ, Funnel, Royalti & Smart Logistics (`frmERPCommercialGrowth`)

* **Route Web POS:** `/backoffice/erp-commercial-growth`
* **Prefix API:** `/api/v1/erp/commercial-growth/*`
* **Migrasi & Penomoran:** `000113` · `t_erp_doc_sequence`: `PRJ`, `BOQ`, `MKO`, `RYL`, `INC`, `QRL`

```mermaid
flowchart LR
    PRJ["Project (PRJ)"] --> BOQ["Draft BOQ (BOQ)"]
    BOQ --> BAPP["Approve BOQ (Admin)"]
    BAPP --> GPR["1-Klik Generate PR\n(Idempoten)"]
    PRJ --> MKO["Marketing Order (MKO)"]
    CSV["Import CSV Sales Plan"] --> FNL["Funnel Lead Pipeline\n(Weighted Value)"]
    FNL --> RYL["Generate Royalti (RYL)\n& Insentif (INC)"]
    SUB["Sub-Location Rak/Bin"] --> QRL["Batch QR Label (QRL)\n& Scan Audit Log"]
```

### Tab 1 — `1. Project & BOQ → PR`
1. Daftarkan **Project (`PRJ`)** sebagai payung anggaran & jadwal pengiriman pesanan khusus/instansi.
2. Susun **Bill of Quantity (`BOQ`)** beserta item barang/jasa yang dibutuhkan dan cetak lewat `buildBOQPrintDoc`.
3. Admin menyetujui BOQ (**Approve**). Setelah berstatus *APPROVED*, staf pengadaan menekan **Generate PR** (`can_manage_inventory`, `[Idem]`) untuk membentuk **Purchase Requisition (`PR`)** otomatis di modul P2P.
4. Catat **Marketing Order (`MKO`)** untuk melacak instruksi pesanan proyek lintas tim marketing & operasional.

### Tab 2 — `2. Sales Plan & Funnel`
1. Buat **Sales Plan** tahunan/kuartalan dan unggah target secara massal melalui **Import CSV**.
2. Daftarkan prospek pada **Funnel Leads** beserta estimasi nilai deal & tahap pipeline (`PROSPECT` → `QUALIFIED` → `PROPOSAL` → `NEGOTIATION` → `WON`/`LOST`).
3. Perbarui tahap lewat tombol ubah stage; sistem menghitung **Weighted Pipeline Value** secara otomatis berdasarkan nilai deal × probabilitas stage.

### Tab 3 — `3. Royalti & Insentif`
1. Admin mengonfigurasi **Aturan Royalti (`royalty-rules`)** untuk penulis/pemilik hak cipta dan **Aturan Insentif Bertingkat (`incentive-rules`)** untuk tim penjualan.
2. Jalankan **Generate Royalty Run (`RYL`)** (`[Idem]`) untuk menghitung royalti periode terkait, tinjau rincian baris, lakukan **Approve** (Admin), dan cetak slip resmi melalui `buildRoyaltyRunPrintDoc`.
3. Jalankan **Generate Incentive Run (`INC`)** (`[Idem]`) untuk perhitungan bonus/insentif bertingkat otomatis.

### Tab 4 — `4. Smart Logistics QR`
1. Daftarkan **Sub-Location** (zona/lorong/rak/bin) di dalam gudang.
2. Generate **Batch QR Label (`QRL`)**, cetak lembar stiker resmi via `buildQRLabelSheetPrintDoc`, lalu tandai sudah dicetak (`mark-printed`).
3. Rekam setiap pemindaian barcode/QR operasional pada **Scan Audit Log** untuk jejak audit lokasi barang yang akurat.

---

## 5. Matriks RBAC & Standar Dokumen Cetak (`PrintDocumentViewer`)

| Modul / Hub | Kasir (`role_id = 2`) | Backoffice / Inventory | Admin (`1`) / Dev (`99`) | Dokumen Cetak Resmi |
| :--- | :--- | :--- | :--- | :--- |
| **8A — Finance Enterprise** | **Ditolak (`403`)** | Lihat, buat draft aset/kurs/ADV/CBG | Penuh (`dispose`, `depreciation`, `forex-revals`, `approve/disburse/settle`, `rosetta/cf-rules`) | `DEP`, Voucher `ADV`, Laporan Arus Kas, Laporan Rosetta |
| **8B — Printing, Mfg, CMMS & QMS** | **Ditolak (`403`)** | Lihat + kelola tarif cetak, BOM sub, tools, PM, QCI (`can_manage_inventory`) | Penuh + tutup NCR (`close` `[Idem]`) | Sertifikat `QCI`, Laporan `NCR`/CAPA, Simulasi Pick List |
| **8C — Commercial Growth** | **Ditolak (`403`)** | Lihat, buat PRJ/BOQ/MKO, Sales Plan/Funnel, QR & Scan Log (`generate-pr` butuh `can_manage_inventory`) | Penuh + `approve` BOQ, aturan & run `RYL`/`INC` | `BOQ` Proyek, Slip Royalti `RYL`, Lembar Batch `QRL` |

Seluruh dokumen cetak mendukung **Kop Surat Organisasi** (`resolveDocumentLetterhead()`), tata letak `A4_PORTRAIT`/`A4_LANDSCAPE`/`A5_LANDSCAPE`, kolom tanda tangan terstruktur, dan footer audit zona waktu **WIB (`Asia/Jakarta`)**.

---

## 6. Troubleshooting Cepat Fase 8A–8C

| Kode / Gejala | Penyebab Utama | Solusi Cepat |
| :--- | :--- | :--- |
| `FA_PERIOD_ALREADY_RUN` | Penyusutan bulanan (`DEP`) untuk periode `YYYY-MM` yang sama sudah pernah dieksekusi | Periksa riwayat di tab **1. Fixed Assets (FA/DEP)**; gunakan periode berikutnya atau audit run yang sudah tercatat. |
| `CBG_INSUFFICIENT_BALANCE` | Saldo sisa anggaran sumber pada Cross-Budget Transfer (`CBG`) lebih kecil dari nominal transfer | Sesuaikan nominal transfer agar tidak melebihi sisa anggaran sumber atau periksa alokasi anggaran di **Finance & Controlling**. |
| `QMS_AUTO_NCR_OPENED` | Inspeksi kualitas (`QCI`) disimpan dengan hasil gagal/reject sehingga NCR dibuka otomatis | Buka tab **4. QMS & NCR/CAPA**, lengkapi investigasi akar masalah & rencana CAPA, lalu minta Admin melakukan **Close NCR**. |
| `BOQ_NOT_APPROVED_FOR_PR` | Tombol **Generate PR** pada BOQ belum dapat dieksekusi karena status BOQ masih `DRAFT` | Minta Admin menyetujui BOQ (`Approve`) terlebih dahulu pada tab **1. Project & BOQ → PR**, lalu ulangi **Generate PR**. |
