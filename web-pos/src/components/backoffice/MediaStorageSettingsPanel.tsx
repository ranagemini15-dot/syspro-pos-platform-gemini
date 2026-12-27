import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRightLeft,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  HardDrive,
  Loader2,
  Pencil,
  PlugZap,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import {
  backofficeApi,
  getMediaPreviewUrl,
  type MediaMigrationResult,
  type MediaStorageProfile,
} from '../../lib/backofficeApi';
import { formatDateTime } from '../../lib/format';
import { MediaStorageProfileForm, PROVIDER_PRESETS } from './MediaStorageProfileForm';
import { useMenuAccess } from '../../hooks/useMenuAccess';
import { MenuPermissionBanner } from '../common/MenuPermissionScope';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function MediaStorageSettingsPanel() {
  const perms = useMenuAccess('frmMediaStorage');
  const [tab, setTab] = useState<'profiles' | 'migrate' | 'archive'>('profiles');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MediaStorageProfile | null>(null);
  const [busyProfileId, setBusyProfileId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Migration form state
  const [srcId, setSrcId] = useState<number>(0);
  const [dstId, setDstId] = useState<number>(0);
  const [migModule, setMigModule] = useState('');
  const [migLimit, setMigLimit] = useState(100);
  const [migDryRun, setMigDryRun] = useState(true);
  const [migDeleteSource, setMigDeleteSource] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [migResult, setMigResult] = useState<MediaMigrationResult | null>(null);

  // Archive & test upload state
  const [attModuleFilter, setAttModuleFilter] = useState('');
  const [attSearch, setAttSearch] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadModule, setUploadModule] = useState('PO');
  const [uploadDocNo, setUploadDocNo] = useState('');
  const [uploadNotes, setUploadNotes] = useState('');
  const [uploading, setUploading] = useState(false);

  const profilesQ = useQuery({
    queryKey: ['bo-media-storage-profiles'],
    queryFn: backofficeApi.listMediaStorageProfiles,
  });

  const attachmentsQ = useQuery({
    queryKey: ['bo-erp-attachments', attModuleFilter, attSearch],
    queryFn: () =>
      backofficeApi.listERPAttachments({
        module_code: attModuleFilter || undefined,
        q: attSearch || undefined,
        limit: 100,
      }),
    enabled: tab === 'archive',
  });

  const profiles = profilesQ.data ?? [];
  const activeProfile = profiles.find((p) => p.is_active) ?? null;

  const handleTest = async (p: MediaStorageProfile) => {
    setBusyProfileId(p.profile_id);
    setFeedback(null);
    try {
      const res = await backofficeApi.testMediaStorageProfile(p.profile_id);
      setFeedback({ type: res.success ? 'ok' : 'err', text: `${p.profile_code}: ${res.message}` });
      void profilesQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menguji profil.' });
    } finally {
      setBusyProfileId(null);
    }
  };

  const handleActivate = async (p: MediaStorageProfile) => {
    setBusyProfileId(p.profile_id);
    setFeedback(null);
    try {
      await backofficeApi.activateMediaStorageProfile(p.profile_id);
      setFeedback({
        type: 'ok',
        text: `Profil "${p.profile_name}" (${p.provider_type}) diaktifkan. Seluruh upload baru akan diarahkan ke server ini.`,
      });
      void profilesQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mengaktifkan profil.' });
    } finally {
      setBusyProfileId(null);
    }
  };

  const handleDelete = async (p: MediaStorageProfile) => {
    if (!window.confirm(`Hapus profil penyimpanan "${p.profile_code}"?`)) return;
    setBusyProfileId(p.profile_id);
    setFeedback(null);
    try {
      await backofficeApi.deleteMediaStorageProfile(p.profile_id);
      setFeedback({ type: 'ok', text: `Profil "${p.profile_code}" berhasil dihapus.` });
      void profilesQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menghapus profil.' });
    } finally {
      setBusyProfileId(null);
    }
  };

  const handleMigrate = async (e: FormEvent) => {
    e.preventDefault();
    setMigrating(true);
    setFeedback(null);
    setMigResult(null);
    try {
      const res = await backofficeApi.migrateMediaStorage({
        source_profile_id: srcId,
        target_profile_id: dstId,
        module_code: migModule.trim() || undefined,
        limit: Number(migLimit) || 100,
        dry_run: migDryRun,
        delete_source: migDeleteSource,
      });
      setMigResult(res);
      setFeedback({
        type: res.failed_count > 0 ? 'err' : 'ok',
        text: res.dry_run
          ? `Simulasi selesai: ${res.total_candidates} dokumen (${formatBytes(res.total_bytes)}) siap dimigrasikan.`
          : `Migrasi selesai: ${res.migrated_count} berhasil, ${res.failed_count} gagal.`,
      });
      void profilesQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menjalankan migrasi.' });
    } finally {
      setMigrating(false);
    }
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;
    setUploading(true);
    setFeedback(null);
    try {
      const saved = await backofficeApi.uploadERPAttachment({
        file: uploadFile,
        module_code: uploadModule,
        source_doc_no: uploadDocNo.trim() || undefined,
        doc_category: 'HARDCOPY_SCAN',
        notes: uploadNotes.trim() || undefined,
      });
      setFeedback({
        type: 'ok',
        text: `Berhasil mengunggah "${saved.original_filename}" ke ${saved.provider_type} (${saved.profile_code}).`,
      });
      setUploadFile(null);
      setUploadDocNo('');
      setUploadNotes('');
      void attachmentsQ.refetch();
      void profilesQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mengunggah dokumen.' });
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteAttachment = async (uuid: string, filename: string) => {
    if (!window.confirm(`Hapus lampiran "${filename}" dari arsip dokumen?`)) return;
    try {
      await backofficeApi.deleteERPAttachment(uuid, false);
      setFeedback({ type: 'ok', text: `Lampiran "${filename}" dihapus dari arsip.` });
      void attachmentsQ.refetch();
      void profilesQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menghapus lampiran.' });
    }
  };

  return (
    <div className="space-y-4">
      <MenuPermissionBanner access={perms} />
      {/* Header & Active Storage Summary */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                Penyimpanan Media &amp; Dokumen Hardcopy
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Konfigurasi server penyimpanan dinamis (Local Disk, MinIO, RustFS, AWS S3, Cloudflare R2, Google Cloud Storage, Google Drive) dengan dukungan migrasi antar server tanpa downtime.
              </p>
              {activeProfile && (
                <div className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-1 text-[11px] text-emerald-800 dark:text-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span className="font-bold">Aktif: {activeProfile.profile_name}</span>
                  <span className="font-mono">({activeProfile.provider_type})</span>
                  {activeProfile.bucket_name && <span>• Bucket: <strong>{activeProfile.bucket_name}</strong></span>}
                  <span>• Mode: {activeProfile.access_mode}</span>
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void profilesQ.refetch()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Muat Ulang
            </button>
            {perms.isAdmin && perms.canAdd && (
              <button
                type="button"
                onClick={() => {
                  setTab('profiles');
                  setEditing(null);
                  setFormOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 text-xs font-bold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Profil Server Storage
              </button>
            )}
          </div>
        </div>

        {/* Sub Tabs */}
        <div className="mt-4 inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'profiles', label: 'Profil Server Storage', icon: HardDrive },
            { id: 'migrate', label: 'Migrasi Antar Server', icon: ArrowRightLeft },
            { id: 'archive', label: 'Arsip & Uji Upload Hardcopy', icon: FileText },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* TAB 1: PROFILES */}
      {tab === 'profiles' && (
        <div className="space-y-4">
          {formOpen && (
            <MediaStorageProfileForm
              editing={editing}
              onClose={() => {
                setFormOpen(false);
                setEditing(null);
              }}
              onSaved={(saved) => {
                setFormOpen(false);
                setEditing(null);
                setFeedback({ type: 'ok', text: `Profil "${saved.profile_name}" berhasil disimpan.` });
                void profilesQ.refetch();
              }}
            />
          )}

          {profilesQ.isLoading ? (
            <div className="p-6 text-center text-xs text-slate-500">Memuat daftar profil penyimpanan...</div>
          ) : profiles.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500">
              Belum ada profil server penyimpanan. Klik <strong>Tambah Profil Server Storage</strong> untuk memulai.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {profiles.map((p) => {
                const preset = PROVIDER_PRESETS[p.provider_type] ?? PROVIDER_PRESETS.LOCAL;
                const busy = busyProfileId === p.profile_id;
                return (
                  <div
                    key={p.profile_id}
                    className={`rounded-2xl border bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3 ${
                      p.is_active
                        ? 'border-emerald-400 dark:border-emerald-700 ring-1 ring-emerald-200/70 dark:ring-emerald-900/50'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                            {p.profile_code}
                          </span>
                          <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${preset.badgeClass}`}>
                            {preset.label}
                          </span>
                          {p.is_active && (
                            <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              AKTIF
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 mt-0.5">
                          {p.profile_name}
                        </div>
                      </div>
                      <div className="text-right text-[11px] text-slate-500 dark:text-slate-400">
                        <div className="font-bold text-slate-700 dark:text-slate-200">
                          {p.attachment_count} dokumen
                        </div>
                        <div>{formatBytes(p.total_bytes)}</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 p-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                      <div className="truncate">
                        <span className="text-slate-400">Endpoint/Folder:</span>{' '}
                        <span className="font-mono">{p.endpoint_url || p.gdrive_folder_id || p.local_root_dir || './uploads'}</span>
                      </div>
                      <div className="truncate">
                        <span className="text-slate-400">Bucket/Prefix:</span>{' '}
                        <span className="font-mono">{p.bucket_name ? `${p.bucket_name}/${p.base_prefix}` : p.base_prefix}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">Mode Akses:</span> {p.access_mode}
                      </div>
                      <div>
                        <span className="text-slate-400">Tes Terakhir:</span>{' '}
                        <span
                          className={
                            p.last_test_status === 'OK'
                              ? 'font-bold text-emerald-600'
                              : p.last_test_status === 'FAILED'
                                ? 'font-bold text-rose-600'
                                : 'text-slate-500'
                          }
                        >
                          {p.last_test_status}
                        </span>
                        {p.last_tested_at && ` • ${formatDateTime(p.last_tested_at)}`}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleTest(p)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <PlugZap className="h-3 w-3" />}
                        Tes Koneksi
                      </button>
                      {!p.is_active && perms.isAdmin && perms.canEdit && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleActivate(p)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Aktifkan
                        </button>
                      )}
                      {perms.isAdmin && perms.canAdd && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setEditing(p);
                            setFormOpen(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                      )}
                      {!p.is_active && p.attachment_count === 0 && perms.isAdmin && perms.canDelete && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3 w-3" />
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MIGRATION */}
      {tab === 'migrate' && (
        <form
          onSubmit={handleMigrate}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4 text-xs"
        >
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Migrasi Dokumen Antar Server Storage
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Salin arsip dokumen dari server lama (mis. MinIO) ke server baru (mis. RustFS / Google Cloud Storage) dengan verifikasi checksum SHA-256 otomatis.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="font-semibold">Profil Sumber *</span>
              <select
                required
                value={srcId}
                onChange={(e) => setSrcId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                <option value={0}>— Pilih Sumber —</option>
                {profiles.map((p) => (
                  <option key={p.profile_id} value={p.profile_id}>
                    {p.profile_code} ({p.provider_type}) — {p.attachment_count} dok
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold">Profil Tujuan *</span>
              <select
                required
                value={dstId}
                onChange={(e) => setDstId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                <option value={0}>— Pilih Tujuan —</option>
                {profiles.map((p) => (
                  <option key={p.profile_id} value={p.profile_id}>
                    {p.profile_code} ({p.provider_type})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold">Filter Modul (opsional)</span>
              <input
                value={migModule}
                onChange={(e) => setMigModule(e.target.value)}
                placeholder="PO, GRN, SO, DO, AR"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono uppercase"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">Limit Batch</span>
              <input
                type="number"
                min={1}
                max={500}
                value={migLimit}
                onChange={(e) => setMigLimit(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={migDryRun}
                onChange={(e) => setMigDryRun(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Dry-Run (Simulasi saja, belum memindahkan file)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer text-rose-600 dark:text-rose-400">
              <input
                type="checkbox"
                checked={migDeleteSource}
                onChange={(e) => setMigDeleteSource(e.target.checked)}
                disabled={migDryRun}
                className="rounded border-slate-300"
              />
              <span>Hapus file sumber setelah verifikasi SHA-256 sukses</span>
            </label>
          </div>
          {perms.isAdmin && perms.canEdit && (
            <button
              type="submit"
              disabled={migrating || !srcId || !dstId}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              {migrating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRightLeft className="h-3.5 w-3.5" />}
              {migDryRun ? 'Jalankan Simulasi Migrasi' : 'Eksekusi Migrasi Sekarang'}
            </button>
          )}

          {migResult && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 space-y-1">
              <div className="font-bold">
                Ringkasan {migResult.dry_run ? 'Simulasi' : 'Migrasi'}:
              </div>
              <div>
                Kandidat: <strong>{migResult.total_candidates}</strong> • Ukuran:{' '}
                <strong>{formatBytes(migResult.total_bytes)}</strong> • Berhasil:{' '}
                <strong className="text-emerald-600">{migResult.migrated_count}</strong> • Gagal:{' '}
                <strong className="text-rose-600">{migResult.failed_count}</strong>
              </div>
              {migResult.errors && migResult.errors.length > 0 && (
                <ul className="mt-1 list-disc pl-5 text-rose-600 space-y-0.5">
                  {migResult.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </form>
      )}

      {/* TAB 3: ARCHIVE & TEST UPLOAD */}
      {tab === 'archive' && (
        <div className="space-y-4">
          <form
            onSubmit={handleUpload}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3 text-xs"
          >
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Upload className="h-4 w-4 text-indigo-600" />
              Uji Upload Dokumen Hardcopy ke Profil Aktif ({activeProfile?.profile_code ?? 'LOCAL-DEFAULT'})
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                type="file"
                required
                onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
              />
              <select
                value={uploadModule}
                onChange={(e) => setUploadModule(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                <option value="PR">PR (Purchase Requisition)</option>
                <option value="PO">PO (Purchase Order)</option>
                <option value="GRN">GRN (Goods Receipt)</option>
                <option value="SQ">SQ (Sales Quotation)</option>
                <option value="SO">SO (Sales Order)</option>
                <option value="DO">DO (Surat Jalan)</option>
                <option value="AR">AR Invoice</option>
                <option value="AP">AP Bill</option>
                <option value="GENERAL">GENERAL</option>
              </select>
              <input
                value={uploadDocNo}
                onChange={(e) => setUploadDocNo(e.target.value)}
                placeholder="No. Dokumen (mis. PO-2026-001)"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
              <button
                type="submit"
                disabled={uploading || !uploadFile}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 font-bold text-white disabled:opacity-50"
              >
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                Upload Hardcopy
              </button>
            </div>
            <input
              value={uploadNotes}
              onChange={(e) => setUploadNotes(e.target.value)}
              placeholder="Catatan lampiran (opsional)"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
            />
          </form>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                value={attSearch}
                onChange={(e) => setAttSearch(e.target.value)}
                placeholder="Cari nama file / no. dokumen / object key..."
                className="flex-1 min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
              />
              <input
                value={attModuleFilter}
                onChange={(e) => setAttModuleFilter(e.target.value)}
                placeholder="Modul (PO/DO/AR)"
                className="w-36 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono uppercase"
              />
              <button
                type="button"
                onClick={() => void attachmentsQ.refetch()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-semibold"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Filter
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Modul / Dokumen</th>
                    <th className="py-2 pr-3">Nama File</th>
                    <th className="py-2 pr-3">Provider / Profil</th>
                    <th className="py-2 pr-3 text-right">Ukuran</th>
                    <th className="py-2 pr-3">Waktu Upload</th>
                    <th className="py-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {(attachmentsQ.data ?? []).map((a) => (
                    <tr key={a.attachment_uuid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2 pr-3">
                        <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{a.module_code}</div>
                        <div className="text-[11px] text-slate-500">{a.source_doc_no || '-'}</div>
                      </td>
                      <td className="py-2 pr-3">
                        <div className="font-semibold text-slate-800 dark:text-slate-100">{a.original_filename}</div>
                        <div className="font-mono text-[10px] text-slate-400 truncate max-w-[260px]">{a.object_key}</div>
                      </td>
                      <td className="py-2 pr-3">
                        <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold">
                          {a.provider_type}
                        </span>
                        <div className="text-[10px] text-slate-500">{a.profile_code}</div>
                      </td>
                      <td className="py-2 pr-3 text-right font-mono">{formatBytes(a.file_size_bytes)}</td>
                      <td className="py-2 pr-3 text-[11px] text-slate-500">{formatDateTime(a.created_at)}</td>
                      <td className="py-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={getMediaPreviewUrl(a.attachment_uuid)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Eye className="h-3 w-3" />
                            Lihat
                          </a>
                          <a
                            href={getMediaPreviewUrl(a.attachment_uuid, true)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Download className="h-3 w-3" />
                          </a>
                          {perms.isAdmin && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteAttachment(a.attachment_uuid, a.original_filename)}
                              className="rounded-lg border border-rose-200 dark:border-rose-900 p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!attachmentsQ.isLoading && (attachmentsQ.data ?? []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-500">
                        Belum ada dokumen hardcopy yang diunggah.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
