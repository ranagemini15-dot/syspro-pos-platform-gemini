import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Copy,
  FileText,
  PenTool,
  Plus,
  QrCode,
  Trash2,
} from 'lucide-react';
import type { PaperFormat, PrintDensity } from '../../../lib/documentPrintStandard';
import {
  DEFAULT_LETTERHEAD_DESIGN,
  type DocumentSignatureTemplate,
  type DocumentTemplateConfig,
  type DocumentTemplateDefinition,
  type LetterheadDesignConfig,
} from '../../../lib/documentTemplateEngine';

interface Props {
  def: DocumentTemplateDefinition;
  draft: DocumentTemplateConfig;
  globalLetterhead: LetterheadDesignConfig;
  onChange: (next: DocumentTemplateConfig) => void;
}

type EditorTab = 'letterhead' | 'content' | 'signatures' | 'footer';

export function DocumentTemplateEditorPanel({ def, draft, globalLetterhead, onChange }: Props) {
  const isGlobal = Boolean(def.isGlobalLetterhead);
  const [tab, setTab] = useState<EditorTab>(isGlobal ? 'letterhead' : 'content');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const effectiveTab: EditorTab = isGlobal && (tab === 'content' || tab === 'signatures') ? 'letterhead' : tab;

  const lh: LetterheadDesignConfig = {
    ...DEFAULT_LETTERHEAD_DESIGN,
    ...(isGlobal ? {} : globalLetterhead),
    ...(draft.letterhead ?? {}),
  };

  const updateLH = (patch: Partial<LetterheadDesignConfig>) => {
    onChange({
      ...draft,
      letterhead: {
        ...(draft.letterhead ?? {}),
        ...patch,
      },
    });
  };

  const resetDocLHToGlobal = () => {
    const next = { ...draft };
    delete next.letterhead;
    onChange(next);
  };

  const sigs: DocumentSignatureTemplate[] = draft.signatures ?? def.defaultConfig.signatures ?? [];

  const updateSig = (idx: number, patch: Partial<DocumentSignatureTemplate>) => {
    const next = sigs.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onChange({ ...draft, signatures: next });
  };

  const moveSig = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= sigs.length) return;
    const next = [...sigs];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange({ ...draft, signatures: next });
  };

  const removeSig = (idx: number) => {
    onChange({ ...draft, signatures: sigs.filter((_, i) => i !== idx) });
  };

  const addSig = () => {
    if (sigs.length >= 4) return;
    onChange({ ...draft, signatures: [...sigs, { role: 'Mengetahui', subtitle: '', defaultName: '' }] });
  };

  const copyVar = (key: string) => {
    const token = `{{${key}}}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(token);
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  const toggleItems: { key: keyof LetterheadDesignConfig; label: string; hint: string }[] = [
    { key: 'showLetterhead', label: 'Tampilkan Kop Surat', hint: 'Header identitas perusahaan & garis ganda' },
    { key: 'showLogo', label: 'Tampilkan Logo Organisasi', hint: 'Prioritas: Logo Cabang → Entitas → Tenant' },
    { key: 'showScopeBadge', label: 'Tampilkan Badge Scope (Blok Gelap)', hint: 'Mis. UNIT TOKO / OUTLET (disarankan OFF)' },
    { key: 'showTenantName', label: 'Tampilkan Nama Group / Tenant', hint: 'Mis. SYAAMIL GROUP pada baris subjudul' },
    { key: 'showBranchName', label: 'Tampilkan Nama Cabang (Branch)', hint: 'Mis. SEA SALES PUSAT pada baris subjudul' },
    { key: 'showOutletInLineage', label: 'Tampilkan Nama Outlet / Kode Pameran', hint: 'Mis. SYAAMIL STORE PUSAT (PMR-007)' },
    { key: 'showWarehouseInLineage', label: 'Tampilkan Nama Gudang', hint: 'Hanya bila dokumen terkait gudang WMS' },
    { key: 'showAddress', label: 'Tampilkan Alamat Lengkap', hint: 'Prioritas: Branch → Entity → Tenant' },
    { key: 'showPhone', label: 'Tampilkan Nomor Telepon', hint: 'Menampilkan · Telp: ... di baris alamat' },
    { key: 'showEmail', label: 'Tampilkan Email', hint: 'Menampilkan · Email: ... di baris alamat' },
    { key: 'showWebsite', label: 'Tampilkan Website', hint: 'Menampilkan alamat situs perusahaan' },
    { key: 'showNpwp', label: 'Tampilkan NPWP', hint: 'Menampilkan nomor NPWP Entitas / Tenant' },
  ];

  const tabs: { id: EditorTab; label: string; icon: typeof Building2; hidden?: boolean }[] = [
    { id: 'content', label: 'Judul & Isi', icon: FileText, hidden: isGlobal },
    { id: 'letterhead', label: 'Kop Surat', icon: Building2 },
    { id: 'signatures', label: 'Kolom TTD', icon: PenTool, hidden: isGlobal },
    { id: 'footer', label: 'Footer & QR', icon: QrCode },
  ];

  return (
    <div className="flex flex-col h-full">
      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-700 pb-3 mb-4">
        {tabs
          .filter((t) => !t.hidden)
          .map((t) => {
            const Icon = t.icon;
            const active = effectiveTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
      </div>

      {/* TAB 1: CONTENT & HEADER */}
      {effectiveTab === 'content' && !isGlobal && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">Format Kertas Default</label>
              <select
                value={draft.preferredPaper ?? def.defaultConfig.preferredPaper ?? 'A4_PORTRAIT'}
                onChange={(e) => onChange({ ...draft, preferredPaper: e.target.value as PaperFormat })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-semibold"
              >
                <option value="A4_PORTRAIT">A4 Portrait (210 × 297 mm)</option>
                <option value="A4_LANDSCAPE">A4 Landscape (297 × 210 mm)</option>
                <option value="A5_LANDSCAPE">A5 Landscape (210 × 148 mm)</option>
                <option value="A5_ROTATED">A5 Portrait (148 × 210 mm)</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">Kepadatan Baris</label>
              <select
                value={draft.density ?? def.defaultConfig.density ?? 'normal'}
                onChange={(e) => onChange({ ...draft, density: e.target.value as PrintDensity })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-semibold"
              >
                <option value="normal">Normal</option>
                <option value="compact">Padat (Compact)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">Judul Utama Dokumen</label>
            <input
              type="text"
              value={draft.title ?? ''}
              onChange={(e) => onChange({ ...draft, title: e.target.value })}
              placeholder={def.defaultConfig.title}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">Subjudul Dokumen</label>
            <input
              type="text"
              value={draft.subtitle ?? ''}
              onChange={(e) => onChange({ ...draft, subtitle: e.target.value })}
              placeholder="Kosongkan bila tidak perlu subjudul"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 p-3">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">Label Tujuan</label>
              <input
                type="text"
                value={draft.recipientLabel ?? 'Kepada Yth.'}
                onChange={(e) => onChange({ ...draft, recipientLabel: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Tujuan / Penerima Dokumen
              </label>
              <input
                type="text"
                value={draft.recipientValue ?? ''}
                onChange={(e) => onChange({ ...draft, recipientValue: e.target.value })}
                placeholder="Contoh: Kepala Operasional"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
              />
            </div>
          </div>

          {/* Callout Box */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.showCallout !== false}
                  onChange={(e) => onChange({ ...draft, showCallout: e.target.checked })}
                  className="h-4 w-4 rounded text-indigo-600"
                />
                Tampilkan Kotak Perihal / Perhatian
              </label>
              <select
                value={draft.calloutTone ?? def.defaultConfig.calloutTone ?? 'info'}
                onChange={(e) =>
                  onChange({ ...draft, calloutTone: e.target.value as DocumentTemplateConfig['calloutTone'] })
                }
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-semibold"
              >
                <option value="info">Biru (Info)</option>
                <option value="warning">Kuning (Parkir / Perhatian)</option>
                <option value="success">Hijau (Lunas / OK)</option>
                <option value="danger">Merah (Penting / Selisih)</option>
              </select>
            </div>
            {draft.showCallout !== false && (
              <>
                <input
                  type="text"
                  value={draft.calloutTitle ?? ''}
                  onChange={(e) => onChange({ ...draft, calloutTitle: e.target.value })}
                  placeholder="Judul Kotak Perihal (bisa pakai variabel {{...}})"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
                />
                <textarea
                  rows={3}
                  value={draft.calloutMessage ?? ''}
                  onChange={(e) => onChange({ ...draft, calloutMessage: e.target.value })}
                  placeholder="Isi pesan pembuka / arahan"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                />
              </>
            )}
          </div>

          {/* Available Template Variables */}
          {def.availableVariables.length > 0 && (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/60 dark:bg-indigo-950/30 p-3">
              <div className="font-bold text-indigo-900 dark:text-indigo-200 mb-1.5">
                Variabel Dinamis Tersedia (Klik untuk Salin)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {def.availableVariables.map((v) => (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => copyVar(v.key)}
                    title={v.desc}
                    className="inline-flex items-center gap-1 rounded-md border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono text-[10px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                  >
                    <Copy className="h-3 w-3" />
                    {copiedKey === v.key ? 'Tersalin!' : `{{${v.key}}}`}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LETTERHEAD (KOP SURAT) */}
      {effectiveTab === 'letterhead' && (
        <div className="space-y-3 text-xs">
          {!isGlobal && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
              <span>
                Pengaturan Kop Surat di sini hanya berlaku khusus untuk dokumen ini (menimpa standar Kop Global).
              </span>
              {draft.letterhead && Object.keys(draft.letterhead).length > 0 && (
                <button
                  type="button"
                  onClick={resetDocLHToGlobal}
                  className="shrink-0 rounded-md bg-white dark:bg-slate-900 border border-amber-300 px-2 py-1 font-bold text-amber-800 hover:bg-amber-100"
                >
                  Ikuti Global
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-1.5">
            {toggleItems.map((item) => (
              <label
                key={item.key}
                className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60"
              >
                <div>
                  <div className="font-bold text-slate-800 dark:text-slate-100">{item.label}</div>
                  <div className="text-[10.5px] text-slate-500">{item.hint}</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(lh[item.key])}
                  onChange={(e) => updateLH({ [item.key]: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded text-indigo-600 shrink-0"
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Kata Awalan Sebelum Nama Cabang
              </label>
              <input
                type="text"
                value={lh.branchPrefix}
                onChange={(e) => updateLH({ branchPrefix: e.target.value })}
                placeholder="Kosongkan (mis. SEA SALES PUSAT saja)"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Label Kotak Nomor Dokumen (Kanan)
              </label>
              <input
                type="text"
                value={lh.docControlBadgeText}
                onChange={(e) => updateLH({ docControlBadgeText: e.target.value })}
                placeholder="Dokumen Resmi Sistem"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Override Nama Perusahaan di Kop (Opsional)
            </label>
            <input
              type="text"
              value={lh.customTitleOverride}
              onChange={(e) => updateLH({ customTitleOverride: e.target.value })}
              placeholder="Kosongkan untuk otomatis dari Entitas / Tenant"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Override Baris Subjudul Organisasi (Opsional)
            </label>
            <input
              type="text"
              value={lh.customLineageOverride}
              onChange={(e) => updateLH({ customLineageOverride: e.target.value })}
              placeholder="Contoh: SYAAMIL GROUP · SEA SALES PUSAT (kosong = otomatis)"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
            />
          </div>
        </div>
      )}

      {/* TAB 3: SIGNATURES */}
      {effectiveTab === 'signatures' && !isGlobal && (
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.showSignatures !== false}
                onChange={(e) => onChange({ ...draft, showSignatures: e.target.checked })}
                className="h-4 w-4 rounded text-indigo-600"
              />
              Tampilkan Kolom Tanda Tangan
            </label>
            <button
              type="button"
              disabled={sigs.length >= 4}
              onClick={addSig}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white px-2.5 py-1.5 font-bold"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Kolom ({sigs.length}/4)
            </button>
          </div>

          {draft.showSignatures !== false && (
            <div className="space-y-2.5">
              {sigs.map((sig, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-indigo-700 dark:text-indigo-300">Kolom TTD #{idx + 1}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveSig(idx, -1)}
                        disabled={idx === 0}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                        title="Geser ke kiri"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSig(idx, 1)}
                        disabled={idx === sigs.length - 1}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                        title="Geser ke kanan"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSig(idx)}
                        className="p-1 rounded text-rose-600 hover:bg-rose-100 dark:hover:bg-rose-950/50"
                        title="Hapus kolom TTD"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={sig.role}
                    onChange={(e) => updateSig(idx, { role: e.target.value })}
                    placeholder="Jabatan / Peran (mis. Mengetahui (Kepala Operasional))"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={sig.subtitle ?? ''}
                      onChange={(e) => updateSig(idx, { subtitle: e.target.value })}
                      placeholder="Sub-label opsional"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={sig.defaultName ?? ''}
                      onChange={(e) => updateSig(idx, { defaultName: e.target.value })}
                      placeholder="Nama default / {{pic_name}}"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: FOOTER & QR */}
      {effectiveTab === 'footer' && (
        <div className="space-y-4 text-xs">
          {!isGlobal && (
            <>
              <label className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2.5 cursor-pointer">
                <div>
                  <div className="font-bold text-slate-800 dark:text-slate-100">Tampilkan QR Code Verifikasi</div>
                  <div className="text-[10.5px] text-slate-500">
                    Muncul di pojok kanan atas jika dokumen memiliki URL status / nomor referensi QR
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.showQrCode !== false}
                  onChange={(e) => onChange({ ...draft, showQrCode: e.target.checked })}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Catatan Kaki Dokumen (Footer Note)
                </label>
                <textarea
                  rows={3}
                  value={draft.footerNote ?? ''}
                  onChange={(e) => onChange({ ...draft, footerNote: e.target.value })}
                  placeholder="Catatan tambahan di bawah kolom tanda tangan"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                />
              </div>
            </>
          )}

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Label Sistem pada Baris Audit Bawah
            </label>
            <input
              type="text"
              value={draft.auditFooterLabel ?? ''}
              onChange={(e) => onChange({ ...draft, auditFooterLabel: e.target.value })}
              placeholder="SYSPro POS Platform"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            />
          </div>
        </div>
      )}
    </div>
  );
}
