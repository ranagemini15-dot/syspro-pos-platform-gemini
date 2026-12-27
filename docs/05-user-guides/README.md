# Panduan Pengguna Final (User Guides) — SYSPro Point of Sales

Dokumentasi operasional resmi **SYSPro Point of Sales** yang diselaraskan penuh dengan rilis terbaru (migrasi hingga `000113`, branch `erp`) dan tersinkronisasi 1:1 dengan Landing Page Help Center publik di **`/help`** (`https://syspropos.sygmacorp.com/help/`).

## Daftar 10 Modul Panduan Berdasarkan Peran

| No | Panduan | Target Role (`t_user_role`) | Akses Help Center |
| :--- | :--- | :--- | :--- |
| 01 | [Panduan Operasional Kasir POS](01-panduan-kasir-pos.md) | Kasir (`2`) | `/help/kasir-pos` |
| 02 | [Panduan Supervisor, Manajer Toko & Keamanan 2-Lapis](02-panduan-supervisor-dan-keamanan.md) | Supervisor (`3`), Manajer Toko (`5`) | `/help/supervisor-keamanan` |
| 03 | [Panduan Master Data, Promo ROI 7-Tab & Wisata Quran CMS](03-panduan-backoffice-master-promo-wisata.md) | Admin (`1`), Manajer (`5`), SPV Acara (`7`) | `/help/master-promo-wisata` |
| 04 | [Panduan Gudang, SCM Hub, Settlement & Laporan Keuangan](04-panduan-gudang-scm-dan-laporan.md) | Staf Gudang (`4`), Akuntan/Finance (`6`) | `/help/gudang-scm-laporan` |
| 05 | [Panduan Admin, Payment Gateway, Desainer Dokumen & RBAC](05-panduan-admin-gateway-integrasi-rbac.md) | Administrator (`1`), Developer (`99`) | `/help/admin-gateway-rbac` |
| 06 | [Instalasi Hardware, Print Bridge, CFD, Versi PWA & Troubleshooting](06-instalasi-hardware-cfd-dan-troubleshooting.md) | Semua Pengguna & Tim IT Toko | `/help/hardware-cfd-troubleshooting` |
| 07 | [Panduan Portal Supplier B2B (VMI, PO, ASN QR, GRN & Settlement)](07-panduan-portal-supplier-b2b.md) | Mitra Supplier B2B (`10` · `SUPPLIER_ONLY`) | `/help/supplier-b2b-portal` |
| 08 | [Panduan ERP Suite: Approval, O2C, P2P, WMS, Finance, Executive BI & Media Storage](08-panduan-erp-approval-o2c-p2p-media.md) | Admin (`1`), SPV (`3`), Gudang (`4`), Manajer (`5`), Finance (`6`), Dev (`99`) | `/help/erp-o2c-p2p-media` |
| 09 | [Panduan ERP Modernisasi & Flow Process End-to-End (Fase 7A–7E)](09-panduan-erp-modernisasi-flow-process-fase-7.md) | Admin (`1`), SPV (`3`), Gudang/PPIC (`4`), Manajer (`5`), Finance (`6`), Dev (`99`) | `/help/erp-modernisasi-flow-process` |
| 10 | [Panduan ERP Enterprise & Flow Process End-to-End (Fase 8A–8C)](10-panduan-erp-enterprise-flow-process-fase-8.md) | Admin (`1`), SPV (`3`), Gudang/Produksi/QA (`4`), Manajer (`5`), Finance (`6`), Dev (`99`) | `/help/erp-enterprise-flow-fase-8` |

---

<!-- UPDATE-2026-12-09 -->
## Pembaruan Manual & Kebijakan (9 Desember 2026)

* **[Kebijakan Operasional Kasir & Standar Audit Struk](../04-security/kebijakan-operasional-kasir-dan-audit-struk.md)** — Matriks 6 kebijakan `frmSettingCashier`, aturan PIN Atasan (SPV/Kepala Toko/Admin/ID 99), elemen wajib audit struk, dan tata kelola Identitas Global vs Override Terminal.
* **[Changelog Teknis 9 Desember 2026](../01-architecture/changelog-2026-12-09-thermal-receipt-and-cashier-policy.md)** — Ringkasan teknis Printout Metode Pembayaran Thermal, Template Struk Global, Modal Diskon/Ubah Harga, dan Middleware Penegakan Kebijakan.
