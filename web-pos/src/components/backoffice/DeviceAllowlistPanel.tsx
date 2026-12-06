import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Monitor,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Upload,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import {
  terminalAllowlistApi,
  type DeviceAllowlistMode,
  type RegisteredTerminalDevice,
} from '../../lib/terminalAllowlistApi';

const MODE_OPTIONS: Array<{
  mode: DeviceAllowlistMode;
  title: string;
  desc: string;
  badgeClass: string;
}> = [
  {
    mode: 'OFF',
    title: 'OFF (Nonaktif)',
    desc: 'Tidak memeriksa daftar perangkat. Semua komputer bisa login kasir.',
    badgeClass: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  },
  {
    mode: 'AUDIT_ONLY',
    title: 'AUDIT ONLY (Pemantauan Aman)',
    desc: 'Mencatat peringatan di log server bila kasir login dari perangkat tak terdaftar tanpa memblokir.',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  },
  {
    mode: 'STRICT',
    title: 'STRICT (Kunci Enterprise)',
    desc: 'Memblokir akses POS (Kasir, Supervisor, Manajer & Admin) dari perangkat asing (403). Backoffice tetap bebas; hanya Developer (99) yang dikecualikan.',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  },
];

export function DeviceAllowlistPanel() {
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Table filter & search
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'REVOKED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Pairing code form
  const [outletId, setOutletId] = useState<number>(0);
  const [prefix, setPrefix] = useState('KASIR');
  const [expiresMin, setExpiresMin] = useState(15);
  const [note, setNote] = useState('');

  const policyQ = useQuery({
    queryKey: ['bo-dev-allowlist-policy'],
    queryFn: terminalAllowlistApi.getPolicy,
  });

  const devicesQ = useQuery({
    queryKey: ['bo-dev-allowlist-devices'],
    queryFn: terminalAllowlistApi.listDevices,
  });

  const codesQ = useQuery({
    queryKey: ['bo-dev-allowlist-codes'],
    queryFn: () => terminalAllowlistApi.listPairingCodes(false),
  });

  const outletsQ = useQuery({
    queryKey: ['bo-dev-allowlist-outlets'],
    queryFn: terminalAllowlistApi.listOutlets,
    staleTime: 60_000,
  });

  useEffect(() => {
    const items = outletsQ.data?.items ?? [];
    if (outletId === 0 && items.length > 0) {
      setOutletId(items[0].outlet_id);
    }
  }, [outletsQ.data, outletId]);

  const refreshAll = async () => {
    await Promise.all([policyQ.refetch(), devicesQ.refetch(), codesQ.refetch()]);
  };

  const handleSetMode = async (mode: DeviceAllowlistMode) => {
    if (mode === 'STRICT' && (policyQ.data?.registered_count ?? 0) === 0) {
      const proceed = window.confirm(
        'Belum ada perangkat terikat Device ID di daftar. Disarankan klik "Import dari Sesi Aktif" dulu sebelum mengaktifkan mode STRICT. Tetap lanjutkan?',
      );
      if (!proceed) return;
    }
    setBusyAction(`mode-${mode}`);
    setFeedback(null);
    try {
      await terminalAllowlistApi.updatePolicyMode(mode);
      await refreshAll();
      setFeedback({ type: 'ok', text: `Kebijakan Device Allowlist diubah menjadi ${mode}.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mengubah kebijakan allowlist.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportSessions = async () => {
    setBusyAction('import');
    setFeedback(null);
    try {
      const res = await terminalAllowlistApi.importFromSessions(outletId || 0);
      await refreshAll();
      setFeedback({
        type: 'ok',
        text: `Auto-Import selesai: ${res.imported_count} perangkat baru didaftarkan, ${res.skipped_count} sudah terdaftar sebelumnya.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mengimpor perangkat dari sesi aktif.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateCode = async (e: FormEvent) => {
    e.preventDefault();
    if (outletId <= 0) {
      setFeedback({ type: 'err', text: 'Pilih outlet tujuan kode aktivasi terlebih dahulu.' });
      return;
    }
    setBusyAction('create-code');
    setFeedback(null);
    try {
      const created = await terminalAllowlistApi.createPairingCode({
        outlet_id: outletId,
        terminal_prefix: prefix.trim() || 'KASIR',
        expires_minutes: Math.max(5, Math.min(1440, Number(expiresMin) || 15)),
        note: note.trim(),
      });
      setNote('');
      await refreshAll();
      setFeedback({
        type: 'ok',
        text: `Kode Aktivasi ${created.pairing_code} dibuat untuk ${created.outlet_code} (berlaku ${expiresMin} menit, sekali pakai).`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat kode aktivasi.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevoke = async (dev: RegisteredTerminalDevice) => {
    const reason = window.prompt(
      `Cabut izin perangkat "${dev.terminal_code} — ${dev.terminal_name}"?\nSesi kasir aktif di perangkat ini akan langsung terputus.\nAlasan pencabutan:`,
      'Perangkat ditarik / tidak digunakan',
    );
    if (reason === null) return;
    setBusyAction(`revoke-${dev.terminal_id}`);
    setFeedback(null);
    try {
      await terminalAllowlistApi.revokeDevice(dev.terminal_id, reason);
      await refreshAll();
      setFeedback({ type: 'ok', text: `Izin perangkat ${dev.terminal_code} dicabut dan sesi aktif diputus.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mencabut izin perangkat.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleReactivate = async (dev: RegisteredTerminalDevice) => {
    setBusyAction(`react-${dev.terminal_id}`);
    setFeedback(null);
    try {
      await terminalAllowlistApi.reactivateDevice(dev.terminal_id);
      await refreshAll();
      setFeedback({ type: 'ok', text: `Perangkat ${dev.terminal_code} diaktifkan kembali.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mengaktifkan perangkat.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDelete = async (dev: RegisteredTerminalDevice) => {
    const ok = window.confirm(
      `Hapus permanen "${dev.terminal_code} — ${dev.terminal_name}" dari daftar perangkat terdaftar?\n\n` +
        `• Sesi kasir aktif (jika ada) akan langsung diputus.\n` +
        `• Device ID dilepas sepenuhnya — jika perangkat ini dipakai lagi di masa depan, cukup aktivasi ulang seperti perangkat baru tanpa perlu mencari di daftar Revoked.`,
    );
    if (!ok) return;
    setBusyAction(`del-${dev.terminal_id}`);
    setFeedback(null);
    try {
      const res = await terminalAllowlistApi.deleteDevice(dev.terminal_id);
      await refreshAll();
      setFeedback({
        type: 'ok',
        text:
          res.action === 'DECOMMISSIONED' || res.action === 'DETACHED'
            ? `Perangkat ${dev.terminal_code} dihapus dari daftar & Device ID dibebaskan (jejak audit & histori transaksi tetap utuh).`
            : `Perangkat ${dev.terminal_code} berhasil dihapus dari daftar terminal.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menghapus perangkat.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePurgeRevoked = async () => {
    const revCnt = devices.filter((d) => d.device_status === 'REVOKED' && d.device_id && d.device_id.trim() !== '').length;
    if (revCnt === 0) return;
    const ok = window.confirm(
      `Bersihkan seluruh ${revCnt} perangkat berstatus REVOKED dari daftar?\n\n` +
        `Device ID seluruh perangkat tersebut akan dibebaskan agar daftar tetap rapi. Jika perangkat dipakai kembali nanti, sistem otomatis memunculkan form aktivasi perangkat baru.`,
    );
    if (!ok) return;
    setBusyAction('purge-revoked');
    setFeedback(null);
    try {
      const res = await terminalAllowlistApi.purgeRevokedDevices();
      await refreshAll();
      setFeedback({
        type: 'ok',
        text: `Berhasil membersihkan ${res.total_cleaned} perangkat REVOKED dari daftar & membebaskan Device ID (jejak audit tetap utuh).`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membersihkan perangkat REVOKED.' });
    } finally {
      setBusyAction(null);
    }
  };

  const currentMode = policyQ.data?.mode ?? 'AUDIT_ONLY';
  const devices = devicesQ.data?.items ?? [];
  const activeCodes = codesQ.data?.items ?? [];

  const revokedDeviceCount = useMemo(
    () => devices.filter((d) => d.device_status === 'REVOKED' && d.device_id && d.device_id.trim() !== '').length,
    [devices],
  );

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return devices.filter((d) => {
      const isRev = d.device_status === 'REVOKED' || !d.is_active;
      if (statusFilter === 'ACTIVE' && isRev) return false;
      if (statusFilter === 'REVOKED' && !isRev) return false;
      if (!q) return true;
      return (
        d.terminal_code.toLowerCase().includes(q) ||
        d.terminal_name.toLowerCase().includes(q) ||
        (d.outlet_code ?? '').toLowerCase().includes(q) ||
        (d.outlet_name ?? '').toLowerCase().includes(q) ||
        (d.machine_name ?? '').toLowerCase().includes(q) ||
        (d.device_id ?? '').toLowerCase().includes(q)
      );
    });
  }, [devices, statusFilter, searchQuery]);

  return (
    <div className="max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            Device Allowlist &amp; Registrasi Terminal Kasir (Lapis 1 Enterprise)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Kunci akses login Kasir (<code>role_id = 2</code>) hanya pada perangkat/terminal resmi. Admin (1) &amp; Developer (99) tetap bebas mengakses Backoffice.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busyAction === 'import'}
            onClick={() => void handleImportSessions()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 px-3.5 py-2 text-xs font-extrabold shadow-xs"
          >
            {busyAction === 'import' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            Auto-Import dari Sesi Aktif
          </button>
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${devicesQ.isFetching ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Policy Mode Selector */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Mode Penegakan Kebijakan Device Allowlist
          </h2>
          <div className="text-xs text-slate-500 tabular-nums">
            Terdaftar: <b className="text-emerald-600">{policyQ.data?.registered_count ?? 0}</b> · Dicabut:{' '}
            <b className="text-rose-600">{policyQ.data?.revoked_count ?? 0}</b> · Kode Aktif:{' '}
            <b className="text-indigo-600">{policyQ.data?.active_code_count ?? 0}</b>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {MODE_OPTIONS.map((opt) => {
            const active = currentMode === opt.mode;
            return (
              <button
                key={opt.mode}
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleSetMode(opt.mode)}
                className={`text-left rounded-xl border p-3.5 transition space-y-1.5 ${
                  active
                    ? 'border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/50 dark:bg-indigo-950/30'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${opt.badgeClass}`}>
                    {opt.title}
                  </span>
                  {active && <CheckCircle2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">{opt.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pairing Code Generator (6-char OTP for remote/pameran booths) */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Buat Kode Aktivasi 6-Karakter (Pendaftaran Jarak Jauh / Booth Pameran)
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Kirim kode sekali pakai ini ke staf toko/pameran agar mereka bisa mendaftarkan PC/tablet baru langsung dari layar Login.
          </p>
        </div>

        <form onSubmit={handleCreateCode} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end text-xs">
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">Outlet Tujuan</label>
            <select
              value={outletId}
              onChange={(e) => setOutletId(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-semibold"
            >
              {(outletsQ.data?.items ?? []).map((o) => (
                <option key={o.outlet_id} value={o.outlet_id}>
                  {o.outlet_code} — {o.outlet_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">Prefix Kode Terminal</label>
            <input
              type="text"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value.toUpperCase())}
              placeholder="KASIR / BOOTH"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">Berlaku (Menit)</label>
            <input
              type="number"
              min={5}
              max={1440}
              value={expiresMin}
              onChange={(e) => setExpiresMin(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">Catatan (Opsional)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Misal: Booth IBF Hall A"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>

          <button
            type="submit"
            disabled={busyAction === 'create-code'}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 font-extrabold"
          >
            {busyAction === 'create-code' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Buat Kode
          </button>
        </form>

        {activeCodes.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            {activeCodes.map((c) => (
              <div
                key={c.code_id}
                className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 p-3 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-mono text-base font-extrabold tracking-widest text-indigo-700 dark:text-indigo-300">
                    {c.pairing_code}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 truncate">
                    {c.outlet_code} · {c.terminal_prefix}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Berlaku s/d {formatDateTime(c.expires_at)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(c.pairing_code);
                    setFeedback({ type: 'ok', text: `Kode aktivasi ${c.pairing_code} disalin ke Clipboard.` });
                  }}
                  className="rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                >
                  <Copy className="h-3 w-3" />
                  Salin
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Registered Terminals & Devices Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Monitor className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Daftar Terminal &amp; Perangkat Terdaftar ({filteredDevices.length}/{devices.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kode / nama / device..."
                className="w-48 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-[11px] font-bold">
              {(['ALL', 'ACTIVE', 'REVOKED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-md transition ${
                    statusFilter === st
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                  }`}
                >
                  {st === 'ALL' ? 'Semua' : st === 'ACTIVE' ? 'Aktif' : `Revoked (${revokedDeviceCount})`}
                </button>
              ))}
            </div>

            {revokedDeviceCount > 0 && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handlePurgeRevoked()}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-700 dark:text-rose-300 px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-50"
              >
                {busyAction === 'purge-revoked' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Trash2 className="h-3 w-3" />
                )}
                Bersihkan Revoked ({revokedDeviceCount})
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <th className="py-2 pr-3">Terminal &amp; Outlet</th>
                <th className="py-2 pr-3">Device ID &amp; Komputer</th>
                <th className="py-2 pr-3">Metode Daftar</th>
                <th className="py-2 pr-3">Akses Terakhir</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredDevices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    {devices.length === 0
                      ? 'Belum ada terminal terdaftar.'
                      : 'Tidak ada perangkat yang cocok dengan filter/pencarian.'}
                  </td>
                </tr>
              ) : (
                filteredDevices.map((d) => {
                  const hasDevice = Boolean(d.device_id && d.device_id.trim() !== '');
                  const isRevoked = d.device_status === 'REVOKED' || !d.is_active;
                  return (
                    <tr key={d.terminal_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3">
                        <div className="font-mono font-extrabold text-slate-900 dark:text-white">
                          {d.terminal_code}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">{d.terminal_name}</div>
                        <div className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold">
                          {d.outlet_code} — {d.outlet_name}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        {hasDevice ? (
                          <>
                            <div className="font-bold text-slate-800 dark:text-slate-200">
                              {d.machine_name || '-'}
                            </div>
                            <code className="text-[10px] font-mono text-slate-500 break-all">{d.device_id}</code>
                            {d.ip_address && (
                              <div className="text-[10px] text-slate-400 font-mono">IP: {d.ip_address}</div>
                            )}
                          </>
                        ) : (
                          <span className="text-[11px] italic text-slate-400">Slot Legacy (belum terikat Device ID)</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                          {d.enrollment_method}
                        </span>
                        {d.approved_by && (
                          <div className="text-[10px] text-slate-500 mt-0.5">Oleh: {d.approved_by}</div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-[11px] text-slate-500">
                        {d.last_access_at ? formatDateTime(d.last_access_at) : '-'}
                      </td>
                      <td className="py-2.5 pr-3">
                        {isRevoked ? (
                          <div>
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-[10px] font-extrabold">
                              <ShieldAlert className="h-3 w-3" />
                              {d.device_status === 'REVOKED' ? 'REVOKED' : 'NONAKTIF'}
                            </span>
                            {d.revoke_reason && (
                              <div className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5 max-w-[180px] truncate" title={d.revoke_reason}>
                                {d.revoke_reason}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-extrabold">
                            <CheckCircle2 className="h-3 w-3" />
                            ACTIVE
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isRevoked ? (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleReactivate(d)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-50"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Aktifkan
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleRevoke(d)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/50 px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-50"
                              title="Blokir sementara tanpa menghapus dari daftar"
                            >
                              <ShieldOff className="h-3 w-3" />
                              Cabut Izin
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleDelete(d)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-50"
                            title="Hapus perangkat sementara & bebaskan Device ID agar mudah didaftarkan ulang nanti"
                          >
                            {busyAction === `del-${d.terminal_id}` ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Trash2 className="h-3 w-3" />
                            )}
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}