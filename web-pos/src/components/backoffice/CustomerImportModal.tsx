import { getAppTodayIso } from '../../lib/regional';
import { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import {
  isCstCode,
  normalizePhoneWA,
  parseBoolCell,
  type CustomerExtended,
} from './customerMasterShared';

interface ParsedImportRow {
  rowNum: number;
  kode_lama: string;
  kode_customer: string;
  nama_customer: string;
  telepon_customer: string;
  remark: string;
  alamat_customer: string;
  is_employee: boolean;
  is_member: boolean;
  is_institution: boolean;
  existingId: number;
  action: 'update' | 'rename' | 'create' | 'invalid';
  note?: string;
}

interface CustomerImportModalProps {
  open: boolean;
  allRows: CustomerExtended[];
  filteredRows: CustomerExtended[];
  onClose: () => void;
  onCompleted: (feedback: { type: 'ok' | 'err'; text: string }) => void;
}

export function downloadCustomerImportTemplate(filteredRows: CustomerExtended[]) {
  const sampleRows =
    filteredRows.length > 0
      ? filteredRows.map((c) => ({
          kode_lama: isCstCode(c.kode_customer) && c.is_employee ? c.kode_customer : '',
          kode_customer: c.kode_customer,
          nama_customer: c.nama_customer,
          telepon_customer: normalizePhoneWA(c.telepon_customer),
          divisi_remark: c.remark ?? '',
          alamat_customer: c.alamat_customer ?? '',
          karyawan: c.is_employee ? 'Y' : 'N',
          member: c.is_member ? 'Y' : 'N',
          instansi: c.is_institution ? 'Y' : 'N',
        }))
      : [
          {
            kode_lama: '',
            kode_customer: 'CST-261200001',
            nama_customer: 'Budi Santoso',
            telepon_customer: '081234567890',
            divisi_remark: 'Komunitas Bandung',
            alamat_customer: 'Jl. Babakan Sari No 71 Bandung',
            karyawan: 'N',
            member: 'Y',
            instansi: 'N',
          },
        ];

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pelanggan');
  XLSX.writeFile(wb, `template-update-pelanggan-${getAppTodayIso()}.xlsx`);
}

export function CustomerImportModal({
  open,
  allRows,
  filteredRows,
  onClose,
  onCompleted,
}: CustomerImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importRows, setImportRows] = useState<ParsedImportRow[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number; ok: number; fail: number }>({
    done: 0,
    total: 0,
    ok: 0,
    fail: 0,
  });

  if (!open) return null;

  const handleSelectImportFile = async (file?: File | null) => {
    if (!file) return;
    setParseError(null);
    setImportFileName(file.name);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

      const byCode = new Map<string, CustomerExtended>();
      for (const c of allRows) {
        byCode.set(c.kode_customer.trim().toLowerCase(), c);
      }

      const pick = (row: Record<string, unknown>, keys: string[]): string => {
        for (const k of Object.keys(row)) {
          const norm = k.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
          if (keys.includes(norm)) return String(row[k] ?? '').trim();
        }
        return '';
      };

      const parsed: ParsedImportRow[] = rawJson.map((r, idx) => {
        const kodeLama = pick(r, ['kodelama', 'oldcode', 'kodesebelumnya']);
        const kodeBaru = pick(r, ['kodecustomer', 'kode', 'nik', 'kodepelanggannik', 'nikkaryawan']);
        const nama = pick(r, ['namacustomer', 'nama', 'namalengkap']).replace(/\s+/g, ' ').trim();
        const rawPhone = pick(r, ['teleponcustomer', 'telepon', 'hp', 'nohp', 'whatsapp', 'wa', 'phone']);
        const divisi = pick(r, ['divisiremark', 'divisi', 'departemen', 'remark', 'catatan']).slice(0, 40);
        const alamat = pick(r, ['alamatcustomer', 'alamat']);

        const matchOld = kodeLama ? byCode.get(kodeLama.toLowerCase()) : undefined;
        const matchNew = kodeBaru ? byCode.get(kodeBaru.toLowerCase()) : undefined;
        const existing = matchOld ?? matchNew;
        const lockedEmployee = Boolean(existing && (existing.sync_source?.trim() || existing.is_employee));

        // Data mandatory karyawan (NIK, Nama, Divisi, status is_employee) tidak diubah dari import Pelanggan
        const isEmp = lockedEmployee ? Boolean(existing?.is_employee) : false;
        const isMem = parseBoolCell(pick(r, ['member', 'ismember']), existing ? existing.is_member : true);
        const isInst = parseBoolCell(
          pick(r, ['instansi', 'isinstitution', 'institution']),
          existing ? existing.is_institution : false,
        );

        const cleanPhone = normalizePhoneWA(rawPhone);
        const finalNama = lockedEmployee && existing ? existing.nama_customer : nama || existing?.nama_customer || '';
        const finalKode = lockedEmployee && existing ? existing.kode_customer : kodeBaru || existing?.kode_customer || '';
        const finalRemark = lockedEmployee && existing ? (existing.remark ?? '') : divisi || (existing?.remark ?? '');

        let action: ParsedImportRow['action'] = 'create';
        let note = '';
        if (!finalKode || !finalNama) {
          action = 'invalid';
          note = 'Kode atau Nama kosong';
        } else if (
          !lockedEmployee &&
          matchOld &&
          kodeBaru &&
          matchOld.kode_customer.toLowerCase() !== kodeBaru.toLowerCase()
        ) {
          action = 'rename';
          note = `Ganti ${matchOld.kode_customer} → ${kodeBaru}`;
        } else if (existing) {
          action = 'update';
          if (lockedEmployee) note = 'Karyawan HRIS: hanya update WA/Alamat/Segmen';
        }
        if (rawPhone && !cleanPhone) {
          note = note ? `${note}; HP < 9 digit diabaikan` : 'HP < 9 digit diabaikan';
        }

        return {
          rowNum: idx + 2,
          kode_lama: kodeLama,
          kode_customer: finalKode,
          nama_customer: finalNama,
          telepon_customer: cleanPhone || (existing ? normalizePhoneWA(existing.telepon_customer) : ''),
          remark: finalRemark,
          alamat_customer: alamat || (existing?.alamat_customer ?? ''),
          is_employee: isEmp,
          is_member: isMem,
          is_institution: isInst,
          existingId: existing?.customer_id ?? 0,
          action,
          note,
        };
      });

      setImportRows(parsed);
      setImportProgress({ done: 0, total: parsed.filter((x) => x.action !== 'invalid').length, ok: 0, fail: 0 });
    } catch (err) {
      setParseError(`Gagal membaca file Excel/CSV: ${err instanceof Error ? err.message : 'Format tidak dikenali'}`);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const runBulkImport = async () => {
    const valid = importRows.filter((r) => r.action !== 'invalid');
    if (valid.length === 0) return;
    setImporting(true);
    let ok = 0;
    let fail = 0;
    const errors: string[] = [];

    for (let i = 0; i < valid.length; i++) {
      const r = valid[i];
      try {
        await backofficeApi.upsertCustomer({
          customer_id: r.existingId || undefined,
          kode_customer: r.kode_customer,
          nama_customer: r.nama_customer,
          telepon_customer: r.telepon_customer,
          alamat_customer: r.alamat_customer,
          remark: r.remark,
          is_employee: r.is_employee,
          is_member: r.is_member,
          is_institution: r.is_institution,
        });
        ok++;
      } catch (err) {
        fail++;
        if (errors.length < 5) {
          errors.push(`Baris ${r.rowNum} (${r.kode_customer}): ${err instanceof Error ? err.message : 'Gagal'}`);
        }
      }
      setImportProgress({ done: i + 1, total: valid.length, ok, fail });
    }

    setImporting(false);
    setImportRows([]);
    setImportFileName('');
    onCompleted({
      type: fail === 0 ? 'ok' : 'err',
      text:
        fail === 0
          ? `Import massal selesai: ${ok} data pelanggan berhasil diperbarui/ditambahkan.`
          : `Import selesai: ${ok} berhasil, ${fail} gagal. ${errors.join(' | ')}`,
    });
  };

  const validCount = importRows.filter((r) => r.action !== 'invalid').length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-indigo-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            <div>
              <h3 className="font-bold text-sm">Import / Update Massal Pelanggan &amp; Member</h3>
              <p className="text-[11px] text-indigo-100">
                Mendukung tambah/update pelanggan, member, instansi, serta update WA/alamat domisili karyawan (.xlsx / .csv)
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs max-h-[72vh] overflow-y-auto">
          {parseError && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2 text-rose-700 dark:text-rose-300 font-semibold">
              {parseError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-indigo-300 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 p-3.5">
            <div className="space-y-0.5">
              <div className="font-bold text-slate-800 dark:text-slate-100">
                {importFileName ? `File dipilih: ${importFileName}` : 'Pilih file Excel (.xlsx) atau CSV'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Kolom:{' '}
                <span className="font-mono">
                  kode_lama, kode_customer, nama_customer, telepon_customer, divisi_remark, alamat_customer, member, instansi
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadCustomerImportTemplate(filteredRows)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-semibold"
              >
                <Download className="h-3.5 w-3.5" /> Unduh Template
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => void handleSelectImportFile(e.target.files?.[0])}
                className="hidden"
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-1.5 font-bold"
              >
                <Upload className="h-3.5 w-3.5" /> Pilih File
              </button>
            </div>
          </div>

          {importRows.length > 0 && (
            <>
              <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800">
                  Update: {importRows.filter((r) => r.action === 'update').length}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800">
                  Ganti Kode: {importRows.filter((r) => r.action === 'rename').length}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-sky-100 text-sky-800">
                  Baru: {importRows.filter((r) => r.action === 'create').length}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800">
                  Invalid: {importRows.filter((r) => r.action === 'invalid').length}
                </span>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto max-h-64">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-100 dark:bg-slate-800 sticky top-0">
                    <tr>
                      <th className="px-2.5 py-2">Status</th>
                      <th className="px-2.5 py-2">Kode / NIK</th>
                      <th className="px-2.5 py-2">Nama</th>
                      <th className="px-2.5 py-2">WA Bersih</th>
                      <th className="px-2.5 py-2">Divisi / Grup</th>
                      <th className="px-2.5 py-2">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {importRows.slice(0, 100).map((r) => (
                      <tr key={r.rowNum}>
                        <td className="px-2.5 py-1.5 font-bold uppercase text-[10px]">
                          {r.action === 'update' && <span className="text-emerald-700">Update</span>}
                          {r.action === 'rename' && <span className="text-amber-700">Ganti Kode</span>}
                          {r.action === 'create' && <span className="text-sky-700">Baru</span>}
                          {r.action === 'invalid' && <span className="text-rose-600">Skip</span>}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono font-semibold">{r.kode_customer}</td>
                        <td className="px-2.5 py-1.5">{r.nama_customer}</td>
                        <td className="px-2.5 py-1.5 font-mono">{r.telepon_customer || '-'}</td>
                        <td className="px-2.5 py-1.5">{r.remark || '-'}</td>
                        <td className="px-2.5 py-1.5 text-slate-500">{r.note || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {importing && (
            <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 space-y-1.5">
              <div className="flex justify-between font-bold text-[11px]">
                <span>Memproses data ke database...</span>
                <span>
                  {importProgress.done}/{importProgress.total} (OK: {importProgress.ok}, Gagal: {importProgress.fail})
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all"
                  style={{
                    width: `${importProgress.total ? Math.round((importProgress.done / importProgress.total) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={importing || validCount === 0}
            onClick={() => void runBulkImport()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 text-xs font-bold"
          >
            <CheckCircle2 className="h-4 w-4" />
            {importing ? 'Mengimpor...' : `Simpan ${validCount} Data`}
          </button>
        </div>
      </div>
    </div>
  );
}
