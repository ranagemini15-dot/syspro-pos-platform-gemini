import { getAppTodayIso } from './regional';
import type {
  OrgAddressItem,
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
  email?: string;
  website?: string;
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
  /** Optional key matching DOCUMENT_TEMPLATE_CATALOG (e.g. EVENT_MANAGEMENT_BRIEF) for Document Designer customization. */
  templateKey?: string;
  /** Optional runtime placeholder values for {{var}} interpolation when customized in Document Designer. */
  templateVars?: Record<string, string>;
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

function formatFullAddressParts(parts: {
  line1?: string | null;
  line2?: string | null;
  kelurahan?: string | null;
  kecamatan?: string | null;
  city?: string | null;
  province?: string | null;
  postalCode?: string | null;
}): string | undefined {
  const street = [parts.line1, parts.line2, parts.kelurahan, parts.kecamatan]
    .map((v) => (v || '').trim())
    .filter(Boolean)
    .join(', ');
  const region = [parts.city, parts.province].map((v) => (v || '').trim()).filter(Boolean).join(', ');
  const zip = (parts.postalCode || '').trim();
  const combined = [street, region].filter(Boolean).join(', ');
  if (!combined) return undefined;
  return zip ? `${combined} ${zip}` : combined;
}

function findPrimaryOrgAddress(
  addresses: OrgAddressItem[],
  level: 'TENANT' | 'ENTITY' | 'BRANCH' | 'OUTLET',
  ownerId?: number | null,
): OrgAddressItem | undefined {
  if (!ownerId || ownerId <= 0 || addresses.length === 0) return undefined;
  return (
    addresses.find((a) => a.owner_level === level && a.owner_id === ownerId && a.is_primary && a.is_active) ??
    addresses.find((a) => a.owner_level === level && a.owner_id === ownerId && a.is_active)
  );
}

/**
 * Safely merges a document-specific letterhead override onto the auto-resolved org letterhead
 * without clobbering populated fields with undefined or empty strings.
 */
export function mergeDocumentLetterhead(
  base: DocumentLetterhead,
  override?: DocumentLetterhead | null,
): DocumentLetterhead {
  if (!override) return base;
  const pick = (a?: string, b?: string) => (a && a.trim() ? a : b);
  return {
    tenantName: pick(override.tenantName, base.tenantName),
    entityName: pick(override.entityName, base.entityName),
    entityLegalName: pick(override.entityLegalName, base.entityLegalName),
    npwp: pick(override.npwp, base.npwp),
    branchName: pick(override.branchName, base.branchName),
    outletName: pick(override.outletName, base.outletName),
    outletCode: pick(override.outletCode, base.outletCode),
    warehouseName: pick(override.warehouseName, base.warehouseName),
    address: pick(override.address, base.address),
    phone: pick(override.phone, base.phone),
    email: pick(override.email, base.email),
    website: pick(override.website, base.website),
    logoUrl: pick(override.logoUrl, base.logoUrl),
    scopeBadge: pick(override.scopeBadge, base.scopeBadge),
  };
}

/**
 * Canonical Organization Letterhead Resolver for SYSPro Enterprise Document Print Standard.
 * Priority for Kop Surat Address, Contact & Logo (per ERP Operational Standard):
 *   1. Branch (Cabang aktif / ter-scope) — DIUTAMAKAN
 *   2. Entity / PT (jika Branch belum ada atau alamat kosong)
 *   3. Tenant / Holding (jika Entity belum ada atau alamat kosong)
 *   4. Outlet / Warehouse (fallback terakhir)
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
  const addresses: OrgAddressItem[] = org?.addresses ?? [];

  const matchedWh: WarehouseItem | undefined =
    target?.warehouse ??
    (target?.warehouseId ? target?.warehouses?.find((w) => w.warehouse_id === target.warehouseId) : undefined);

  const outletId = target?.outletId ?? matchedWh?.outlet_id ?? null;
  const outletCode = (target?.outletCode ?? matchedWh?.outlet_code ?? '').trim().toLowerCase();

  const outlet =
    (outletId ? outlets.find((o) => o.outlet_id === outletId) : undefined) ??
    (outletCode ? outlets.find((o) => o.outlet_code.trim().toLowerCase() === outletCode) : undefined);

  // Resolve Branch (explicit target -> outlet's branch -> primary active branch with address -> first active branch)
  const branchId = target?.branchId ?? outlet?.branch_id ?? matchedWh?.branch_id ?? null;
  const branch =
    (branchId ? branches.find((b) => b.branch_id === branchId) : undefined) ??
    branches.find((b) => b.is_active !== false && Boolean(b.alamat?.trim())) ??
    branches.find((b) => b.is_active !== false) ??
    branches[0];

  const entityId = target?.entityId ?? branch?.entity_id ?? outlet?.entity_id ?? matchedWh?.entity_id ?? null;
  const entity =
    (entityId ? entities.find((e) => e.entity_id === entityId) : undefined) ??
    entities.find((e) => e.is_active !== false && Boolean(e.alamat?.trim())) ??
    entities.find((e) => e.is_active !== false) ??
    entities[0];

  const tenant =
    (entity?.tenant_id ? tenants.find((t) => t.tenant_id === entity.tenant_id) : undefined) ??
    (branch?.tenant_id ? tenants.find((t) => t.tenant_id === branch.tenant_id) : undefined) ??
    tenants[0];

  const tenantName =
    tenant?.brand_name?.trim() ||
    tenant?.tenant_name?.trim() ||
    branding?.brand_name?.trim() ||
    branding?.tenant_name?.trim() ||
    'Syaamil Group';

  const entityName = entity?.entity_name?.trim() || matchedWh?.entity_name?.trim() || undefined;
  const entityLegalName =
    entity?.legal_name?.trim() || tenant?.legal_name?.trim() || branding?.legal_name?.trim() || undefined;
  const npwp = entity?.npwp?.trim() || tenant?.npwp?.trim() || branding?.npwp?.trim() || undefined;
  const branchName = branch?.branch_name?.trim() || matchedWh?.branch_name?.trim() || undefined;
  const outletName = outlet?.outlet_name?.trim() || matchedWh?.outlet_name?.trim() || undefined;
  const resolvedOutletCode = outlet?.outlet_code?.trim() || matchedWh?.outlet_code?.trim() || undefined;
  const warehouseName = matchedWh
    ? `${matchedWh.warehouse_code} — ${matchedWh.warehouse_name}`
    : undefined;

  // Lookup primary structured rows in t_org_address for each org level
  const branchAddrRow = findPrimaryOrgAddress(addresses, 'BRANCH', branch?.branch_id);
  const entityAddrRow = findPrimaryOrgAddress(addresses, 'ENTITY', entity?.entity_id);
  const tenantAddrRow = findPrimaryOrgAddress(addresses, 'TENANT', tenant?.tenant_id);
  const outletAddrRow = findPrimaryOrgAddress(addresses, 'OUTLET', outlet?.outlet_id);

  const branchAddress =
    formatFullAddressParts({
      line1: branchAddrRow?.address_line1 || branch?.alamat,
      line2: branchAddrRow?.address_line2,
      kelurahan: branchAddrRow?.kelurahan,
      kecamatan: branchAddrRow?.kecamatan,
      city: branchAddrRow?.city || branch?.kota,
      province: branchAddrRow?.province || branch?.provinsi,
      postalCode: branchAddrRow?.postal_code || branch?.kode_pos,
    });
  const entityAddress =
    formatFullAddressParts({
      line1: entityAddrRow?.address_line1 || entity?.alamat,
      line2: entityAddrRow?.address_line2,
      kelurahan: entityAddrRow?.kelurahan,
      kecamatan: entityAddrRow?.kecamatan,
      city: entityAddrRow?.city || entity?.kota,
      province: entityAddrRow?.province || entity?.provinsi,
      postalCode: entityAddrRow?.postal_code || entity?.kode_pos,
    });
  const tenantAddress =
    formatFullAddressParts({
      line1: tenantAddrRow?.address_line1 || tenant?.alamat || branding?.alamat,
      line2: tenantAddrRow?.address_line2,
      kelurahan: tenantAddrRow?.kelurahan,
      kecamatan: tenantAddrRow?.kecamatan,
      city: tenantAddrRow?.city || tenant?.kota || branding?.kota,
      province: tenantAddrRow?.province || tenant?.provinsi || branding?.provinsi,
      postalCode: tenantAddrRow?.postal_code || tenant?.kode_pos || branding?.kode_pos,
    });
  const outletAddress =
    formatFullAddressParts({
      line1: outletAddrRow?.address_line1 || outlet?.alamat || matchedWh?.address,
      line2: outletAddrRow?.address_line2,
      kelurahan: outletAddrRow?.kelurahan,
      kecamatan: outletAddrRow?.kecamatan,
      city: outletAddrRow?.city || outlet?.kota,
      province: outletAddrRow?.province || outlet?.provinsi,
      postalCode: outletAddrRow?.postal_code || outlet?.kode_pos,
    });

  // Strict priority: Branch (primary) -> Entity (PT) -> Tenant (Holding) -> Outlet/Warehouse
  const address = branchAddress || entityAddress || tenantAddress || outletAddress || undefined;

  const phone =
    branchAddrRow?.phone?.trim() ||
    branch?.phone?.trim() ||
    entityAddrRow?.phone?.trim() ||
    entity?.phone?.trim() ||
    tenantAddrRow?.phone?.trim() ||
    tenant?.phone?.trim() ||
    branding?.phone?.trim() ||
    outletAddrRow?.phone?.trim() ||
    outlet?.phone?.trim() ||
    matchedWh?.phone?.trim() ||
    undefined;

  const email =
    branchAddrRow?.email?.trim() ||
    branch?.email?.trim() ||
    entityAddrRow?.email?.trim() ||
    entity?.email?.trim() ||
    tenantAddrRow?.email?.trim() ||
    tenant?.email?.trim() ||
    branding?.email?.trim() ||
    outletAddrRow?.email?.trim() ||
    outlet?.email?.trim() ||
    undefined;

  const website =
    entity?.website?.trim() ||
    tenant?.website?.trim() ||
    branding?.website?.trim() ||
    undefined;

  const logoUrl = normalizeLogoUrl(
    branch?.logo_url || entity?.logo_url || tenant?.logo_url || branding?.logo_url || outlet?.logo_url,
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
    email,
    website,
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
    docDate: opts.docDate || getAppTodayIso(),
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
