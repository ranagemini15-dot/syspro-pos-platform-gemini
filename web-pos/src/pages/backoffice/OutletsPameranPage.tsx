import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, Plus, Store } from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import { ExportButtons } from '../../components/common/ExportButtons';

export function OutletsPameranPage() {
  const [tab, setTab] = useState<'pameran' | 'outlet'>('pameran');
  const [error, setError] = useState<string | null>(null);

  const { data: pameranData, refetch: refetchPameran } = useQuery({
    queryKey: ['bo-pameran'],
    queryFn: backofficeApi.listPameran,
  });

  const { data: outletData, refetch: refetchOutlets } = useQuery({
    queryKey: ['bo-outlets'],
    queryFn: backofficeApi.listOutlets,
  });

  const [pameranForm, setPameranForm] = useState({
    kode_pameran: '',
    nama_pameran: '',
    is_current_event: true,
    tax_rate: '0',
    service_charge_rate: '0',
    header_struk_1: 'SYAAMIL STORE',
    footer_struk_1: 'Terima kasih telah berbelanja!',
  });

  const [outletForm, setOutletForm] = useState({
    outlet_code: '',
    outlet_name: '',
    outlet_type: 'RETAIL',
    is_active: true,
    is_pkp: false,
    tax_rate: '0',
    service_charge_rate: '0',
    use_sesi_kasir: true,
    receipt_header: 'SYAAMIL STORE',
    receipt_footer: 'Terima kasih!',
  });

  const handleSavePameran = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await backofficeApi.upsertPameran({
        kode_pameran: pameranForm.kode_pameran.trim(),
        nama_pameran: pameranForm.nama_pameran.trim(),
        is_current_event: pameranForm.is_current_event,
        tax_rate: Number(pameranForm.tax_rate) || 0,
        service_charge_rate: Number(pameranForm.service_charge_rate) || 0,
        header_struk_1: pameranForm.header_struk_1,
        footer_struk_1: pameranForm.footer_struk_1,
      });
      setPameranForm({ ...pameranForm, kode_pameran: '', nama_pameran: '' });
      void refetchPameran();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal menyimpan pameran.');
    }
  };

  const handleSaveOutlet = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await backofficeApi.upsertOutlet({
        outlet_code: outletForm.outlet_code.trim(),
        outlet_name: outletForm.outlet_name.trim(),
        outlet_type: outletForm.outlet_type,
        is_active: outletForm.is_active,
        is_pkp: outletForm.is_pkp,
        tax_rate: Number(outletForm.tax_rate) || 0,
        service_charge_rate: Number(outletForm.service_charge_rate) || 0,
        use_sesi_kasir: outletForm.use_sesi_kasir,
        receipt_header: outletForm.receipt_header,
        receipt_footer: outletForm.receipt_footer,
      });
      setOutletForm({ ...outletForm, outlet_code: '', outlet_name: '' });
      void refetchOutlets();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal menyimpan outlet.');
    }
  };

  const buildExportCfg = () =>
    tab === 'pameran'
      ? {
          title: 'Master Pameran / Toko (t_pameran)',
          fileName: 'master-pameran',
          rows: pameranData?.items ?? [],
          columns: [
            { key: 'kode_pameran', header: 'Kode Pameran' },
            { key: 'nama_pameran', header: 'Nama Pameran / Toko' },
            { key: 'tax_rate', header: 'PPN %', isNumber: true, align: 'right' as const },
            { key: 'service_charge_rate', header: 'Service %', isNumber: true, align: 'right' as const },
            { key: 'is_current_event', header: 'Aktif' },
          ],
        }
      : {
          title: 'Master Outlet (t_org_outlet)',
          fileName: 'master-outlet',
          rows: outletData?.items ?? [],
          columns: [
            { key: 'outlet_code', header: 'Kode Outlet' },
            { key: 'outlet_name', header: 'Nama Outlet' },
            { key: 'outlet_type', header: 'Tipe' },
            { key: 'tax_rate', header: 'PPN %', isNumber: true, align: 'right' as const },
            { key: 'is_pkp', header: 'PKP' },
            { key: 'is_active', header: 'Aktif' },
          ],
        };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Master Outlet &amp; Pameran</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Pengaturan lokasi pameran (`t_pameran`) dan outlet retail (`t_org_outlet`, `use_sesi_kasir`, header/footer struk).
          </p>
        </div>
        <ExportButtons
          onExportExcel={() => exportToExcel(buildExportCfg() as Parameters<typeof exportToExcel>[0])}
          onExportPdf={() => exportToPDF(buildExportCfg() as Parameters<typeof exportToPDF>[0])}
          disabled={(tab === 'pameran' ? pameranData?.items?.length : outletData?.items?.length) === 0}
        />
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('pameran')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
            tab === 'pameran' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          <Store className="h-4 w-4" /> Pameran / Toko ({pameranData?.count ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('outlet')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
            tab === 'outlet' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          <Building2 className="h-4 w-4" /> Outlet (`t_org_outlet`) ({outletData?.count ?? 0})
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700">{error}</div>
      )}

      {tab === 'pameran' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleSavePameran} className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3 text-xs shadow-sm h-fit">
            <h2 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <Plus className="h-4 w-4 text-indigo-600" /> Tambah / Update Pameran
            </h2>
            <div>
              <label className="font-semibold text-slate-600">Kode Pameran *</label>
              <input
                required
                value={pameranForm.kode_pameran}
                onChange={(e) => setPameranForm({ ...pameranForm, kode_pameran: e.target.value.toUpperCase() })}
                placeholder="PAM-BDG-01"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Nama Pameran / Toko *</label>
              <input
                required
                value={pameranForm.nama_pameran}
                onChange={(e) => setPameranForm({ ...pameranForm, nama_pameran: e.target.value })}
                placeholder="Pameran Islamic Book Fair"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-semibold text-slate-600">Pajak (%)</label>
                <input
                  type="number"
                  value={pameranForm.tax_rate}
                  onChange={(e) => setPameranForm({ ...pameranForm, tax_rate: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600">Service (%)</label>
                <input
                  type="number"
                  value={pameranForm.service_charge_rate}
                  onChange={(e) => setPameranForm({ ...pameranForm, service_charge_rate: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Header Struk</label>
              <input
                value={pameranForm.header_struk_1}
                onChange={(e) => setPameranForm({ ...pameranForm, header_struk_1: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <label className="flex items-center gap-2 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={pameranForm.is_current_event}
                onChange={(e) => setPameranForm({ ...pameranForm, is_current_event: e.target.checked })}
              />
              Set sebagai Event Pameran Aktif Saat Ini
            </label>
            <button type="submit" className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 font-bold">
              Simpan Pameran
            </button>
          </form>

          <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pl-4 text-left">Kode</th>
                  <th className="py-2.5 text-left">Nama Pameran</th>
                  <th className="py-2.5 text-center">Aktif Saat Ini</th>
                  <th className="py-2.5 text-right pr-4">Pajak / Svc</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(pameranData?.items ?? []).map((p) => (
                  <tr key={p.kode_pameran}>
                    <td className="py-2.5 pl-4 font-mono font-bold">{p.kode_pameran}</td>
                    <td className="py-2.5 font-medium">{p.nama_pameran}</td>
                    <td className="py-2.5 text-center">
                      {p.is_current_event ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">ACTIVE</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-right tabular-nums">
                      {p.tax_rate}% / {p.service_charge_rate}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleSaveOutlet} className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3 text-xs shadow-sm h-fit">
            <h2 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <Plus className="h-4 w-4 text-indigo-600" /> Tambah / Update Outlet
            </h2>
            <div>
              <label className="font-semibold text-slate-600">Kode Outlet *</label>
              <input
                required
                value={outletForm.outlet_code}
                onChange={(e) => setOutletForm({ ...outletForm, outlet_code: e.target.value.toUpperCase() })}
                placeholder="OUT-01"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Nama Outlet *</label>
              <input
                required
                value={outletForm.outlet_name}
                onChange={(e) => setOutletForm({ ...outletForm, outlet_name: e.target.value })}
                placeholder="Outlet Utama Bandung"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <label className="flex items-center gap-2 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={outletForm.use_sesi_kasir}
                onChange={(e) => setOutletForm({ ...outletForm, use_sesi_kasir: e.target.checked })}
              />
              Wajib Buka Sesi Kasir (`use_sesi_kasir`)
            </label>
            <button type="submit" className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 font-bold">
              Simpan Outlet
            </button>
          </form>

          <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pl-4 text-left">Kode Outlet</th>
                  <th className="py-2.5 text-left">Nama Outlet</th>
                  <th className="py-2.5 text-center">Sesi Kasir</th>
                  <th className="py-2.5 text-center pr-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(outletData?.items ?? []).map((o) => (
                  <tr key={o.outlet_id}>
                    <td className="py-2.5 pl-4 font-mono font-bold">{o.outlet_code}</td>
                    <td className="py-2.5 font-medium">{o.outlet_name}</td>
                    <td className="py-2.5 text-center">
                      {o.use_sesi_kasir ? (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-bold">Wajib Shift</span>
                      ) : (
                        <span className="text-slate-400">Bebas</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-center">
                      {o.is_active ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">Aktif</span>
                      ) : (
                        <span className="text-slate-400">Non-Aktif</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
