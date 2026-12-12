import { useEffect, useMemo, useState } from 'react';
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
import type { DataGridColumn } from '../../hooks/useDataGrid';
import { FormTemplateMaster } from '../../components/templates/FormTemplateMaster';
import { CustomerMasterSection } from '../../components/backoffice/CustomerMasterSection';
import { EmployeeMasterSection } from '../../components/backoffice/EmployeeMasterSection';
import { MembershipMasterSection } from '../../components/backoffice/MembershipMasterSection';
import { SupplierB2BAccountModal } from '../../components/backoffice/SupplierB2BAccountModal';
import { EntityScopeBadge, EntityScopeSelector } from '../../components/common/EntityScopeSelector';

type MasterEntityKind = 'pelanggan' | 'kategori' | 'supplier' | 'bank' | 'payment' | 'karyawan' | 'membership';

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

export function MasterEntitiesPage() {
  const { entity } = useParams<{ entity: string }>();
  const kind: MasterEntityKind =
    entity === 'kategori' ||
      entity === 'supplier' ||
      entity === 'bank' ||
      entity === 'payment' ||
      entity === 'karyawan' ||
      entity === 'membership'
      ? entity
      : 'pelanggan';

  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setMode('list');
    setFeedback(null);
  }, [kind]);

  const [katForm, setKatForm] = useState<{ id_kategori: number; entity_id: number | null; nama_kategori: string }>({
    id_kategori: 0,
    entity_id: null,
    nama_kategori: '',
  });
  const [supForm, setSupForm] = useState<SuplierRow>({
    kode_suplier: '',
    entity_id: null,
    nama_suplier: '',
    alamat_suplier: '',
    telepon_suplier: '',
    kontak_suplier: '',
    kota_suplier: '',
    email_suplier: '',
    is_active: true,
    business_model: 'OUTRIGHT',
    portal_enabled: false,
    portal_show_retail_price: false,
    lead_time_days: 7,
    payment_terms_days: 30,
    min_order_qty: 1,
    settlement_calc_basis: 'HPP',
    consignment_margin_pct: 0,
  });
  const [b2bAccountSupplier, setB2bAccountSupplier] = useState<SuplierRow | null>(null);

  const [bankForm, setBankForm] = useState({
    bank_id: 0,
    entity_id: null as number | null,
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
    return all.filter(
      (b) => b.bank_name.toLowerCase().includes(q) || b.bank_code.toLowerCase().includes(q),
    );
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

  // --- DATA PELANGGAN & MEMBER (Pelanggan Umum + Karyawan, Daftar Member / Instansi / Sales) ---
  if (kind === 'pelanggan') {
    return <CustomerMasterSection />;
  }

  // --- DATA KARYAWAN & WIRANIAGA (Khusus Karyawan Sync HRIS VSU + Checklist As Sales) ---
  if (kind === 'karyawan') {
    return <EmployeeMasterSection />;
  }

  // --- MASTER MEMBERSHIP & LOYALTY RULES (public.t_membership) ---
  if (kind === 'membership') {
    return <MembershipMasterSection />;
  }

  // --- MASTER KATEGORI (public.t_kategori) ---
  if (kind === 'kategori') {
    const cols: DataGridColumn<KategoriRow>[] = [
      {
        key: 'id_kategori',
        header: 'ID',
        render: (k) => <span className="font-mono font-bold">{k.id_kategori}</span>,
      },
      { key: 'nama_kategori', header: 'Nama Kategori' },
      {
        key: 'entity_name',
        header: 'Cakupan PT',
        accessor: (k) => k.entity_name || 'Semua PT',
        render: (k) => <EntityScopeBadge entityName={k.entity_name} />,
      },
    ];
    return (
      <FormTemplateMaster
        title="Master Kategori Produk"
        subtitle="Sumber tabel public.t_kategori."
        rows={categoriesQ.data?.items ?? []}
        columns={cols}
        getRowId={(k) => k.id_kategori}
        loading={categoriesQ.isLoading}
        mode={mode}
        saving={saving}
        onAdd={() => {
          setKatForm({ id_kategori: 0, entity_id: null, nama_kategori: '' });
          setMode('form');
        }}
        onEdit={(k) => {
          setKatForm({ id_kategori: k.id_kategori, entity_id: k.entity_id ?? null, nama_kategori: k.nama_kategori });
          setMode('form');
        }}
        onSave={async () => {
          setSaving(true);
          setFeedback(null);
          try {
            await backofficeApi.upsertCategory({
              id_kategori: katForm.id_kategori || undefined,
              entity_id: katForm.entity_id,
              nama_kategori: katForm.nama_kategori.trim(),
            });
            setFeedback({ type: 'ok', text: `Kategori "${katForm.nama_kategori}" berhasil disimpan.` });
            setMode('list');
            void categoriesQ.refetch();
          } catch (err) {
            setFeedback({
              type: 'err',
              text: err instanceof APIError ? err.message : 'Gagal menyimpan kategori.',
            });
          } finally {
            setSaving(false);
          }
        }}
        onCancel={() => setMode('list')}
        onRefresh={() => void categoriesQ.refetch()}
        feedbackBanner={banner}
        renderForm={() => (
          <div className="max-w-md space-y-3 text-xs">
            <div>
              <label className="font-semibold">Nama Kategori *</label>
              <input
                value={katForm.nama_kategori}
                onChange={(e) => setKatForm({ ...katForm, nama_kategori: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <EntityScopeSelector
              value={katForm.entity_id}
              onChange={(entity_id) => setKatForm((prev) => ({ ...prev, entity_id }))}
            />
          </div>
        )}
      />
    );
  }

  // --- MASTER SUPPLIER (public.t_suplier) ---
  if (kind === 'supplier') {
    const cols: DataGridColumn<SuplierRow>[] = [
      {
        key: 'kode_suplier',
        header: 'Kode',
        render: (s) => <span className="font-mono font-bold">{s.kode_suplier}</span>,
      },
      { key: 'nama_suplier', header: 'Nama Supplier' },
      {
        key: 'entity_name',
        header: 'Cakupan PT',
        accessor: (s) => s.entity_name || 'Semua PT',
        render: (s) => <EntityScopeBadge entityName={s.entity_name} />,
      },
      { key: 'kota_suplier', header: 'Kota', accessor: (s) => s.kota_suplier ?? '-' },
      { key: 'telepon_suplier', header: 'Telepon', accessor: (s) => s.telepon_suplier ?? '-' },
      {
        key: 'business_model',
        header: 'Model & Portal B2B',
        accessor: (s) => `${s.business_model || 'OUTRIGHT'} ${s.portal_enabled ? 'Aktif' : 'Nonaktif'}`,
        render: (s) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              {s.business_model === 'CONSIGNMENT'
                ? 'Konsinyasi'
                : s.business_model === 'HYBRID'
                  ? 'Hybrid'
                  : 'Beli Putus'}
            </span>
            {s.portal_enabled && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                Portal ({s.portal_account_count ?? 0} akun)
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setB2bAccountSupplier(s);
              }}
              className="rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-600 hover:text-white text-indigo-700 dark:text-indigo-300 px-2 py-0.5 text-[10px] font-bold transition"
            >
              Akun B2B
            </button>
          </div>
        ),
      },
    ];
    return (
      <>
        <FormTemplateMaster
          title="Data Supplier"
          subtitle="Master pemasok & pengaturan akses Portal B2B Supplier (public.t_suplier)."
          rows={suppliersQ.data?.items ?? []}
          columns={cols}
          getRowId={(s) => s.kode_suplier}
          loading={suppliersQ.isLoading}
          mode={mode}
          saving={saving}
          onAdd={() => {
            setSupForm({
              kode_suplier: '',
              entity_id: null,
              nama_suplier: '',
              alamat_suplier: '',
              telepon_suplier: '',
              kontak_suplier: '',
              kota_suplier: '',
              email_suplier: '',
              is_active: true,
              business_model: 'OUTRIGHT',
              portal_enabled: false,
              portal_show_retail_price: false,
              lead_time_days: 7,
              payment_terms_days: 30,
              min_order_qty: 1,
              settlement_calc_basis: 'HPP',
              consignment_margin_pct: 0,
            });
            setMode('form');
          }}
          onEdit={(s) => {
            setSupForm({
              kode_suplier: s.kode_suplier,
              entity_id: s.entity_id ?? null,
              nama_suplier: s.nama_suplier,
              alamat_suplier: s.alamat_suplier ?? '',
              telepon_suplier: s.telepon_suplier ?? '',
              kontak_suplier: s.kontak_suplier ?? '',
              kota_suplier: s.kota_suplier ?? '',
              email_suplier: s.email_suplier ?? '',
              is_active: s.is_active,
              business_model: s.business_model || 'OUTRIGHT',
              portal_enabled: Boolean(s.portal_enabled),
              portal_show_retail_price: Boolean(s.portal_show_retail_price),
              lead_time_days: s.lead_time_days ?? 7,
              payment_terms_days: s.payment_terms_days ?? 30,
              min_order_qty: s.min_order_qty ?? 1,
              settlement_calc_basis: s.settlement_calc_basis || 'HPP',
              consignment_margin_pct: s.consignment_margin_pct ?? 0,
            });
            setMode('form');
          }}
          onSave={async () => {
            setSaving(true);
            setFeedback(null);
            try {
              await backofficeApi.upsertSupplier(supForm);
              setFeedback({ type: 'ok', text: `Supplier "${supForm.nama_suplier}" berhasil disimpan.` });
              setMode('list');
              void suppliersQ.refetch();
            } catch (err) {
              setFeedback({
                type: 'err',
                text: err instanceof APIError ? err.message : 'Gagal menyimpan supplier.',
              });
            } finally {
              setSaving(false);
            }
          }}
          onCancel={() => setMode('list')}
          onRefresh={() => void suppliersQ.refetch()}
          feedbackBanner={banner}
          renderForm={() => (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-semibold">Kode Supplier *</label>
                <input
                  value={supForm.kode_suplier}
                  onChange={(e) => setSupForm({ ...supForm, kode_suplier: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Nama Supplier *</label>
                <input
                  value={supForm.nama_suplier}
                  onChange={(e) => setSupForm({ ...supForm, nama_suplier: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Telepon</label>
                <input
                  value={supForm.telepon_suplier ?? ''}
                  onChange={(e) => setSupForm({ ...supForm, telepon_suplier: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Kota</label>
                <input
                  value={supForm.kota_suplier ?? ''}
                  onChange={(e) => setSupForm({ ...supForm, kota_suplier: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Kontak PIC</label>
                <input
                  value={supForm.kontak_suplier ?? ''}
                  onChange={(e) => setSupForm({ ...supForm, kontak_suplier: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Email</label>
                <input
                  value={supForm.email_suplier ?? ''}
                  onChange={(e) => setSupForm({ ...supForm, email_suplier: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="font-semibold">Alamat</label>
                <input
                  value={supForm.alamat_suplier ?? ''}
                  onChange={(e) => setSupForm({ ...supForm, alamat_suplier: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <EntityScopeSelector
                value={supForm.entity_id ?? null}
                onChange={(entity_id) => setSupForm((prev) => ({ ...prev, entity_id }))}
                className="md:col-span-2"
              />
              <div className="md:col-span-2 rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/20 p-3.5 space-y-3">
                <div className="font-bold text-indigo-900 dark:text-indigo-200">
                  Pengaturan Kerjasama &amp; B2B Supplier Portal
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="font-semibold">Model Kerjasama</label>
                    <select
                      value={supForm.business_model || 'OUTRIGHT'}
                      onChange={(e) => setSupForm({ ...supForm, business_model: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                    >
                      <option value="OUTRIGHT">Beli Putus (Outright)</option>
                      <option value="CONSIGNMENT">Konsinyasi</option>
                      <option value="HYBRID">Hybrid</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold">Lead Time Kirim (Hari)</label>
                    <input
                      type="number"
                      min={1}
                      value={supForm.lead_time_days ?? 7}
                      onChange={(e) => setSupForm({ ...supForm, lead_time_days: Math.max(1, Number(e.target.value) || 7) })}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                    />
                  </div>
                  <div>
                    <label className="font-semibold">Termin Bayar / TOP (Hari)</label>
                    <input
                      type="number"
                      min={0}
                      value={supForm.payment_terms_days ?? 30}
                      onChange={(e) => setSupForm({ ...supForm, payment_terms_days: Math.max(0, Number(e.target.value) || 0) })}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                    />
                  </div>
                  <div>
                    <label className="font-semibold">Min. Order Qty (MOQ)</label>
                    <input
                      type="number"
                      min={1}
                      value={supForm.min_order_qty ?? 1}
                      onChange={(e) => setSupForm({ ...supForm, min_order_qty: Math.max(1, Number(e.target.value) || 1) })}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-semibold">Dasar Hitung Closing / Pembayaran Supplier</label>
                    <select
                      value={supForm.settlement_calc_basis || 'HPP'}
                      onChange={(e) => setSupForm({ ...supForm, settlement_calc_basis: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                    >
                      <option value="HPP">Berdasarkan HPP / Harga Beli Produk (Qty × HPP)</option>
                      <option value="OMZET_MARGIN">Berdasarkan Omzet Retail Bersih − Margin/Komisi Toko (%)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-semibold">
                      Margin / Komisi Toko (%) {supForm.settlement_calc_basis === 'OMZET_MARGIN' ? '— Aktif' : '(untuk basis Omzet)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={supForm.consignment_margin_pct ?? 0}
                      onChange={(e) =>
                        setSupForm({
                          ...supForm,
                          consignment_margin_pct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        })
                      }
                      placeholder="0% = 100% omzet ke supplier internal; 20% = bagi hasil 80/20"
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 pt-1">
                  <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(supForm.portal_enabled)}
                      onChange={(e) => setSupForm({ ...supForm, portal_enabled: e.target.checked })}
                    />
                    Aktifkan Akses Portal B2B Supplier (/supplier)
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(supForm.portal_show_retail_price)}
                      onChange={(e) => setSupForm({ ...supForm, portal_show_retail_price: e.target.checked })}
                    />
                    Tampilkan Harga Jual Retail &amp; Omzet Toko (umumnya untuk Konsinyasi)
                  </label>
                </div>
              </div>
            </div>
          )}
        />
        {b2bAccountSupplier && (
          <SupplierB2BAccountModal
            supplier={b2bAccountSupplier}
            onClose={() => setB2bAccountSupplier(null)}
            onChanged={() => void suppliersQ.refetch()}
          />
        )}
      </>
    );
  }

  // --- MASTER BANK & QRIS (public.t_bank + public.t_bank_kode) ---
  if (kind === 'bank') {
    const toggleBank = async (row: BankRow) => {
      try {
        await backofficeApi.setBankStatus(row.bank_id, !row.is_active);
        setFeedback({
          type: 'ok',
          text: `Bank "${row.bank_name}" ${!row.is_active ? 'diaktifkan' : 'dinonaktifkan'} di POS.`,
        });
        void banksQ.refetch();
      } catch (err) {
        setFeedback({
          type: 'err',
          text: err instanceof APIError ? err.message : 'Gagal mengubah status bank.',
        });
      }
    };

    const cols: DataGridColumn<BankRow>[] = [
      {
        key: 'bank_code',
        header: 'Kode Bank',
        render: (b) => <span className="font-mono font-bold">{b.bank_code}</span>,
      },
      { key: 'bank_name', header: 'Nama Bank' },
      {
        key: 'entity_name',
        header: 'Milik PT',
        accessor: (b) => b.entity_name || 'Semua PT',
        render: (b) => <EntityScopeBadge entityName={b.entity_name} />,
      },
      {
        key: 'bank_type',
        header: 'Tipe',
        align: 'center',
        render: (b) => (
          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
            {b.bank_type || 'TRANSFER'}
          </span>
        ),
      },
      {
        key: 'bank_account_number',
        header: 'No. Rekening',
        accessor: (b) => b.bank_account_number ?? '-',
      },
      {
        key: 'bank_account_name',
        header: 'Atas Nama',
        accessor: (b) => b.bank_account_name ?? '-',
      },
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
        title="Master Bank & QRIS (frmMasterBank)"
        subtitle="Konfigurasi rekening bank, EDC, dan template QRIS EMVCo (public.t_bank) dengan lookup kode bank Indonesia (public.t_bank_kode)."
        rows={banksQ.data?.items ?? []}
        columns={cols}
        getRowId={(b) => b.bank_id}
        loading={banksQ.isLoading}
        mode={mode}
        saving={saving}
        onAdd={() => {
          setBankForm({
            bank_id: 0,
            entity_id: null,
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
            entity_id: b.entity_id ?? null,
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
            await backofficeApi.upsertBank({
              ...bankForm,
              bank_id: bankForm.bank_id || undefined,
            });
            setFeedback({
              type: 'ok',
              text: `Data Bank "${bankForm.bank_name}" berhasil disimpan ke public.t_bank.`,
            });
            setMode('list');
            void banksQ.refetch();
          } catch (err) {
            setFeedback({
              type: 'err',
              text: err instanceof APIError ? err.message : 'Gagal menyimpan bank.',
            });
          } finally {
            setSaving(false);
          }
        }}
        onCancel={() => setMode('list')}
        onRefresh={() => void banksQ.refetch()}
        feedbackBanner={banner}
        renderForm={() => (
          <div className="space-y-4 text-xs">
            <EntityScopeSelector
              value={bankForm.entity_id}
              onChange={(entity_id) => setBankForm((prev) => ({ ...prev, entity_id }))}
              label="Kepemilikan Rekening / QRIS (PT / Entitas)"
              helperText="Pilih PT pemilik rekening bank/QRIS agar settlement pembayaran tidak tertukar antar PT, atau pilih Semua PT jika rekening bersama."
            />
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/30 p-3.5 space-y-2">
              <div className="font-bold text-indigo-800 dark:text-indigo-300">
                Pilih Cepat dari Referensi Kode Bank Indonesia (public.t_bank_kode —{' '}
                {bankCodesQ.data?.count ?? 0} bank)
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
                    const picked = (bankCodesQ.data?.items ?? []).find(
                      (x) => x.bank_code === e.target.value,
                    );
                    if (picked) {
                      setBankForm((prev) => ({
                        ...prev,
                        bank_code: picked.bank_code,
                        bank_name: picked.bank_name,
                      }));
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
                <input
                  value={bankForm.bank_code}
                  onChange={(e) => setBankForm({ ...bankForm, bank_code: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Nama Bank *</label>
                <input
                  value={bankForm.bank_name}
                  onChange={(e) => setBankForm({ ...bankForm, bank_name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Tipe</label>
                <select
                  value={bankForm.bank_type}
                  onChange={(e) => setBankForm({ ...bankForm, bank_type: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  <option value="TRANSFER">TRANSFER</option>
                  <option value="QRIS">QRIS</option>
                  <option value="EDC">EDC</option>
                  <option value="EWALLET">EWALLET</option>
                </select>
              </div>
              <div>
                <label className="font-semibold">No. Rekening</label>
                <input
                  value={bankForm.bank_account_number}
                  onChange={(e) => setBankForm({ ...bankForm, bank_account_number: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Atas Nama</label>
                <input
                  value={bankForm.bank_account_name}
                  onChange={(e) => setBankForm({ ...bankForm, bank_account_name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Cabang</label>
                <input
                  value={bankForm.bank_branch}
                  onChange={(e) => setBankForm({ ...bankForm, bank_branch: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold">Template Payload QRIS Statis (Raw EMVCo)</label>
              <textarea
                rows={3}
                value={bankForm.bank_qris_raw}
                onChange={(e) => {
                  const raw = e.target.value;
                  const meta = parseQrisMetadata(raw);
                  setBankForm((prev) => ({
                    ...prev,
                    bank_qris_raw: raw,
                    bank_qris_nmid: meta.nmid ?? prev.bank_qris_nmid,
                    bank_qris_mid: meta.mid ?? prev.bank_qris_mid,
                    bank_qris_mcc: meta.mcc ?? prev.bank_qris_mcc,
                  }));
                }}
                placeholder="Tempel string QRIS statis untuk generate QRIS dinamis otomatis di POS..."
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="font-semibold">NMID</label>
                <input
                  value={bankForm.bank_qris_nmid}
                  onChange={(e) => setBankForm({ ...bankForm, bank_qris_nmid: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="font-semibold">MID</label>
                <input
                  value={bankForm.bank_qris_mid}
                  onChange={(e) => setBankForm({ ...bankForm, bank_qris_mid: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="font-semibold">MCC</label>
                <input
                  value={bankForm.bank_qris_mcc}
                  onChange={(e) => setBankForm({ ...bankForm, bank_qris_mcc: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={bankForm.is_active}
                onChange={(e) => setBankForm({ ...bankForm, is_active: e.target.checked })}
              />
              Aktif di POS
            </label>
          </div>
        )}
      />
    );
  }

  // --- SETTING METODE PEMBAYARAN (public.t_pay_methode) ---
  const togglePayment = async (row: PaymentMethodRow) => {
    try {
      await backofficeApi.setPaymentMethodStatus(row.pay_id, !row.is_active);
      setFeedback({
        type: 'ok',
        text: `Metode "${row.pay_name}" ${!row.is_active ? 'diaktifkan' : 'dinonaktifkan'} di POS.`,
      });
      void paymentsQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal mengubah status metode pembayaran.',
      });
    }
  };

  const payCols: DataGridColumn<PaymentMethodRow>[] = [
    {
      key: 'pay_code',
      header: 'Kode',
      render: (p) => <span className="font-mono font-bold">{p.pay_code}</span>,
    },
    { key: 'pay_name', header: 'Nama Metode' },
    {
      key: 'pay_category',
      header: 'Kategori',
      align: 'center',
      render: (p) => (
        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
          {p.pay_category || 'OTHER'}
        </span>
      ),
    },
    {
      key: 'cash_payment',
      header: 'Buka Laci',
      align: 'center',
      render: (p) => (p.cash_payment ? 'Ya' : '-'),
    },
    {
      key: 'is_need_bank',
      header: 'Pilih Bank',
      align: 'center',
      render: (p) => (p.is_need_bank ? 'Ya' : '-'),
    },
    {
      key: 'is_active',
      header: 'Status POS',
      align: 'center',
      render: (p) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void togglePayment(p);
          }}
          className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition ${p.is_active
            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200'
            : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-300'
            }`}
        >
          {p.is_active ? 'Aktif' : 'Nonaktif'}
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
          await backofficeApi.upsertPaymentMethod({
            ...payForm,
            pay_id: payForm.pay_id || undefined,
          });
          setFeedback({
            type: 'ok',
            text: `Metode pembayaran "${payForm.pay_name}" tersimpan di public.t_pay_methode.`,
          });
          setMode('list');
          void paymentsQ.refetch();
        } catch (err) {
          setFeedback({
            type: 'err',
            text: err instanceof APIError ? err.message : 'Gagal menyimpan metode pembayaran.',
          });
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
              <input
                value={payForm.pay_code}
                onChange={(e) => setPayForm({ ...payForm, pay_code: e.target.value })}
                placeholder="Contoh: 04, 06"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="font-semibold">Nama Metode Pembayaran *</label>
              <input
                value={payForm.pay_name}
                onChange={(e) => setPayForm({ ...payForm, pay_name: e.target.value })}
                placeholder="Cash / QRIS / Deduksi / Transfer"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="font-semibold">Kategori</label>
              <select
                value={payForm.pay_category}
                onChange={(e) => setPayForm({ ...payForm, pay_category: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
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
              <input
                type="checkbox"
                checked={payForm.is_active}
                onChange={(e) => setPayForm({ ...payForm, is_active: e.target.checked })}
              />
              Aktif di Kasir POS (payment_active = 'Y')
            </label>
            <label className="inline-flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={payForm.cash_payment}
                onChange={(e) => setPayForm({ ...payForm, cash_payment: e.target.checked })}
              />
              Buka Laci Tunai (cash_payment = 'Y')
            </label>
            <label className="inline-flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={payForm.is_need_bank}
                onChange={(e) => setPayForm({ ...payForm, is_need_bank: e.target.checked })}
              />
              Perlu Pilih Bank
            </label>
            <label className="inline-flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={payForm.is_need_refno}
                onChange={(e) => setPayForm({ ...payForm, is_need_refno: e.target.checked })}
              />
              Perlu No. Referensi / EDC
            </label>
          </div>
        </div>
      )}
    />
  );
}