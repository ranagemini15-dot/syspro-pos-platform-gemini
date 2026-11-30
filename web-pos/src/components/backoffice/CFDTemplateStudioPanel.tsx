import { useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Copy,
  Eye,
  Layout,
  Palette,
  Plus,
  Repeat,
  Save,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import {
  backofficeApi,
  type CFDLayoutMode,
  type CFDOrnamentType,
  type CFDTemplateRow,
  type CFDTemplateScheduleRow,
} from '../../lib/backofficeApi';
import { notifyCFDSignageUpdated } from '../../lib/cfdMedia';

interface Props {
  terminalId: string;
  templates: CFDTemplateRow[];
  schedules: CFDTemplateScheduleRow[];
  activeTemplateId?: number;
  activeScheduleName?: string;
  onChanged: () => void;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
}

const LAYOUT_OPTIONS: Array<{ id: CFDLayoutMode; label: string; desc: string }> = [
  { id: 'split_right', label: 'Split Kanan (70/30)', desc: 'Media/Video kiri, panel sambutan & promo kanan' },
  { id: 'split_left', label: 'Split Kiri (30/70)', desc: 'Panel sambutan kiri, media/video kanan' },
  { id: 'cinema_full', label: 'Cinema Fullscreen', desc: '100% panggung media/video dengan overlay minimalis' },
  { id: 'spotlight_center', label: 'Spotlight Hero', desc: 'Fokus sambutan hari besar, jam besar & kartu promo' },
];

const ORNAMENT_OPTIONS: Array<{ id: CFDOrnamentType; label: string }> = [
  { id: 'none', label: 'Tanpa Ornamen' },
  { id: 'crescent', label: 'Bulan Sabit (Ramadhan)' },
  { id: 'ketupat', label: 'Ketupat (Idul Fitri)' },
  { id: 'flag', label: 'Pita Merah Putih (Nasional)' },
  { id: 'stars', label: 'Bintang Meriah (Promo/Tahun Baru)' },
];

const QUICK_PALETTES = [
  { name: 'Indigo Modern', bg_from: '#020617', bg_via: '#0f172a', bg_to: '#020617', accent_color: '#6366f1' },
  { name: 'Ramadhan Emerald', bg_from: '#022c22', bg_via: '#064e3b', bg_to: '#021712', accent_color: '#f59e0b' },
  { name: 'Idul Fitri Gold', bg_from: '#052e16', bg_via: '#14532d', bg_to: '#022c22', accent_color: '#eab308' },
  { name: 'Merah Putih', bg_from: '#450a0a', bg_via: '#7f1d1d', bg_to: '#1c1917', accent_color: '#ef4444' },
  { name: 'Royal Promo', bg_from: '#1e1b4b', bg_via: '#312e81', bg_to: '#09090b', accent_color: '#f97316' },
  { name: 'Ocean Retail', bg_from: '#082f49', bg_via: '#0c4a6e', bg_to: '#020617', accent_color: '#38bdf8' },
];

const BLANK_DRAFT: Partial<CFDTemplateRow> & { template_name: string } = {
  id: 0,
  template_code: '',
  template_name: '',
  category: 'CUSTOM',
  layout_mode: 'split_right',
  bg_from: '#020617',
  bg_via: '#0f172a',
  bg_to: '#020617',
  accent_color: '#6366f1',
  ornament: 'none',
  greeting_badge: 'Siap Melayani Anda',
  headline: 'Selamat Datang di {store}',
  subheadline: 'Nikmati penawaran spesial dan kemudahan pembayaran QRIS di kasir kami.',
  ticker_override: '',
  show_clock: true,
  show_promos: true,
  show_broadcast: true,
  show_payment_badges: true,
  show_ticker: true,
  is_default: false,
  is_active: true,
};

export function CFDTemplateStudioPanel({
  terminalId,
  templates,
  schedules,
  activeTemplateId,
  activeScheduleName,
  onChanged,
  onFeedback,
}: Props) {
  const [draft, setDraft] = useState<Partial<CFDTemplateRow> & { template_name: string }>(() =>
    templates[0] ? { ...templates[0] } : { ...BLANK_DRAFT },
  );
  const [savingTpl, setSavingTpl] = useState(false);
  const [previewTplId, setPreviewTplId] = useState<number | null>(null);

  // Schedule Form State
  const [schedTemplateId, setSchedTemplateId] = useState<number>(() => templates[0]?.id ?? 0);
  const [schedName, setSchedName] = useState('');
  const [schedStartDate, setSchedStartDate] = useState('');
  const [schedEndDate, setSchedEndDate] = useState('');
  const [schedStartTime, setSchedStartTime] = useState('');
  const [schedEndTime, setSchedEndTime] = useState('');
  const [schedRepeatYearly, setSchedRepeatYearly] = useState(true);
  const [schedPriority, setSchedPriority] = useState(50);
  const [savingSched, setSavingSched] = useState(false);

  const notifyAndReload = async () => {
    notifyCFDSignageUpdated();
    try {
      await backofficeApi.sendDisplayCommand(terminalId, 'REFRESH_SIGNAGE');
    } catch {
      // ignore if no remote WS display connected
    }
    onChanged();
  };

  const handleSaveTemplate = async (asNew: boolean) => {
    const name = draft.template_name.trim();
    if (!name) {
      onFeedback({ type: 'err', text: 'Nama template wajib diisi.' });
      return;
    }
    setSavingTpl(true);
    try {
      const payload = {
        ...draft,
        id: asNew ? 0 : draft.id ?? 0,
        template_code: asNew ? '' : draft.template_code ?? '',
        template_name: asNew && draft.id ? `${name} (Custom)` : name,
        is_default: asNew ? false : Boolean(draft.is_default),
        is_active: true,
      };
      const saved = await backofficeApi.upsertCFDTemplate(payload);
      setDraft({ ...saved });
      onFeedback({
        type: 'ok',
        text: asNew
          ? `Template baru "${saved.template_name}" berhasil disimpan untuk digunakan kapan saja.`
          : `Perubahan template "${saved.template_name}" berhasil disimpan.`,
      });
      await notifyAndReload();
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan template CFD.' });
    } finally {
      setSavingTpl(false);
    }
  };

  const handleSetDefault = async (tpl: CFDTemplateRow) => {
    try {
      await backofficeApi.setDefaultCFDTemplate(tpl.id);
      onFeedback({ type: 'ok', text: `Template "${tpl.template_name}" ditetapkan sebagai tampilan default CFD.` });
      await notifyAndReload();
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menetapkan template default.' });
    }
  };

  const handleDeleteTemplate = async (tpl: CFDTemplateRow) => {
    if (!window.confirm(`Hapus template "${tpl.template_name}"? Jadwal terkait juga akan dihapus.`)) return;
    try {
      await backofficeApi.deleteCFDTemplate(tpl.id);
      if (draft.id === tpl.id) setDraft({ ...BLANK_DRAFT });
      onFeedback({ type: 'ok', text: `Template "${tpl.template_name}" dihapus.` });
      await notifyAndReload();
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menghapus template.' });
    }
  };

  const handleAddSchedule = async () => {
    const targetTpl = schedTemplateId || templates[0]?.id || 0;
    if (!targetTpl || !schedName.trim() || !schedStartDate) {
      onFeedback({ type: 'err', text: 'Pilih template, isi nama momen/jadwal, dan tentukan tanggal mulai.' });
      return;
    }
    setSavingSched(true);
    try {
      await backofficeApi.upsertCFDTemplateSchedule({
        template_id: targetTpl,
        schedule_name: schedName.trim(),
        start_date: schedStartDate,
        end_date: schedEndDate || schedStartDate,
        start_time: schedStartTime,
        end_time: schedEndTime,
        repeat_yearly: schedRepeatYearly,
        priority: schedPriority,
        is_active: true,
      });
      setSchedName('');
      setSchedStartDate('');
      setSchedEndDate('');
      setSchedStartTime('');
      setSchedEndTime('');
      onFeedback({ type: 'ok', text: 'Jadwal tayang template otomatis berhasil disimpan!' });
      await notifyAndReload();
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan jadwal template.' });
    } finally {
      setSavingSched(false);
    }
  };

  const applySchedulePreset = (preset: 'pahlawan' | 'kemerdekaan' | 'ramadhan' | 'idulfitri') => {
    const year = new Date().getFullYear();
    const findTpl = (codePart: string) =>
      templates.find((t) => t.template_code.includes(codePart) || t.template_name.toLowerCase().includes(codePart))?.id ??
      templates[0]?.id ??
      0;

    if (preset === 'pahlawan') {
      setSchedTemplateId(findTpl('pahlawan'));
      setSchedName('Hari Pahlawan Nasional (10 November)');
      setSchedStartDate(`${year}-11-10`);
      setSchedEndDate(`${year}-11-10`);
      setSchedRepeatYearly(true);
      setSchedPriority(60);
    } else if (preset === 'kemerdekaan') {
      setSchedTemplateId(findTpl('kemerdekaan'));
      setSchedName('HUT Kemerdekaan RI (17 Agustus)');
      setSchedStartDate(`${year}-08-17`);
      setSchedEndDate(`${year}-08-17`);
      setSchedRepeatYearly(true);
      setSchedPriority(60);
    } else if (preset === 'ramadhan') {
      setSchedTemplateId(findTpl('ramadhan'));
      setSchedName(`Promo Bulan Suci Ramadhan ${year}`);
      setSchedStartDate(`${year}-02-18`);
      setSchedEndDate(`${year}-03-19`);
      setSchedRepeatYearly(false);
      setSchedPriority(40);
    } else {
      setSchedTemplateId(findTpl('fitri'));
      setSchedName(`Hari Raya Idul Fitri ${year}`);
      setSchedStartDate(`${year}-03-20`);
      setSchedEndDate(`${year}-03-26`);
      setSchedRepeatYearly(false);
      setSchedPriority(70);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      {/* Active Status Banner */}
      <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <div>
            <div className="font-extrabold text-slate-900 dark:text-white">
              Tema Aktif Saat Ini:{' '}
              <span className="text-indigo-600 dark:text-indigo-400">
                {templates.find((t) => t.id === activeTemplateId)?.template_name || 'Default Retail Modern'}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {activeScheduleName
                ? `Sedang tayang otomatis berdasarkan jadwal: "${activeScheduleName}"`
                : 'Menggunakan template Default (tidak ada jadwal hari besar yang bertepatan dengan tanggal hari ini).'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDraft({ ...BLANK_DRAFT, template_name: 'Template Custom Baru' })}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 font-bold shadow-sm"
        >
          <Plus className="h-3.5 w-3.5" /> Buat Template Baru
        </button>
      </div>

      {/* SECTION 1: TEMPLATE GALLERY + MANUAL LAYOUT EDITOR */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Saved Templates Gallery (5 cols) */}
        <div className="lg:col-span-5 space-y-3">
          <div className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
            <Palette className="h-4 w-4 text-indigo-500" />
            Koleksi Template Tersimpan ({templates.length})
          </div>
          <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
            {templates.map((t) => {
              const selected = draft.id === t.id;
              return (
                <div
                  key={t.id}
                  className={`rounded-2xl border p-3.5 bg-white dark:bg-slate-900 shadow-sm transition space-y-2.5 ${
                    selected
                      ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {/* Mini Theme Swatch */}
                    <div
                      className="h-12 w-16 rounded-xl border border-white/15 shrink-0 flex flex-col justify-between p-1.5 shadow-inner"
                      style={{
                        backgroundImage: `linear-gradient(135deg, ${t.bg_from}, ${t.bg_via}, ${t.bg_to})`,
                      }}
                    >
                      <span className="h-1.5 w-8 rounded-full" style={{ backgroundColor: t.accent_color }} />
                      <span className="text-[8px] font-mono text-white/80 uppercase truncate">{t.layout_mode.replace('_', ' ')}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-extrabold text-slate-900 dark:text-white truncate">{t.template_name}</span>
                        {t.is_default && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[9px] font-bold">
                            <Star className="h-2.5 w-2.5 fill-current" /> Default
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{t.headline}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setDraft({ ...t })}
                      className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-bold hover:bg-indigo-100"
                    >
                      Edit Layout
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewTplId(previewTplId === t.id ? null : t.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Eye className="h-3 w-3" /> Preview
                    </button>
                    {!t.is_default && (
                      <button
                        type="button"
                        onClick={() => void handleSetDefault(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold hover:bg-emerald-100"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Jadikan Default
                      </button>
                    )}
                    {templates.length > 1 && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteTemplate(t)}
                        title="Hapus Template"
                        className="ml-auto p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Manual Layout & Theme Builder (7 cols) */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Layout className="h-4 w-4 text-indigo-600" />
              Editor Layout &amp; Tema Manual {draft.id ? `(#${draft.id})` : '(Template Baru)'}
            </h2>
            {draft.id ? (
              <button
                type="button"
                onClick={() =>
                  window.open(
                    `/display/${encodeURIComponent(terminalId)}?previewTemplateId=${draft.id}`,
                    `syspro-display-preview-${draft.id}`,
                  )
                }
                className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                <Eye className="h-3.5 w-3.5" /> Buka Preview Tab Penuh
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Template *</label>
              <input
                value={draft.template_name}
                onChange={(e) => setDraft((d) => ({ ...d, template_name: e.target.value }))}
                placeholder="Contoh: Promo Ramadhan 2026 / Hari Pahlawan"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Kategori Tema</label>
              <select
                value={draft.category || 'CUSTOM'}
                onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              >
                <option value="DEFAULT">DEFAULT (Reguler)</option>
                <option value="RELIGIOUS">HARI RAYA (Ramadhan / Idul Fitri / Natal)</option>
                <option value="NATIONAL">HARI BESAR NASIONAL (10 Nov / 17 Ags)</option>
                <option value="PROMO">PROMO / FLASH SALE / EVENT</option>
                <option value="CUSTOM">CUSTOM (Kustom Toko)</option>
              </select>
            </div>
          </div>

          {/* Layout Mode Picker */}
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-600 dark:text-slate-300">Pilih Struktur Layout Standby</label>
            <div className="grid grid-cols-2 gap-2">
              {LAYOUT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, layout_mode: opt.id }))}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    draft.layout_mode === opt.id
                      ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="font-bold">{opt.label}</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Color Palette Presets & Pickers */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-semibold text-slate-600 dark:text-slate-300">Palet Warna &amp; Ornamen Tematik</label>
              <div className="flex flex-wrap gap-1">
                {QUICK_PALETTES.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        bg_from: p.bg_from,
                        bg_via: p.bg_via,
                        bg_to: p.bg_to,
                        accent_color: p.accent_color,
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[10px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.accent_color }} />
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {[
                { key: 'bg_from' as const, label: 'Bg Awal' },
                { key: 'bg_via' as const, label: 'Bg Tengah' },
                { key: 'bg_to' as const, label: 'Bg Akhir' },
                { key: 'accent_color' as const, label: 'Warna Aksen' },
              ].map((c) => (
                <div key={c.key}>
                  <label className="text-[10px] text-slate-500 block">{c.label}</label>
                  <div className="mt-0.5 flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-1.5 py-1">
                    <input
                      type="color"
                      value={draft[c.key] || '#020617'}
                      onChange={(e) => setDraft((d) => ({ ...d, [c.key]: e.target.value }))}
                      className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                    />
                    <span className="font-mono text-[10px] uppercase">{draft[c.key]}</span>
                  </div>
                </div>
              ))}
              <div>
                <label className="text-[10px] text-slate-500 block">Ornamen SVG</label>
                <select
                  value={draft.ornament || 'none'}
                  onChange={(e) => setDraft((d) => ({ ...d, ornament: e.target.value as CFDOrnamentType }))}
                  className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-[11px]"
                >
                  {ORNAMENT_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Custom Copy Texts */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Badge Sapaan</label>
              <input
                value={draft.greeting_badge || ''}
                onChange={(e) => setDraft((d) => ({ ...d, greeting_badge: e.target.value }))}
                placeholder="Marhaban ya Ramadhan"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">
                Headline Utama (gunakan <code>{'{store}'}</code> untuk nama toko)
              </label>
              <input
                value={draft.headline || ''}
                onChange={(e) => setDraft((d) => ({ ...d, headline: e.target.value }))}
                placeholder="Selamat Hari Pahlawan di {store}"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold text-slate-600 dark:text-slate-300">Deskripsi / Sub-Headline</label>
              <textarea
                rows={2}
                value={draft.subheadline || ''}
                onChange={(e) => setDraft((d) => ({ ...d, subheadline: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold text-slate-600 dark:text-slate-300">
                Running Text Khusus Tema (Opsional — ditambahkan otomatis saat template tayang)
              </label>
              <input
                value={draft.ticker_override || ''}
                onChange={(e) => setDraft((d) => ({ ...d, ticker_override: e.target.value }))}
                placeholder="Contoh: Selamat Hari Pahlawan 10 November — Diskon Spesial 10% di {store}!"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
          </div>

          {/* Element Visibility Toggles */}
          <div className="flex flex-wrap gap-3 pt-1">
            {[
              { key: 'show_clock' as const, label: 'Jam & Tanggal' },
              { key: 'show_promos' as const, label: 'Daftar Promo Aktif' },
              { key: 'show_broadcast' as const, label: 'Kartu Broadcast' },
              { key: 'show_payment_badges' as const, label: 'Badge Pembayaran' },
              { key: 'show_ticker' as const, label: 'Running Text Bawah' },
            ].map((tog) => (
              <label
                key={tog.key}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 cursor-pointer font-semibold"
              >
                <input
                  type="checkbox"
                  checked={draft[tog.key] !== false}
                  onChange={(e) => setDraft((d) => ({ ...d, [tog.key]: e.target.checked }))}
                  className="rounded border-slate-300 text-indigo-600"
                />
                {tog.label}
              </label>
            ))}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            {draft.id ? (
              <button
                type="button"
                disabled={savingTpl}
                onClick={() => void handleSaveTemplate(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950 px-4 py-2 font-bold"
              >
                <Copy className="h-3.5 w-3.5" /> Simpan Sebagai Template Baru
              </button>
            ) : null}
            <button
              type="button"
              disabled={savingTpl}
              onClick={() => void handleSaveTemplate(false)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-5 py-2 font-bold shadow-sm"
            >
              <Save className="h-3.5 w-3.5" />
              {savingTpl ? 'Menyimpan...' : draft.id ? 'Simpan Perubahan Template' : 'Simpan Template Baru'}
            </button>
          </div>
        </div>
      </div>

      {/* Inline Live Preview of Selected Template */}
      {previewTplId && (
        <div className="rounded-2xl border border-indigo-500/40 bg-slate-950 overflow-hidden shadow-xl">
          <div className="px-4 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-300">
            <span className="font-mono font-bold">
              LIVE PREVIEW TEMPLATE: {templates.find((t) => t.id === previewTplId)?.template_name}
            </span>
            <button
              type="button"
              onClick={() => setPreviewTplId(null)}
              className="text-xs font-bold text-rose-400 hover:underline"
            >
              Tutup Preview
            </button>
          </div>
          <iframe
            key={previewTplId}
            src={`/display/${encodeURIComponent(terminalId)}?previewTemplateId=${previewTplId}`}
            title="Preview Template CFD"
            className="w-full h-[460px] border-0 bg-slate-950"
          />
        </div>
      )}

      {/* SECTION 2: KALENDER PENJADWALAN TEMPLATE OTOMATIS */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-emerald-600" />
              Penjadwalan Template Otomatis Berdasarkan Tanggal &amp; Hari Besar
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Jadwalkan template bertema (misal 10 November untuk Hari Pahlawan, Ramadhan, Idul Fitri) agar otomatis tampil pada tanggal yang ditentukan.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => applySchedulePreset('pahlawan')}
              className="rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-2.5 py-1 text-[10px] font-bold text-rose-700 dark:text-rose-300"
            >
              + Preset 10 Nov (Pahlawan)
            </button>
            <button
              type="button"
              onClick={() => applySchedulePreset('kemerdekaan')}
              className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 px-2.5 py-1 text-[10px] font-bold text-red-700 dark:text-red-300"
            >
              + Preset 17 Ags (HUT RI)
            </button>
            <button
              type="button"
              onClick={() => applySchedulePreset('ramadhan')}
              className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300"
            >
              + Preset Ramadhan
            </button>
            <button
              type="button"
              onClick={() => applySchedulePreset('idulfitri')}
              className="rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-2.5 py-1 text-[10px] font-bold text-amber-700 dark:text-amber-300"
            >
              + Preset Idul Fitri
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="font-semibold text-slate-600 dark:text-slate-300">Pilih Template *</label>
            <select
              value={schedTemplateId}
              onChange={(e) => setSchedTemplateId(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.template_name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Momen / Jadwal *</label>
            <input
              value={schedName}
              onChange={(e) => setSchedName(e.target.value)}
              placeholder="Hari Pahlawan 10 November"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Tgl Mulai *</label>
            <input
              type="date"
              value={schedStartDate}
              onChange={(e) => {
                setSchedStartDate(e.target.value);
                if (!schedEndDate) setSchedEndDate(e.target.value);
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Tgl Selesai</label>
            <input
              type="date"
              value={schedEndDate}
              onChange={(e) => setSchedEndDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
            />
          </div>

          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Jam Mulai (Ops.)</label>
            <input
              type="time"
              value={schedStartTime}
              onChange={(e) => setSchedStartTime(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Jam Selesai (Ops.)</label>
            <input
              type="time"
              value={schedEndTime}
              onChange={(e) => setSchedEndTime(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Prioritas</label>
            <input
              type="number"
              min={1}
              max={100}
              value={schedPriority}
              onChange={(e) => setSchedPriority(Number(e.target.value) || 10)}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
            />
          </div>
          <div className="md:col-span-2 flex items-center pb-2">
            <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={schedRepeatYearly}
                onChange={(e) => setSchedRepeatYearly(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <Repeat className="h-3.5 w-3.5 text-indigo-500" />
              Ulangi otomatis setiap tahun (Hari Besar Tetap)
            </label>
          </div>
          <div>
            <button
              type="button"
              disabled={savingSched}
              onClick={() => void handleAddSchedule()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-2.5 font-bold shadow-sm"
            >
              <Plus className="h-3.5 w-3.5" /> Simpan Jadwal
            </button>
          </div>
        </div>

        {/* Saved Schedules List */}
        <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 pt-2">
          {schedules.length === 0 ? (
            <div className="py-6 text-center text-slate-400">Belum ada jadwal template tersimpan.</div>
          ) : (
            schedules.map((s) => (
              <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="h-3.5 w-3.5 rounded-full shrink-0 border border-white/20"
                    style={{ backgroundColor: s.accent_color || '#6366f1' }}
                  />
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                      <span>{s.schedule_name}</span>
                      <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                        {s.template_name}
                      </span>
                      {s.repeat_yearly && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950 px-2 py-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                          <Repeat className="h-2.5 w-2.5" /> Setiap Tahun
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                      Tanggal: {s.start_date} s/d {s.end_date}
                      {s.start_time && s.end_time ? ` • Jam ${s.start_time}–${s.end_time}` : ' • Seharian Penuh'} • Prioritas {s.priority}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await backofficeApi.upsertCFDTemplateSchedule({ ...s, is_active: !s.is_active });
                      await notifyAndReload();
                    }}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                      s.is_active
                        ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    {s.is_active ? 'Aktif' : 'Non-Aktif'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await backofficeApi.deleteCFDTemplateSchedule(s.id);
                      onFeedback({ type: 'ok', text: `Jadwal "${s.schedule_name}" dihapus.` });
                      await notifyAndReload();
                    }}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
