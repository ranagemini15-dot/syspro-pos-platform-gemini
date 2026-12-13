import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Check,
  ImagePlus,
  Lock,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { backofficeApi, type SuplierRow } from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import { formatCurrency } from '../../lib/format';
import { exportToExcel } from '../../lib/exportUtils';
import { printBarcodeLabels } from '../../lib/printBridge';
import type { Product } from '../../types/pos';
import type { DataGridColumn } from '../../hooks/useDataGrid';
import { FormTemplateMaster } from '../../components/templates/FormTemplateMaster';
import { MoneyInput } from '../../components/common/MoneyInput';
import { ProductImage } from '../../components/common/ProductImage';
import { ReportGridTab } from '../../components/common/ReportGridTab';
import { EntityScopeBadge, EntityScopeSelector } from '../../components/common/EntityScopeSelector';
import {
  STOCK_CLASSIFICATION_OPTIONS,
  getStockClassificationMeta,
  normalizeStockClassification,
} from '../../lib/stockClassification';
import {
  ActionIconButton,
  CrudButton,
  FeedbackAlert,
  ModalDialog,
  RowActionGroup,
  StatusBadge,
} from '../../components/ui';
import { FSNRecalculateModal } from '../../components/backoffice/products/FSNRecalculateModal';

type ProductWithSupplier = Product & {
  kode_suplier?: string;
  nama_suplier?: string;
};

function isValidEan8(code: string): boolean {
  const c = code.trim();
  if (!/^\d{8}$/.test(c)) return false;
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    const d = Number(c[i]);
    sum += i % 2 === 0 ? d * 3 : d;
  }
  const chk = (10 - (sum % 10)) % 10;
  return Number(c[7]) === chk;
}

/**
 * Master Produk (frmProduk) standardized on FormTemplateMaster (README §7),
 * MoneyInput, inline column filter, virtualized grid, lookup supplier (public.t_suplier),
 * EAN-8 sequential generator, and TSPL 2-column 33x15mm barcode label printing (README §6).
 */
export function MasterProductsPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [classificationFilter, setClassificationFilter] = useState('');
  const [fsnModalOpen, setFsnModalOpen] = useState(false);
  const [labelPrintTarget, setLabelPrintTarget] = useState<Product | null>(null);
  const [labelPrintQty, setLabelPrintQty] = useState('2');
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [generatingBarcode, setGeneratingBarcode] = useState(false);
  const [tsplPreview, setTsplPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // State Lookup Supplier (public.t_suplier)
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [supplierSearch, setSupplierSearch] = useState('');
  const [showInactiveSuppliers, setShowInactiveSuppliers] = useState(false);

  const [form, setForm] = useState({
    entity_id: null as number | null,
    kode_produk: '',
    kode_barcode: '',
    kode_isbn: '',
    nama_produk: '',
    satuan: 'PCS',
    harga: 0,
    diskon: 0,
    hpp: 0,
    category: '',
    product_line_code: 'PL_CONSIGNMENT',
    stock_classification: 'REGULAR',
    classification_locked: false,
    kode_suplier: '',
    nama_suplier: '',
    status_aktif: 'Y',
    image_url: '',
    kode_cabang: '',
    initial_qty: '',
  });

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['bo-products', statusFilter],
    queryFn: () => backofficeApi.listProducts({ status_aktif: statusFilter, limit: 5000 }),
  });

  // Mengambil data dari public.t_suplier (cache bersama MasterEntitiesPage)
  const suppliersQ = useQuery({
    queryKey: ['bo-suppliers'],
    queryFn: backofficeApi.listSuppliers,
    enabled: mode === 'form',
    staleTime: 5 * 60_000,
  });

  const filteredSuppliers = useMemo(() => {
    const all: SuplierRow[] = suppliersQ.data?.items ?? [];
    const q = supplierSearch.trim().toLowerCase();

    return all.filter((s) => {
      if (!showInactiveSuppliers && s.is_active === false) return false;
      if (!q) return true;
      return (
        s.nama_suplier.toLowerCase().includes(q) ||
        s.kode_suplier.toLowerCase().includes(q) ||
        (s.kota_suplier ?? '').toLowerCase().includes(q) ||
        (s.kontak_suplier ?? '').toLowerCase().includes(q) ||
        (s.telepon_suplier ?? '').toLowerCase().includes(q)
      );
    });
  }, [suppliersQ.data, supplierSearch, showInactiveSuppliers]);

  const [productLineFilter, setProductLineFilter] = useState('');
  const productLinesQ = useQuery({
    queryKey: ['bo-product-lines-master'],
    queryFn: () => backofficeApi.listAccProductLines({ include_inactive: false }),
    staleTime: 60_000,
    retry: false,
  });

  const productLineOptions = useMemo(() => {
    const items = productLinesQ.data?.items ?? [];
    if (items.length > 0) {
      return items.map((pl) => ({
        code: pl.product_line_code,
        name: pl.product_line_name,
        ownership: pl.inventory_ownership,
        recognizeApOnGrn: pl.recognize_ap_on_grn,
        cogsRecognition: pl.cogs_recognition,
        isDefault: pl.is_default,
      }));
    }
    return [
      {
        code: 'PL_CONSIGNMENT',
        name: 'Barang Konsinyasi / Titipan Stakeholder',
        ownership: 'CONSIGNMENT',
        recognizeApOnGrn: false,
        cogsRecognition: 'ON_SALE',
        isDefault: true,
      },
      {
        code: 'PL_OUTRIGHT',
        name: 'Barang Dagang Beli Putus (Milik Sendiri)',
        ownership: 'OWNED',
        recognizeApOnGrn: true,
        cogsRecognition: 'ON_SALE',
        isDefault: false,
      },
      {
        code: 'PL_EVENT_PKG',
        name: 'Paket Wisata Quran & Program Event',
        ownership: 'NON_INVENTORY',
        recognizeApOnGrn: false,
        cogsRecognition: 'NONE',
        isDefault: false,
      },
      {
        code: 'PL_NON_INV',
        name: 'Jasa, Layanan & Non-Persediaan',
        ownership: 'NON_INVENTORY',
        recognizeApOnGrn: false,
        cogsRecognition: 'NONE',
        isDefault: false,
      },
    ];
  }, [productLinesQ.data?.items]);

  const defaultProductLineCode = useMemo(
    () => productLineOptions.find((x) => x.isDefault)?.code || 'PL_CONSIGNMENT',
    [productLineOptions],
  );

  const getProductLineBadge = (code?: string | null) => {
    const c = (code || 'PL_CONSIGNMENT').toUpperCase();
    const found = productLineOptions.find((x) => x.code.toUpperCase() === c);
    const own =
      found?.ownership ||
      (c === 'PL_OUTRIGHT' ? 'OWNED' : c === 'PL_CONSIGNMENT' ? 'CONSIGNMENT' : 'NON_INVENTORY');
    if (own === 'OWNED') {
      return {
        code: c,
        label: found?.name || 'Beli Putus (Milik Sendiri)',
        short: 'Beli Putus',
        cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
      };
    }
    if (own === 'CONSIGNMENT') {
      return {
        code: c,
        label: found?.name || 'Konsinyasi (Titipan)',
        short: 'Konsinyasi',
        cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
      };
    }
    return {
      code: c,
      label: found?.name || c,
      short: c.replace(/^PL_/, ''),
      cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
    };
  };

  const openNew = () => {
    setFeedback(null);
    setForm({
      entity_id: null,
      kode_produk: '',
      kode_barcode: '',
      kode_isbn: '',
      nama_produk: '',
      satuan: 'PCS',
      harga: 0,
      diskon: 0,
      hpp: 0,
      category: '',
      product_line_code: defaultProductLineCode,
      stock_classification: 'REGULAR',
      classification_locked: false,
      kode_suplier: '',
      nama_suplier: '',
      status_aktif: 'Y',
      image_url: '',
      kode_cabang: '',
      initial_qty: '',
    });
    setMode('form');
  };

  const openEdit = (p: Product) => {
    const prod = p as ProductWithSupplier;
    setFeedback(null);
    setSelectedProduct(p);
    setForm({
      entity_id: p.entity_id ?? null,
      kode_produk: p.kode_produk,
      kode_barcode: p.kode_barcode ?? '',
      kode_isbn: p.kode_isbn ?? '',
      nama_produk: p.nama_produk,
      satuan: p.satuan ?? 'PCS',
      harga: p.harga,
      diskon: p.diskon,
      hpp: p.hpp ?? 0,
      category: p.category ?? '',
      product_line_code: p.product_line_code || defaultProductLineCode,
      stock_classification: normalizeStockClassification(p.stock_classification),
      classification_locked: Boolean(p.classification_locked),
      kode_suplier: prod.kode_suplier ?? '',
      nama_suplier: prod.nama_suplier ?? '',
      status_aktif: p.status_aktif || 'Y',
      image_url: p.image_url ?? '',
      kode_cabang: '',
      initial_qty: '',
    });
    setMode('form');
  };

  const openSupplierLookup = () => {
    setSupplierSearch('');
    setSupplierModalOpen(true);
  };

  const handleSelectSupplier = (sup: SuplierRow) => {
    setForm((prev) => ({
      ...prev,
      kode_suplier: sup.kode_suplier,
      nama_suplier: sup.nama_suplier,
    }));
    setSupplierModalOpen(false);
  };

  const handleGenerateEan8 = async () => {
    setFeedback(null);
    setGeneratingBarcode(true);
    try {
      const res = await backofficeApi.getNextBarcode();
      setForm((prev) => ({ ...prev, kode_barcode: res.kode_barcode }));
      setFeedback({
        type: 'ok',
        text: `Barcode EAN-8 otomatis dibuat: ${res.kode_barcode} (melanjutkan kode terakhir di t_produk).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal generate barcode EAN-8.',
      });
    } finally {
      setGeneratingBarcode(false);
    }
  };

  const handleUploadFile = async (file: File | undefined) => {
    if (!file) return;
    const targetCode = form.kode_produk.trim() || `NEW-${Date.now()}`;
    setFeedback(null);
    setUploadingImage(true);
    try {
      const res = await backofficeApi.uploadProductImage(targetCode, file);
      setForm((prev) => ({ ...prev, image_url: res.image_url }));
      setFeedback({
        type: 'ok',
        text: `Foto produk berhasil diunggah (${res.image_url}). Klik Simpan untuk memastikan seluruh perubahan tersimpan.`,
      });
      void refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mengunggah gambar produk.' });
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async () => {
    if (!form.kode_produk.trim() || !form.nama_produk.trim()) {
      setFeedback({ type: 'err', text: 'Kode Produk dan Nama Produk wajib diisi.' });
      return;
    }
    setFeedback(null);
    setSaving(true);
    try {
      await backofficeApi.upsertProduct({
        entity_id: form.entity_id,
        kode_produk: form.kode_produk.trim(),
        kode_barcode: form.kode_barcode.trim(),
        kode_isbn: form.kode_isbn.trim(),
        nama_produk: form.nama_produk.trim(),
        satuan: form.satuan.trim() || 'PCS',
        harga: form.harga || 0,
        diskon: form.diskon || 0,
        hpp: form.hpp || 0,
        category: form.category.trim(),
        product_line_code: form.product_line_code || defaultProductLineCode,
        stock_classification: form.stock_classification || 'REGULAR',
        classification_locked: form.classification_locked,
        kode_suplier: form.kode_suplier.trim(),
        nama_suplier: form.nama_suplier.trim(),
        status_aktif: form.status_aktif,
        image_url: form.image_url.trim(),
        kode_cabang: form.kode_cabang.trim(),
        initial_qty: form.initial_qty !== '' ? Number(form.initial_qty) : undefined,
      });
      setFeedback({ type: 'ok', text: `Produk "${form.kode_produk}" berhasil disimpan.` });
      setMode('list');
      void refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan produk.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (p: Product) => {
    const next = p.status_aktif !== 'Y';
    try {
      await backofficeApi.setProductStatus(p.kode_produk, next);
      void refetch();
    } catch {
      // ignore
    }
  };

  const handlePrintTsplLabel = (p: Product) => {
    setLabelPrintTarget(p);
    setLabelPrintQty('2');
  };

  const confirmPrintTsplLabel = async () => {
    if (!labelPrintTarget) return;
    const qty = Math.max(1, Number(labelPrintQty) || 0);
    if (qty <= 0) return;
    const p = labelPrintTarget;
    setLabelPrintTarget(null);

    const res = await printBarcodeLabels([
      {
        kode_produk: p.kode_produk,
        kode_barcode: p.kode_barcode || p.kode_produk,
        nama_produk: p.nama_produk,
        harga: p.harga,
        qty,
      },
    ]);
    setFeedback({ type: 'ok', text: res.message });
    if (res.via === 'browser' && res.tspl) {
      setTsplPreview(res.tspl);
    }
  };

  const handleExportExcel = () => {
    const items = data?.items ?? [];
    if (items.length === 0) return;
    exportToExcel({
      title: 'Master Produk (t_produk)',
      subtitle: statusFilter ? `Filter Status: ${statusFilter}` : 'Semua Status Produk',
      fileName: 'master-produk',
      rows: items,
      columns: [
        { key: 'kode_produk', header: 'Kode Produk' },
        { key: 'kode_barcode', header: 'Kode Barcode', accessor: (p) => p.kode_barcode ?? '' },
        { key: 'nama_produk', header: 'Nama Produk' },
        { key: 'category', header: 'Kategori', accessor: (p) => p.category ?? '' },
        { key: 'product_line_code', header: 'Product Line', accessor: (p) => p.product_line_code || 'PL_CONSIGNMENT' },
        {
          key: 'stock_classification',
          header: 'Klasifikasi Stok',
          accessor: (p) => getStockClassificationMeta(p.stock_classification).shortLabel,
        },
        {
          key: 'nama_suplier',
          header: 'Supplier',
          accessor: (p) => (p as ProductWithSupplier).nama_suplier ?? '',
        },
        { key: 'harga', header: 'Harga', isMoney: true, align: 'right' },
        { key: 'diskon', header: 'Diskon %', isNumber: true, align: 'right' },
        { key: 'status_aktif', header: 'Status' },
      ],
    });
  };

  const columns: DataGridColumn<Product>[] = [
    {
      key: 'image_url',
      header: 'Foto',
      sortable: false,
      filterable: false,
      render: (p) => (
        <ProductImage
          src={p.image_url}
          alt={p.nama_produk}
          className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
        />
      ),
    },
    {
      key: 'kode_produk',
      header: 'Kode Produk',
      render: (p) => <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{p.kode_produk}</span>,
    },
    {
      key: 'kode_barcode',
      header: 'Kode Barcode (Scan)',
      accessor: (p) => p.kode_barcode ?? '',
      render: (p) => <span className="font-mono text-indigo-700 dark:text-indigo-400">{p.kode_barcode || '-'}</span>,
    },
    {
      key: 'nama_produk',
      header: 'Nama Produk',
      render: (p) => <span className="font-medium text-slate-900 dark:text-slate-100">{p.nama_produk}</span>,
    },
    {
      key: 'category',
      header: 'Kategori',
      accessor: (p) => p.category ?? '',
    },
    {
      key: 'product_line_code',
      header: 'Product Line',
      accessor: (p) => p.product_line_code || 'PL_CONSIGNMENT',
      render: (p) => {
        const badge = getProductLineBadge(p.product_line_code);
        return (
          <span
            title={`${badge.code} — ${badge.label}`}
            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold ${badge.cls}`}
          >
            {badge.short}
          </span>
        );
      },
    },
    {
      key: 'stock_classification',
      header: 'Klasifikasi',
      accessor: (p) => getStockClassificationMeta(p.stock_classification).shortLabel,
      render: (p) => {
        const meta = getStockClassificationMeta(p.stock_classification);
        return (
          <StatusBadge
            status={normalizeStockClassification(p.stock_classification)}
            trailingIcon={p.classification_locked ? 'lock' : undefined}
            title={
              p.classification_locked
                ? `${meta.description} (Terkunci manual — tidak ditimpa saat rekalibrasi FSN)`
                : meta.description
            }
          />
        );
      },
    },
    {
      key: 'entity_name',
      header: 'Cakupan PT',
      accessor: (p) => p.entity_name || 'Semua PT',
      render: (p) => <EntityScopeBadge entityName={p.entity_name} />,
    },
    {
      key: 'nama_suplier',
      header: 'Supplier',
      accessor: (p) => (p as ProductWithSupplier).nama_suplier ?? '',
      render: (p) => {
        const sup = (p as ProductWithSupplier).nama_suplier;
        return sup ? (
          <span className="text-slate-700 dark:text-slate-200">{sup}</span>
        ) : (
          <span className="text-slate-400">-</span>
        );
      },
    },
    {
      key: 'harga',
      header: 'Harga Jual',
      isMoney: true,
      align: 'right',
    },
    {
      key: 'diskon',
      header: 'Diskon Master',
      align: 'right',
      render: (p) => <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{p.diskon}%</span>,
    },
    {
      key: 'status_aktif',
      header: 'Status',
      align: 'center',
      render: (p) => <StatusBadge status={p.status_aktif} dot />,
    },
    {
      key: '_actions',
      header: 'Aksi',
      align: 'right',
      sortable: false,
      filterable: false,
      render: (p) => (
        <RowActionGroup
          extra={
            <ActionIconButton
              icon="barcode"
              tone="amber"
              title="Cetak Label Barcode TSPL (2 Kolom 33x15mm)"
              onClick={() => handlePrintTsplLabel(p)}
            />
          }
          onEdit={() => openEdit(p)}
          editTitle="Edit Produk"
          onToggleActive={() => void handleToggle(p)}
          isActive={p.status_aktif === 'Y'}
          toggleTitle={p.status_aktif === 'Y' ? 'Nonaktifkan Produk' : 'Aktifkan Produk'}
        />
      ),
    },
  ];

  const rows = useMemo(() => {
    const all = data?.items ?? [];
    return all.filter((p) => {
      if (classificationFilter && normalizeStockClassification(p.stock_classification) !== classificationFilter) {
        return false;
      }
      if (productLineFilter && (p.product_line_code || 'PL_CONSIGNMENT').toUpperCase() !== productLineFilter) {
        return false;
      }
      return true;
    });
  }, [data?.items, classificationFilter, productLineFilter]);

  return (
    <>
      <FormTemplateMaster
        title="Master Produk (frmProduk)"
        subtitle="Kelola katalog barang, kode_barcode (scan 100% akurat), harga jual, diskon master, dan cetak label TSPL 2 kolom 33×15 mm."
        rows={rows}
        columns={columns}
        getRowId={(p) => p.kode_produk}
        loading={isLoading}
        mode={mode}
        formTitle={form.kode_produk ? `Edit Produk: ${form.kode_produk}` : 'Tambah Produk Baru'}
        saving={saving}
        activeRow={selectedProduct}
        onSelectRow={setSelectedProduct}
        onAdd={openNew}
        onEdit={openEdit}
        onSave={() => void handleSave()}
        onCancel={() => setMode('list')}
        onRefresh={() => void refetch()}
        onExport={handleExportExcel}
        onPrint={selectedProduct ? () => void handlePrintTsplLabel(selectedProduct) : undefined}
        helpSummary="Master Produk mengelola data barang pada tabel t_produk. Scan cepat POS hanya mencocokkan kolom kode_barcode untuk barang aktif (status_aktif = 'Y')."
        helpSteps={[
          {
            title: 'Input Kode & Barcode EAN-8',
            description:
              'Klik tombol EAN-8 untuk membuat kode barcode internal otomatis melanjutkan nomor terakhir, atau scan/ketik barcode pabrikan.',
          },
          {
            title: 'Pilih Supplier & Harga',
            description:
              'Gunakan tombol Cari pada kolom Supplier untuk memilih pemasok resmi dari public.t_suplier dan atur harga/diskon master.',
          },
          {
            title: 'Cetak Label TSPL 33×15 mm',
            description:
              'Klik ikon Barcode pada baris produk untuk mencetak label 2 kolom (203 DPI) melalui Local Print Bridge.',
          },
        ]}
        toolbarRightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <CrudButton
              variant="indigoSoft"
              icon="fsn"
              onClick={() => setFsnModalOpen(true)}
              title="Atur parameter & hitung ulang klasifikasi FSN secara dinamis"
            >
              Rekalibrasi FSN
            </CrudButton>
            <select
              value={classificationFilter}
              onChange={(e) => setClassificationFilter(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100"
              title="Filter Klasifikasi Pergerakan Stok"
            >
              <option value="">Semua Klasifikasi</option>
              {STOCK_CLASSIFICATION_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.shortLabel}
                </option>
              ))}
            </select>
            <select
              value={productLineFilter}
              onChange={(e) => setProductLineFilter(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100"
            >
              <option value="">Semua Product Line</option>
              {productLineOptions.map((pl) => (
                <option key={pl.code} value={pl.code}>
                  {pl.code} ({pl.ownership === 'OWNED' ? 'Beli Putus' : pl.ownership === 'CONSIGNMENT' ? 'Konsinyasi' : 'Non-Stok'})
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100"
            >
              <option value="">Semua Status</option>
              <option value="Y">Aktif (Y)</option>
              <option value="N">Non-Aktif (N)</option>
            </select>
          </div>
        }
        feedbackBanner={
          feedback && (
            <FeedbackAlert
              tone={feedback.type === 'ok' ? 'success' : 'error'}
              onDismiss={() => setFeedback(null)}
            >
              {feedback.text}
            </FeedbackAlert>
          )
        }
        renderReport={() => (
          <ReportGridTab
            title="Rekap Katalog Produk"
            subtitle="Ringkasan jumlah item aktif dan kisaran harga katalog."
            summaries={[
              { label: 'Total Produk', value: String(rows.length) },
              { label: 'Produk Aktif', value: String(rows.filter((r) => r.status_aktif === 'Y').length) },
              { label: 'Memiliki Barcode', value: String(rows.filter((r) => Boolean(r.kode_barcode)).length) },
              {
                label: 'Rata-rata Harga',
                value: formatCurrency(rows.length ? rows.reduce((acc, r) => acc + r.harga, 0) / rows.length : 0),
              },
            ]}
            rows={rows}
            columns={columns.filter((c) => c.key !== '_actions')}
            getRowId={(p) => p.kode_produk}
            onExportCsv={handleExportExcel}
          />
        )}
        renderForm={() => (
          <div className="space-y-4 text-xs">
            {/* Foto Produk Upload & Preview (t_produk.image_url) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <ProductImage
                src={form.image_url}
                alt={form.nama_produk || 'Preview Produk'}
                className="w-28 h-24 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs"
              />
              <div className="flex-1 space-y-2 w-full">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-800 dark:text-slate-100">Foto / Gambar Produk</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Ditampilkan di Katalog Cepat POS &amp; Pencarian Produk. Jika kosong, otomatis memakai gambar default.
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={(e) => void handleUploadFile(e.target.files?.[0])}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-bold transition"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      {uploadingImage ? 'Mengunggah...' : 'Upload Foto'}
                    </button>
                    <button
                      type="button"
                      disabled={!form.image_url}
                      onClick={() => setForm({ ...form, image_url: '' })}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reset Default
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={form.image_url}
                  onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                  placeholder="Atau tempel URL gambar (/uploads/products/... atau https://...)"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Kode Produk *</label>
                <input
                  required
                  value={form.kode_produk}
                  onChange={(e) => setForm({ ...form, kode_produk: e.target.value })}
                  placeholder="BK-001"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">
                    Kode Barcode (Scan POS 100%)
                  </label>
                  {form.kode_barcode.trim().length > 0 && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${isValidEan8(form.kode_barcode)
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                        }`}
                    >
                      {isValidEan8(form.kode_barcode) ? 'EAN-8 Valid' : 'Custom / Non-EAN8'}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <input
                    value={form.kode_barcode}
                    onChange={(e) => setForm({ ...form, kode_barcode: e.target.value })}
                    placeholder="20004224"
                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                  />
                  <button
                    type="button"
                    disabled={generatingBarcode}
                    onClick={() => void handleGenerateEan8()}
                    title="Generate barcode EAN-8 otomatis melanjutkan kode terakhir di t_produk"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3 py-2 text-xs font-bold shrink-0 transition"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {generatingBarcode ? '...' : 'EAN-8'}
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Produk *</label>
              <input
                required
                value={form.nama_produk}
                onChange={(e) => setForm({ ...form, nama_produk: e.target.value })}
                placeholder="Al-Qur'an Syaamil Tikrar A5"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>

            <EntityScopeSelector
              value={form.entity_id}
              onChange={(entity_id) => setForm((prev) => ({ ...prev, entity_id }))}
              helperText='Pilih "Semua PT" untuk katalog bersama Holding, atau pilih PT tertentu agar produk ini hanya tampil di kasir PT tersebut.'
            />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">Harga Jual</label>
                <MoneyInput value={form.harga} onChange={(v) => setForm({ ...form, harga: v })} />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">Diskon Master (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={form.diskon}
                  onChange={(e) => setForm({ ...form, diskon: Number(e.target.value) || 0 })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-right tabular-nums"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">Satuan</label>
                <input
                  value={form.satuan}
                  onChange={(e) => setForm({ ...form, satuan: e.target.value })}
                  placeholder="PCS"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {/* Kategori, Klasifikasi Pergerakan Stok & Lookup Supplier (public.t_suplier) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">Kategori</label>
                <input
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  placeholder="Buku / Mushaf"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                  Klasifikasi Pergerakan Stok *
                </label>
                <select
                  value={form.stock_classification}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      stock_classification: e.target.value,
                      classification_locked: true,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {STOCK_CLASSIFICATION_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <label className="mt-1.5 inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.classification_locked}
                    onChange={(e) => setForm({ ...form, classification_locked: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <Lock className="h-3 w-3 text-amber-600" />
                  Kunci manual (jangan timpa saat Rekalibrasi FSN)
                </label>
                <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                  {getStockClassificationMeta(form.stock_classification).description}
                </p>
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                  Product Line (Perlakuan Akuntansi)
                </label>
                <select
                  value={form.product_line_code}
                  onChange={(e) => setForm({ ...form, product_line_code: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-semibold"
                >
                  {productLineOptions.map((pl) => (
                    <option key={pl.code} value={pl.code}>
                      {pl.code} — {pl.name}
                    </option>
                  ))}
                </select>
                <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                  {(() => {
                    const sel = productLineOptions.find((x) => x.code === form.product_line_code);
                    if (!sel) return 'Menentukan akun Persediaan, HPP, dan AP saat auto-post transaksi.';
                    if (sel.ownership === 'CONSIGNMENT') {
                      return `Titipan Konsinyasi: GRN/IR tanpa utang supplier; HPP & Hak Setor (5101.02 / 2101.02) diakui (${sel.cogsRecognition}).`;
                    }
                    if (sel.ownership === 'OWNED') {
                      return 'Beli Putus (Milik Sendiri): GRN menambah Persediaan (1301.01) & AP (2101.01); POS memotong 1301.01 ke 5101.01.';
                    }
                    return 'Non-Persediaan / Paket Event: Tidak memengaruhi saldo persediaan barang dagang.';
                  })()}
                </p>
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                  Supplier (t_suplier)
                </label>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <input
                      readOnly
                      value={
                        form.nama_suplier
                          ? form.kode_suplier
                            ? `${form.nama_suplier} (${form.kode_suplier})`
                            : form.nama_suplier
                          : ''
                      }
                      onClick={openSupplierLookup}
                      placeholder="Pilih supplier dari tabel t_suplier..."
                      className="w-full cursor-pointer rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3 pr-8 py-2 text-sm"
                    />
                    {(form.nama_suplier || form.kode_suplier) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setForm({ ...form, kode_suplier: '', nama_suplier: '' });
                        }}
                        title="Kosongkan Supplier"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={openSupplierLookup}
                    title="Cari Supplier (Lookup t_suplier)"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 text-xs font-bold shrink-0 transition"
                  >
                    <Search className="h-3.5 w-3.5" />
                    Cari
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">Kode Cabang (Stok)</label>
                <input
                  value={form.kode_cabang}
                  onChange={(e) => setForm({ ...form, kode_cabang: e.target.value })}
                  placeholder="OUT01 / PAM01"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">Stok Awal</label>
                <input
                  type="number"
                  value={form.initial_qty}
                  onChange={(e) => setForm({ ...form, initial_qty: e.target.value })}
                  placeholder="50"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>
          </div>
        )}
      />

      {/* Modal Cetak Label Barcode TSPL (pengganti window.prompt) */}
      <ModalDialog
        open={Boolean(labelPrintTarget)}
        onClose={() => setLabelPrintTarget(null)}
        title="Cetak Label Barcode TSPL"
        subtitle="2 Kolom 33×15 mm (203 DPI) melalui Local Print Bridge"
        icon="barcode"
        iconTone="amber"
        size="sm"
        footer={
          <>
            <CrudButton variant="secondary" icon="cancel" onClick={() => setLabelPrintTarget(null)}>
              Batal
            </CrudButton>
            <CrudButton variant="primary" icon="print" onClick={() => void confirmPrintTsplLabel()}>
              Cetak Label
            </CrudButton>
          </>
        }
      >
        {labelPrintTarget && (
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3">
              <div className="font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-400">
                {labelPrintTarget.kode_barcode || labelPrintTarget.kode_produk}
              </div>
              <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                {labelPrintTarget.nama_produk}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                Harga: {formatCurrency(labelPrintTarget.harga)}
              </div>
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                Jumlah Label yang Dicetak
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={labelPrintQty}
                onChange={(e) => setLabelPrintQty(e.target.value)}
                autoFocus
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-bold text-right tabular-nums"
              />
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Modal Rekalibrasi & Parameter FSN Dinamis */}
      <FSNRecalculateModal
        open={fsnModalOpen}
        onClose={() => setFsnModalOpen(false)}
        onApplied={(msg) => {
          setFeedback({ type: 'ok', text: msg });
          void refetch();
        }}
      />

      {/* Lookup Modal Supplier (public.t_suplier) */}
      {supplierModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSupplierModalOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  Lookup Supplier (public.t_suplier)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSupplierModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-2.5">
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={supplierSearch}
                  onChange={(e) => setSupplierSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setSupplierModalOpen(false);
                    if (e.key === 'Enter' && filteredSuppliers.length === 1) {
                      handleSelectSupplier(filteredSuppliers[0]);
                    }
                  }}
                  placeholder="Cari kode, nama supplier, kota, PIC, atau telepon..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showInactiveSuppliers}
                    onChange={(e) => setShowInactiveSuppliers(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Tampilkan supplier non-aktif
                </label>
                <button
                  type="button"
                  onClick={() => void suppliersQ.refetch()}
                  className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                >
                  Muat Ulang
                </button>
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {suppliersQ.isLoading ? (
                <div className="p-6 text-center text-xs text-slate-500">Memuat data dari public.t_suplier...</div>
              ) : filteredSuppliers.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Supplier tidak ditemukan di tabel <span className="font-mono">t_suplier</span>.
                </div>
              ) : (
                filteredSuppliers.map((sup) => {
                  const isSelected =
                    (form.kode_suplier !== '' && form.kode_suplier === sup.kode_suplier) ||
                    (form.kode_suplier === '' && form.nama_suplier === sup.nama_suplier);
                  const meta = [
                    sup.kota_suplier,
                    sup.kontak_suplier ? `PIC: ${sup.kontak_suplier}` : '',
                    sup.telepon_suplier,
                  ]
                    .filter(Boolean)
                    .join(' • ');

                  return (
                    <button
                      key={sup.kode_suplier}
                      type="button"
                      onClick={() => handleSelectSupplier(sup)}
                      className={`w-full text-left px-5 py-2.5 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/40 flex items-center justify-between gap-3 transition ${isSelected ? 'bg-indigo-50/70 dark:bg-indigo-950/35' : ''
                        }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {sup.nama_suplier}
                          </span>
                          {sup.is_active === false && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-200 dark:bg-slate-800 text-slate-500">
                              Non-Aktif
                            </span>
                          )}
                        </div>
                        {meta && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{meta}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {sup.kode_suplier}
                        </span>
                        {isSelected && <Check className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-5 py-2.5 flex justify-between items-center border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900">
              <span className="text-[11px] text-slate-500">
                Menampilkan {filteredSuppliers.length} dari {suppliersQ.data?.items?.length ?? 0} supplier
              </span>
              <button
                type="button"
                onClick={() => setSupplierModalOpen(false)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-1.5 text-xs font-semibold"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TSPL Preview Modal when Local Print Bridge is offline */}
      {tsplPreview && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 dark:border-slate-800">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Preview Perintah TSPL (2 Kolom 33×15 mm · 203 DPI)
              </span>
              <button
                type="button"
                onClick={() => setTsplPreview(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <pre className="p-4 text-[11px] font-mono bg-slate-950 text-emerald-300 overflow-x-auto max-h-80">
              {tsplPreview}
            </pre>
            <div className="px-5 py-3 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(tsplPreview);
                  setFeedback({ type: 'ok', text: 'Perintah TSPL disalin ke clipboard.' });
                }}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-1.5 text-xs font-bold"
              >
                Salin TSPL
              </button>
              <button
                type="button"
                onClick={() => setTsplPreview(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-1.5 text-xs font-semibold"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}