import { useAuthStore } from '../../store/authStore';
import { boFetch } from './client';

const MEDIA_API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export type MediaProviderType =
  | 'LOCAL'
  | 'MINIO'
  | 'RUSTFS'
  | 'S3'
  | 'R2'
  | 'GCS'
  | 'GDRIVE';

export type MediaAccessMode =
  | 'PROXY_STREAM'
  | 'PRESIGNED_REDIRECT'
  | 'PUBLIC_URL';

export interface MediaStorageProfile {
  profile_id: number;
  tenant_id: number;
  profile_code: string;
  profile_name: string;
  provider_type: MediaProviderType;
  is_active: boolean;
  endpoint_url: string;
  region: string;
  bucket_name: string;
  base_prefix: string;
  access_key_id: string;
  has_secret_access_key: boolean;
  has_service_account_json: boolean;
  gdrive_folder_id: string;
  force_path_style: boolean;
  use_ssl: boolean;
  skip_tls_verify: boolean;
  access_mode: MediaAccessMode;
  public_base_url: string;
  presign_expiry_sec: number;
  max_file_size_mb: number;
  allowed_mime_types: string;
  local_root_dir: string;
  last_test_status: 'UNTESTED' | 'OK' | 'FAILED';
  last_test_message: string;
  last_tested_at?: string;
  attachment_count: number;
  total_bytes: number;
  created_by?: string;
  updated_by?: string;
  created_at: string;
  updated_at: string;
}

export interface MediaStorageProfileInput {
  profile_id?: number;
  profile_code: string;
  profile_name: string;
  provider_type: MediaProviderType;
  is_active: boolean;
  endpoint_url?: string;
  region?: string;
  bucket_name?: string;
  base_prefix?: string;
  access_key_id?: string;
  secret_access_key?: string;
  clear_secret_access_key?: boolean;
  service_account_json?: string;
  clear_service_account_json?: boolean;
  gdrive_folder_id?: string;
  force_path_style?: boolean;
  use_ssl?: boolean;
  skip_tls_verify?: boolean;
  access_mode?: MediaAccessMode;
  public_base_url?: string;
  presign_expiry_sec?: number;
  max_file_size_mb?: number;
  allowed_mime_types?: string;
  local_root_dir?: string;
}

export interface MediaStorageTestResult {
  success: boolean;
  provider_type: string;
  latency_ms: number;
  message: string;
  checked_at: string;
}

export interface MediaMigrationInput {
  source_profile_id: number;
  target_profile_id: number;
  module_code?: string;
  limit?: number;
  dry_run?: boolean;
  delete_source?: boolean;
}

export interface MediaMigrationResult {
  dry_run: boolean;
  total_candidates: number;
  migrated_count: number;
  skipped_count: number;
  failed_count: number;
  total_bytes: number;
  errors?: string[];
}

export interface ERPDocumentAttachment {
  attachment_id: number;
  attachment_uuid: string;
  tenant_id: number;
  entity_id?: number;
  branch_id?: number;
  outlet_id?: number;
  module_code: string;
  source_doc_id: string;
  source_doc_no: string;
  doc_category: string;
  storage_profile_id: number;
  profile_code?: string;
  profile_name?: string;
  provider_type: MediaProviderType;
  bucket_name?: string;
  object_key: string;
  external_file_id?: string;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  sha256_checksum?: string;
  visibility: 'PRIVATE' | 'PUBLIC';
  notes?: string;
  access_url: string;
  uploaded_by?: string;
  created_at: string;
  updated_at: string;
}

export function getMediaPreviewUrl(uuid: string, download = false): string {
  const token = useAuthStore.getState().accessToken ?? '';
  const qs = new URLSearchParams();
  if (token) qs.set('token', token);
  if (download) qs.set('download', '1');
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return `${MEDIA_API_BASE}/api/v1/media/${encodeURIComponent(uuid)}${suffix}`;
}

export const mediaStorageApi = {
  listMediaStorageProfiles: async (): Promise<MediaStorageProfile[]> => {
    const res = await boFetch<{ items: MediaStorageProfile[] }>(
      '/api/v1/backoffice/media-storage/profiles',
    );
    return res.items ?? [];
  },

  saveMediaStorageProfile: (
    payload: MediaStorageProfileInput,
  ): Promise<MediaStorageProfile> =>
    boFetch<MediaStorageProfile>('/api/v1/backoffice/media-storage/profiles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  activateMediaStorageProfile: (profileId: number): Promise<MediaStorageProfile> =>
    boFetch<MediaStorageProfile>(
      `/api/v1/backoffice/media-storage/profiles/${profileId}/activate`,
      { method: 'POST' },
    ),

  deleteMediaStorageProfile: (profileId: number): Promise<{ deleted: boolean }> =>
    boFetch<{ deleted: boolean }>(
      `/api/v1/backoffice/media-storage/profiles/${profileId}`,
      { method: 'DELETE' },
    ),

  testMediaStorageProfile: (profileId: number): Promise<MediaStorageTestResult> =>
    boFetch<MediaStorageTestResult>(
      `/api/v1/backoffice/media-storage/profiles/${profileId}/test`,
      { method: 'POST' },
    ),

  testDraftMediaStorageProfile: (
    payload: MediaStorageProfileInput,
  ): Promise<MediaStorageTestResult> =>
    boFetch<MediaStorageTestResult>('/api/v1/backoffice/media-storage/test-draft', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  migrateMediaStorage: (
    payload: MediaMigrationInput,
  ): Promise<MediaMigrationResult> =>
    boFetch<MediaMigrationResult>('/api/v1/backoffice/media-storage/migrate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listERPAttachments: async (params?: {
    module_code?: string;
    source_doc_id?: string;
    source_doc_no?: string;
    profile_id?: number;
    q?: string;
    limit?: number;
  }): Promise<ERPDocumentAttachment[]> => {
    const qs = new URLSearchParams();
    if (params?.module_code) qs.set('module_code', params.module_code);
    if (params?.source_doc_id) qs.set('source_doc_id', params.source_doc_id);
    if (params?.source_doc_no) qs.set('source_doc_no', params.source_doc_no);
    if (params?.profile_id) qs.set('profile_id', String(params.profile_id));
    if (params?.q) qs.set('q', params.q);
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await boFetch<{ items: ERPDocumentAttachment[] }>(
      `/api/v1/erp/attachments${suffix}`,
    );
    return res.items ?? [];
  },

  uploadERPAttachment: async (params: {
    file: File;
    module_code: string;
    source_doc_id?: string;
    source_doc_no?: string;
    doc_category?: string;
    visibility?: 'PRIVATE' | 'PUBLIC';
    notes?: string;
  }): Promise<ERPDocumentAttachment> => {
    const fd = new FormData();
    fd.append('file', params.file);
    fd.append('module_code', params.module_code);
    if (params.source_doc_id) fd.append('source_doc_id', params.source_doc_id);
    if (params.source_doc_no) fd.append('source_doc_no', params.source_doc_no);
    if (params.doc_category) fd.append('doc_category', params.doc_category);
    if (params.visibility) fd.append('visibility', params.visibility);
    if (params.notes) fd.append('notes', params.notes);

    return boFetch<ERPDocumentAttachment>('/api/v1/erp/attachments', {
      method: 'POST',
      body: fd,
    });
  },

  deleteERPAttachment: (
    uuid: string,
    deleteObject = false,
  ): Promise<{ deleted: boolean }> =>
    boFetch<{ deleted: boolean }>(
      `/api/v1/erp/attachments/${encodeURIComponent(uuid)}${deleteObject ? '?delete_object=true' : ''}`,
      { method: 'DELETE' },
    ),
};
