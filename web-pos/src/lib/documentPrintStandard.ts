import type {
  OrgBranchOption,
  OrgEntityOption,
  OrgHierarchyResult,
  OrgOutletOption,
  OrgTenantOption,
  TenantBranding,
  WarehouseItem,
} from './backofficeApi';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export type PaperFormat = 'A4_PORTRAIT' | 'A4_LANDSCAPE' | 'A5_LANDSCAPE' | 'A5_ROTATED';
export type PrintDensity = 'normal' | 'compact';

export interface DocumentLetterhead {
  tenantName?: string;
  entityName?: string;
  entityLegalName?: string;
  npwp?: string;
  branchName?: string;
  outletName?: string;
  outletCode?: string;
  warehouseName?: string;
  address?: string;
  phone?: string;
  logoUrl?: string;
  scopeBadge?: string;
}

export interface DocumentSignatureBlock {
  role: string;
  name?: string;
  subtitle?: string;
}

export interface DocumentQRCodeBlock {
  value: string;
  label?: string;
  caption?: string;
}

export interface DocumentCalloutBlock {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  title: string;
  message: string;
}

export interface PrintableDocument {
  id: string;
  title: string;
  subtitle?: string;
  docNumber?: string;
  docDate?: string;
  statusBadge?: string;
  preferredPaper?: PaperFormat;
  pdfFileName?: string;
  letterhead?: DocumentLetterhead;
  qrCode?: DocumentQRCodeBlock;
  callout?: DocumentCalloutBlock;
  meta?: { label: string; value: string }[];
  columns: { key: string; label: string; align?: 'left' | 'right' | 'center'; width?: string }[];
  rows: Record<string, string | number>[];
  totals?: { label: string; value: string; bold?: boolean }[];
  signatures?: DocumentSignatureBlock[];
  footerNote?: string;
}

export interface LetterheadLookupTarget {
  entityId?: number | null;
  branchId?: number | null;
  outletId?: number | null;
  outletCode?: string | null;
  warehouseId?: number | null;
  warehouse?: WarehouseItem | null;
  warehouses?: WarehouseItem[];
}

export interface PrintStudioPrefs {
  showLetterhead: boolean;
  showSignatures: boolean;
  density: PrintDensity;
}

const PRINT_PREFS_KEY = 'syspro-print-studio-prefs-v1';

export function loadPrintStudioPrefs(): PrintStudioPrefs {
  try {
    const raw = localStorage.getItem(PRINT_PREFS_KEY);
    if (!raw) return { showLetterhead: true, showSignatures: true, density: 'normal' };
    const parsed = JSON.parse(raw) as Partial<PrintStudioPrefs>;
    return {
      showLetterhead: parsed.showLetterhead !== false,
      showSignatures: parsed.showSignatures !== false,
      density: parsed.density === 'compact' ? 'compact' : 'normal',
    };
  } catch {
    return { showLetterhead: true, showSignatures: true, density: 'normal' };
  }
}

export function savePrintStudioPrefs(prefs: PrintStudioPrefs): void {
  try {
    localStorage.setItem(PRINT_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function resolveSuggestedPaper(
  documents: PrintableDocument[],
  fallback: PaperFormat = 'A4_PORTRAIT',
): PaperFormat {
  const first = documents[0];
  if (first?.preferredPaper) return first.preferredPaper;
  if (first && first.columns.length >= 8 && fallback === 'A4_PORTRAIT') {
    return 'A4_LANDSCAPE';
  }
  return fallback;
}

export function sanitizePrintFileName(raw?: string): string {
  const clean = (raw || 'SYSPro_Dokumen')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 96);
  return clean || 'SYSPro_Dokumen';
}

function normalizeLogoUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '/syaamil-group-logo.svg';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  if (trimmed.startsWith('/uploads/')) {
    return API_BASE ? `${API_BASE}${trimmed}` : trimmed;
  }
  return trimmed;
}

/**
 * Canonical Organization Letterhead Resolver for SYSPro Enterprise Document Print Standard.
 * Resolves cascading organizational identity: Outlet/Store -> Branch -> Entity (PT) -> Tenant (Holding).
 * Ensures every printed report/form clearly states which Holding, PT, Branch, and Outlet/Warehouse issued it.
 */
export function resolveDocumentLetterhead(
  org: Partial<OrgHierarchyResult> | undefined | null,
  branding: Partial<TenantBranding> | undefined | null,
  target?: LetterheadLookupTarget,
): DocumentLetterhead {
  const tenants: OrgTenantOption[] = org?.tenants ?? [];
  const entities: OrgEntityOption[] = org?.entities ?? [];
  const branches: OrgBranchOption[] = org?.branches ?? [];
  const outlets: OrgOutletOption[] = org?.outlets ?? [];

  const matchedWh: WarehouseItem | undefined =
    target?.warehouse ??
    (target?.warehouseId ? target?.warehouses?.find((w) => w.warehouse_id === target.warehouseId) : undefined);

  const outletId = target?.outletId ?? matchedWh?.outlet_id ?? null;
  const outletCode = (target?.outletCode ?? matchedWh?.outlet_code ?? '').trim().toLowerCase();

  const outlet =
    (outletId ? outlets.find((o) => o.outlet_id === outletId) : undefined) ??
    (outletCode ? outlets.find((o) => o.outlet_code.trim().toLowerCase() === outletCode) : undefined);

  const branchId = target?.branchId ?? outlet?.branch_id ?? matchedWh?.branch_id ?? null;
  const branch = branchId ? branches.find((b) => b.branch_id === branchId) : undefined;

  const entityId = target?.entityId ?? outlet?.entity_id ?? branch?.entity_id ?? matchedWh?.entity_id ?? null;
  const entity =
    (entityId ? entities.find((e) => e.entity_id === entityId) : undefined) ??
    (entities.length === 1 ? entities[0] : undefined);

  const tenant =
    (entity?.tenant_id ? tenants.find((t) => t.tenant_id === entity.tenant_id) : undefined) ??
    tenants[0];

  const tenantName =
    tenant?.brand_name?.trim() ||
    tenant?.tenant_name?.trim() ||
    branding?.brand_name?.trim() ||
    branding?.tenant_name?.trim() ||
    'Syaamil Group';

  const entityName = entity?.entity_name?.trim() || matchedWh?.entity_name?.trim() || undefined;
  const entityLegalName = entity?.legal_name?.trim() || undefined;
  const npwp = entity?.npwp?.trim() || undefined;
  const branchName = branch?.branch_name?.trim() || matchedWh?.branch_name?.trim() || undefined;
  const outletName = outlet?.outlet_name?.trim() || matchedWh?.outlet_name?.trim() || undefined;
  const resolvedOutletCode = outlet?.outlet_code?.trim() || matchedWh?.outlet_code?.trim() || undefined;
  const warehouseName = matchedWh
    ? `${matchedWh.warehouse_code} — ${matchedWh.warehouse_name}`
    : undefined;

  const address =
    outlet?.alamat?.trim() ||
    matchedWh?.address?.trim() ||
    entity?.alamat?.trim() ||
    undefined;

  const phone =
    outlet?.phone?.trim() ||
    matchedWh?.phone?.trim() ||
    entity?.phone?.trim() ||
    undefined;

  const logoUrl = normalizeLogoUrl(
    outlet?.logo_url || entity?.logo_url || tenant?.logo_url || branding?.logo_url,
  );

  const scopeBadge = outletName
    ? outlet?.outlet_type?.toUpperCase() === 'PAMERAN'
      ? 'UNIT PAMERAN / EVENT'
      : 'UNIT TOKO / OUTLET'
    : warehouseName
      ? 'UNIT GUDANG / WMS'
      : branchName
        ? 'KANTOR CABANG'
        : entityName
          ? 'ENTITAS / PT'
          : 'HOLDING / KANTOR PUSAT';

  return {
    tenantName,
    entityName,
    entityLegalName,
    npwp,
    branchName,
    outletName,
    outletCode: resolvedOutletCode,
    warehouseName,
    address,
    phone,
    logoUrl,
    scopeBadge,
  };
}

export function formatPrintTimestampWIB(date = new Date()): string {
  try {
    return (
      new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(date) + ' WIB'
    );
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ') + ' WIB';
  }
}

export interface TablePrintColumn<T> {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  width?: string;
  isMoney?: boolean;
  isNumber?: boolean;
  accessor?: (row: T, index: number) => string | number | null | undefined;
}

export interface BuildTablePrintableDocOptions<T> {
  id: string;
  title: string;
  subtitle?: string;
  docNumber?: string;
  docDate?: string;
  statusBadge?: string;
  pdfFileName?: string;
  preferredPaper?: PaperFormat;
  letterhead?: DocumentLetterhead;
  qrCode?: DocumentQRCodeBlock;
  callout?: DocumentCalloutBlock;
  meta?: { label: string; value: string }[];
  columns: TablePrintColumn<T>[];
  rows: T[];
  includeRowNumbers?: boolean;
  totals?: { label: string; value: string; bold?: boolean }[];
  signatures?: DocumentSignatureBlock[];
  footerNote?: string;
}

const idrFmt = new Intl.NumberFormat('id-ID');

/**
 * Universal converter to build a standardized PrintableDocument from any tabular dataset.
 * Automatically handles row numbering, IDR/numeric formatting, and landscape suggestion for wide tables.
 */
export function buildTablePrintableDoc<T extends Record<string, unknown>>(
  opts: BuildTablePrintableDocOptions<T>,
): PrintableDocument {
  const withNo = opts.includeRowNumbers !== false;
  const cols: PrintableDocument['columns'] = [
    ...(withNo ? [{ key: '__no', label: 'No', align: 'center' as const, width: '34px' }] : []),
    ...opts.columns.map((c) => ({
      key: c.key,
      label: c.label,
      align: c.align ?? (c.isMoney || c.isNumber ? ('right' as const) : ('left' as const)),
      width: c.width,
    })),
  ];

  const mappedRows: Record<string, string | number>[] = opts.rows.map((row, idx) => {
    const out: Record<string, string | number> = withNo ? { __no: idx + 1 } : {};
    for (const c of opts.columns) {
      const raw = c.accessor ? c.accessor(row, idx) : (row[c.key] as string | number | null | undefined);
      if (raw === null || raw === undefined || raw === '') {
        out[c.key] = '—';
      } else if (c.isMoney && typeof raw === 'number' && Number.isFinite(raw)) {
        out[c.key] = `Rp ${idrFmt.format(Math.round(raw))}`;
      } else if (c.isNumber && typeof raw === 'number' && Number.isFinite(raw)) {
        out[c.key] = idrFmt.format(raw);
      } else {
        out[c.key] = typeof raw === 'number' ? raw : String(raw);
      }
    }
    return out;
  });

  return {
    id: opts.id,
    title: opts.title,
    subtitle: opts.subtitle,
    docNumber: opts.docNumber,
    docDate: opts.docDate || new Date().toISOString().slice(0, 10),
    statusBadge: opts.statusBadge,
    pdfFileName: opts.pdfFileName || sanitizePrintFileName(opts.docNumber || opts.title),
    preferredPaper: opts.preferredPaper ?? (cols.length >= 7 ? 'A4_LANDSCAPE' : 'A4_PORTRAIT'),
    letterhead: opts.letterhead,
    qrCode: opts.qrCode,
    callout: opts.callout,
    meta: opts.meta,
    columns: cols,
    rows: mappedRows,
    totals: opts.totals,
    signatures: opts.signatures,
    footerNote: opts.footerNote,
  };
}
