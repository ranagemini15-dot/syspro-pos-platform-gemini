import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, Pencil, Save, ShieldAlert, Users, X } from 'lucide-react';
import { APIError } from '../../../lib/api';
import {
  backofficeApi,
  type CustomerCreditCheckResult,
  type CustomerCreditProfile,
  type SupplierTaxBankProfile,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

export function ERPPartnerCreditTab() {
  const perms = useCurrentMenuAccess();
  const [mode, setMode] = useState<'customers' | 'suppliers'>('customers');
  const [search, setSearch] = useState('');
  const [onlyHold, setOnlyHold] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [editCust, setEditCust] = useState<CustomerCreditProfile | null>(null);
  const [custLimit, setCustLimit] = useState(0);
  const [custTerm, setCustTerm] = useState(0);
  const [custHold, setCustHold] = useState(false);
  const [custHoldReason, setCustHoldReason] = useState('');
  const [custNPWP, setCustNPWP] = useState('');
  const [custPKP, setCustPKP] = useState(false);
  const [custSegment, setCustSegment] = useState('RETAIL');
  const [simOrderAmt, setSimOrderAmt] = useState(10000000);
  const [checkRes, setCheckRes] = useState<CustomerCreditCheckResult | null>(null);

  const [editSup, setEditSup] = useState<SupplierTaxBankProfile | null>(null);
  const [supNPWP, setSupNPWP] = useState('');
  const [supPKP, setSupPKP] = useState(false);
  const [supWHT, setSupWHT] = useState('NONE');
  const [supWHTRate, setSupWHTRate] = useState(0);
  const [supBank, setSupBank] = useState('');
  const [supAccNo, setSupAccNo] = useState('');
  const [supAccName, setSupAccName] = useState('');
  const [supLimit, setSupLimit] = useState(0);

  const custQ = useQuery({
    queryKey: ['erp-partner-customers', search, onlyHold],
    queryFn: () => backofficeApi.listCustomerCreditProfiles({ q: search || undefined, only_hold: onlyHold, limit: 100 }),
    enabled: mode === 'customers',
  });

  const supQ = useQuery({
    queryKey: ['erp-partner-suppliers', search],
    queryFn: () => backofficeApi.listSupplierTaxProfiles({ q: search || undefined, limit: 100 }),
    enabled: mode === 'suppliers',
  });

  const openCustEdit = (c: CustomerCreditProfile) => {
    setEditCust(c);
    setCustLimit(c.credit_limit);
    setCustTerm(c.payment_term_days);
    setCustHold(c.is_credit_hold);
    setCustHoldReason(c.credit_hold_reason ?? '');
    setCustNPWP(c.npwp ?? '');
    setCustPKP(c.is_pkp);
    setCustSegment(c.customer_segment || 'RETAIL');
    setCheckRes(null);
  };

  const saveCustomer = async (e: FormEvent) => {
    e.preventDefault();
    if (!editCust) return;
    try {
      await backofficeApi.updateCustomerCreditProfile(editCust.customer_id, {
        credit_limit: Number(custLimit) || 0,
        payment_term_days: Number(custTerm) || 0,
        is_credit_hold: custHold,
        credit_hold_reason: custHoldReason.trim(),
        npwp: custNPWP.trim(),
        is_pkp: custPKP,
        customer_segment: custSegment,
      });
      setFeedback({ type: 'ok', text: `Profil kredit & pajak "${editCust.nama_customer}" diperbarui.` });
      setEditCust(null);
      void custQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal memperbarui pelanggan.' });
    }
  };

  const runCreditCheck = async () => {
    if (!editCust) return;
    try {
      const res = await backofficeApi.checkCustomerCredit(editCust.customer_id, Number(simOrderAmt) || 0);
      setCheckRes(res);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal cek limit kredit.' });
    }
  };

  const openSupEdit = (s: SupplierTaxBankProfile) => {
    setEditSup(s);
    setSupNPWP(s.npwp ?? '');
    setSupPKP(s.is_pkp);
    setSupWHT(s.default_wht_code || 'NONE');
    setSupWHTRate(s.default_wht_rate || 0);
    setSupBank(s.bank_name ?? '');
    setSupAccNo(s.bank_account_no ?? '');
    setSupAccName(s.bank_account_name ?? '');
    setSupLimit(s.credit_limit || 0);
  };

  const saveSupplier = async (e: FormEvent) => {
    e.preventDefault();
    if (!editSup) return;
    try {
      await backofficeApi.updateSupplierTaxProfile(editSup.kode_suplier, {
        npwp: supNPWP.trim(),
        is_pkp: supPKP,
        default_wht_code: supWHT,
        default_wht_rate: Number(supWHTRate) || 0,
        bank_name: supBank.trim(),
        bank_account_no: supAccNo.trim(),
        bank_account_name: supAccName.trim(),
        credit_limit: Number(supLimit) || 0,
      });
      setFeedback({ type: 'ok', text: `Profil pajak & bank "${editSup.nama_suplier}" diperbarui.` });
      setEditSup(null);
      void supQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal memperbarui supplier.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 font-bold">
          <button
            type="button"
            onClick={() => setMode('customers')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${mode === 'customers' ? 'bg-white dark:bg-slate-800 text-indigo-600 shadow-sm' : 'text-slate-500'}`}
          >
            <Users className="h-3.5 w-3.5" /> Customer B2B (Credit &amp; NPWP)
          </button>
          <button
            type="button"
            onClick={() => setMode('suppliers')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${mode === 'suppliers' ? 'bg-white dark:bg-slate-800 text-indigo-600 shadow-sm' : 'text-slate-500'}`}
          >
            <Building2 className="h-3.5 w-3.5" /> Supplier (NPWP, PPh &amp; Bank)
          </button>
        </div>
        <div className="flex items-center gap-2">
          {mode === 'customers' && (
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={onlyHold} onChange={(e) => setOnlyHold(e.target.checked)} />
              <span>Hanya Credit Hold</span>
            </label>
          )}
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode / nama / NPWP..."
            className="w-60 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
          />
        </div>
      </div>

      {feedback && (
        <div className={`rounded-xl border px-4 py-2.5 font-medium ${feedback.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
          {feedback.text}
        </div>
      )}

      {mode === 'customers' && editCust && (
        <form onSubmit={saveCustomer} className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="font-bold text-sm">Edit Kredit &amp; Pajak: {editCust.nama_customer} ({editCust.kode_customer})</div>
            <button type="button" onClick={() => setEditCust(null)}><X className="h-4 w-4 text-slate-400" /></button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="space-y-1"><span className="font-semibold">Limit Kredit (Rp)</span><input type="number" min={0} value={custLimit} onChange={(e) => setCustLimit(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" /></label>
            <label className="space-y-1"><span className="font-semibold">TOP / Tempo (Hari)</span><input type="number" min={0} max={365} value={custTerm} onChange={(e) => setCustTerm(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" /></label>
            <label className="space-y-1"><span className="font-semibold">Segmen</span><select value={custSegment} onChange={(e) => setCustSegment(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"><option value="RETAIL">RETAIL</option><option value="B2B">B2B</option><option value="DISTRIBUTOR">DISTRIBUTOR</option><option value="CORPORATE">CORPORATE</option><option value="INSTITUTION">INSTITUTION</option></select></label>
            <label className="space-y-1"><span className="font-semibold">NPWP</span><input value={custNPWP} onChange={(e) => setCustNPWP(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" /></label>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={custPKP} onChange={(e) => setCustPKP(e.target.checked)} /><span>PKP (Faktur Pajak)</span></label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-rose-600 font-bold"><input type="checkbox" checked={custHold} onChange={(e) => setCustHold(e.target.checked)} /><span>Credit Hold</span></label>
            {custHold && <input value={custHoldReason} onChange={(e) => setCustHoldReason(e.target.value)} placeholder="Alasan hold..." className="flex-1 rounded-lg border border-rose-300 px-3 py-1.5" />}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5">
            <div className="flex items-center gap-2">
              <input type="number" min={0} value={simOrderAmt} onChange={(e) => setSimOrderAmt(Number(e.target.value))} className="w-36 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
              <button type="button" onClick={() => void runCreditCheck()} className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold">Cek Limit Order</button>
              {checkRes && <span className={checkRes.allowed ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>{checkRes.reason}</span>}
            </div>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 font-bold text-white"><Save className="h-3.5 w-3.5" /> Simpan</button>
          </div>
        </form>
      )}

      {mode === 'suppliers' && editSup && (
        <form onSubmit={saveSupplier} className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="font-bold text-sm">Edit Pajak &amp; Bank: {editSup.nama_suplier} ({editSup.kode_suplier})</div>
            <button type="button" onClick={() => setEditSup(null)}><X className="h-4 w-4 text-slate-400" /></button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="space-y-1"><span className="font-semibold">NPWP</span><input value={supNPWP} onChange={(e) => setSupNPWP(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" /></label>
            <label className="space-y-1"><span className="font-semibold">Default PPh (WHT)</span><select value={supWHT} onChange={(e) => setSupWHT(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"><option value="NONE">NONE</option><option value="PPH21">PPh 21</option><option value="PPH23">PPh 23</option><option value="PPH4_2">PPh 4(2)</option></select></label>
            <label className="space-y-1"><span className="font-semibold">Tarif PPh (%)</span><input type="number" step="0.1" min={0} max={100} value={supWHTRate} onChange={(e) => setSupWHTRate(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" /></label>
            <label className="space-y-1"><span className="font-semibold">Plafon AP (Rp)</span><input type="number" min={0} value={supLimit} onChange={(e) => setSupLimit(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" /></label>
            <label className="space-y-1"><span className="font-semibold">Nama Bank</span><input value={supBank} onChange={(e) => setSupBank(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" /></label>
            <label className="space-y-1"><span className="font-semibold">No. Rekening</span><input value={supAccNo} onChange={(e) => setSupAccNo(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" /></label>
            <label className="space-y-1 md:col-span-2"><span className="font-semibold">Atas Nama Rekening</span><input value={supAccName} onChange={(e) => setSupAccName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" /></label>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={supPKP} onChange={(e) => setSupPKP(e.target.checked)} /><span>Supplier PKP</span></label>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 font-bold text-white"><Save className="h-3.5 w-3.5" /> Simpan</button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 overflow-x-auto">
        {mode === 'customers' ? (
          <table className="w-full text-left">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">Pelanggan</th>
                <th className="py-2 pr-3">Segmen / NPWP</th>
                <th className="py-2 pr-3 text-right">Limit Kredit</th>
                <th className="py-2 pr-3 text-right">AR Terbuka</th>
                <th className="py-2 pr-3">TOP</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {(custQ.data ?? []).map((c) => (
                <tr key={c.customer_id}>
                  <td className="py-2 pr-3"><div className="font-semibold">{c.nama_customer}</div><div className="font-mono text-[10px] text-slate-500">{c.kode_customer}</div></td>
                  <td className="py-2 pr-3"><div>{c.customer_segment}{c.is_pkp && ' • PKP'}</div><div className="font-mono text-[10px] text-slate-400">{c.npwp || '-'}</div></td>
                  <td className="py-2 pr-3 text-right font-mono">{formatCurrency(c.credit_limit)}</td>
                  <td className="py-2 pr-3 text-right font-mono">{formatCurrency(c.open_ar_balance)}</td>
                  <td className="py-2 pr-3">{c.payment_term_days} hr</td>
                  <td className="py-2 pr-3">{c.is_credit_hold ? <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700"><ShieldAlert className="h-3 w-3" /> HOLD</span> : <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">AKTIF</span>}</td>
                  <td className="py-2 text-right">{perms.isAdmin && perms.canEdit && <button type="button" onClick={() => openCustEdit(c)} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">Supplier</th>
                <th className="py-2 pr-3">NPWP / PKP</th>
                <th className="py-2 pr-3">Default PPh</th>
                <th className="py-2 pr-3">Rekening Bank</th>
                <th className="py-2 pr-3 text-right">AP Terbuka</th>
                <th className="py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {(supQ.data ?? []).map((s) => (
                <tr key={s.kode_suplier}>
                  <td className="py-2 pr-3"><div className="font-semibold">{s.nama_suplier}</div><div className="font-mono text-[10px] text-slate-500">{s.kode_suplier}</div></td>
                  <td className="py-2 pr-3 font-mono">{s.npwp || '-'}{s.is_pkp && ' • PKP'}</td>
                  <td className="py-2 pr-3">{s.default_wht_code} ({s.default_wht_rate}%)</td>
                  <td className="py-2 pr-3"><div>{s.bank_name || '-'} {s.bank_account_no}</div><div className="text-[10px] text-slate-400">{s.bank_account_name}</div></td>
                  <td className="py-2 pr-3 text-right font-mono">{formatCurrency(s.open_ap_balance)}</td>
                  <td className="py-2 text-right">{perms.isAdmin && perms.canEdit && <button type="button" onClick={() => openSupEdit(s)} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
