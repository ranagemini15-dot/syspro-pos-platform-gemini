# Audit Konsistensi UI & Blueprint Design System — SYSPro POS

Dokumen ini merangkum hasil audit menyeluruh terhadap **24 dokumen Markdown** proyek dan **87 file antarmuka Backoffice** (`web-pos/src/pages/backoffice/` & `web-pos/src/components/backoffice/`), sekaligus menetapkan **SYSPro UI Design System** (`web-pos/src/components/ui/`) sebagai *Single Source of Truth* (SSOT) untuk seluruh komponen dasar (*Grid, Ikon, CRUD Actions, Status Badge, Modal/ConfirmDialog, Feedback Alert, StatCard, dan Filter Toolbar*).

---

## 1. Hasil Audit Pengembangan Aplikasi & Kesenjangan UI

### A. Ringkasan Cakupan Arsitektur Saat Ini
Berdasarkan audit seluruh dokumen di `docs/`, `README.md`, dan `GEMINI.md`, aplikasi telah memiliki fondasi kuat:
- **3 Template Form Utama (`web-pos/src/components/templates/`):** `FormTemplateMaster`, `FormTemplateMasterDetail`, `FormTemplateMasterDetailListNoDetail`.
- **Enterprise DataGrid (`common/DataGridTable.tsx` + `hooks/useDataGrid.ts`):** mendukung *inline column filter*, sort multi-kolom, *column resize*, virtual scroll, *infinite lazy-load*, *mobile card view* (`< 768px`), ekspor Excel/PDF, serta *Light & Dark Mode*.
- **Standar Cetak Resmi (`PrintDocumentViewer` + `resolveDocumentLetterhead`):** 10 modul sudah seragam (`0` penggunaan `window.print()` di Backoffice).
- **Keyboard Shortcuts Resmi (`useFormShortcuts`):** `F1`, `Alt+P`, `Ctrl+K`, `F2`/`F3`/`F4`/`Ctrl+S`/`Esc`, serta shortcut kasir POS `F2`–`F12`.

### B. Temuan Inkonsistensi Aktual (87 File Backoffice)

| Aspek UI | Kondisi Sebelum Standarisasi | Dampak & Target Perbaikan |
| :--- | :--- | :--- |
| **Grid & Tabel** | **31 file** memakai `DataGridTable`, namun **22 file murni** (38 tabel — termasuk 6 tab SCM, Calendar, Shift/EOD, Voucher, Modal) masih memakai raw `<table>` HTML. | Sediakan barrel & wrapper standar `DataGridTable` (termasuk opsi `density="compact"` untuk sub-tabel/modal) + rencana migrasi bertahap. |
| **Ikon Lucide** | Aksi sama memakai ikon berbeda: **Edit** (`Pencil` 9 file vs `Edit3` 5 file + toolbar), **Toggle** (`Power` / `Ban` / `ToggleRight` / `Eye`), **Refresh/Reset** (`RefreshCw` vs `RotateCcw`), **Error** (`AlertTriangle` vs `XCircle` vs `AlertCircle`). | Wajib menggunakan **`<AppIcon name="..." />`** dari katalog semantik tunggal `components/ui/AppIcon.tsx`. |
| **Tombol CRUD Baris** | Campur antara icon-only (`MasterProductsPage`), text-only (`DiscountRulesTab`: `"Edit"`), icon+text (`SCMPurchaseOrderTab`), dan urutan tombol berbeda-beda. | Wajib menggunakan **`<RowActionGroup />`** (urutan baku: *Lihat → Cetak → Duplikat → Edit → Aktif/Nonaktif → Hapus*) & **`<CrudButton />`**. |
| **Status Badge** | Bentuk & tipografi terpecah: `rounded-full` (54 file) vs `rounded-md/lg` (52 file), border vs borderless, uppercase vs Title Case. | Wajib menggunakan **`<StatusBadge />`** (pill `rounded-full` + border lembut + pemetaan otomatis untuk seluruh status POS/SCM/Event/FSN/PIC). |
| **Modal & Dialog Konfirmasi** | **22 file** menulis overlay `fixed inset-0 z-50` secara duplikatif; **16 file** memakai `window.confirm` dan **6 file** memakai `window.prompt`. | Wajib menggunakan **`<ModalDialog />`** (ESC-to-close, header/footer baku) & **`<ConfirmDialog />`** (menggantikan `window.confirm`). |
| **Feedback Banner** | **36+ file** menulis banner alert sukses/error sendiri-sendiri dengan variasi warna, ikon, dan tanpa tombol dismiss. | Wajib menggunakan **`<FeedbackAlert />`**. |
| **KPI StatCard** | **56 file** meng-inline kartu KPI sendiri dengan padding, border, dan tipografi tidak seragam (`tabular-nums` tidak konsisten). | Wajib menggunakan **`<StatCard />`** & **`<StatCardGrid />`**. |

---

## 2. Katalog Komponen Dasar Reusable (`web-pos/src/components/ui/`)

Seluruh komponen dasar di-export melalui satu pintu **barrel import**:

```ts
import {
  AppIcon,
  CrudButton,
  ActionIconButton,
  RowActionGroup,
  StatusBadge,
  FeedbackAlert,
  StatCard,
  StatCardGrid,
  ModalDialog,
  ConfirmDialog,
  FilterToolbar,
  EmptyState,
  DataGridTable,
  GridToolbar,
  FormActionBar,
  useDataGrid,
} from '../../components/ui';
```

### 2.1 Semantic Icon System (`AppIcon.tsx`)
Satu pemetaan baku untuk seluruh aksi CRUD & domain agar tidak terjadi inkonsistensi ikon:

| Kategori | Nama Semantik (`AppIconName`) | Ikon Lucide Baku |
| :--- | :--- | :--- |
| **CRUD** | `add`, `edit`, `delete`, `save`, `cancel`, `back` | `Plus`, `Pencil`, `Trash2`, `Save`, `X`, `ArrowLeft` |
| **Baris & Utilitas** | `view`, `duplicate`, `print`, `barcode`, `refresh`, `reset`, `search`, `filter`, `export`, `help` | `Eye`, `Copy`, `Printer`, `Barcode`, `RefreshCw`, `RotateCcw`, `Search`, `Filter`, `Download`, `HelpCircle` |
| **Status & Kunci** | `active`, `inactive`, `lock`, `unlock`, `success`, `error`, `warning`, `info` | `ToggleRight`, `ToggleLeft`, `Lock`, `Unlock`, `CheckCircle2`, `XCircle`, `AlertTriangle`, `Info` |
| **Domain** | `product`, `fsn`, `pos`, `inventory`, `warehouse`, `scm`, `promo`, `event`, `pic`, `report`, `finance`, `customer`, `supplier`, `user`, `settings` | `Package`, `Activity`, `ShoppingCart`, `Boxes`, `Warehouse`, `Truck`, `Tag`, `Calendar`, `Users`, `BarChart3`, `Wallet`, `UserCheck`, `Building2`, `Shield`, `Settings` |

### 2.2 CRUD Controls (`CrudActions.tsx`)
- **`CrudButton`**:
  - `variant`: `primary` (indigo), `secondary` (outline slate), `indigoSoft`, `success` (emerald), `warning` (amber), `danger` (rose), `ghost`.
  - `size`: `xs`, `sm`, `md`.
  - `icon?: AppIconName`, `loading?: boolean`, `shortcut?: string` (mis. `"Ctrl+S"`, `"F2"`).
- **`RowActionGroup`**:
  - Otomatis membungkus `onClick={(e) => e.stopPropagation()}` sehingga klik tombol aksi tidak memicu `onRowClick` baris grid.
  - Urutan baku: **`extra` → `onView` → `onPrint` → `onDuplicate` → `onEdit` → `onToggleActive` → `onDelete`**.
  - Mendukung mode `compact` (icon-only dengan tooltip seragam — default di grid desktop) dan `labeled` (icon + teks pendek).

### 2.3 Status Badge (`StatusBadge.tsx`)
- Bentuk standar: `inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold whitespace-nowrap`.
- Resolusi otomatis untuk status umum:
  - **Aktif/Non-Aktif:** `Y` / `ACTIVE` / `AKTIF` (emerald), `N` / `INACTIVE` / `NONAKTIF` (slate).
  - **Transaksi & SCM:** `DRAFT` (slate), `SUBMITTED`/`PENDING`/`WAITING_VERIFICATION` (amber), `APPROVED`/`CONFIRMED`/`SHIPPED` (sky), `RECEIVED`/`POSTED`/`COMPLETED`/`PAID`/`LUNAS` (emerald), `DP_PAID`/`PARTIAL` (indigo), `VOID`/`CANCELLED`/`REJECTED`/`UNPAID` (rose).
  - **Klasifikasi FSN:** `FAST_MOVING` (emerald), `REGULAR` (indigo), `SLOW_MOVING` (amber), `DEAD_STOCK` (rose), `NEW_ARRIVAL` (sky), `LIMITED_EDITION` (violet).

### 2.4 Modal, ConfirmDialog, FeedbackAlert, StatCard, FilterToolbar
- **`ModalDialog`**: backdrop `bg-slate-950/65 backdrop-blur-xs`, `Escape` menutup modal, header standar dengan `icon` + `title` + `subtitle`, body `overflow-y-auto`, footer sticky.
- **`ConfirmDialog`**: pengganti resmi `window.confirm` dengan variant `danger` / `warning` / `primary` dan tombol konfirmasi ber-loading state.
- **`FeedbackAlert`**: banner `success` / `error` / `warning` / `info` dengan ikon semantik otomatis dan tombol tutup (`onDismiss`).
- **`StatCard` & `StatCardGrid`**: kartu KPI responsif 2–4 kolom dengan `tabular-nums`, aksen warna terstandardisasi, dan dukungan `onClick` untuk drilldown laporan.
- **`FilterToolbar` & `EmptyState`**: toolbar pencarian/filter seragam serta tampilan kosong dengan ikon & aksi opsional.

---

## 3. Peta Jalan Adopsi Bertahap

1. **Fase A (Selesai — Pondasi & Modul Inti):**
   - Pembuatan pustaka `web-pos/src/components/ui/` lengkap + barrel `index.ts`.
   - Standarisasi `GridToolbar`, `FormActionBar`, `DataGridTable` (`density` + `EmptyState`), sehingga **15 modul berbasis `FormTemplate*`** langsung mewarisi ikon & tombol CRUD seragam.
   - Refaktor modul inti: `MasterProductsPage` (termasuk penggantian `window.prompt` cetak barcode dengan `ModalDialog`), `FSNRecalculateModal`, `MasterPICsTab`, `DiscountRulesTab`, dan `EventCommissionsTab`.
2. **Fase B (Selesai — SCM Hub & Operasional 6 Tab):**
   - Migrasi penuh seluruh 6 tab di `components/backoffice/scm/` (`SCMInventoryRequestTab`, `SCMPurchaseOrderTab`, `SCMGoodsReceiptTab`, `SCMTransferTab`, `SCMSupplierStockSalesTab`, `SCMSupplierSettlementTab`) dari raw `<table>`, modal inline, `window.confirm`, & `window.prompt` ke `DataGridTable` + `useDataGrid` + `FilterToolbar` + `RowActionGroup` + `StatusBadge` + `FeedbackAlert` + `StatCardGrid` + `ModalDialog` + `ConfirmDialog`.
3. **Fase C (Penyempurnaan Akhir — Calendar, Shift/EOD, RBAC & Settings):**
   - Migrasi `EventCalendarPage`, `ShiftMonitorEODPage`, `PromoVouchersTab`, serta penggantian sisa 15 `window.confirm` ke `ConfirmDialog`.
