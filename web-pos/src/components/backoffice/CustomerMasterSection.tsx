import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Award,
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Phone,
  Sparkles,
  Unlock,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import { formatCurrency } from '../../lib/format';
import { exportToExcel } from '../../lib/exportUtils';
import type { Customer } from '../../types/pos';
import type { DataGridColumn } from '../../hooks/useDataGrid';
import { FormTemplateMaster } from '../templates/FormTemplateMaster';

type CustomerAuditFilter = 'all' | 'employee' | 'member' | 'institution' | 'invalid_phone' | 'cst_employee';

type CustomerExtended = Customer & {
  remark?: string | null;
  last_trans?: string | null;
  membership_name?: string | null;
  total_spent?: number;
  total_points?: number;
  cashback_balance?: number;
  sync_source?: string | null;
  external_employee_id?: string | null;
  last_synced_at?: string | null;
};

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

function normalizePhoneWA(raw?: string | null): string {
  const digits = (raw ?? '').replace(/\D+/g, '');
  if (digits.length < 9) return '';
  if (digits.startsWith('62') && digits.length >= 10) return `0${digits.slice(2)}`;
  return digits;
}

function toWhatsAppLink(phone: string): string {
  const clean = normalizePhoneWA(phone);
  if (!clean) return '';
  return `https://wa.me/${clean.startsWith('0') ? `62${clean.slice(1)}` : clean}`;
}

function isPhoneValid(raw?: string | null): boolean {
  return normalizePhoneWA(raw).length >= 9;
}

function isCstCode(code?: string | null): boolean {
  return (code ?? '').trim().toUpperCase().startsWith('CST-');
}

function parseBoolCell(val: unknown, fallback: boolean): boolean {
  if (val === null || val === undefined || String(val).trim() === '') return fallback;
  const s = String(val).trim().toLowerCase();
  if (['y', 'ya', 'yes', '1', 'true', 'aktif'].includes(s)) return true;
  if (['n', 'no', 'tidak', '0', 'false'].includes(s)) return false;
  return fallback;
}

function generateNextCustomerCode(existing: CustomerExtended[]): string {
  const now = new Date();
  const prefix = `CST-${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}`;
  let maxSeq = 0;
  for (const c of existing) {
    const code = (c.kode_customer ?? '').trim().toUpperCase();
    if (code.startsWith(prefix)) {
      const seq = Number.parseInt(code.slice(prefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(5, '0')}`;
}

export function CustomerMasterSection({ kind }: { kind: 'pelanggan' | 'karyawan' }) {
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [auditFilter, setAuditFilter] = useState<CustomerAuditFilter>(
    kind === 'karyawan' ? 'employee' : 'all',
  );
  const [saving, setSaving] = useState(false);
  const [codeUnlocked, setCodeUnlocked] = useState(false);
  const [editingSource, setEditingSource] = useState<CustomerExtended | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [custForm, setCustForm] = useState({
    customer_id: 0,
    kode_customer: '',
    nama_customer: '',
    alamat_customer: '',
    telepon_customer: '',
    is_employee: kind === 'karyawan',
    is_institution: false,
    is_member: kind !== 'karyawan',
    remark: '',
  });

  // Bulk Excel/CSV Import State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ParsedImportRow[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number; ok: number; fail: number }>({
    done: 0,
    total: 0,
    ok: 0,
    fail: 0,
  });

  const customersQ = useQuery({
    queryKey: ['bo-customers'],
    queryFn: () => backofficeApi.listCustomers(''),
  });

  const allRows = useMemo<CustomerExtended[]>(
    () => ((customersQ.data?.items ?? []) as CustomerExtended[]),
    [customersQ.data],
  );

  const scopedBaseRows = useMemo(() => {
    if (kind === 'karyawan') return allRows.filter((c) => c.is_employee);
    return allRows;
  }, [allRows, kind]);

  const stats = useMemo(() => {
    const total = scopedBaseRows.length;
    const employee = scopedBaseRows.filter((c) => c.is_employee).length;
    const member = scopedBaseRows.filter((c) => c.is_member).length;
    const institution = scopedBaseRows.filter((c) => c.is_institution).length;
    const invalidPhone = scopedBaseRows.filter((c) => !isPhoneValid(c.telepon_customer)).length;
    const cstEmployee = scopedBaseRows.filter((c) => c.is_employee && isCstCode(c.kode_customer)).length;
    return { total, employee, member, institution, invalidPhone, cstEmployee };
  }, [scopedBaseRows]);

  const filteredRows = useMemo(() => {
    switch (auditFilter) {
      case 'employee':
        return scopedBaseRows.filter((c) => c.is_employee);
      case 'member':
        return scopedBaseRows.filter((c) => c.is_member);
      case 'institution':
        return scopedBaseRows.filter((c) => c.is_institution);
      case 'invalid_phone':
        return scopedBaseRows.filter((c) => !isPhoneValid(c.telepon_customer));
      case 'cst_employee':
        return scopedBaseRows.filter((c) => c.is_employee && isCstCode(c.kode_customer));
      default:
        return scopedBaseRows;
    }
  }, [scopedBaseRows, auditFilter]);

  const openAdd = () => {
    setFeedback(null);
    setEditingSource(null);
    setCodeUnlocked(true);
    setCustForm({
      customer_id: 0,
      kode_customer: kind === 'karyawan' ? '' : generateNextCustomerCode(allRows),
      nama_customer: '',
      alamat_customer: '',
      telepon_customer: '',
      is_employee: kind === 'karyawan',
      is_institution: false,
      is_member: kind !== 'karyawan',
      remark: '',
    });
    setMode('form');
  };

  const openEdit = (c: CustomerExtended) => {
    setFeedback(null);
    setEditingSource(c);
    setCodeUnlocked(false);
    setCustForm({
      customer_id: c.customer_id,
      kode_customer: c.kode_customer,
      nama_customer: c.nama_customer,
      alamat_customer: c.alamat_customer ?? '',
      telepon_customer: normalizePhoneWA(c.telepon_customer) || (c.telepon_customer ?? ''),
      is_employee: c.is_employee,
      is_institution: c.is_institution,
      is_member: c.is_member,
      remark: c.remark ?? '',
    });
    setMode('form');
  };

  const saveCust = async () => {
    const cleanKode = custForm.kode_customer.trim();
    const cleanNama = custForm.nama_customer.replace(/\s+/g, ' ').trim();
    if (!cleanKode || !cleanNama) {
      setFeedback({ type: 'err', text: 'Kode Pelanggan / NIK dan Nama Lengkap wajib diisi.' });
      return;
    }
    const rawPhoneDigits = custForm.telepon_customer.replace(/\D+/g, '');
    if (rawPhoneDigits.length > 0 && rawPhoneDigits.length < 9) {
      setFeedback({
        type: 'err',
        text: 'Nomor Telepon / WhatsApp minimal 9 digit angka (atau kosongkan jika belum ada).',
      });
      return;
    }
    const cleanPhone = normalizePhoneWA(custForm.telepon_customer);

    setSaving(true);
    setFeedback(null);
    try {
      await backofficeApi.upsertCustomer({
        customer_id: custForm.customer_id || undefined,
        kode_customer: cleanKode,
        nama_customer: cleanNama,
        alamat_customer: custForm.alamat_customer.trim(),
        telepon_customer: cleanPhone,
        is_employee: custForm.is_employee,
        is_institution: custForm.is_institution,
        is_member: custForm.is_member,
        remark: custForm.remark.trim().slice(0, 40),
      });
      setFeedback({
        type: 'ok',
        text: `Data "${cleanNama}" (${cleanKode}) berhasil disimpan.`,
      });
      setMode('list');
      void customersQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menyimpan data pelanggan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    if (filteredRows.length === 0) return;
    exportToExcel({
      title: kind === 'karyawan' ? 'Data Karyawan & Wiraniaga (t_customer)' : 'Data Pelanggan & Member (t_customer)',
      subtitle: `Filter: ${auditFilter} • Total ${filteredRows.length} data`,
      fileName: kind === 'karyawan' ? 'master-karyawan' : 'master-pelanggan',
      rows: filteredRows,
      columns: [
        { key: 'kode_customer', header: 'kode_customer' },
        { key: 'nama_customer', header: 'nama_customer' },
        { key: 'telepon_customer', header: 'telepon_customer', accessor: (c) => normalizePhoneWA(c.telepon_customer) },
        { key: 'remark', header: 'divisi_remark', accessor: (c) => c.remark ?? '' },
        { key: 'alamat_customer', header: 'alamat_customer', accessor: (c) => c.alamat_customer ?? '' },
        { key: 'is_employee', header: 'karyawan', accessor: (c) => (c.is_employee ? 'Y' : 'N') },
        { key: 'is_member', header: 'member', accessor: (c) => (c.is_member ? 'Y' : 'N') },
        { key: 'is_institution', header: 'instansi', accessor: (c) => (c.is_institution ? 'Y' : 'N') },
        { key: 'total_points', header: 'total_points', isNumber: true, align: 'right', accessor: (c) => c.total_points ?? 0 },
        { key: 'cashback_balance', header: 'cashback_balance', isMoney: true, align: 'right', accessor: (c) => c.cashback_balance ?? 0 },
      ],
    });
  };

  const handleDownloadTemplate = () => {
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
              kode_lama: 'CST-250700001',
              kode_customer: '5.20.0661',
              nama_customer: 'Abdul Mughni',
              telepon_customer: '081234567890',
              divisi_remark: 'Logistik SEG',
              alamat_customer: 'Jl. Babakan Sari No 71 Bandung',
              karyawan: 'Y',
              member: 'N',
              instansi: 'N',
            },
          ];

    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Pelanggan');
    XLSX.writeFile(wb, `template-update-pelanggan-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleSelectImportFile = async (file?: File | null) => {
    if (!file) return;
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

        const isEmp = parseBoolCell(
          pick(r, ['karyawan', 'isemployee', 'employee']),
          existing ? existing.is_employee : kind === 'karyawan',
        );
        const isMem = parseBoolCell(
          pick(r, ['member', 'ismember']),
          existing ? existing.is_member : !isEmp,
        );
        const isInst = parseBoolCell(
          pick(r, ['instansi', 'isinstitution', 'institution']),
          existing ? existing.is_institution : false,
        );

        const cleanPhone = normalizePhoneWA(rawPhone);
        const finalNama = nama || existing?.nama_customer || '';
        const finalKode = kodeBaru || existing?.kode_customer || '';

        let action: ParsedImportRow['action'] = 'create';
        let note = '';
        if (!finalKode || !finalNama) {
          action = 'invalid';
          note = 'Kode/NIK atau Nama kosong';
        } else if (matchOld && kodeBaru && matchOld.kode_customer.toLowerCase() !== kodeBaru.toLowerCase()) {
          action = 'rename';
          note = `Ganti ${matchOld.kode_customer} → ${kodeBaru}`;
        } else if (existing) {
          action = 'update';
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
          remark: divisi || (existing?.remark ?? ''),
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
      setFeedback({
        type: 'err',
        text: `Gagal membaca file Excel/CSV: ${err instanceof Error ? err.message : 'Format tidak dikenali'}`,
      });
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
    setImportOpen(false);
    setImportRows([]);
    setFeedback({
      type: fail === 0 ? 'ok' : 'err',
      text:
        fail === 0
          ? `Import massal selesai: ${ok} data pelanggan berhasil diperbarui/ditambahkan.`
          : `Import selesai: ${ok} berhasil, ${fail} gagal. ${errors.join(' | ')}`,
    });
    void customersQ.refetch();
  };

  const cols: DataGridColumn<CustomerExtended>[] = [
    {
      key: 'kode_customer',
      header: 'Kode / NIK',
      render: (c) => (
        <div className="flex items-center gap-1.5">
          <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{c.kode_customer}</span>
          {c.is_employee && isCstCode(c.kode_customer) && (
            <span
              title="Karyawan masih memakai kode CST sementara — sebaiknya ganti ke NIK asli"
              className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[9px] font-bold"
            >
              Perlu NIK
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'nama_customer',
      header: 'Nama Lengkap',
      render: (c) => <span className="font-semibold text-slate-900 dark:text-slate-100">{c.nama_customer}</span>,
    },
    {
      key: 'remark',
      header: 'Divisi / Catatan',
      accessor: (c) => c.remark ?? '',
      render: (c) =>
        c.remark ? (
          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-medium">
            {c.remark}
          </span>
        ) : (
          <span className="text-slate-400 text-[11px]">-</span>
        ),
    },
    {
      key: 'telepon_customer',
      header: 'Telepon / WhatsApp',
      accessor: (c) => normalizePhoneWA(c.telepon_customer) || c.telepon_customer || '',
      render: (c) => {
        const clean = normalizePhoneWA(c.telepon_customer);
        if (clean) {
          return (
            <a
              href={toWhatsAppLink(clean)}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              title="Buka WhatsApp"
            >
              <Phone className="h-3 w-3" />
              {clean}
            </a>
          );
        }
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
            <AlertTriangle className="h-3 w-3" />
            Belum Valid
          </span>
        );
      },
    },
    {
      key: 'segmen',
      header: 'Segmen',
      accessor: (c) =>
        [c.is_employee ? 'Karyawan' : '', c.is_member ? 'Member' : '', c.is_institution ? 'Instansi' : '']
          .filter(Boolean)
          .join(', '),
      render: (c) => (
        <div className="flex flex-wrap gap-1">
          {c.is_employee && (
            <span className="px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 text-[10px] font-bold">
              Karyawan
            </span>
          )}
          {c.sync_source && (
            <span
              title={`Sumber: ${c.sync_source}${c.last_synced_at ? ` • Sinkron: ${new Date(c.last_synced_at).toLocaleString('id-ID')}` : ''}`}
              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold"
            >
              <Lock className="h-2.5 w-2.5" />
              Tersinkron HRIS
            </span>
          )}
          {c.is_member && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
              Member
            </span>
          )}
          {c.is_institution && (
            <span className="px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
              Instansi
            </span>
          )}
          {!c.is_employee && !c.is_member && !c.is_institution && (
            <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px]">
              Umum
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'loyalty',
      header: 'Poin / Cashback',
      align: 'right',
      accessor: (c) => (c.total_points ?? 0) + (c.cashback_balance ?? 0),
      render: (c) => {
        const pts = c.total_points ?? 0;
        const cb = c.cashback_balance ?? 0;
        if (pts <= 0 && cb <= 0) return <span className="text-slate-400 text-[11px]">-</span>;
        return (
          <div className="text-right text-[11px] font-mono">
            {pts > 0 && <div className="font-bold text-indigo-700 dark:text-indigo-400">{pts.toLocaleString('id-ID')} pt</div>}
            {cb > 0 && <div className="text-emerald-700 dark:text-emerald-400">{formatCurrency(cb)}</div>}
          </div>
        );
      },
    },
    {
      key: 'alamat_customer',
      header: 'Alamat',
      accessor: (c) => c.alamat_customer ?? '',
      render: (c) => (
        <span className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-1 max-w-[200px]">
          {c.alamat_customer || '-'}
        </span>
      ),
    },
  ];

  const phoneDigitsLen = custForm.telepon_customer.replace(/\D+/g, '').length;
  const phoneOk = phoneDigitsLen >= 9;
  const isHrisSynced = Boolean(editingSource?.sync_source?.trim());

  const filterPills: Array<{ id: CustomerAuditFilter; label: string; count: number; warn?: boolean }> = [
    { id: 'all', label: 'Semua', count: stats.total },
    { id: 'employee', label: 'Karyawan', count: stats.employee },
    { id: 'member', label: 'Member', count: stats.member },
    { id: 'institution', label: 'Instansi', count: stats.institution },
    { id: 'invalid_phone', label: 'WA Belum Valid', count: stats.invalidPhone, warn: stats.invalidPhone > 0 },
    { id: 'cst_employee', label: 'Karyawan Kode CST', count: stats.cstEmployee, warn: stats.cstEmployee > 0 },
  ];

  return (
    <>
      <FormTemplateMaster
        title={kind === 'karyawan' ? 'Data Karyawan / Wiraniaga' : 'Data Pelanggan & Member'}
        subtitle="Sumber public.t_customer + public.t_customer_membership (kuota diskon karyawan 40%/30%, Deduksi Potong Gaji, dan struk WhatsApp)."
        rows={filteredRows}
        columns={cols}
        getRowId={(c) => c.customer_id}
        loading={customersQ.isLoading}
        mode={mode}
        formTitle={
          custForm.customer_id
            ? `Edit ${custForm.is_employee ? 'Karyawan' : 'Pelanggan'}: ${custForm.kode_customer}`
            : `Tambah ${kind === 'karyawan' ? 'Karyawan' : 'Pelanggan / Member'} Baru`
        }
        saving={saving}
        onAdd={openAdd}
        onEdit={openEdit}
        onSave={() => void saveCust()}
        onCancel={() => setMode('list')}
        onRefresh={() => void customersQ.refetch()}
        onExport={handleExportExcel}
        toolbarRightSlot={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
              title="Unduh file Excel berisi data saat ini untuk dilengkapi massal oleh HRD/Admin"
            >
              <Download className="h-3.5 w-3.5 text-emerald-600" />
              Template Excel
            </button>
            <button
              type="button"
              onClick={() => {
                setImportRows([]);
                setImportFileName('');
                setImportOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 text-xs font-bold shadow-sm"
            >
              <Upload className="h-3.5 w-3.5" />
              Import Excel/CSV
            </button>
          </div>
        }
        feedbackBanner={
          <div className="space-y-2.5">
            {mode === 'list' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {filterPills.map((p) => {
                  const active = auditFilter === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setAuditFilter(p.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold border transition ${
                        active
                          ? p.warn
                            ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                            : 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                          : p.warn
                            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-100'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>{p.label}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                          active ? 'bg-white/20 text-white' : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {p.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {feedback && (
              <div
                className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                }`}
              >
                {feedback.text}
              </div>
            )}
          </div>
        }
        renderForm={() => (
          <div className="space-y-5 text-xs">
            {isHrisSynced && (
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/50 px-3.5 py-2.5 text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  Data karyawan ini <strong>Tersinkron HRIS</strong> ({editingSource?.sync_source}). Kolom identitas HRIS (NIK/Kode, Nama, Divisi, Status Karyawan) dikunci <em>read-only</em> agar tetap selaras dengan HRIS.
                </span>
              </div>
            )}
            {/* Blok 1: Segmen Pelanggan */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 space-y-2">
              <div className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-indigo-600" />
                Segmen & Hak Fasilitas
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setCustForm((prev) => ({ ...prev, is_member: !prev.is_member }))}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 font-bold transition ${
                    custForm.is_member
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <Award className="h-3.5 w-3.5" />
                  Member (Poin & Cashback)
                </button>
                <button
                  type="button"
                  disabled={isHrisSynced}
                  onClick={() => !isHrisSynced && setCustForm((prev) => ({ ...prev, is_employee: !prev.is_employee }))}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 font-bold transition ${
                    isHrisSynced ? 'opacity-70 cursor-not-allowed ' : ''
                  }${
                    custForm.is_employee
                      ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Karyawan (Kuota 40%/30% & Deduksi)
                </button>
                <button
                  type="button"
                  onClick={() => setCustForm((prev) => ({ ...prev, is_institution: !prev.is_institution }))}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 font-bold transition ${
                    custForm.is_institution
                      ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  Instansi / Corporate
                </button>
              </div>
            </div>

            {/* Blok 2: Identitas & Kontak */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700 dark:text-slate-200">
                    {custForm.is_employee ? 'NIK Karyawan *' : 'Kode Pelanggan *'}
                  </label>
                  {custForm.customer_id === 0 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setCustForm((prev) => ({ ...prev, kode_customer: generateNextCustomerCode(allRows) }))
                      }
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 hover:text-indigo-700"
                    >
                      <Sparkles className="h-3 w-3" /> Auto-Kode
                    </button>
                  ) : !isHrisSynced ? (
                    <button
                      type="button"
                      onClick={() => setCodeUnlocked((v) => !v)}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-400 hover:underline"
                    >
                      {codeUnlocked ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                      {codeUnlocked ? 'Kunci Kode' : 'Ubah Kode/NIK'}
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                      <Lock className="h-3 w-3" /> Kunci HRIS
                    </span>
                  )}
                </div>
                <input
                  value={custForm.kode_customer}
                  readOnly={isHrisSynced || (custForm.customer_id > 0 && !codeUnlocked)}
                  onChange={(e) => !isHrisSynced && setCustForm({ ...custForm, kode_customer: e.target.value })}
                  placeholder={custForm.is_employee ? 'Contoh: 5.20.0661' : 'CST-261200001'}
                  className={`mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm ${
                    isHrisSynced || (custForm.customer_id > 0 && !codeUnlocked)
                      ? 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 cursor-not-allowed'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
                  }`}
                />
                {custForm.customer_id > 0 && codeUnlocked && (
                  <p className="mt-1 text-[10px] text-amber-700 dark:text-amber-400">
                    Mengubah Kode/NIK akan otomatis menyinkronkan riwayat faktur lama.
                  </p>
                )}
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-200">Nama Lengkap *</label>
                <input
                  value={custForm.nama_customer}
                  readOnly={isHrisSynced}
                  onChange={(e) => !isHrisSynced && setCustForm({ ...custForm, nama_customer: e.target.value })}
                  placeholder="Nama tanpa NIK/kode"
                  className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${
                    isHrisSynced
                      ? 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 cursor-not-allowed'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
                  }`}
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700 dark:text-slate-200">Telepon / WhatsApp</label>
                  {phoneDigitsLen > 0 && (
                    <span
                      className={`text-[10px] font-bold ${
                        phoneOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {phoneOk ? '✓ Valid WA' : `Kurang (${phoneDigitsLen}/9 digit)`}
                    </span>
                  )}
                </div>
                <input
                  type="tel"
                  value={custForm.telepon_customer}
                  onChange={(e) => setCustForm({ ...custForm, telepon_customer: e.target.value })}
                  onBlur={() => {
                    const norm = normalizePhoneWA(custForm.telepon_customer);
                    if (norm) setCustForm((prev) => ({ ...prev, telepon_customer: norm }));
                  }}
                  placeholder="0812xxxxxxxx"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>

            {/* Blok 3: Divisi/Remark & Alamat */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700 dark:text-slate-200">
                    {custForm.is_employee ? 'Divisi / Departemen' : 'Catatan / Grup'}
                  </label>
                  <span className="text-[10px] text-slate-400">{custForm.remark.length}/40</span>
                </div>
                <input
                  maxLength={40}
                  readOnly={isHrisSynced}
                  value={custForm.remark}
                  onChange={(e) => !isHrisSynced && setCustForm({ ...custForm, remark: e.target.value })}
                  placeholder={custForm.is_employee ? 'Contoh: Logistik SEG, Produksi, HC' : 'Catatan singkat (opsional)'}
                  className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${
                    isHrisSynced
                      ? 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 cursor-not-allowed'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
                  }`}
                />
              </div>

              <div className="md:col-span-2">
                <label className="font-semibold text-slate-700 dark:text-slate-200">Alamat Domisili / Kantor</label>
                <input
                  value={custForm.alamat_customer}
                  onChange={(e) => setCustForm({ ...custForm, alamat_customer: e.target.value })}
                  placeholder="Jl. Babakan Sari No. 71, Bandung"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {/* Blok 4: Ringkasan Loyalty & Membership (Mode Edit) */}
            {editingSource && (
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/30 p-3.5">
                <div className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200 mb-2">
                  Ringkasan Loyalty & Aktivitas (Read-Only)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900/60 p-2.5">
                    <div className="text-[10px] text-slate-500">Level Member</div>
                    <div className="font-bold text-slate-900 dark:text-slate-100">
                      {editingSource.membership_name || (editingSource.is_member ? 'Reguler' : '-')}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900/60 p-2.5">
                    <div className="text-[10px] text-slate-500">Total Belanja</div>
                    <div className="font-bold font-mono text-slate-900 dark:text-slate-100">
                      {formatCurrency(editingSource.total_spent ?? 0)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900/60 p-2.5">
                    <div className="text-[10px] text-slate-500">Saldo Poin</div>
                    <div className="font-bold font-mono text-indigo-700 dark:text-indigo-400">
                      {(editingSource.total_points ?? 0).toLocaleString('id-ID')} pt
                    </div>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900/60 p-2.5">
                    <div className="text-[10px] text-slate-500">Saldo Cashback</div>
                    <div className="font-bold font-mono text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(editingSource.cashback_balance ?? 0)}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      />

      {/* Modal Import Massal Excel / CSV */}
      {importOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-indigo-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5" />
                <div>
                  <h3 className="font-bold text-sm">Import / Update Massal Pelanggan & Karyawan</h3>
                  <p className="text-[11px] text-indigo-100">
                    Mendukung update nomor WA, divisi, maupun ganti kode CST lama ke NIK asli (.xlsx / .csv)
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={importing}
                onClick={() => setImportOpen(false)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs max-h-[72vh] overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-indigo-300 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 p-3.5">
                <div className="space-y-0.5">
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    {importFileName ? `File dipilih: ${importFileName}` : 'Pilih file Excel (.xlsx) atau CSV'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Kolom: <span className="font-mono">kode_lama, kode_customer, nama_customer, telepon_customer, divisi_remark, alamat_customer, karyawan, member, instansi</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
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
                      Ganti Kode→NIK: {importRows.filter((r) => r.action === 'rename').length}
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
                          <th className="px-2.5 py-2">Divisi</th>
                          <th className="px-2.5 py-2">Catatan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {importRows.slice(0, 100).map((r) => (
                          <tr key={r.rowNum}>
                            <td className="px-2.5 py-1.5 font-bold uppercase text-[10px]">
                              {r.action === 'update' && <span className="text-emerald-700">Update</span>}
                              {r.action === 'rename' && <span className="text-amber-700">Ganti NIK</span>}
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
                onClick={() => setImportOpen(false)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importing || importRows.filter((r) => r.action !== 'invalid').length === 0}
                onClick={() => void runBulkImport()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 text-xs font-bold"
              >
                <CheckCircle2 className="h-4 w-4" />
                {importing ? 'Mengimpor...' : `Simpan ${importRows.filter((r) => r.action !== 'invalid').length} Data`}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}