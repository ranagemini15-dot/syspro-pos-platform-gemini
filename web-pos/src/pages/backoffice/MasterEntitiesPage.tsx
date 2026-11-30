import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import {
  backofficeApi,
  type BankRow,
  type KategoriRow,
  type PaymentMethodRow,
  type SuplierRow,
} from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import type { Customer } from '../../types/pos';
import type { DataGridColumn } from '../../hooks/useDataGrid';
import { FormTemplateMaster } from '../../components/templates/FormTemplateMaster';

type MasterEntityKind = 'pelanggan' | 'kategori' | 'supplier' | 'bank' | 'payment' | 'karyawan';

function parseQrisMetadata(raw: string): { nmid?: string; mcc?: string; mid?: string } {
  const out: { nmid?: string; mcc?: string; mid?: string } = {};
  const nmidMatch = raw.match(/0215(ID\d+)/);
  if (nmidMatch) out.nmid = nmidMatch[1];
  const mccMatch = raw.match(/5204(\d{4})/);
  if (mccMatch) out.mcc = mccMatch[1];
  const midMatch = raw.match(/02\d{2}(ID\d+)/);
  if (midMatch) out.mid = midMatch[1];
  return out;
}

/**
 * Unified Master Data module migrated from public.t_menu (menu_id: 5):
 * - frmMasterMember (/backoffice/master/pelanggan) -> public.t_customer
 * - frmMasterWiraniaga (/backoffice/master/karyawan) -> public.t_customer (is_employee)
 * - frmMasterKategori (/backoffice/master/kategori) -> public.t_kategori
 * - frmMasterSuplier (/backoffice/master/supplier) -> public.t_suplier
 * - frmMasterBank (/backoffice/master/bank) -> public.t_bank + public.t_bank_kode (111 banks + QRIS parser)
 * - frmSettingPayment (/backoffice/master/payment) -> public.t_pay_methode (dynamic POS active toggle!)
 */
export function MasterEntitiesPage() {
  const { entity } = useParams<{ entity: string }>();
  const kind: MasterEntityKind =
    entity === 'kategori' || entity === 'supplier' || entity === 'bank' || entity === 'payment' || entity === 'karyawan'
      ? entity
      : 'pelanggan';

  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [custForm, setCustForm] = useState({
    customer_id: 0,
    kode_customer: '',
    nama_customer: '',
    alamat_customer: '',
    telepon_customer: '',
    is_employee: kind === 'karyawan',
    is_institution: false,
    is_member: true,
    remark: '',
  });
  const [katForm, setKatForm] = useState({ id_kategori: 0, nama_kategori: '' });
  const [supForm, setSupForm] = useState<SuplierRow>({
    kode_suplier: '',
    nama_suplier: '',
    alamat_suplier: '',
    telepon_suplier: '',
    kontak_suplier: '',
    kota_suplier: '',
    email_suplier: '',
    is_active: true,
  });

  // Master Bank form (frmMasterBank.vb + t_bank_kode lookup)
  const [bankForm, setBankForm] = useState({
    bank_id: 0,
    bank_code: '',
    bank_name: '',
    bank_branch: '',
    bank_account_name: '',
    bank_account_number: '',
    bank_type: 'TRANSFER',
    bank_qris_nmid: '',
    bank_qris_mid: '',
    bank_qris_mcc: '',
    bank_qris_raw: '',
    bank_city: '',
    bank_postal_code: '',
    is_active: true,
  });
  const [bankCodeFilter, setBankCodeFilter] = useState('');

  // Setting Payment form (t_pay_methode dynamic POS switch)
  const [payForm, setPayForm] = useState({
    pay_id: 0,
    pay_code: '',
    pay_name: '',
    pay_category: 'BANK',
    cash_payment: false,
    tax_status: 'Y',
    tax_type: 'E',
    is_need_bank: false,
    is_need_refno: false,
    service_fee: 0,
    is_active: true,
  });

  const customersQ = useQuery({
    queryKey: ['bo-customers'],
    queryFn: () => backofficeApi.listCustomers(''),
    enabled: kind === 'pelanggan' || kind === 'karyawan',
  });
  const categoriesQ = useQuery({
    queryKey: ['bo-categories'],
    queryFn: backofficeApi.listCategories,
    enabled: kind === 'kategori',
  });
  const suppliersQ = useQuery({
    queryKey: ['bo-suppliers'],
    queryFn: backofficeApi.listSuppliers,
    enabled: kind === 'supplier',
  });
  const banksQ = useQuery({
    queryKey: ['bo-banks'],
    queryFn: () => backofficeApi.listBanks(false),
    enabled: kind === 'bank',
  });
  const bankCodesQ = useQuery({
    queryKey: ['bo-bank-codes'],
    queryFn: () => backofficeApi.listBankCodes(true),
    enabled: kind === 'bank',
    staleTime: 10 * 60_000,
  });
  const paymentsQ = useQuery({
    queryKey: ['bo-payments'],
    queryFn: () => backofficeApi.listPaymentMethods(false),
    enabled: kind === 'payment',
  });

  const filteredBankCodes = useMemo(() => {
    const all = bankCodesQ.data?.items ?? [];
    const q = bankCodeFilter.trim().toLowerCase();
    if (!q) return all;
    return all.filter((b) => b.bank_name.toLowerCase().includes(q) || b.bank_code.toLowerCase().includes(q));
  }, [bankCodesQ.data, bankCodeFilter]);

  const banner = feedback ? (
    <div
      className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${feedback.type === 'ok'
        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
        : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
        }`}
    >
      {feedback.text}
    </div>
  ) : null;

  if (kind === 'pelanggan' || kind === 'karyawan') {
    const allCust = customersQ.data?.items ?? [];
    const rows = kind === 'karyawan' ? allCust.filter((c) => c.is_employee) : allCust;
    const cols: DataGridColumn<Customer>[] = [
      { key: 'kode_customer', header: 'Kode / NIK', render: (c) => <span className="font-mono font-bold">{c.kode_customer}</span> },
      { key: 'nama_customer', header: 'Nama' },
      { key: 'telepon_customer', header: 'Telepon', accessor: (c) => c.telepon_customer ?? '-' },
      { key: 'is_member', header: 'Member', align: 'center', render: (c) => (c.is_member ? 'Ya' : '-') },
      {
        key: 'is_employee',
        header: 'Karyawan (40%/30% & Deduksi)',
        align: 'center',
        render: (c) =>
          c.is_employee ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300">
              Karyawan
            </span>
          ) : (
            '-'
          ),
      },
      { key: 'is_institution', header: 'Instansi', align: 'center', render: (c) => (c.is_institution ? 'Ya' : '-') },
      { key: 'total_points', header: 'Poin', align: 'right' },
    ];

    const saveCust = async () => {
      setSaving(true);
      setFeedback(null);
      try {
        await backofficeApi.upsertCustomer(custForm);
        setFeedback({ type: 'ok', text: `Data "${custForm.nama_customer}" tersimpan.` });
        setMode('list');
        void customersQ.refetch();
      } catch (err) {
        setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan.' });
      } finally {
        setSaving(false);
      }
    };

    return (
      <FormTemplateMaster
        title={kind === 'karyawan' ? 'Data Karyawan / Wiraniaga' : 'Data Pelanggan & Member'}
        subtitle="Sumber tabel public.t_customer + public.t_customer_membership (mendukung kuota diskon karyawan 40%/30% & pembayaran Deduksi Potong Gaji)."
        rows={rows}
        columns={cols}
        getRowId={(c) => c.customer_id}
        loading={customersQ.isLoading}
        mode={mode}
        saving={saving}
        onAdd={() => {
          setCustForm({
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
          setMode('form');
        }}
        onEdit={(c) => {
          setCustForm({
            customer_id: c.customer_id,
            kode_customer: c.kode_customer,
            nama_customer: c.nama_customer,
            alamat_customer: c.alamat_customer ?? '',
            telepon_customer: c.telepon_customer ?? '',
            is_employee: c.is_employee,
            is_institution: c.is_institution,
            is_member: c.is_member,
            remark: '',
          });
          setMode('form');
        }}
        onSave={() => void saveCust()}
        onCancel={() => setMode('list')}
        onRefresh={() => void customersQ.refetch()}
        feedbackBanner={banner}
        renderForm={() => (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="font-semibold">Kode Pelanggan / NIK *</label>
                <input value={custForm.kode_customer} onChange={(e) => setCustForm({ ...custForm, kode_customer: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm" />
              </div>
              <div>
                <label className="font-semibold">Nama Lengkap *</label>
                <input value={custForm.nama_customer} onChange={(e) => setCustForm({ ...custForm, nama_customer: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="font-semibold">Telepon</label>
                <input value={custForm.telepon_customer} onChange={(e) => setCustForm({ ...custForm, telepon_customer: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
              </div>
            </div>
            <div>
              <label className="font-semibold">Alamat</label>
              <input value={custForm.alamat_customer} onChange={(e) => setCustForm({ ...custForm, alamat_customer: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
            </div>
            <div className="flex flex-wrap gap-6">
              <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" checked={custForm.is_member} onChange={(e) => setCustForm({ ...custForm, is_member: e.target.checked })} /> Member</label>
              <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" checked={custForm.is_employee} onChange={(e) => setCustForm({ ...custForm, is_employee: e.target.checked })} /> Karyawan (Kuota 40%/30% &amp; Deduksi Potong Gaji)</label>
              <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" checked={custForm.is_institution} onChange={(e) => setCustForm({ ...custForm, is_institution: e.target.checked })} /> Instansi</label>
            </div>
          </div>
        )}
      />
    );
  }

  if (kind === 'kategori') {
    const cols: DataGridColumn<KategoriRow>[] = [
      { key: 'id_kategori', header: 'ID', width: 80, align: 'center' },
      { key: 'nama_kategori', header: 'Nama Kategori Barang' },
    ];
    return (
      <FormTemplateMaster
        title="Data Kategori Barang"
        subtitle="Master kategori produk."
        rows={categoriesQ.data?.items ?? []}
        columns={cols}
        getRowId={(k) => k.id_kategori}
        loading={categoriesQ.isLoading}
        mode={mode}
        saving={saving}
        onAdd={() => { setKatForm({ id_kategori: 0, nama_kategori: '' }); setMode('form'); }}
        onEdit={(k) => { setKatForm(k); setMode('form'); }}
        onSave={async () => {
          setSaving(true);
          try {
            await backofficeApi.upsertCategory(katForm);
            setFeedback({ type: 'ok', text: `Kategori "${katForm.nama_kategori}" disimpan.` });
            setMode('list');
            void categoriesQ.refetch();
          } catch (err) {
            setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan.' });
          } finally { setSaving(false); }
        }}
        onCancel={() => setMode('list')}
        onRefresh={() => void categoriesQ.refetch()}
        feedbackBanner={banner}
        renderForm={() => (
          <div className="max-w-md text-xs">
            <label className="font-semibold">Nama Kategori *</label>
            <input value={katForm.nama_kategori} onChange={(e) => setKatForm({ ...katForm, nama_kategori: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
          </div>
        )}
      />
    );
  }

  if (kind === 'supplier') {
    const cols: DataGridColumn<SuplierRow>[] = [
      { key: 'kode_suplier', header: 'Kode', render: (s) => <span className="font-mono font-bold">{s.kode_suplier}</span> },
      { key: 'nama_suplier', header: 'Nama Supplier' },
      { key: 'kota_suplier', header: 'Kota', accessor: (s) => s.kota_suplier ?? '-' },
      { key: 'telepon_suplier', header: 'Telepon', accessor: (s) => s.telepon_suplier ?? '-' },
      { key: 'kontak_suplier', header: 'Kontak PIC', accessor: (s) => s.kontak_suplier ?? '-' },
    ];
    return (
      <FormTemplateMaster
        title="Data Supplier"
        subtitle="Master pemasok."
        rows={suppliersQ.data?.items ?? []}
        columns={cols}
        getRowId={(s) => s.kode_suplier}
        loading={suppliersQ.isLoading}
        mode={mode}
        saving={saving}
        onAdd={() => { setSupForm({ kode_suplier: '', nama_suplier: '', alamat_suplier: '', telepon_suplier: '', kontak_suplier: '', kota_suplier: '', email_suplier: '', is_active: true }); setMode('form'); }}
        onEdit={(s) => { setSupForm(s); setMode('form'); }}
        onSave={async () => {
          setSaving(true);
          try {
            await backofficeApi.upsertSupplier(supForm);
            setFeedback({ type: 'ok', text: `Supplier "${supForm.nama_suplier}" disimpan.` });
            setMode('list');
            void suppliersQ.refetch();
          } catch (err) {
            setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan.' });
          } finally { setSaving(false); }
        }}
        onCancel={() => setMode('list')}
        onRefresh={() => void suppliersQ.refetch()}
        feedbackBanner={banner}
        renderForm={() => (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div><label className="font-semibold">Kode Supplier *</label><input value={supForm.kode_suplier} onChange={(e) => setSupForm({ ...supForm, kode_suplier: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm" /></div>
            <div><label className="font-semibold">Nama Supplier *</label><input value={supForm.nama_suplier} onChange={(e) => setSupForm({ ...supForm, nama_suplier: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" /></div>
            <div><label className="font-semibold">Telepon</label><input value={supForm.telepon_suplier ?? ''} onChange={(e) => setSupForm({ ...supForm, telepon_suplier: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" /></div>
            <div><label className="font-semibold">Kota</label><input value={supForm.kota_suplier ?? ''} onChange={(e) => setSupForm({ ...supForm, kota_suplier: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" /></div>
          </div>
        )}
      />
    );
  }

  // --- MASTER BANK & QRIS (frmMasterBank.vb + public.t_bank + public.t_bank_kode) ---
  if (kind === 'bank') {
    const toggleBank = async (row: BankRow) => {
      try {
        await backofficeApi.setBankStatus(row.bank_id, !row.is_active);
        setFeedback({ type: 'ok', text: `Bank "${row.bank_name}" ${!row.is_active ? 'diaktifkan' : 'dinonaktifkan'} di POS.` });
        void banksQ.refetch();
      } catch (err) {
        setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mengubah status bank.' });
      }
    };

    const cols: DataGridColumn<BankRow>[] = [
      { key: 'bank_code', header: 'Kode Bank', render: (b) => <span className="font-mono font-bold">{b.bank_code}</span> },
      { key: 'bank_name', header: 'Nama Bank' },
      { key: 'bank_type', header: 'Tipe', align: 'center', render: (b) => <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">{b.bank_type || 'TRANSFER'}</span> },
      { key: 'bank_account_number', header: 'No. Rekening', accessor: (b) => b.bank_account_number ?? '-' },
      { key: 'bank_account_name', header: 'Atas Nama', accessor: (b) => b.bank_account_name ?? '-' },
      {
        key: 'bank_qris_nmid',
        header: 'QRIS / NMID',
        render: (b) =>
          b.bank_qris_raw ? (
            <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
              {b.bank_qris_nmid || 'QRIS Aktif'}
            </span>
          ) : (
            <span className="text-slate-400">-</span>
          ),
      },
      {
        key: 'is_active',
        header: 'Status POS',
        align: 'center',
        render: (b) => (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void toggleBank(b);
            }}
            className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition ${b.is_active
              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200'
              : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-300'
              }`}
          >
            {b.is_active ? 'Aktif' : 'Nonaktif'}
          </button>
        ),
      },
    ];

    return (
      <FormTemplateMaster
        title="Master Bank &amp; QRIS (frmMasterBank)"
        subtitle="Konfigurasi rekening bank, EDC, dan template QRIS EMVCo (public.t_bank) dengan lookup 111 kode bank Indonesia (public.t_bank_kode)."
        rows={banksQ.data?.items ?? []}
        columns={cols}
        getRowId={(b) => b.bank_id}
        loading={banksQ.isLoading}
        mode={mode}
        saving={saving}
        onAdd={() => {
          setBankForm({
            bank_id: 0,
            bank_code: '',
            bank_name: '',
            bank_branch: '',
            bank_account_name: '',
            bank_account_number: '',
            bank_type: 'QRIS',
            bank_qris_nmid: '',
            bank_qris_mid: '',
            bank_qris_mcc: '',
            bank_qris_raw: '',
            bank_city: '',
            bank_postal_code: '',
            is_active: true,
          });
          setMode('form');
        }}
        onEdit={(b) => {
          setBankForm({
            bank_id: b.bank_id,
            bank_code: b.bank_code,
            bank_name: b.bank_name,
            bank_branch: b.bank_branch ?? '',
            bank_account_name: b.bank_account_name ?? '',
            bank_account_number: b.bank_account_number ?? '',
            bank_type: b.bank_type ?? 'TRANSFER',
            bank_qris_nmid: b.bank_qris_nmid ?? '',
            bank_qris_mid: b.bank_qris_mid ?? '',
            bank_qris_mcc: b.bank_qris_mcc ?? '',
            bank_qris_raw: b.bank_qris_raw ?? '',
            bank_city: b.bank_city ?? '',
            bank_postal_code: b.bank_postal_code ?? '',
            is_active: b.is_active,
          });
          setMode('form');
        }}
        onSave={async () => {
          setSaving(true);
          setFeedback(null);
          try {
            await backofficeApi.upsertBank(bankForm);
            setFeedback({ type: 'ok', text: `Data Bank "${bankForm.bank_name}" berhasil disimpan ke public.t_bank.` });
            setMode('list');
            void banksQ.refetch();
          } catch (err) {
            setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan bank.' });
          } finally {
            setSaving(false);
          }
        }}
        onCancel={() => setMode('list')}
        onRefresh={() => void banksQ.refetch()}
        feedbackBanner={banner}
        renderForm={() => (
          <div className="space-y-4 text-xs">
            {/* Lookup from public.t_bank_kode */}
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/30 p-3.5 space-y-2">
              <div className="font-bold text-indigo-800 dark:text-indigo-300">
                Pilih Cepat dari Referensi Kode Bank Indonesia (public.t_bank_kode — {bankCodesQ.data?.count ?? 0} bank)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={bankCodeFilter}
                  onChange={(e) => setBankCodeFilter(e.target.value)}
                  placeholder="Filter kode / nama bank (mis. BCA, Mandiri, CIMB, BSI)..."
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                />
                <select
                  value=""
                  onChange={(e) => {
                    const picked = (bankCodesQ.data?.items ?? []).find((x) => x.bank_code === e.target.value);
                    if (picked) {
                      setBankForm((prev) => ({ ...prev, bank_code: picked.bank_code, bank_name: picked.bank_name }));
                    }
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                >
                  <option value="">-- Pilih dari t_bank_kode untuk isi otomatis --</option>
                  {filteredBankCodes.slice(0, 60).map((bc) => (
                    <option key={bc.bank_code} value={bc.bank_code}>
                      [{bc.bank_code}] {bc.bank_name} ({bc.category || 'BANK'})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="font-semibold">Kode Bank *</label>
                <input value={bankForm.bank_code} onChange={(e) => setBankForm({ ...bankForm, bank_code: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm" />
              </div>
              <div>
                <label className="font-semibold">Nama Bank *</label>
                <input value={bankForm.bank_name} onChange={(e) => setBankForm({ ...bankForm, bank_name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="font-semibold">Tipe Channel</label>
                <select value={bankForm.bank_type} onChange={(e) => setBankForm({ ...bankForm, bank_type: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm">
                  <option value="QRIS">QRIS</option>
                  <option value="TRANSFER">TRANSFER</option>
                  <option value="VA">VA</option>
                  <option value="EWALLET">EWALLET</option>
                </select>
              </div>
              <div>
                <label className="font-semibold">Nomor Rekening</label>
                <input value={bankForm.bank_account_number} onChange={(e) => setBankForm({ ...bankForm, bank_account_number: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm" />
              </div>
              <div>
                <label className="font-semibold">Atas Nama Rekening / Merchant</label>
                <input value={bankForm.bank_account_name} onChange={(e) => setBankForm({ ...bankForm, bank_account_name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="font-semibold">Cabang / Kota</label>
                <input value={bankForm.bank_branch} onChange={(e) => setBankForm({ ...bankForm, bank_branch: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
              </div>
            </div>

            <div>
              <label className="font-semibold">Payload Mentah QRIS Statis (Auto-Parse NMID &amp; MCC seperti frmMasterBank)</label>
              <textarea
                rows={3}
                value={bankForm.bank_qris_raw}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed = raw.length > 20 ? parseQrisMetadata(raw) : {};
                  setBankForm((prev) => ({
                    ...prev,
                    bank_qris_raw: raw,
                    bank_qris_nmid: parsed.nmid ?? prev.bank_qris_nmid,
                    bank_qris_mcc: parsed.mcc ?? prev.bank_qris_mcc,
                    bank_qris_mid: parsed.mid ?? prev.bank_qris_mid,
                  }));
                }}
                placeholder="Paste string QRIS EMVCo (000201010211...)"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="font-semibold">QRIS NMID</label>
                <input value={bankForm.bank_qris_nmid} onChange={(e) => setBankForm({ ...bankForm, bank_qris_nmid: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm" />
              </div>
              <div>
                <label className="font-semibold">QRIS MID</label>
                <input value={bankForm.bank_qris_mid} onChange={(e) => setBankForm({ ...bankForm, bank_qris_mid: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm" />
              </div>
              <div>
                <label className="font-semibold">QRIS MCC</label>
                <input value={bankForm.bank_qris_mcc} onChange={(e) => setBankForm({ ...bankForm, bank_qris_mcc: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm" />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={bankForm.is_active} onChange={(e) => setBankForm({ ...bankForm, is_active: e.target.checked })} />
              Aktif digunakan di Kasir POS
            </label>
          </div>
        )}
      />
    );
  }

  // --- SETTING PAYMENT (frmSettingPayment -> public.t_pay_methode dynamic POS switch!) ---
  const togglePayment = async (row: PaymentMethodRow) => {
    try {
      await backofficeApi.setPaymentMethodStatus(row.pay_id, !row.is_active);
      setFeedback({
        type: 'ok',
        text: `Metode "${row.pay_name}" ${!row.is_active ? 'diaktifkan (Y)' : 'dinonaktifkan (N)'} pada t_pay_methode — Kasir POS langsung menyesuaikan.`,
      });
      void paymentsQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mengubah status metode pembayaran.' });
    }
  };

  const payCols: DataGridColumn<PaymentMethodRow>[] = [
    { key: 'pay_code', header: 'Kode', render: (p) => <span className="font-mono font-bold">{p.pay_code}</span> },
    {
      key: 'pay_name',
      header: 'Metode Pembayaran',
      render: (p) => (
        <div className="flex items-center gap-2">
          <span className="font-semibold">{p.pay_name}</span>
          {p.requires_employee && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300">
              Potong Gaji Karyawan
            </span>
          )}
        </div>
      ),
    },
    { key: 'method_key', header: 'Mapping Key', render: (p) => <span className="font-mono text-[11px] text-slate-500">{p.method_key}</span> },
    { key: 'cash_payment', header: 'Laci Tunai', align: 'center', render: (p) => (p.cash_payment ? 'Ya' : 'Tidak') },
    { key: 'is_need_bank', header: 'Pilih Bank', align: 'center', render: (p) => (p.is_need_bank ? 'Ya' : 'Tidak') },
    {
      key: 'is_active',
      header: 'Aktif di POS (payment_active)',
      align: 'center',
      render: (p) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void togglePayment(p);
          }}
          className={`px-3 py-1 rounded-full text-[11px] font-bold transition ${p.is_active
            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200'
            : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 hover:bg-rose-200'
            }`}
        >
          {p.is_active ? 'Aktif (Y)' : 'Nonaktif (N)'}
        </button>
      ),
    },
  ];

  return (
    <FormTemplateMaster
      title="Setting Metode Pembayaran Dinamis (frmSettingPayment)"
      subtitle="Mengontrol langsung public.t_pay_methode (payment_active = 'Y'/'N'). Klik status Aktif/Nonaktif untuk menampilkan atau menyembunyikan metode bayar (termasuk Deduksi Potong Gaji & QRIS) di layar Kasir POS."
      rows={paymentsQ.data?.items ?? []}
      columns={payCols}
      getRowId={(p) => p.pay_id}
      loading={paymentsQ.isLoading}
      mode={mode}
      saving={saving}
      onAdd={() => {
        setPayForm({
          pay_id: 0,
          pay_code: '',
          pay_name: '',
          pay_category: 'BANK',
          cash_payment: false,
          tax_status: 'Y',
          tax_type: 'E',
          is_need_bank: true,
          is_need_refno: false,
          service_fee: 0,
          is_active: true,
        });
        setMode('form');
      }}
      onEdit={(p) => {
        setPayForm({
          pay_id: p.pay_id,
          pay_code: p.pay_code,
          pay_name: p.pay_name,
          pay_category: p.pay_category ?? 'BANK',
          cash_payment: p.cash_payment,
          tax_status: p.tax_status || 'Y',
          tax_type: p.tax_type || 'E',
          is_need_bank: p.is_need_bank,
          is_need_refno: p.is_need_refno,
          service_fee: p.service_fee,
          is_active: p.is_active,
        });
        setMode('form');
      }}
      onSave={async () => {
        setSaving(true);
        setFeedback(null);
        try {
          await backofficeApi.upsertPaymentMethod(payForm);
          setFeedback({ type: 'ok', text: `Metode pembayaran "${payForm.pay_name}" tersimpan di public.t_pay_methode.` });
          setMode('list');
          void paymentsQ.refetch();
        } catch (err) {
          setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan metode pembayaran.' });
        } finally {
          setSaving(false);
        }
      }}
      onCancel={() => setMode('list')}
      onRefresh={() => void paymentsQ.refetch()}
      feedbackBanner={banner}
      renderForm={() => (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="font-semibold">Kode Payment *</label>
              <input value={payForm.pay_code} onChange={(e) => setPayForm({ ...payForm, pay_code: e.target.value })} placeholder="Contoh: 04, 06" className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm" />
            </div>
            <div>
              <label className="font-semibold">Nama Metode Pembayaran *</label>
              <input value={payForm.pay_name} onChange={(e) => setPayForm({ ...payForm, pay_name: e.target.value })} placeholder="Cash / QRIS / Deduksi / Transfer" className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="font-semibold">Kategori</label>
              <select value={payForm.pay_category} onChange={(e) => setPayForm({ ...payForm, pay_category: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm">
                <option value="CASH">CASH</option>
                <option value="BANK">BANK</option>
                <option value="QRIS">QRIS</option>
                <option value="EWALLET">EWALLET</option>
                <option value="OTHER">OTHER (Deduksi / Potong Gaji)</option>
              </select>
            </div>
          </div>
          <div className="flex flex-wrap gap-6">
            <label className="inline-flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={payForm.is_active} onChange={(e) => setPayForm({ ...payForm, is_active: e.target.checked })} />
              Aktif di Kasir POS (payment_active = &apos;Y&apos;)
            </label>
            <label className="inline-flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={payForm.cash_payment} onChange={(e) => setPayForm({ ...payForm, cash_payment: e.target.checked })} />
              Buka Laci Tunai (cash_payment = &apos;Y&apos;)
            </label>
            <label className="inline-flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={payForm.is_need_bank} onChange={(e) => setPayForm({ ...payForm, is_need_bank: e.target.checked })} />
              Perlu Pilih Bank
            </label>
            <label className="inline-flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={payForm.is_need_refno} onChange={(e) => setPayForm({ ...payForm, is_need_refno: e.target.checked })} />
              Perlu No. Referensi / EDC
            </label>
          </div>
        </div>
      )}
    />
  );
}
