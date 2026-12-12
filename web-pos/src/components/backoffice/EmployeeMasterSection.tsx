import { formatAppDateTime } from '../../lib/regional';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Briefcase,
  Lock,
  Pencil,
  Phone,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { backofficeApi, type PICRow } from '../../lib/backofficeApi';
import { boFetch } from '../../lib/backoffice/client';
import { APIError } from '../../lib/api';
import { exportToExcel } from '../../lib/exportUtils';
import type { DataGridColumn } from '../../hooks/useDataGrid';
import { FormTemplateMaster } from '../templates/FormTemplateMaster';
import {
  buildSalesDialogForm,
  isCstCode,
  isPhoneValid,
  normalizePhoneWA,
  SalesPicModal,
  toWhatsAppLink,
  type CustomerExtended,
  type SalesDialogForm,
} from './customerMasterShared';

type EmployeeAuditFilter = 'all' | 'sales' | 'hris' | 'invalid_phone' | 'cst_employee';

export function EmployeeMasterSection() {
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [auditFilter, setAuditFilter] = useState<EmployeeAuditFilter>('all');
  const [saving, setSaving] = useState(false);
  const [syncingHris, setSyncingHris] = useState(false);
  const [editingSource, setEditingSource] = useState<CustomerExtended | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [empForm, setEmpForm] = useState({
    customer_id: 0,
    kode_customer: '',
    nama_customer: '',
    remark: '',
    telepon_customer: '',
    alamat_customer: '',
  });

  // State Dialog Wiraniaga / Sales (public.t_sales)
  const [salesModalOpen, setSalesModalOpen] = useState(false);
  const [savingSales, setSavingSales] = useState(false);
  const [salesForm, setSalesForm] = useState<SalesDialogForm | null>(null);

  const customersQ = useQuery({
    queryKey: ['bo-customers-all'],
    queryFn: () =>
      boFetch<{ items: CustomerExtended[]; count: number }>(
        '/api/v1/backoffice/customers?limit=5000',
      ),
  });

  const picsQ = useQuery({
    queryKey: ['bo-pics'],
    queryFn: () => backofficeApi.listPICs({ only_active: false }),
  });

  // Khusus Karyawan saja (t_customer WHERE is_employee = 'Y')
  const employeesOnly = useMemo<CustomerExtended[]>(
    () => (customersQ.data?.items ?? []).filter((c) => c.is_employee),
    [customersQ.data],
  );

  const picByCustomerId = useMemo(() => {
    const map = new Map<number, PICRow>();
    for (const p of picsQ.data?.items ?? []) {
      map.set(p.customer_id, p);
    }
    return map;
  }, [picsQ.data]);

  const stats = useMemo(() => {
    const total = employeesOnly.length;
    const sales = employeesOnly.filter((c) => Boolean(picByCustomerId.get(c.customer_id)?.is_active)).length;
    const hris = employeesOnly.filter((c) => Boolean(c.sync_source?.trim())).length;
    const invalidPhone = employeesOnly.filter((c) => !isPhoneValid(c.telepon_customer)).length;
    const cstEmployee = employeesOnly.filter((c) => isCstCode(c.kode_customer)).length;
    return { total, sales, hris, invalidPhone, cstEmployee };
  }, [employeesOnly, picByCustomerId]);

  const filteredRows = useMemo(() => {
    switch (auditFilter) {
      case 'sales':
        return employeesOnly.filter((c) => Boolean(picByCustomerId.get(c.customer_id)?.is_active));
      case 'hris':
        return employeesOnly.filter((c) => Boolean(c.sync_source?.trim()));
      case 'invalid_phone':
        return employeesOnly.filter((c) => !isPhoneValid(c.telepon_customer));
      case 'cst_employee':
        return employeesOnly.filter((c) => isCstCode(c.kode_customer));
      default:
        return employeesOnly;
    }
  }, [employeesOnly, auditFilter, picByCustomerId]);

  const handleSyncHrisVsu = async () => {
    setSyncingHris(true);
    setFeedback(null);
    try {
      const res = await backofficeApi.runHRISSyncNow('full_snapshot');
      setFeedback({
        type: 'ok',
        text: `Sync HRIS (${res.source_system || 'HRIS-VSU'}) selesai — Diterima: ${res.total_received}, Baru: ${res.total_inserted}, Diperbarui: ${res.total_updated}, Migrasi CST→NIK: ${res.total_migrated_cst}, Nonaktif: ${res.total_deactivated}.`,
      });
      await Promise.all([customersQ.refetch(), picsQ.refetch()]);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menyinkronkan data karyawan dari database HRIS.',
      });
    } finally {
      setSyncingHris(false);
    }
  };

  const openSalesDialog = (c: CustomerExtended) => {
    setSalesForm(buildSalesDialogForm(c, picByCustomerId.get(c.customer_id)));
    setSalesModalOpen(true);
  };

  const handleToggleAsSales = async (c: CustomerExtended, nextChecked: boolean) => {
    if (nextChecked) {
      openSalesDialog(c);
      return;
    }
    const existing = picByCustomerId.get(c.customer_id);
    if (!existing) return;

    const ok = window.confirm(
      `Nonaktifkan status Wiraniaga / Sales untuk karyawan "${c.nama_customer}" (${c.kode_customer}) di tabel t_sales?`,
    );
    if (!ok) return;

    setSavingSales(true);
    setFeedback(null);
    try {
      await backofficeApi.setPICStatus(existing.sales_id, false);
      setFeedback({
        type: 'ok',
        text: `Status Wiraniaga / Sales "${c.nama_customer}" dinonaktifkan pada public.t_sales.`,
      });
      await picsQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menonaktifkan status sales.',
      });
    } finally {
      setSavingSales(false);
    }
  };

  const saveSalesDialog = async () => {
    if (!salesForm) return;
    const commPct = Number.parseFloat(salesForm.default_commission_pct || '0');
    if (!Number.isFinite(commPct) || commPct < 0 || commPct > 100) {
      setFeedback({ type: 'err', text: 'Persentase komisi harus berada di antara 0 sampai 100.' });
      return;
    }

    setSavingSales(true);
    setFeedback(null);
    try {
      await backofficeApi.upsertPIC({
        sales_id: salesForm.sales_id || undefined,
        customer_id: salesForm.customer_id,
        pic_type: 'KARYAWAN',
        nama_pic: salesForm.nama_pic.trim(),
        phone: (normalizePhoneWA(salesForm.phone) || salesForm.phone.trim()).slice(0, 30),
        organization_name: salesForm.organization_name.trim().slice(0, 120),
        assigned_area: salesForm.assigned_area.trim(),
        default_commission_pct: commPct,
        payout_method: salesForm.payout_method,
        bank_account_info: salesForm.bank_account_info.trim().slice(0, 150),
        notes: salesForm.notes.trim().slice(0, 255),
        is_active: salesForm.is_active,
      });

      setSalesModalOpen(false);
      setSalesForm(null);
      setFeedback({
        type: 'ok',
        text: `Data Wiraniaga / Sales "${salesForm.nama_pic}" (${salesForm.kode_customer}) tersimpan di public.t_sales.`,
      });
      await picsQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menyimpan data sales ke public.t_sales.',
      });
    } finally {
      setSavingSales(false);
    }
  };

  const openEdit = (c: CustomerExtended) => {
    setFeedback(null);
    setEditingSource(c);
    setEmpForm({
      customer_id: c.customer_id,
      kode_customer: c.kode_customer,
      nama_customer: c.nama_customer,
      remark: c.remark ?? '',
      telepon_customer: normalizePhoneWA(c.telepon_customer) || (c.telepon_customer ?? ''),
      alamat_customer: c.alamat_customer ?? '',
    });
    setMode('form');
  };

  const saveEmployeeContact = async () => {
    if (!editingSource) return;

    const rawPhoneDigits = empForm.telepon_customer.replace(/\D+/g, '');
    if (rawPhoneDigits.length > 0 && rawPhoneDigits.length < 9) {
      setFeedback({
        type: 'err',
        text: 'Nomor Telepon / WhatsApp minimal 9 digit angka (atau kosongkan jika belum ada).',
      });
      return;
    }
    const cleanPhone = normalizePhoneWA(empForm.telepon_customer);

    setSaving(true);
    setFeedback(null);
    try {
      await backofficeApi.upsertCustomer({
        customer_id: editingSource.customer_id,
        kode_customer: editingSource.kode_customer,
        nama_customer: editingSource.nama_customer,
        remark: editingSource.remark ?? '',
        telepon_customer: cleanPhone,
        alamat_customer: empForm.alamat_customer.trim(),
        is_employee: true,
        is_member: editingSource.is_member,
        is_institution: editingSource.is_institution,
      });
      setFeedback({
        type: 'ok',
        text: `Nomor Telepon & Alamat Domisili karyawan "${editingSource.nama_customer}" (${editingSource.kode_customer}) berhasil diperbarui.`,
      });
      setMode('list');
      void customersQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal memperbarui kontak karyawan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    if (filteredRows.length === 0) return;
    exportToExcel({
      title: 'Data Karyawan & Wiraniaga (HRIS)',
      subtitle: `Filter: ${auditFilter} • Total ${filteredRows.length} karyawan aktif`,
      fileName: 'master-karyawan-wiraniaga',
      rows: filteredRows,
      columns: [
        { key: 'kode_customer', header: 'nik_karyawan' },
        { key: 'nama_customer', header: 'nama_lengkap' },
        { key: 'remark', header: 'divisi_unit', accessor: (c) => c.remark ?? '' },
        { key: 'telepon_customer', header: 'telepon_wa', accessor: (c) => normalizePhoneWA(c.telepon_customer) },
        { key: 'alamat_customer', header: 'alamat_domisili', accessor: (c) => c.alamat_customer ?? '' },
        { key: 'sync_source', header: 'sumber_hris', accessor: (c) => c.sync_source ?? 'MANUAL' },
        {
          key: 'as_sales',
          header: 'as_sales',
          accessor: (c) => (picByCustomerId.get(c.customer_id)?.is_active ? 'Y' : 'N'),
        },
        {
          key: 'assigned_area',
          header: 'area_sales',
          accessor: (c) => picByCustomerId.get(c.customer_id)?.assigned_area ?? '',
        },
        {
          key: 'default_commission_pct',
          header: 'komisi_pct',
          isNumber: true,
          align: 'right',
          accessor: (c) => picByCustomerId.get(c.customer_id)?.default_commission_pct ?? 0,
        },
      ],
    });
  };

  const cols: DataGridColumn<CustomerExtended>[] = [
    {
      key: 'kode_customer',
      header: 'NIK Karyawan',
      render: (c) => (
        <div className="flex items-center gap-1.5">
          <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{c.kode_customer}</span>
          {isCstCode(c.kode_customer) && (
            <span
              title="Masih memakai kode CST sementara — jalankan Sync HRIS untuk migrasi ke NIK resmi"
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
      key: 'as_sales',
      header: 'As Sales (t_sales)',
      align: 'center',
      accessor: (c) => (picByCustomerId.get(c.customer_id)?.is_active ? 'Wiraniaga Aktif' : 'Bukan Sales'),
      render: (c) => {
        const pic = picByCustomerId.get(c.customer_id);
        const activeSales = Boolean(pic?.is_active);
        return (
          <div className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={activeSales}
                disabled={savingSales}
                onChange={(e) => void handleToggleAsSales(c, e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
              />
              <span
                className={`text-[10px] font-bold ${
                  activeSales ? 'text-amber-700 dark:text-amber-300' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {activeSales ? 'Sales' : 'Tidak'}
              </span>
            </label>
            {activeSales && (
              <button
                type="button"
                onClick={() => openSalesDialog(c)}
                title={`Edit data t_sales (${pic?.assigned_area || 'Area -'} • Komisi ${pic?.default_commission_pct ?? 0}%)`}
                className="p-1 rounded-md hover:bg-amber-100 dark:hover:bg-amber-950 text-amber-700 dark:text-amber-300"
              >
                <Pencil className="h-3 w-3" />
              </button>
            )}
          </div>
        );
      },
    },
    {
      key: 'remark',
      header: 'Divisi / Unit (HRIS)',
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
      key: 'status_hris',
      header: 'Status',
      accessor: (c) =>
        [
          c.sync_source ? 'Tersinkron HRIS' : 'Karyawan',
          picByCustomerId.get(c.customer_id)?.is_active ? 'Wiraniaga' : '',
        ]
          .filter(Boolean)
          .join(', '),
      render: (c) => {
        const activeSales = Boolean(picByCustomerId.get(c.customer_id)?.is_active);
        return (
          <div className="flex flex-wrap gap-1">
            {c.sync_source ? (
              <span
                title={`Sumber: ${c.sync_source}${c.last_synced_at ? ` • Sinkron: ${formatAppDateTime(c.last_synced_at, false)}` : ''}`}
                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold"
              >
                <Lock className="h-2.5 w-2.5" />
                HRIS
              </span>
            ) : (
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 text-[10px] font-bold">
                <UserCheck className="h-2.5 w-2.5" />
                Karyawan
              </span>
            )}
            {activeSales && (
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-bold">
                <Briefcase className="h-2.5 w-2.5" />
                Wiraniaga
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'alamat_customer',
      header: 'Alamat Domisili',
      accessor: (c) => c.alamat_customer ?? '',
      render: (c) => (
        <span className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-1 max-w-[200px]">
          {c.alamat_customer || '-'}
        </span>
      ),
    },
  ];

  const editingPicRecord = editingSource ? picByCustomerId.get(editingSource.customer_id) : undefined;
  const editingIsActiveSales = Boolean(editingPicRecord?.is_active);
  const phoneDigitsLen = empForm.telepon_customer.replace(/\D+/g, '').length;
  const phoneOk = phoneDigitsLen >= 9;

  const filterPills: Array<{ id: EmployeeAuditFilter; label: string; count: number; warn?: boolean }> = [
    { id: 'all', label: 'Semua Karyawan', count: stats.total },
    { id: 'sales', label: 'Wiraniaga / Sales', count: stats.sales },
    { id: 'hris', label: 'Tersinkron HRIS', count: stats.hris },
    { id: 'invalid_phone', label: 'WA Belum Valid', count: stats.invalidPhone, warn: stats.invalidPhone > 0 },
    ...(stats.cstEmployee > 0
      ? [{ id: 'cst_employee' as const, label: 'Karyawan Kode CST', count: stats.cstEmployee, warn: true }]
      : []),
  ];

  return (
    <>
      <FormTemplateMaster
        title="Data Karyawan & Wiraniaga"
          subtitle="Khusus karyawan aktif tersinkron HRIS (public.t_customer WHERE is_employee = 'Y') beserta penetapan Wiraniaga / PIC Sales (public.t_sales)."
          rows={filteredRows}
          columns={cols}
          getRowId={(c) => c.customer_id}
          loading={customersQ.isLoading || picsQ.isLoading}
          mode={mode}
          formTitle={editingSource ? `Detail Karyawan: ${editingSource.kode_customer}` : 'Detail Karyawan'}
          saving={saving}
          onEdit={openEdit}
          onSave={() => void saveEmployeeContact()}
          onCancel={() => setMode('list')}
          onRefresh={() => {
            void customersQ.refetch();
            void picsQ.refetch();
          }}
          onExport={handleExportExcel}
          toolbarRightSlot={
            <button
              type="button"
              disabled={syncingHris}
              onClick={() => void handleSyncHrisVsu()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-3.5 py-1.5 text-xs font-bold shadow-sm"
              title="Tarik dan perbarui seluruh data karyawan aktif terbaru dari database HRIS (VSU)"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingHris ? 'animate-spin' : ''}`} />
              {syncingHris ? 'Menyinkronkan HRIS...' : 'Sync HRIS (VSU)'}
            </button>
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
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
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
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/50 px-3.5 py-2.5 text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  Data mandatory karyawan (<strong>NIK, Nama Lengkap, Divisi/Unit, Status Karyawan</strong>) bersumber
                  dari <strong>HRIS</strong> ({editingSource?.sync_source || 'HRIS'}) dan bersifat <em>read-only</em>.
                  Anda dapat memperbarui <strong>Nomor Telepon/WA</strong>, <strong>Alamat Domisili</strong>, serta
                  status <strong>As Sales / Wiraniaga</strong>.
                </span>
              </div>

              {editingSource && (
                <div className="rounded-xl border-2 border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <input
                      id="emp-chk-as-sales"
                      type="checkbox"
                      checked={editingIsActiveSales}
                      disabled={savingSales}
                      onChange={(e) => void handleToggleAsSales(editingSource, e.target.checked)}
                      className="mt-0.5 h-5 w-5 rounded border-amber-400 text-amber-600 focus:ring-amber-500 cursor-pointer"
                    />
                    <div>
                      <label
                        htmlFor="emp-chk-as-sales"
                        className="font-bold text-sm text-amber-950 dark:text-amber-200 cursor-pointer flex items-center gap-1.5"
                      >
                        <Briefcase className="h-4 w-4 text-amber-600" />
                        As Sales / Wiraniaga (public.t_sales)
                      </label>
                      <p className="text-[11px] text-amber-900/80 dark:text-amber-300/80 mt-0.5">
                        {editingIsActiveSales && editingPicRecord
                          ? `Aktif (${editingPicRecord.pic_type}) • Area: ${editingPicRecord.assigned_area || '-'} • Komisi: ${editingPicRecord.default_commission_pct ?? 0}% • Payout: ${editingPicRecord.payout_method || 'PAYROLL'}`
                          : 'Centang untuk mendaftarkan karyawan ini sebagai Wiraniaga / PIC Event di tabel public.t_sales.'}
                      </p>
                    </div>
                  </div>

                  {editingIsActiveSales && (
                    <button
                      type="button"
                      onClick={() => openSalesDialog(editingSource)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-2 text-xs font-bold shadow-sm"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Lengkapi / Edit Data Sales
                    </button>
                  )}
                </div>
              )}

              {/* Data Mandatory HRIS (Read-Only) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                    <span>NIK Karyawan (HRIS)</span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                      <Lock className="h-3 w-3" /> Read-Only
                    </span>
                  </label>
                  <input
                    value={empForm.kode_customer}
                    readOnly
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 px-3 py-2 font-mono text-sm cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-200">Nama Lengkap (HRIS)</label>
                  <input
                    value={empForm.nama_customer}
                    readOnly
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 px-3 py-2 text-sm cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-200">Divisi / Departemen (HRIS)</label>
                  <input
                    value={empForm.remark}
                    readOnly
                    placeholder="-"
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 px-3 py-2 text-sm cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Data Kontak & Domisili (Boleh Diubah) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <div className="flex items-center justify-between">
                    <label className="font-semibold text-slate-700 dark:text-slate-200">
                      Telepon / WhatsApp (Dapat Diubah)
                    </label>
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
                    value={empForm.telepon_customer}
                    onChange={(e) => setEmpForm({ ...empForm, telepon_customer: e.target.value })}
                    onBlur={() => {
                      const norm = normalizePhoneWA(empForm.telepon_customer);
                      if (norm) setEmpForm((prev) => ({ ...prev, telepon_customer: norm }));
                    }}
                    placeholder="0812xxxxxxxx"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="font-semibold text-slate-700 dark:text-slate-200">
                    Alamat Domisili (Dapat Diubah)
                  </label>
                  <input
                    value={empForm.alamat_customer}
                    onChange={(e) => setEmpForm({ ...empForm, alamat_customer: e.target.value })}
                    placeholder="Jl. Babakan Sari No. 71, Bandung"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
          )}
        />

      <SalesPicModal
        open={salesModalOpen}
        form={salesForm}
        saving={savingSales}
        onChange={setSalesForm}
        onClose={() => setSalesModalOpen(false)}
        onSave={() => void saveSalesDialog()}
      />
    </>
  );
}
