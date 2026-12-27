import type { ExecutiveBIOverview } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';

export function buildExecutiveBriefPrintDoc(ov: ExecutiveBIOverview): PrintableDocument {
  return {
    id: `exec-bi-${ov.start_date}-${ov.end_date}`,
    title: 'RINGKASAN EKSEKUTIF ERP & BI COMMAND CENTER',
    docNumber: `BI-${ov.end_date.replace(/-/g, '')}`,
    docDate: ov.end_date,
    statusBadge: `${ov.start_date} s/d ${ov.end_date}`,
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `EXECUTIVE-BRIEF-${ov.end_date}.pdf`,
    meta: [
      { label: 'Total Omzet (POS + B2B)', value: formatCurrency(ov.total_revenue) },
      { label: 'Porsi B2B', value: `${ov.b2b_share_pct.toFixed(1)}%` },
      { label: 'Nilai Persediaan WMS', value: formatCurrency(ov.inventory_value) },
      { label: 'Drift Stok POS vs WMS', value: `${ov.pos_wms_drift_count} SKU` },
    ],
    columns: [
      { key: 'entity', label: 'Entitas (PT)' },
      { key: 'pos', label: 'Omzet POS', align: 'right' },
      { key: 'b2b', label: 'Omzet B2B', align: 'right' },
      { key: 'tot', label: 'Total Omzet', align: 'right' },
      { key: 'ar', label: 'Piutang Open', align: 'right' },
      { key: 'ap', label: 'Utang Open', align: 'right' },
      { key: 'inv', label: 'Nilai Stok', align: 'right' },
    ],
    rows: ov.entities.map((e) => ({
      entity: e.entity_name,
      pos: formatCurrency(e.pos_revenue),
      b2b: formatCurrency(e.b2b_revenue),
      tot: formatCurrency(e.total_revenue),
      ar: formatCurrency(e.ar_open),
      ap: formatCurrency(e.ap_open),
      inv: formatCurrency(e.inventory_value),
    })),
    totals: [
      { label: 'Total Piutang (AR Open)', value: formatCurrency(ov.total_ar_open) },
      { label: 'Total Utang (AP Open)', value: formatCurrency(ov.total_ap_open) },
      { label: 'TOTAL OMZET PERIODE', value: formatCurrency(ov.total_revenue), bold: true },
    ],
    signatures: [
      { role: 'Group Controller', name: '-' },
      { role: 'Direktur Utama', name: '-' },
    ],
    footerNote: `Alerts aktif: ${ov.alerts.length} | Pending Approval: ${ov.pending_approvals} | Lot Exp <=30h: ${ov.expiring_lots_30d} | SKU < Min: ${ov.shortage_skus}`,
  };
}
