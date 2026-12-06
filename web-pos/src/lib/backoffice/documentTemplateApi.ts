import { boFetch } from './client';
import type { DocumentTemplateConfig } from '../documentTemplateEngine';

export interface SavedDocumentTemplate {
  template_id: number;
  tenant_id: number;
  doc_type: string;
  template_name: string;
  config_json: DocumentTemplateConfig;
  is_active: boolean;
  updated_by?: string;
  updated_at: string;
}

export const documentTemplateApi = {
  listDocumentTemplates: async (): Promise<SavedDocumentTemplate[]> => {
    const res = await boFetch<{ items: SavedDocumentTemplate[] }>('/api/v1/backoffice/document-templates');
    return res.items ?? [];
  },

  saveDocumentTemplate: (
    docType: string,
    payload: { template_name: string; config_json: DocumentTemplateConfig },
  ): Promise<SavedDocumentTemplate> =>
    boFetch<SavedDocumentTemplate>(
      `/api/v1/backoffice/document-templates/${encodeURIComponent(docType)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ doc_type: docType, ...payload }),
      },
    ),

  resetDocumentTemplate: (docType: string): Promise<{ reverted: boolean; doc_type: string }> =>
    boFetch<{ reverted: boolean; doc_type: string }>(
      `/api/v1/backoffice/document-templates/${encodeURIComponent(docType)}`,
      { method: 'DELETE' },
    ),
};
