import type { SupplierStockSalesProductRow } from './backoffice/scmApi';

function xmlEscape(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatXmlNum(val: number, maxDecimals = 4): string {
  if (!Number.isFinite(val)) return '0';
  const rounded = Number(val.toFixed(maxDecimals));
  return String(rounded);
}

/**
 * Generates a .NET DataSet.ReadXml()-compatible XML payload matching the legacy ERP
 * `file_xml_pameran_ButtonClick` importer:
 * - Root: <NewDataSet> -> flat <Table> rows so ds_import.Tables(0) loads directly
 * - Mandatory columns: status_pajak, kode_barang, qty_all, disc_avg (0..100 scale)
 * - Additional columns: nama_barang, kode_suplier, nama_suplier, harga_jual, omzet_kotor,
 *   diskon_rp, omzet_bersih, hpp, qty_grn, stok_saat_ini
 */
export function buildERPSalesXmlString(items: SupplierStockSalesProductRow[]): string {
  const rowsXml = items
    .map((it) => {
      const statusPajak = (it.status_pajak || 'E').trim().toUpperCase();
      const kodeBarang = (it.kode_produk || '').trim();
      const qtyAll = formatXmlNum(it.qty_terjual, 4);
      const discAvg = formatXmlNum(it.disc_avg ?? 0, 4);
      return [
        '  <Table>',
        `    <status_pajak>${xmlEscape(statusPajak)}</status_pajak>`,
        `    <kode_barang>${xmlEscape(kodeBarang)}</kode_barang>`,
        `    <nama_barang>${xmlEscape(it.nama_produk || kodeBarang)}</nama_barang>`,
        `    <kode_suplier>${xmlEscape(it.kode_suplier || '')}</kode_suplier>`,
        `    <nama_suplier>${xmlEscape(it.nama_suplier || '')}</nama_suplier>`,
        `    <qty_all>${qtyAll}</qty_all>`,
        `    <disc_avg>${discAvg}</disc_avg>`,
        `    <harga_jual>${formatXmlNum(it.harga_jual, 2)}</harga_jual>`,
        `    <omzet_kotor>${formatXmlNum(it.omzet_kotor ?? 0, 2)}</omzet_kotor>`,
        `    <diskon_rp>${formatXmlNum(it.diskon_item ?? 0, 2)}</diskon_rp>`,
        `    <omzet_bersih>${formatXmlNum(it.omzet_bersih, 2)}</omzet_bersih>`,
        `    <hpp>${formatXmlNum(it.hpp, 2)}</hpp>`,
        `    <qty_grn>${formatXmlNum(it.qty_diterima_grn, 4)}</qty_grn>`,
        `    <stok_saat_ini>${formatXmlNum(it.stok_saat_ini, 4)}</stok_saat_ini>`,
        '  </Table>',
      ].join('\n');
    })
    .join('\n');

  return `<?xml version="1.0" encoding="utf-8" standalone="yes"?>\n<NewDataSet>\n${rowsXml}\n</NewDataSet>\n`;
}

export function downloadERPSalesXml(items: SupplierStockSalesProductRow[], fileNameBase: string): void {
  const xml = buildERPSalesXmlString(items);
  const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = fileNameBase.replace(/[^a-zA-Z0-9_-]+/g, '_');
  a.href = url;
  a.download = `${safeName}.xml`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
