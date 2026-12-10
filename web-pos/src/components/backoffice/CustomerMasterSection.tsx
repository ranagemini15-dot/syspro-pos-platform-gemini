import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Award,
  Briefcase,
  Building2,
  Download,
  ExternalLink,
  Lock,
  Pencil,
  Phone,
  Search,
  Sparkles,
  Unlock,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { backofficeApi, type MembershipRow, type PICRow } from '../../lib/backofficeApi';
import { boFetch } from '../../lib/backoffice/client';
import { APIError } from '../../lib/api';
import { formatCurrency } from '../../lib/format';
import { exportToExcel } from '../../lib/exportUtils';
import type { DataGridColumn } from '../../hooks/useDataGrid';
import { FormTemplateMaster } from '../templates/FormTemplateMaster';
import {
  buildSalesDialogForm,
  generateNextCustomerCode,
  isPhoneValid,
  normalizePhoneWA,
  SalesPicModal,
  toWhatsAppLink,
  type CustomerExtended,
  type SalesDialogForm,
} from './customerMasterShared';
import {
  CustomerImportModal,
  downloadCustomerImportTemplate,
} from './CustomerImportModal';

type CustomerAuditFilter =
  | 'all'
  | 'member'
  | 'institution'
  | 'employee'
  | 'sales'
  | 'general'
  | 'lp_wisata'
  | 'lp_rating'
  | 'pos_cashier'
  | 'hris'
  | 'invalid_phone';

type AcquisitionSourceKey =
  | 'LP_WISATA_QURAN'
  | 'LP_RATING_ERECEIPT'
  | 'POS_CASHIER'
  | 'HRIS_SYNC'
  | 'BACKOFFICE';

function getAcquisitionSourceCode(c: CustomerExtended): AcquisitionSourceKey {
  const raw = (c.acquisition_source ?? '').trim().toUpperCase();
  if (
    raw === 'LP_WISATA_QURAN' ||
    raw === 'LP_RATING_ERECEIPT' ||
    raw === 'POS_CASHIER' ||
    raw === 'HRIS_SYNC' ||
    raw === 'BACKOFFICE'
  ) {
    return raw;
  }
  if (c.sync_source?.trim()) return 'HRIS_SYNC';
  const rem = (c.remark ?? '').trim().toUpperCase();
  const kode = (c.kode_customer ?? '').trim().toUpperCase();
  if (rem === 'LP_WISATA_QURAN' || kode.startsWith('WQ-')) return 'LP_WISATA_QURAN';
  if (rem === 'LP_RATING_ERECEIPT' || kode.startsWith('MBR-')) return 'LP_RATING_ERECEIPT';
  return 'BACKOFFICE';
}

const ACQUISITION_META: Record<AcquisitionSourceKey, { label: string; badgeClass: string }> = {
  LP_WISATA_QURAN: {
    label: 'LP Wisata Quran',
    badgeClass:
      'bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800',
  },
  LP_RATING_ERECEIPT: {
    label: 'LP Rating & Struk',
    badgeClass:
      'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800',
  },
  POS_CASHIER: {
    label: 'Kasir POS',
    badgeClass:
      'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800',
  },
  HRIS_SYNC: {
    label: 'HRIS Sync',
    badgeClass:
      'bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800',
  },
  BACKOFFICE: {
    label: 'Backoffice',
    badgeClass:
      'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700',
  },
};

export function CustomerMasterSection() {
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [auditFilter, setAuditFilter] = useState<CustomerAuditFilter>('all');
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
    is_employee: false,
    is_institution: false,
    is_member: true,
    membership_id: null as number | null,
    remark: '',
  });
  const [membershipSearch, setMembershipSearch] = useState('');

  // State Dialog Wiraniaga / Sales (public.t_sales)
  const [salesModalOpen, setSalesModalOpen] = useState(false);
  const [savingSales, setSavingSales] = useState(false);
  const [salesForm, setSalesForm] = useState<SalesDialogForm | null>(null);

  // Bulk Excel/CSV Import State
  const [importOpen, setImportOpen] = useState(false);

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

  const membershipsQ = useQuery({
    queryKey: ['bo-memberships-active'],
    queryFn: () => backofficeApi.listMemberships(true),
    staleTime: 60_000,
  });

  const activeMemberships = useMemo<MembershipRow[]>(
    () => membershipsQ.data?.items ?? [],
    [membershipsQ.data],
  );

  const defaultMemberTierId = useMemo<number | null>(() => {
    const nonEmp = activeMemberships.find((m) => m.tier_code.toUpperCase() !== 'EMPLOYEE');
    return nonEmp ? nonEmp.membership_id : (activeMemberships[0]?.membership_id ?? 0);
  }, [activeMemberships]);

  const filteredMemberships = useMemo(() => {
    const q = membershipSearch.trim().toLowerCase();
    if (!q) return activeMemberships;
    return activeMemberships.filter(
      (m) =>
        m.membership_name.toLowerCase().includes(q) ||
        m.tier_code.toLowerCase().includes(q) ||
        (m.description ?? '').toLowerCase().includes(q),
    );
  }, [activeMemberships, membershipSearch]);

  const selectedMembership = useMemo(
    () => activeMemberships.find((m) => m.membership_id === custForm.membership_id) ?? null,
    [activeMemberships, custForm.membership_id],
  );

  // Pelanggan = Pelanggan Umum + Karyawan (seluruh t_customer)
  const allRows = useMemo<CustomerExtended[]>(
    () => customersQ.data?.items ?? [],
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
    const total = allRows.length;
    const member = allRows.filter((c) => c.is_member).length;
    const institution = allRows.filter((c) => c.is_institution).length;
    const employee = allRows.filter((c) => c.is_employee).length;
    const sales = allRows.filter((c) => Boolean(picByCustomerId.get(c.customer_id)?.is_active)).length;
    const general = allRows.filter((c) => !c.is_employee).length;
    const lpWisata = allRows.filter((c) => getAcquisitionSourceCode(c) === 'LP_WISATA_QURAN').length;
    const lpRating = allRows.filter((c) => getAcquisitionSourceCode(c) === 'LP_RATING_ERECEIPT').length;
    const posCashier = allRows.filter((c) => getAcquisitionSourceCode(c) === 'POS_CASHIER').length;
    const hris = allRows.filter((c) => getAcquisitionSourceCode(c) === 'HRIS_SYNC').length;
    const invalidPhone = allRows.filter((c) => !isPhoneValid(c.telepon_customer)).length;
    return { total, member, institution, employee, sales, general, lpWisata, lpRating, posCashier, hris, invalidPhone };
  }, [allRows, picByCustomerId]);

  const filteredRows = useMemo(() => {
    switch (auditFilter) {
      case 'member':
        return allRows.filter((c) => c.is_member);
      case 'institution':
        return allRows.filter((c) => c.is_institution);
      case 'employee':
        return allRows.filter((c) => c.is_employee);
      case 'sales':
        return allRows.filter((c) => Boolean(picByCustomerId.get(c.customer_id)?.is_active));
      case 'general':
        return allRows.filter((c) => !c.is_employee);
      case 'lp_wisata':
        return allRows.filter((c) => getAcquisitionSourceCode(c) === 'LP_WISATA_QURAN');
      case 'lp_rating':
        return allRows.filter((c) => getAcquisitionSourceCode(c) === 'LP_RATING_ERECEIPT');
      case 'pos_cashier':
        return allRows.filter((c) => getAcquisitionSourceCode(c) === 'POS_CASHIER');
      case 'hris':
        return allRows.filter((c) => getAcquisitionSourceCode(c) === 'HRIS_SYNC');
      case 'invalid_phone':
        return allRows.filter((c) => !isPhoneValid(c.telepon_customer));
      default:
        return allRows;
    }
  }, [allRows, auditFilter, picByCustomerId]);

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
      `Nonaktifkan status Sales (Wiraniaga) untuk "${c.nama_customer}" (${c.kode_customer}) di tabel t_sales?`,
    );
    if (!ok) return;

    setSavingSales(true);
    setFeedback(null);
    try {
      await backofficeApi.setPICStatus(existing.sales_id, false);
      setFeedback({
        type: 'ok',
        text: `Status Sales "${c.nama_customer}" dinonaktifkan pada public.t_sales.`,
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
        pic_type: salesForm.pic_type,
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
        text: `Data Sales / PIC "${salesForm.nama_pic}" (${salesForm.kode_customer}) tersimpan di public.t_sales.`,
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

  const openAdd = () => {
    setFeedback(null);
    setEditingSource(null);
    setCodeUnlocked(true);
    setMembershipSearch('');
    setCustForm({
      customer_id: 0,
      kode_customer: generateNextCustomerCode(allRows),
      nama_customer: '',
      alamat_customer: '',
      telepon_customer: '',
      is_employee: false,
      is_institution: false,
      is_member: true,
      membership_id: defaultMemberTierId,
      remark: '',
    });
    setMode('form');
  };

  const openEdit = (c: CustomerExtended) => {
    setFeedback(null);
    setEditingSource(c);
    setCodeUnlocked(false);
    setMembershipSearch('');
    setCustForm({
      customer_id: c.customer_id,
      kode_customer: c.kode_customer,
      nama_customer: c.nama_customer,
      alamat_customer: c.alamat_customer ?? '',
      telepon_customer: normalizePhoneWA(c.telepon_customer) || (c.telepon_customer ?? ''),
      is_employee: c.is_employee,
      is_institution: c.is_institution,
      is_member: c.is_member,
      membership_id:
        c.membership_id !== undefined && c.membership_id !== null
          ? c.membership_id
          : c.is_member
            ? defaultMemberTierId
            : null,
      remark: c.remark ?? '',
    });
    setMode('form');
  };

  // Karyawan di menu Pelanggan: data mandatory HRIS dikunci,
  // KECUALI telepon_customer, alamat_customer, is_member, is_institution, dan As Sales.
  const isEmployeeLocked = Boolean(
    editingSource && (editingSource.sync_source?.trim() || editingSource.is_employee),
  );
  const editingPicRecord = editingSource ? picByCustomerId.get(editingSource.customer_id) : undefined;
  const editingIsActiveSales = Boolean(editingPicRecord?.is_active);

  const saveCust = async () => {
    const rawPhoneDigits = custForm.telepon_customer.replace(/\D+/g, '');
    if (rawPhoneDigits.length > 0 && rawPhoneDigits.length < 9) {
      setFeedback({
        type: 'err',
        text: 'Nomor Telepon / WhatsApp minimal 9 digit angka (atau kosongkan jika belum ada).',
      });
      return;
    }
    const cleanPhone = normalizePhoneWA(custForm.telepon_customer);

    // Pertahankan persis data mandatory HRIS saat menyimpan karyawan di menu Pelanggan
    const cleanKode = isEmployeeLocked && editingSource ? editingSource.kode_customer : custForm.kode_customer.trim();
    const cleanNama =
      isEmployeeLocked && editingSource
        ? editingSource.nama_customer
        : custForm.nama_customer.replace(/\s+/g, ' ').trim();
    const cleanRemark =
      isEmployeeLocked && editingSource ? (editingSource.remark ?? '') : custForm.remark.trim().slice(0, 40);
    const finalIsEmployee = isEmployeeLocked && editingSource ? editingSource.is_employee : false;

    if (!cleanKode || !cleanNama) {
      setFeedback({ type: 'err', text: 'Kode Pelanggan dan Nama Lengkap wajib diisi.' });
      return;
    }
    if (custForm.is_member && (custForm.membership_id === null || custForm.membership_id === undefined)) {
      setFeedback({ type: 'err', text: 'Pilih Level Membership dari data master t_membership terlebih dahulu.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      await backofficeApi.upsertCustomer({
        customer_id: custForm.customer_id || undefined,
        kode_customer: cleanKode,
        nama_customer: cleanNama,
        alamat_customer: custForm.alamat_customer.trim(),
        telepon_customer: cleanPhone,
        is_employee: finalIsEmployee,
        is_institution: custForm.is_institution,
        is_member: custForm.is_member,
        membership_id: custForm.is_member ? custForm.membership_id : null,
        remark: cleanRemark,
      });
      setFeedback({
        type: 'ok',
        text: isEmployeeLocked
          ? `Kontak, alamat domisili, dan segmen pelanggan untuk karyawan "${cleanNama}" (${cleanKode}) berhasil diperbarui.`
          : `Data pelanggan "${cleanNama}" (${cleanKode}) berhasil disimpan.`,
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
      title: 'Data Pelanggan & Member (t_customer)',
      subtitle: `Filter: ${auditFilter} • Total ${filteredRows.length} data`,
      fileName: 'master-pelanggan-member',
      rows: filteredRows,
      columns: [
        { key: 'kode_customer', header: 'kode_customer' },
        { key: 'nama_customer', header: 'nama_customer' },
        { key: 'telepon_customer', header: 'telepon_customer', accessor: (c) => normalizePhoneWA(c.telepon_customer) },
        { key: 'remark', header: 'divisi_remark', accessor: (c) => c.remark ?? '' },
        { key: 'acquisition_source', header: 'sumber_akuisisi', accessor: (c) => ACQUISITION_META[getAcquisitionSourceCode(c)].label },
        { key: 'alamat_customer', header: 'alamat_customer', accessor: (c) => c.alamat_customer ?? '' },
        { key: 'is_employee', header: 'karyawan', accessor: (c) => (c.is_employee ? 'Y' : 'N') },
        { key: 'is_member', header: 'member', accessor: (c) => (c.is_member ? 'Y' : 'N') },
        { key: 'is_institution', header: 'instansi', accessor: (c) => (c.is_institution ? 'Y' : 'N') },
        {
          key: 'as_sales',
          header: 'as_sales',
          accessor: (c) => (picByCustomerId.get(c.customer_id)?.is_active ? 'Y' : 'N'),
        },
        { key: 'total_points', header: 'total_points', isNumber: true, align: 'right', accessor: (c) => c.total_points ?? 0 },
        { key: 'cashback_balance', header: 'cashback_balance', isMoney: true, align: 'right', accessor: (c) => c.cashback_balance ?? 0 },
      ],
    });
  };

  const cols: DataGridColumn<CustomerExtended>[] = [
    {
      key: 'kode_customer',
      header: 'Kode / NIK',
      render: (c) => <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{c.kode_customer}</span>,
    },
    {
      key: 'nama_customer',
      header: 'Nama Lengkap',
      render: (c) => <span className="font-semibold text-slate-900 dark:text-slate-100">{c.nama_customer}</span>,
    },
    {
      key: 'as_sales',
      header: 'As Sales',
      align: 'center',
      accessor: (c) => (picByCustomerId.get(c.customer_id)?.is_active ? 'Sales Aktif' : 'Bukan Sales'),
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
                className={`text-[10px] font-bold ${activeSales ? 'text-amber-700 dark:text-amber-300' : 'text-slate-400 dark:text-slate-500'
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
      header: 'Divisi / Grup',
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
        [
          c.is_member ? 'Member' : '',
          c.is_institution ? 'Instansi' : '',
          c.is_employee ? 'Karyawan' : '',
          picByCustomerId.get(c.customer_id)?.is_active ? 'Sales' : '',
        ]
          .filter(Boolean)
          .join(', '),
      render: (c) => {
        const activeSales = Boolean(picByCustomerId.get(c.customer_id)?.is_active);
        return (
          <div className="flex flex-wrap gap-1">
            {c.is_member && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                Member{c.membership_name ? ` · ${c.membership_name}` : ''}
              </span>
            )}
            {c.is_institution && (
              <span className="px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
                Instansi
              </span>
            )}
            {c.is_employee && (
              <span className="px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 text-[10px] font-bold">
                Karyawan
              </span>
            )}
            {activeSales && (
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-bold">
                <Briefcase className="h-2.5 w-2.5" />
                Sales
              </span>
            )}
            {c.sync_source && (
              <span
                title={`Sumber HRIS: ${c.sync_source}`}
                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold"
              >
                <Lock className="h-2.5 w-2.5" />
                HRIS
              </span>
            )}
            {!c.is_employee && !c.is_member && !c.is_institution && (
              <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px]">
                Umum
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'acquisition_source',
      header: 'Sumber Akuisisi',
      accessor: (c) => ACQUISITION_META[getAcquisitionSourceCode(c)].label,
      render: (c) => {
        const meta = ACQUISITION_META[getAcquisitionSourceCode(c)];
        return (
          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${meta.badgeClass}`}>
            {meta.label}
          </span>
        );
      },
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
      header: 'Alamat Domisili',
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

  const filterPills: Array<{ id: CustomerAuditFilter; label: string; count: number; warn?: boolean }> = [
    { id: 'all', label: 'Semua', count: stats.total },
    { id: 'general', label: 'Pelanggan Umum', count: stats.general },
    { id: 'member', label: 'Member', count: stats.member },
    { id: 'institution', label: 'Instansi', count: stats.institution },
    { id: 'employee', label: 'Karyawan', count: stats.employee },
    { id: 'sales', label: 'Sales / PIC', count: stats.sales },
    { id: 'lp_wisata', label: 'LP Wisata Quran', count: stats.lpWisata },
    { id: 'lp_rating', label: 'LP Rating & Struk', count: stats.lpRating },
    { id: 'pos_cashier', label: 'Kasir POS', count: stats.posCashier },
    { id: 'invalid_phone', label: 'WA Belum Valid', count: stats.invalidPhone, warn: stats.invalidPhone > 0 },
  ];

  return (
    <>
      <FormTemplateMaster
        title="Data Pelanggan & Member"
        subtitle="Mencakup Pelanggan Umum dan Karyawan (public.t_customer). Mendukung pendaftaran Member, Instansi, dan Sales/PIC (public.t_sales)."
        rows={filteredRows}
        columns={cols}
        getRowId={(c) => c.customer_id}
        loading={customersQ.isLoading || picsQ.isLoading}
        mode={mode}
        formTitle={
          custForm.customer_id
            ? `Edit ${isEmployeeLocked ? 'Karyawan (Pelanggan)' : 'Pelanggan'}: ${custForm.kode_customer}`
            : 'Tambah Pelanggan / Member / Instansi Baru'
        }
        saving={saving}
        onAdd={openAdd}
        onEdit={openEdit}
        onSave={() => void saveCust()}
        onCancel={() => setMode('list')}
        onRefresh={() => {
          void customersQ.refetch();
          void picsQ.refetch();
        }}
        onExport={handleExportExcel}
        toolbarRightSlot={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => downloadCustomerImportTemplate(filteredRows)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5 text-emerald-600" />
              Template Excel
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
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
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold border transition ${active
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
                        className={`px-1.5 py-0.2 rounded-full text-[10px] ${active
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
                className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${feedback.type === 'ok'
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
            {isEmployeeLocked && (
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/50 px-3.5 py-2.5 text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  Data mandatory HRIS (<strong>NIK, Nama Lengkap, Divisi, Status Karyawan</strong>) dikunci{' '}
                  <em>read-only</em>. Anda tetap dapat memperbarui <strong>Nomor Telepon/WA</strong>,{' '}
                  <strong>Alamat Domisili</strong>, serta mendaftarkan <strong>Member</strong>,{' '}
                  <strong>Instansi</strong>, dan <strong>Sales (t_sales)</strong>.
                </span>
              </div>
            )}

            {/* Checklist As Sales -> public.t_sales (hanya untuk data yang sudah tersimpan) */}
            {editingSource && (
              <div className="rounded-xl border-2 border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <input
                    id="cust-chk-as-sales"
                    type="checkbox"
                    checked={editingIsActiveSales}
                    disabled={savingSales}
                    onChange={(e) => void handleToggleAsSales(editingSource, e.target.checked)}
                    className="mt-0.5 h-5 w-5 rounded border-amber-400 text-amber-600 focus:ring-amber-500 cursor-pointer"
                  />
                  <div>
                    <label
                      htmlFor="cust-chk-as-sales"
                      className="font-bold text-sm text-amber-950 dark:text-amber-200 cursor-pointer flex items-center gap-1.5"
                    >
                      <Briefcase className="h-4 w-4 text-amber-600" />
                      As Sales / PIC (public.t_sales)
                    </label>
                    <p className="text-[11px] text-amber-900/80 dark:text-amber-300/80 mt-0.5">
                      {editingIsActiveSales && editingPicRecord
                        ? `Aktif (${editingPicRecord.pic_type}) • Area: ${editingPicRecord.assigned_area || '-'} • Komisi: ${editingPicRecord.default_commission_pct ?? 0}% • Payout: ${editingPicRecord.payout_method || 'TRANSFER'}`
                        : 'Centang untuk mendaftarkan pelanggan/member ini sebagai Sales / PIC Event di tabel t_sales.'}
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

            {/* Blok 1: Segmen Pelanggan (Member & Instansi selalu bisa diatur; Karyawan terkunci HRIS) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 space-y-2">
              <div className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-indigo-600" />
                Segmen & Hak Fasilitas
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setCustForm((prev) => {
                      const nextMember = !prev.is_member;
                      return {
                        ...prev,
                        is_member: nextMember,
                        membership_id: nextMember ? (prev.membership_id ?? defaultMemberTierId) : null,
                      };
                    })
                  }
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 font-bold transition ${custForm.is_member
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                    }`}
                >
                  <Award className="h-3.5 w-3.5" />
                  Member (Poin & Cashback)
                </button>

                <button
                  type="button"
                  onClick={() => setCustForm((prev) => ({ ...prev, is_institution: !prev.is_institution }))}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 font-bold transition ${custForm.is_institution
                    ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                    }`}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  Instansi / Corporate
                </button>

                <button
                  type="button"
                  disabled
                  title="Status Karyawan dikelola otomatis melalui Sync HRIS (menu Karyawan & Wiraniaga)"
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 font-bold opacity-75 cursor-not-allowed ${custForm.is_employee
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700'
                    }`}
                >
                  <Lock className="h-3 w-3" />
                  <UserCheck className="h-3.5 w-3.5" />
                  Karyawan (Otomatis HRIS)
                </button>
              </div>

              {/* Lookup Level Membership dari Master public.t_membership (tidak diketik manual) */}
              {custForm.is_member && (
                <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <Award className="h-3.5 w-3.5" />
                      Level Membership (Pilih dari Master <code className="font-mono">t_membership</code>) *
                    </label>
                    <Link
                      to="/backoffice/master/membership"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      Kelola Rules Membership
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <div className="relative">
                        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          value={membershipSearch}
                          onChange={(e) => setMembershipSearch(e.target.value)}
                          placeholder="Cari level membership (Basic, Silver, Gold, Platinum...)"
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs"
                        />
                      </div>
                      <select
                        required
                        value={custForm.membership_id ?? ''}
                        onChange={(e) =>
                          setCustForm((prev) => ({
                            ...prev,
                            membership_id: e.target.value === '' ? null : Number(e.target.value),
                          }))
                        }
                        className="w-full rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                      >
                        <option value="">-- Pilih Level dari Master t_membership --</option>
                        {filteredMemberships.map((m) => (
                          <option key={m.membership_id} value={m.membership_id}>
                            {m.membership_name} ({m.tier_code}) — Diskon {m.discount_percentage}% • Cashback{' '}
                            {m.cashback_percentage}%
                          </option>
                        ))}
                      </select>
                    </div>

                    {selectedMembership && (
                      <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 p-2.5 text-[11px] space-y-1">
                        <div className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center justify-between">
                          <span>
                            {selectedMembership.membership_name} ({selectedMembership.tier_code})
                          </span>
                          <span className="font-mono text-[10px]">
                            {selectedMembership.validity_days > 0
                              ? `Aktif ${selectedMembership.validity_days} hari`
                              : 'Seumur Hidup'}
                          </span>
                        </div>
                        <div className="text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>Diskon: <strong>{selectedMembership.discount_percentage}%</strong></span>
                          <span>Cashback: <strong>{selectedMembership.cashback_percentage}%</strong></span>
                          <span>
                            Poin:{' '}
                            <strong>
                              {selectedMembership.spend_per_point > 0
                                ? `${formatCurrency(selectedMembership.spend_per_point)} → ${selectedMembership.point_earned} pt`
                                : '-'}
                            </strong>
                          </span>
                        </div>
                        {selectedMembership.description && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {selectedMembership.description}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Blok 2: Identitas & Kontak */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700 dark:text-slate-200">
                    {isEmployeeLocked ? 'NIK Karyawan (HRIS)' : 'Kode Pelanggan *'}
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
                  ) : !isEmployeeLocked ? (
                    <button
                      type="button"
                      onClick={() => setCodeUnlocked((v) => !v)}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-400 hover:underline"
                    >
                      {codeUnlocked ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                      {codeUnlocked ? 'Kunci Kode' : 'Ubah Kode'}
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                      <Lock className="h-3 w-3" /> Kunci HRIS
                    </span>
                  )}
                </div>
                <input
                  value={custForm.kode_customer}
                  readOnly={isEmployeeLocked || (custForm.customer_id > 0 && !codeUnlocked)}
                  onChange={(e) => !isEmployeeLocked && setCustForm({ ...custForm, kode_customer: e.target.value })}
                  placeholder="CST-261200001"
                  className={`mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm ${isEmployeeLocked || (custForm.customer_id > 0 && !codeUnlocked)
                    ? 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 cursor-not-allowed'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
                    }`}
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-200">
                  Nama Lengkap {isEmployeeLocked ? '(HRIS)' : '*'}
                </label>
                <input
                  value={custForm.nama_customer}
                  readOnly={isEmployeeLocked}
                  onChange={(e) => !isEmployeeLocked && setCustForm({ ...custForm, nama_customer: e.target.value })}
                  placeholder="Nama pelanggan / instansi"
                  className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${isEmployeeLocked
                    ? 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 cursor-not-allowed'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
                    }`}
                />
              </div>

              {/* Nomor Telepon/WA: SELALU BISA DIEDIT termasuk untuk karyawan HRIS */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700 dark:text-slate-200">
                    Telepon / WhatsApp
                  </label>
                  {phoneDigitsLen > 0 && (
                    <span
                      className={`text-[10px] font-bold ${phoneOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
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

            {/* Blok 3: Divisi/Grup (kunci jika HRIS) & Alamat Domisili (SELALU BISA DIEDIT) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700 dark:text-slate-200">
                    {isEmployeeLocked ? 'Divisi / Departemen (HRIS)' : 'Catatan / Grup'}
                  </label>
                  <span className="text-[10px] text-slate-400">{custForm.remark.length}/40</span>
                </div>
                <input
                  maxLength={40}
                  readOnly={isEmployeeLocked}
                  value={custForm.remark}
                  onChange={(e) => !isEmployeeLocked && setCustForm({ ...custForm, remark: e.target.value })}
                  placeholder="Catatan singkat / nama komunitas"
                  className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${isEmployeeLocked
                    ? 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 cursor-not-allowed'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
                    }`}
                />
              </div>

              <div className="md:col-span-2">
                <label className="font-semibold text-slate-700 dark:text-slate-200">
                  Alamat Domisili / Kantor
                </label>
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
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200">
                    Ringkasan Loyalty & Aktivitas (Read-Only)
                  </div>
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${ACQUISITION_META[getAcquisitionSourceCode(editingSource)].badgeClass}`}>
                    Sumber: {ACQUISITION_META[getAcquisitionSourceCode(editingSource)].label}
                  </span>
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

      {/* Dialog Sales / PIC (public.t_sales) */}
      <SalesPicModal
        open={salesModalOpen}
        form={salesForm}
        saving={savingSales}
        onChange={setSalesForm}
        onClose={() => setSalesModalOpen(false)}
        onSave={() => void saveSalesDialog()}
      />

      {/* Modal Import Massal Excel / CSV */}
      <CustomerImportModal
        open={importOpen}
        allRows={allRows}
        filteredRows={filteredRows}
        onClose={() => setImportOpen(false)}
        onCompleted={(fb) => {
          setImportOpen(false);
          setFeedback(fb);
          void customersQ.refetch();
        }}
      />
    </>
  );
}
