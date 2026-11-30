import * as XLSX from 'xlsx';
import type { Product } from '../types/pos';
import type { StockLocationRow } from './backofficeApi';

export type InventoryImportTarget = 'pembelian' | 'stok-opname' | 'retur';

export interface ImportedInventoryRow {
    rowNumber: number;
    seq?: number;
    kode_produk: string;
    kode_barcode?: string;
    kode_isbn?: string;
    nama_produk: string;
    satuan?: string;
    kode_cabang?: string;
    qty: number;
    harga_beli: number;
    keterangan?: string;
    qty_sistem?: number;
    matchedProduct: boolean;
    error?: string;
}

export interface InventoryImportHeader {
    source_format?: 'TRANSFER_ISSUE_XML' | 'STANDARD_XML' | 'SPREADSHEETML' | 'EXCEL' | 'CSV';
    no_faktur?: string;
    tanggal?: string;
    kode_cabang?: string;
    kode_penjualan?: string;
    status?: string;
    keterangan?: string;
}

export interface InventoryImportParseResult {
    fileName: string;
    fileType: 'EXCEL' | 'CSV' | 'XML';
    header: InventoryImportHeader;
    rows: ImportedInventoryRow[];
}

function normalizeKey(raw: string): string {
    return raw
        .trim()
        .toLowerCase()
        .replace(/[\s\-./]+/g, '_')
        .replace(/[^a-z0-9_]/g, '');
}

/**
 * Parse angka dari Excel/CSV/XML.
 * Untuk XML hasil .NET DataSet.WriteXml (isInvariantXml = true), tanda titik (.)
 * SELALU merupakan pemisah desimal invariant (misal 20.000 = 20, bukan 20000).
 */
function parseFlexibleNumber(value: unknown, fallback = 0, isInvariantXml = false): number {
    if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
    const raw = String(value ?? '')
        .replace(/rp/gi, '')
        .replace(/\s+/g, '')
        .trim();
    if (!raw) return fallback;

    if (isInvariantXml && /^-?\d+(\.\d+)?$/.test(raw)) {
        const n = Number(raw);
        return Number.isFinite(n) ? n : fallback;
    }

    // Format ribuan Indonesia pada Excel/CSV teks: 125.000 atau 1.250.000
    if (/^-?\d{1,3}(\.\d{3})+$/.test(raw)) {
        const n = Number(raw.replace(/\./g, ''));
        return Number.isFinite(n) ? n : fallback;
    }
    // Format ribuan Inggris: 125,000
    if (/^-?\d{1,3}(,\d{3})+$/.test(raw)) {
        const n = Number(raw.replace(/,/g, ''));
        return Number.isFinite(n) ? n : fallback;
    }
    // Campuran koma & titik: pemisah terakhir dianggap desimal
    if (raw.includes('.') && raw.includes(',')) {
        const lastDot = raw.lastIndexOf('.');
        const lastComma = raw.lastIndexOf(',');
        const normalized =
            lastComma > lastDot
                ? raw.replace(/\./g, '').replace(',', '.')
                : raw.replace(/,/g, '');
        const n = Number(normalized);
        return Number.isFinite(n) ? n : fallback;
    }

    const n = Number(raw.replace(',', '.'));
    return Number.isFinite(n) ? n : fallback;
}

function pickField(record: Record<string, unknown>, aliases: string[]): string {
    for (const key of aliases) {
        const v = record[key];
        if (v !== undefined && v !== null && String(v).trim() !== '') {
            return String(v).trim();
        }
    }
    return '';
}

function normalizeRecordKeys(rawObj: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawObj)) {
        const nk = normalizeKey(k);
        if (nk) out[nk] = v;
    }
    return out;
}

function readElementRecord(node: Element): Record<string, unknown> {
    const rec: Record<string, unknown> = {};
    for (const attr of Array.from(node.attributes)) {
        if (attr.name.startsWith('xmlns') || attr.name.includes(':')) continue;
        rec[normalizeKey(attr.name)] = attr.value.trim();
    }
    for (const child of Array.from(node.children)) {
        if (child.children.length === 0) {
            rec[normalizeKey(child.localName)] = (child.textContent ?? '').trim();
        }
    }
    return rec;
}

function isXmlSchemaElement(el: Element): boolean {
    const ns = (el.namespaceURI ?? '').toLowerCase();
    const ln = el.localName.toLowerCase();
    return ns.includes('xmlschema') || ln === 'schema';
}

function formatIsoDateOnly(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : trimmed;
}

/**
 * Parse XML:
 * 1. Format VB.NET DataSet.WriteXml(..., XmlWriteMode.WriteSchema) Transfer Issue:
 *    <NewDataSet><xs:schema .../><ti_master>...</ti_master><so_detail>...</so_detail></NewDataSet>
 * 2. Format Excel 2003 SpreadsheetML (<Workbook><Worksheet><Table><Row>)
 * 3. Format XML standar (<items><item>...</item></items>)
 */
function parseXmlText(xmlText: string): {
    header: InventoryImportHeader;
    rawRows: Array<Record<string, unknown>>;
} {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const parseErr = doc.querySelector('parsererror');
    if (parseErr) {
        throw new Error('Format file XML tidak valid. Pastikan struktur tag XML tertutup dengan benar.');
    }

    const root = doc.documentElement;
    if (!root) {
        throw new Error('File XML kosong.');
    }

    // Filter elemen data langsung di bawah root (lewati <xs:schema>)
    const dataChildren = Array.from(root.children).filter((el) => !isXmlSchemaElement(el));

    // --- 1. Deteksi XML Transfer Issue VB.NET (ti_master / so_master + so_detail / ti_detail) ---
    const masterTagNames = new Set(['ti_master', 'so_master', 'ptsfr_mstr', 'so_mstr']);
    const detailTagNames = new Set(['so_detail', 'ti_detail', 'ptsfrd_det', 'sod_det']);

    const masterNodes = dataChildren.filter((el) => masterTagNames.has(el.localName.toLowerCase()));
    const detailNodes = dataChildren.filter((el) => detailTagNames.has(el.localName.toLowerCase()));

    if (detailNodes.length > 0 || masterNodes.length > 0) {
        const header: InventoryImportHeader = {
            source_format: 'TRANSFER_ISSUE_XML',
        };

        if (masterNodes.length > 0) {
            const mRec = readElementRecord(masterNodes[0]);
            const ptsfrCode = pickField(mRec, ['ptsfr_code', 'so_code', 'no_faktur', 'no_faktur_beli']);
            const ptsfrDate = formatIsoDateOnly(pickField(mRec, ['ptsfr_date', 'so_date', 'tanggal']));
            const ptsfrRemarks = pickField(mRec, ['ptsfr_remarks', 'so_remarks', 'keterangan', 'remark']);
            const kodeCabang = pickField(mRec, ['kode_cabang', 'kode_pameran', 'loc_to', 'ptsfr_loc_to']);

            header.no_faktur = ptsfrCode;
            header.tanggal = ptsfrDate;
            header.kode_cabang = kodeCabang;
            header.keterangan =
                ptsfrRemarks ||
                (ptsfrCode ? `Transfer Issue ${ptsfrCode}${ptsfrDate ? ` (${ptsfrDate})` : ''}` : '');
        }

        const rawRows = detailNodes
            .map(readElementRecord)
            .filter((r) => Object.keys(r).length > 0);

        // Urutkan berdasarkan sod_seq / ptsfrd_seq bila tersedia
        rawRows.sort((a, b) => {
            const seqA = parseFlexibleNumber(pickField(a, ['sod_seq', 'ptsfrd_seq', 'seq']), 999999, true);
            const seqB = parseFlexibleNumber(pickField(b, ['sod_seq', 'ptsfrd_seq', 'seq']), 999999, true);
            return seqA - seqB;
        });

        return { header, rawRows };
    }

    // --- 2. Deteksi Excel 2003 SpreadsheetML (<Workbook><Worksheet><Table><Row>) ---
    const allElements = Array.from(doc.getElementsByTagName('*')).filter((el) => !isXmlSchemaElement(el));
    const ssRows = allElements.filter((el) => el.localName === 'Row');
    const isSpreadsheetML =
        root.localName === 'Workbook' ||
        (ssRows.length > 0 && Array.from(ssRows[0].children).some((c) => c.localName === 'Cell'));

    if (isSpreadsheetML && ssRows.length >= 2) {
        const extractRowValues = (rowEl: Element): string[] => {
            const cells = Array.from(rowEl.children).filter((c) => c.localName === 'Cell');
            const vals: string[] = [];
            let colIdx = 0;
            for (const cell of cells) {
                const idxAttr =
                    cell.getAttribute('ss:Index') ||
                    cell.getAttributeNS('urn:schemas-microsoft-com:office:spreadsheet', 'Index');
                if (idxAttr) {
                    const targetIdx = Math.max(0, Number(idxAttr) - 1);
                    while (colIdx < targetIdx) {
                        vals.push('');
                        colIdx++;
                    }
                }
                const dataEl = Array.from(cell.children).find((c) => c.localName === 'Data');
                vals.push((dataEl?.textContent ?? cell.textContent ?? '').trim());
                colIdx++;
            }
            return vals;
        };

        const headers = extractRowValues(ssRows[0]).map(normalizeKey);
        const rawRows: Array<Record<string, unknown>> = [];
        for (let i = 1; i < ssRows.length; i++) {
            const vals = extractRowValues(ssRows[i]);
            if (vals.every((v) => v === '')) continue;
            const rec: Record<string, unknown> = {};
            headers.forEach((h, idx) => {
                if (h) rec[h] = vals[idx] ?? '';
            });
            rawRows.push(rec);
        }
        return { header: { source_format: 'SPREADSHEETML' }, rawRows };
    }

    // --- 3. XML Terstruktur Umum (<header> + <items><item>...) ---
    const header: InventoryImportHeader = { source_format: 'STANDARD_XML' };
    const rootHeaderRec: Record<string, unknown> = {};
    for (const child of dataChildren) {
        if (child.children.length === 0 && child.textContent?.trim()) {
            rootHeaderRec[normalizeKey(child.localName)] = child.textContent.trim();
        } else if (normalizeKey(child.localName) === 'header') {
            Object.assign(rootHeaderRec, readElementRecord(child));
        }
    }
    header.no_faktur = pickField(rootHeaderRec, ['no_faktur', 'no_faktur_beli', 'ptsfr_code', 'nomor_faktur', 'invoice']);
    header.tanggal = formatIsoDateOnly(pickField(rootHeaderRec, ['tanggal', 'ptsfr_date', 'date']));
    header.kode_cabang = pickField(rootHeaderRec, ['kode_cabang', 'cabang', 'kode_pameran', 'lokasi']);
    header.kode_penjualan = pickField(rootHeaderRec, ['kode_penjualan', 'no_penjualan', 'faktur_jual']);
    header.status = pickField(rootHeaderRec, ['status']);
    header.keterangan = pickField(rootHeaderRec, ['keterangan', 'ptsfr_remarks', 'remark', 'catatan']);

    const itemTagNames = new Set([
        'item',
        'row',
        'produk',
        'product',
        'barang',
        'detail',
        'record',
        'line',
        'stok',
    ]);

    let itemNodes = allElements.filter((el) => itemTagNames.has(el.localName.toLowerCase()));
    if (itemNodes.length === 0) {
        itemNodes = dataChildren.filter(
            (el) =>
                el.localName.toLowerCase() !== 'header' &&
                (el.children.length > 0 || el.attributes.length > 0),
        );
    }

    const rawRows: Array<Record<string, unknown>> = [];
    for (const node of itemNodes) {
        const lname = node.localName.toLowerCase();
        if (lname === 'header' || lname === 'items' || lname === 'details') continue;
        const rec = readElementRecord(node);
        if (Object.keys(rec).length > 0) {
            rawRows.push(rec);
        }
    }

    return { header, rawRows };
}

export async function parseInventoryImportFile(
    file: File,
    target: InventoryImportTarget,
    products: Product[],
    stockRows: StockLocationRow[] = [],
): Promise<InventoryImportParseResult> {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    let fileType: 'EXCEL' | 'CSV' | 'XML' = 'EXCEL';
    let header: InventoryImportHeader = {};
    let rawRows: Array<Record<string, unknown>> = [];

    if (ext === 'xml') {
        fileType = 'XML';
        const text = await file.text();
        const parsed = parseXmlText(text);
        header = parsed.header;
        rawRows = parsed.rawRows;
    } else if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
        fileType = ext === 'csv' ? 'CSV' : 'EXCEL';
        header = { source_format: fileType };
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const firstSheetName = wb.SheetNames[0];
        if (!firstSheetName) {
            throw new Error('File Excel tidak memiliki worksheet.');
        }
        const ws = wb.Sheets[firstSheetName];
        const sheetRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
        rawRows = sheetRows.map(normalizeRecordKeys);
    } else {
        throw new Error('Format file tidak didukung. Gunakan file .xlsx, .xls, .csv, atau .xml.');
    }

    if (rawRows.length === 0) {
        throw new Error('Tidak ditemukan baris data detail pada file yang diunggah.');
    }

    // Indeks lookup cepat dari t_produk (kode_produk, kode_barcode, kode_isbn)
    const productByCode = new Map<string, Product>();
    const productByBarcode = new Map<string, Product>();
    const productByIsbn = new Map<string, Product>();
    for (const p of products) {
        productByCode.set(p.kode_produk.trim().toLowerCase(), p);
        if (p.kode_barcode?.trim()) {
            productByBarcode.set(p.kode_barcode.trim().toLowerCase(), p);
        }
        if (p.kode_isbn?.trim()) {
            productByIsbn.set(p.kode_isbn.trim().toLowerCase(), p);
        }
    }

    const stockByBranchAndCode = new Map<string, StockLocationRow>();
    const stockByCode = new Map<string, StockLocationRow>();
    for (const s of stockRows) {
        stockByBranchAndCode.set(
            `${s.kode_cabang.trim().toLowerCase()}::${s.kode_produk.trim().toLowerCase()}`,
            s,
        );
        if (!stockByCode.has(s.kode_produk.trim().toLowerCase())) {
            stockByCode.set(s.kode_produk.trim().toLowerCase(), s);
        }
    }

    const isInvariantXml = fileType === 'XML';

    const rows: ImportedInventoryRow[] = rawRows.map((rec, idx) => {
        const rawCode = pickField(rec, [
            'pt_code',
            'kode_produk',
            'kodeproduk',
            'kode_barang',
            'kodebarang',
            'sku',
            'part_number',
            'kode',
            'product_code',
            'item_code',
        ]);
        const rawBarcode = pickField(rec, ['kode_barcode', 'barcode', 'ean', 'ean8', 'ean13']);
        const rawIsbn = pickField(rec, ['pt_isbn', 'kode_isbn', 'isbn']);
        const rawName = pickField(rec, [
            'pt_desc1',
            'pt_desc',
            'nama_produk',
            'namaproduk',
            'nama_barang',
            'nama',
            'product_name',
            'item_name',
        ]);
        const rawSatuan = pickField(rec, ['um_desc', 'satuan', 'um', 'unit']);
        const rawSeq = pickField(rec, ['sod_seq', 'ptsfrd_seq', 'seq', 'no']);
        const rawCabang =
            pickField(rec, ['kode_cabang', 'cabang', 'lokasi', 'kode_pameran', 'pameran', 'outlet']) ||
            header.kode_cabang ||
            '';
        const rawQty = pickField(rec, [
            'sod_qty',
            'ptsfrd_qty',
            'qty_fisik_baru',
            'qty_baru',
            'stok_fisik',
            'qty_fisik',
            'qty_retur',
            'qty_issue',
            'qty_transfer',
            'qty',
            'jumlah',
            'quantity',
            'jml',
        ]);
        const rawHarga = pickField(rec, [
            'sod_price',
            'ptsfrd_price',
            'harga_beli',
            'hargabeli',
            'hpp',
            'pt_cost',
            'harga',
            'cost',
            'unit_price',
            'price',
        ]);
        const rawKet = pickField(rec, ['keterangan', 'catatan', 'remark', 'alasan', 'notes']);

        const matched =
            (rawCode ? productByCode.get(rawCode.toLowerCase()) : undefined) ||
            (rawBarcode ? productByBarcode.get(rawBarcode.toLowerCase()) : undefined) ||
            (rawCode ? productByBarcode.get(rawCode.toLowerCase()) : undefined) ||
            (rawIsbn ? productByIsbn.get(rawIsbn.toLowerCase()) : undefined);

        const kodeProduk = matched?.kode_produk || rawCode;
        const namaProduk = matched?.nama_produk || rawName || kodeProduk;
        const qty = Math.round(
            parseFlexibleNumber(rawQty, target === 'stok-opname' ? -1 : 0, isInvariantXml),
        );
        const parsedHarga = parseFlexibleNumber(rawHarga, -1, isInvariantXml);
        const hargaBeli =
            parsedHarga >= 0
                ? Math.round(parsedHarga)
                : matched
                    ? matched.hpp || Math.round(matched.harga * 0.6)
                    : 0;

        const stockMatch =
            (rawCabang && kodeProduk
                ? stockByBranchAndCode.get(`${rawCabang.toLowerCase()}::${kodeProduk.toLowerCase()}`)
                : undefined) ||
            (kodeProduk ? stockByCode.get(kodeProduk.toLowerCase()) : undefined);

        let error: string | undefined;
        if (!kodeProduk) {
            error = 'Kode Produk (pt_code / kode_produk) kosong';
        } else if (target === 'stok-opname' && qty < 0) {
            error = 'Qty fisik baru wajib angka >= 0';
        } else if (target !== 'stok-opname' && qty <= 0) {
            error = 'Qty wajib > 0';
        } else if (target === 'pembelian' && hargaBeli < 0) {
            error = 'Harga beli tidak valid';
        }

        const seqNum = rawSeq ? Math.floor(parseFlexibleNumber(rawSeq, idx + 1, isInvariantXml)) : undefined;

        return {
            rowNumber: idx + 1,
            seq: seqNum,
            kode_produk: kodeProduk,
            kode_barcode: matched?.kode_barcode || rawBarcode || undefined,
            kode_isbn: matched?.kode_isbn || rawIsbn || undefined,
            nama_produk: namaProduk,
            satuan: rawSatuan || matched?.satuan || undefined,
            kode_cabang: rawCabang || stockMatch?.kode_cabang || undefined,
            qty: Math.max(0, qty),
            harga_beli: Math.max(0, hargaBeli),
            keterangan: rawKet || undefined,
            qty_sistem: stockMatch?.qty_fisik ?? 0,
            matchedProduct: Boolean(matched),
            error,
        };
    });

    return {
        fileName: file.name,
        fileType,
        header,
        rows,
    };
}

export function downloadImportTemplateExcel(target: InventoryImportTarget): void {
    const sampleMap: Record<InventoryImportTarget, Array<Record<string, unknown>>> = {
        pembelian: [
            { pt_code: 'BK-001', pt_desc1: 'Al-Quran Syaamil Tikrar A5', um_desc: 'PCS', sod_qty: 20, sod_price: 45000, pt_isbn: '978602000001' },
            { pt_code: 'BK-002', pt_desc1: 'Buku Sirah Nabawiyah', um_desc: 'PCS', sod_qty: 15, sod_price: 32000, pt_isbn: '' },
        ],
        'stok-opname': [
            { kode_cabang: 'PMR-007', kode_produk: 'BK-001', kode_barcode: '20004224', qty_fisik_baru: 18, keterangan: 'Hitung fisik rak A1' },
            { kode_cabang: 'PMR-007', kode_produk: 'BK-002', kode_barcode: '', qty_fisik_baru: 12, keterangan: 'Hitung fisik rak A2' },
        ],
        retur: [
            { pt_code: 'BK-001', kode_barcode: '20004224', jumlah: 2, keterangan: 'Rusak segel' },
            { pt_code: 'BK-002', kode_barcode: '', jumlah: 1, keterangan: 'Tukar edisi' },
        ],
    };

    const ws = XLSX.utils.json_to_sheet(sampleMap[target]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template');
    XLSX.writeFile(wb, `template-import-${target}.xlsx`);
}

export function downloadImportTemplateXml(target: InventoryImportTarget): void {
    const xmlMap: Record<InventoryImportTarget, string> = {
        pembelian: `<?xml version="1.0" standalone="yes"?>
<NewDataSet>
  <ti_master>
    <ptsfr_code>TI-2611-0001</ptsfr_code>
    <ptsfr_date>2026-11-29T00:00:00+07:00</ptsfr_date>
    <ptsfr_remarks>Transfer Issue Pengisian Stok Toko / Pameran</ptsfr_remarks>
  </ti_master>
  <so_detail>
    <pt_code>BK-001</pt_code>
    <pt_desc1>Al-Qur'an Syaamil Tikrar A5</pt_desc1>
    <um_desc>PCS</um_desc>
    <sod_price>45000.00</sod_price>
    <sod_qty>20.00</sod_qty>
    <pt_isbn>978602000001</pt_isbn>
    <sod_seq>1</sod_seq>
  </so_detail>
  <so_detail>
    <pt_code>BK-002</pt_code>
    <pt_desc1>Buku Sirah Nabawiyah</pt_desc1>
    <um_desc>PCS</um_desc>
    <sod_price>32000.00</sod_price>
    <sod_qty>15.00</sod_qty>
    <pt_isbn></pt_isbn>
    <sod_seq>2</sod_seq>
  </so_detail>
</NewDataSet>`,
        'stok-opname': `<?xml version="1.0" encoding="UTF-8"?>
<stok_opname>
  <header>
    <kode_cabang>PMR-007</kode_cabang>
    <keterangan>Stok Opname Akhir Bulan</keterangan>
  </header>
  <items>
    <item>
      <kode_cabang>PMR-007</kode_cabang>
      <kode_produk>BK-001</kode_produk>
      <kode_barcode>20004224</kode_barcode>
      <qty_fisik_baru>18</qty_fisik_baru>
      <keterangan>Hitung fisik rak A1</keterangan>
    </item>
  </items>
</stok_opname>`,
        retur: `<?xml version="1.0" encoding="UTF-8"?>
<retur>
  <header>
    <kode_pameran>PMR-007</kode_pameran>
    <kode_penjualan>PJL-26110001</kode_penjualan>
    <remark>Import XML Retur Penjualan</remark>
  </header>
  <items>
    <item>
      <kode_produk>BK-001</kode_produk>
      <kode_barcode>20004224</kode_barcode>
      <jumlah>2</jumlah>
    </item>
  </items>
</retur>`,
    };

    const blob = new Blob([xmlMap[target]], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `template-import-${target}.xml`;
    a.click();
    URL.revokeObjectURL(url);
}