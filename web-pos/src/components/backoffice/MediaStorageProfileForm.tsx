import { useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, PlugZap, Save, X, XCircle } from 'lucide-react';
import {
  backofficeApi,
  type MediaAccessMode,
  type MediaProviderType,
  type MediaStorageProfile,
  type MediaStorageProfileInput,
  type MediaStorageTestResult,
} from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';

export const PROVIDER_PRESETS: Record<
  MediaProviderType,
  {
    label: string;
    shortDesc: string;
    badgeClass: string;
    endpointHint: string;
    defaultRegion: string;
    defaultPathStyle: boolean;
    defaultUseSSL: boolean;
    needsS3: boolean;
    needsGoogleSA: boolean;
  }
> = {
  LOCAL: {
    label: 'Local Disk',
    shortDesc: 'Penyimpanan filesystem server aplikasi (default / development)',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
    endpointHint: '',
    defaultRegion: 'local',
    defaultPathStyle: true,
    defaultUseSSL: false,
    needsS3: false,
    needsGoogleSA: false,
  },
  MINIO: {
    label: 'MinIO',
    shortDesc: 'Self-hosted S3-compatible object storage (MinIO)',
    badgeClass: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-200',
    endpointHint: 'http://minio.internal:9000',
    defaultRegion: 'us-east-1',
    defaultPathStyle: true,
    defaultUseSSL: false,
    needsS3: true,
    needsGoogleSA: false,
  },
  RUSTFS: {
    label: 'RustFS',
    shortDesc: 'High-performance S3-compatible object storage berbasis Rust',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
    endpointHint: 'http://rustfs.internal:9000',
    defaultRegion: 'us-east-1',
    defaultPathStyle: true,
    defaultUseSSL: false,
    needsS3: true,
    needsGoogleSA: false,
  },
  S3: {
    label: 'AWS S3',
    shortDesc: 'Amazon S3 atau layanan S3 enterprise lainnya',
    badgeClass: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200',
    endpointHint: 'https://s3.ap-southeast-1.amazonaws.com',
    defaultRegion: 'ap-southeast-1',
    defaultPathStyle: false,
    defaultUseSSL: true,
    needsS3: true,
    needsGoogleSA: false,
  },
  R2: {
    label: 'Cloudflare R2',
    shortDesc: 'Zero-egress S3-compatible storage oleh Cloudflare',
    badgeClass: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-200',
    endpointHint: 'https://<account-id>.r2.cloudflarestorage.com',
    defaultRegion: 'auto',
    defaultPathStyle: true,
    defaultUseSSL: true,
    needsS3: true,
    needsGoogleSA: false,
  },
  GCS: {
    label: 'Google Cloud Storage',
    shortDesc: 'GCS via Service Account JSON atau HMAC Access Key',
    badgeClass: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-200',
    endpointHint: 'https://storage.googleapis.com',
    defaultRegion: 'auto',
    defaultPathStyle: true,
    defaultUseSSL: true,
    needsS3: true,
    needsGoogleSA: true,
  },
  GDRIVE: {
    label: 'Google Drive',
    shortDesc: 'Google Drive API v3 (Folder ID + Service Account JSON)',
    badgeClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-200',
    endpointHint: '',
    defaultRegion: 'global',
    defaultPathStyle: true,
    defaultUseSSL: true,
    needsS3: false,
    needsGoogleSA: true,
  },
};

interface Props {
  editing: MediaStorageProfile | null;
  onClose: () => void;
  onSaved: (profile: MediaStorageProfile) => void;
}

export function MediaStorageProfileForm({ editing, onClose, onSaved }: Props) {
  const [provider, setProvider] = useState<MediaProviderType>(editing?.provider_type ?? 'MINIO');
  const [profileCode, setProfileCode] = useState(editing?.profile_code ?? '');
  const [profileName, setProfileName] = useState(editing?.profile_name ?? '');
  const [isActive, setIsActive] = useState(editing?.is_active ?? false);
  const [endpointUrl, setEndpointUrl] = useState(editing?.endpoint_url ?? '');
  const [region, setRegion] = useState(editing?.region ?? 'us-east-1');
  const [bucketName, setBucketName] = useState(editing?.bucket_name ?? '');
  const [basePrefix, setBasePrefix] = useState(editing?.base_prefix ?? 'syspro');
  const [accessKeyId, setAccessKeyId] = useState(editing?.access_key_id ?? '');
  const [secretAccessKey, setSecretAccessKey] = useState('');
  const [serviceAccountJson, setServiceAccountJson] = useState('');
  const [gdriveFolderId, setGdriveFolderId] = useState(editing?.gdrive_folder_id ?? '');
  const [forcePathStyle, setForcePathStyle] = useState(editing?.force_path_style ?? true);
  const [useSSL, setUseSSL] = useState(editing?.use_ssl ?? false);
  const [skipTlsVerify, setSkipTlsVerify] = useState(editing?.skip_tls_verify ?? false);
  const [accessMode, setAccessMode] = useState<MediaAccessMode>(editing?.access_mode ?? 'PROXY_STREAM');
  const [publicBaseUrl, setPublicBaseUrl] = useState(editing?.public_base_url ?? '');
  const [presignExpirySec, setPresignExpirySec] = useState(editing?.presign_expiry_sec ?? 300);
  const [maxFileSizeMB, setMaxFileSizeMB] = useState(editing?.max_file_size_mb ?? 25);
  const [allowedMimeTypes, setAllowedMimeTypes] = useState(
    editing?.allowed_mime_types ??
      'application/pdf,image/jpeg,image/png,image/webp,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  );
  const [localRootDir, setLocalRootDir] = useState(editing?.local_root_dir ?? '');

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<MediaStorageTestResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const meta = PROVIDER_PRESETS[provider];

  const applyPreset = (next: MediaProviderType) => {
    setProvider(next);
    const p = PROVIDER_PRESETS[next];
    if (!editing) {
      setRegion(p.defaultRegion);
      setForcePathStyle(p.defaultPathStyle);
      setUseSSL(p.defaultUseSSL);
      if (p.endpointHint && !endpointUrl) setEndpointUrl(p.endpointHint);
    }
    setTestResult(null);
  };

  const buildPayload = (): MediaStorageProfileInput => ({
    profile_id: editing?.profile_id,
    profile_code: profileCode.trim().toUpperCase(),
    profile_name: profileName.trim(),
    provider_type: provider,
    is_active: isActive,
    endpoint_url: endpointUrl.trim(),
    region: region.trim(),
    bucket_name: bucketName.trim(),
    base_prefix: basePrefix.trim(),
    access_key_id: accessKeyId.trim(),
    secret_access_key: secretAccessKey.trim() || undefined,
    service_account_json: serviceAccountJson.trim() || undefined,
    gdrive_folder_id: gdriveFolderId.trim(),
    force_path_style: forcePathStyle,
    use_ssl: useSSL,
    skip_tls_verify: skipTlsVerify,
    access_mode: accessMode,
    public_base_url: publicBaseUrl.trim(),
    presign_expiry_sec: Number(presignExpirySec) || 300,
    max_file_size_mb: Number(maxFileSizeMB) || 25,
    allowed_mime_types: allowedMimeTypes.trim(),
    local_root_dir: localRootDir.trim(),
  });

  const handleTest = async () => {
    setTesting(true);
    setErrorMsg(null);
    setTestResult(null);
    try {
      const res = await backofficeApi.testDraftMediaStorageProfile(buildPayload());
      setTestResult(res);
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : 'Gagal menguji koneksi penyimpanan.');
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const saved = await backofficeApi.saveMediaStorageProfile(buildPayload());
      onSaved(saved);
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : 'Gagal menyimpan profil penyimpanan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-indigo-200 dark:border-indigo-800/70 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {editing ? `Edit Profil: ${editing.profile_code}` : 'Tambah Profil Server Penyimpanan'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kredensial sensitif dienkripsi otomatis dengan AES-256-GCM sebelum disimpan ke database.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Preset Provider Selector */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Jenis Provider Server
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {(Object.keys(PROVIDER_PRESETS) as MediaProviderType[]).map((key) => {
            const p = PROVIDER_PRESETS[key];
            const selected = provider === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                  selected
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200 font-bold'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <div className="truncate">{p.label}</div>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">{meta.shortDesc}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <label className="space-y-1">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Kode Profil *</span>
          <input
            required
            value={profileCode}
            onChange={(e) => setProfileCode(e.target.value)}
            placeholder="MINIO-HQ / RUSTFS-PROD"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono uppercase"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Nama Profil *</span>
          <input
            required
            value={profileName}
            onChange={(e) => setProfileName(e.target.value)}
            placeholder="Server MinIO Utama HQ"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Prefix Folder (Namespace)</span>
          <input
            value={basePrefix}
            onChange={(e) => setBasePrefix(e.target.value)}
            placeholder="syspro"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
          />
        </label>
      </div>

      {provider === 'LOCAL' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Root Direktori Lokal (kosong = UPLOAD_DIR / ./uploads)
            </span>
            <input
              value={localRootDir}
              onChange={(e) => setLocalRootDir(e.target.value)}
              placeholder="./uploads"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </label>
        </div>
      )}

      {meta.needsS3 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1 md:col-span-2">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Endpoint URL</span>
            <input
              value={endpointUrl}
              onChange={(e) => setEndpointUrl(e.target.value)}
              placeholder={meta.endpointHint}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Region</span>
            <input
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              placeholder={meta.defaultRegion}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Nama Bucket</span>
            <input
              value={bucketName}
              onChange={(e) => setBucketName(e.target.value)}
              placeholder="syspro-erp-docs"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {provider === 'GCS' ? 'HMAC Access Key (opsional bila pakai JSON)' : 'Access Key ID'}
            </span>
            <input
              value={accessKeyId}
              onChange={(e) => setAccessKeyId(e.target.value)}
              placeholder="AKIA... / minioadmin"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Secret Access Key{' '}
              {editing?.has_secret_access_key && (
                <span className="text-emerald-600">(tersimpan — kosongkan jika tidak diubah)</span>
              )}
            </span>
            <input
              type="password"
              value={secretAccessKey}
              onChange={(e) => setSecretAccessKey(e.target.value)}
              placeholder={editing?.has_secret_access_key ? '••••••••••••' : 'Secret key server'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </label>
        </div>
      )}

      {meta.needsGoogleSA && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {provider === 'GDRIVE' && (
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Google Drive Folder ID *</span>
              <input
                required
                value={gdriveFolderId}
                onChange={(e) => setGdriveFolderId(e.target.value)}
                placeholder="1AbCdEfGhIjKlMnOpQrStUv"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </label>
          )}
          <label className={`space-y-1 ${provider === 'GDRIVE' ? 'md:col-span-2' : 'md:col-span-3'}`}>
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Google Service Account JSON{' '}
              {editing?.has_service_account_json && (
                <span className="text-emerald-600">(tersimpan — kosongkan jika tidak diubah)</span>
              )}
            </span>
            <textarea
              rows={3}
              value={serviceAccountJson}
              onChange={(e) => setServiceAccountJson(e.target.value)}
              placeholder='{"type":"service_account","client_email":"...","private_key":"-----BEGIN PRIVATE KEY-----..."}'
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-[11px]"
            />
          </label>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs border-t border-slate-100 dark:border-slate-800 pt-3">
        <label className="space-y-1">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Mode Akses Dokumen</span>
          <select
            value={accessMode}
            onChange={(e) => setAccessMode(e.target.value as MediaAccessMode)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          >
            <option value="PROXY_STREAM">Proxy Stream (Paling Aman)</option>
            <option value="PRESIGNED_REDIRECT">Presigned URL Redirect (S3/MinIO/RustFS)</option>
            <option value="PUBLIC_URL">Public / CDN Base URL</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Public / CDN URL (opsional)</span>
          <input
            value={publicBaseUrl}
            onChange={(e) => setPublicBaseUrl(e.target.value)}
            placeholder="https://cdn.domain.com"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Batas Ukuran (MB)</span>
          <input
            type="number"
            min={1}
            max={500}
            value={maxFileSizeMB}
            onChange={(e) => setMaxFileSizeMB(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-700 dark:text-slate-300">TTL Presigned (detik)</span>
          <input
            type="number"
            min={30}
            max={86400}
            value={presignExpirySec}
            onChange={(e) => setPresignExpirySec(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          />
        </label>
      </div>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-slate-700 dark:text-slate-300">Allowed MIME Types (dipisah koma)</span>
        <input
          value={allowedMimeTypes}
          onChange={(e) => setAllowedMimeTypes(e.target.value)}
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-[11px]"
        />
      </label>

      <div className="flex flex-wrap items-center gap-4 text-xs">
        {meta.needsS3 && (
          <>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={forcePathStyle}
                onChange={(e) => setForcePathStyle(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Force Path-Style (wajib untuk MinIO / RustFS)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={useSSL}
                onChange={(e) => setUseSSL(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Gunakan HTTPS/SSL</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={skipTlsVerify}
                onChange={(e) => setSkipTlsVerify(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Skip Verifikasi Sertifikat TLS (self-signed)</span>
            </label>
          </>
        )}
        <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-indigo-700 dark:text-indigo-300">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="rounded border-slate-300"
          />
          <span>Jadikan Profil Aktif untuk Upload Baru</span>
        </label>
      </div>

      {testResult && (
        <div
          className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
            testResult.success
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {testResult.success ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" /> : <XCircle className="h-4 w-4 shrink-0 mt-0.5" />}
          <div>
            <div className="font-bold">
              {testResult.success ? 'Koneksi Berhasil' : 'Koneksi Gagal'} ({testResult.latency_ms} ms)
            </div>
            <div>{testResult.message}</div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
        <button
          type="button"
          onClick={handleTest}
          disabled={testing || saving}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
          Tes Koneksi Sebelum Simpan
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300"
        >
          Batal
        </button>
        <button
          type="submit"
          disabled={saving || testing}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Simpan Profil
        </button>
      </div>
    </form>
  );
}
