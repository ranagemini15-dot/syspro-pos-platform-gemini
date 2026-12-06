import type {
  DocumentCalloutBlock,
  DocumentLetterhead,
  DocumentSignatureBlock,
  PaperFormat,
  PrintableDocument,
  PrintDensity,
} from './documentPrintStandard';

export interface LetterheadDesignConfig {
  showLetterhead: boolean;
  showLogo: boolean;
  showScopeBadge: boolean;
  showTenantName: boolean;
  showBranchName: boolean;
  branchPrefix: string;
  showOutletInLineage: boolean;
  showWarehouseInLineage: boolean;
  showAddress: boolean;
  showPhone: boolean;
  showEmail: boolean;
  showWebsite: boolean;
  showNpwp: boolean;
  customTitleOverride: string;
  customLineageOverride: string;
  docControlBadgeText: string;
}

export interface DocumentSignatureTemplate {
  role: string;
  subtitle?: string;
  defaultName?: string;
}

export interface DocumentTemplateConfig {
  preferredPaper?: PaperFormat;
  density?: PrintDensity;
  letterhead?: Partial<LetterheadDesignConfig>;
  title?: string;
  subtitle?: string;
  recipientLabel?: string;
  recipientValue?: string;
  showCallout?: boolean;
  calloutTone?: DocumentCalloutBlock['tone'];
  calloutTitle?: string;
  calloutMessage?: string;
  showQrCode?: boolean;
  showSignatures?: boolean;
  signatures?: DocumentSignatureTemplate[];
  footerNote?: string;
  auditFooterLabel?: string;
}

export type DocumentTemplateCategory =
  | 'Kop Surat Global'
  | 'Acara & Wisata Quran'
  | 'Supply Chain & Gudang'
  | 'Penjualan & Kasir';

export interface DocumentTemplateDefinition {
  docType: string;
  name: string;
  category: DocumentTemplateCategory;
  description: string;
  isGlobalLetterhead?: boolean;
  availableVariables: { key: string; desc: string }[];
  defaultConfig: DocumentTemplateConfig;
  buildSampleDoc: () => PrintableDocument;
}

/**
 * Clean enterprise Kop Surat defaults:
 * - No dark scope badge ("UNIT TOKO / OUTLET" hidden by default)
 * - No outlet suffix in lineage ("SYAAMIL STORE PUSAT (PMR-007)" hidden by default)
 * - No "Cabang " prefix ("SYAAMIL GROUP · SEA SALES PUSAT")
 * All toggles remain customizable per tenant or per document inside Document Designer.
 */
export const DEFAULT_LETTERHEAD_DESIGN: LetterheadDesignConfig = {
  showLetterhead: true,
  showLogo: true,
  showScopeBadge: false,
  showTenantName: true,
  showBranchName: true,
  branchPrefix: '',
  showOutletInLineage: false,
  showWarehouseInLineage: false,
  showAddress: true,
  showPhone: true,
  showEmail: true,
  showWebsite: true,
  showNpwp: true,
  customTitleOverride: '',
  customLineageOverride: '',
  docControlBadgeText: 'Dokumen Resmi Sistem',
};

export function interpolateTemplateVars(
  template: string | undefined,
  vars?: Record<string, string>,
): string | undefined {
  if (template === undefined) return undefined;
  if (!vars || !template.includes('{{')) return template;
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    const val = vars[key];
    return val !== undefined ? val : '';
  });
}

export function resolveEffectiveLetterheadDesign(
  globalCfg?: DocumentTemplateConfig | null,
  docCfg?: DocumentTemplateConfig | null,
): LetterheadDesignConfig {
  return {
    ...DEFAULT_LETTERHEAD_DESIGN,
    ...(globalCfg?.letterhead ?? {}),
    ...(docCfg?.letterhead ?? {}),
  };
}

export function formatOrgLineageWithDesign(
  lh: DocumentLetterhead,
  primaryOrgTitle: string,
  design: LetterheadDesignConfig,
): string {
  if (design.customLineageOverride.trim()) {
    return design.customLineageOverride.trim();
  }
  const branchText = lh.branchName
    ? `${design.branchPrefix ? `${design.branchPrefix.trim()} ` : ''}${lh.branchName}`
    : null;
  return [
    design.showTenantName && lh.tenantName && lh.tenantName !== primaryOrgTitle ? lh.tenantName : null,
    design.showBranchName ? branchText : null,
    design.showOutletInLineage && lh.outletName
      ? `${lh.outletName}${lh.outletCode ? ` (${lh.outletCode})` : ''}`
      : null,
    design.showWarehouseInLineage && lh.warehouseName ? `Gudang: ${lh.warehouseName}` : null,
  ]
    .filter(Boolean)
    .join('  ·  ');
}

/**
 * Applies tenant-customized template settings (global letterhead + doc-specific template)
 * onto a PrintableDocument without losing runtime dynamic data (rows, docNumber, dynamic PIC names).
 */
export function applyTemplateConfigToDocument(
  doc: PrintableDocument,
  docCfg?: DocumentTemplateConfig | null,
  globalCfg?: DocumentTemplateConfig | null,
): {
  doc: PrintableDocument;
  letterheadDesign: LetterheadDesignConfig;
  auditFooterLabel: string;
} {
  const letterheadDesign = resolveEffectiveLetterheadDesign(globalCfg, docCfg);
  const auditFooterLabel =
    docCfg?.auditFooterLabel?.trim() ||
    globalCfg?.auditFooterLabel?.trim() ||
    'SYSPro POS Platform';

  if (!docCfg) {
    return { doc, letterheadDesign, auditFooterLabel };
  }

  const vars = doc.templateVars;
  const nextTitle =
    docCfg.title !== undefined && docCfg.title.trim() !== ''
      ? interpolateTemplateVars(docCfg.title, vars) || doc.title
      : doc.title;
  const nextSubtitle =
    docCfg.subtitle !== undefined
      ? interpolateTemplateVars(docCfg.subtitle, vars)
      : doc.subtitle;

  let nextMeta = doc.meta ? doc.meta.map((m) => ({ ...m })) : undefined;
  if (nextMeta && (docCfg.recipientLabel !== undefined || docCfg.recipientValue !== undefined)) {
    const idx = nextMeta.findIndex((m) => m.label.toLowerCase().includes('kepada'));
    const nextLbl = (docCfg.recipientLabel || 'Kepada Yth.').trim();
    const nextVal = interpolateTemplateVars(docCfg.recipientValue, vars)?.trim();
    if (idx >= 0) {
      nextMeta[idx] = {
        label: nextLbl || nextMeta[idx].label,
        value: nextVal !== undefined && nextVal !== '' ? nextVal : nextMeta[idx].value,
      };
    } else if (nextVal) {
      nextMeta = [{ label: nextLbl, value: nextVal }, ...nextMeta];
    }
  }

  let nextCallout = doc.callout;
  if (docCfg.showCallout === false) {
    nextCallout = undefined;
  } else if (docCfg.calloutTitle !== undefined || docCfg.calloutMessage !== undefined || docCfg.calloutTone) {
    const cTitle = interpolateTemplateVars(docCfg.calloutTitle, vars);
    const cMsg = interpolateTemplateVars(docCfg.calloutMessage, vars);
    if (nextCallout || (cTitle && cTitle.trim()) || (cMsg && cMsg.trim())) {
      nextCallout = {
        tone: docCfg.calloutTone ?? nextCallout?.tone ?? 'info',
        title: cTitle !== undefined && cTitle.trim() !== '' ? cTitle : nextCallout?.title ?? '',
        message: cMsg !== undefined && cMsg.trim() !== '' ? cMsg : nextCallout?.message ?? '',
      };
    }
  }

  const nextQrCode = docCfg.showQrCode === false ? undefined : doc.qrCode;

  let nextSignatures: DocumentSignatureBlock[] | undefined = doc.signatures;
  if (docCfg.showSignatures === false) {
    nextSignatures = [];
  } else if (docCfg.signatures && docCfg.signatures.length > 0) {
    nextSignatures = docCfg.signatures.map((tplSig, idx) => {
      const runtimeSig = doc.signatures?.[idx];
      const interpolatedDefault = interpolateTemplateVars(tplSig.defaultName, vars)?.trim();
      return {
        role: interpolateTemplateVars(tplSig.role, vars) || tplSig.role,
        subtitle: tplSig.subtitle ? interpolateTemplateVars(tplSig.subtitle, vars) : undefined,
        name: interpolatedDefault || runtimeSig?.name || '',
      };
    });
  }

  const nextFooterNote =
    docCfg.footerNote !== undefined
      ? interpolateTemplateVars(docCfg.footerNote, vars)
      : doc.footerNote;

  return {
    doc: {
      ...doc,
      title: nextTitle,
      subtitle: nextSubtitle,
      preferredPaper: docCfg.preferredPaper ?? doc.preferredPaper,
      meta: nextMeta,
      callout: nextCallout,
      qrCode: nextQrCode,
      signatures: nextSignatures,
      footerNote: nextFooterNote,
    },
    letterheadDesign,
    auditFooterLabel,
  };
}

export const DOCUMENT_TEMPLATE_CATALOG: DocumentTemplateDefinition[] = [
  {
    docType: 'GLOBAL_LETTERHEAD',
    name: 'Kop Surat Global (Standar Semua Dokumen)',
    category: 'Kop Surat Global',
    description:
      'Mengatur tampilan standar Kop Surat (logo, badge unit, subjudul organisasi, alamat, kontak, NPWP, & audit footer) untuk seluruh dokumen cetak di sistem.',
    isGlobalLetterhead: true,
    availableVariables: [],
    defaultConfig: {
      preferredPaper: 'A4_PORTRAIT',
      density: 'normal',
      letterhead: { ...DEFAULT_LETTERHEAD_DESIGN },
      auditFooterLabel: 'SYSPro POS Platform',
    },
    buildSampleDoc: () => ({
      id: 'sample-global-lh',
      templateKey: 'GLOBAL_LETTERHEAD',
      title: 'CONTOH DOKUMEN RESMI PERUSAHAAN',
      subtitle: 'Pratinjau Standar Kop Surat Global',
      docNumber: 'DOC/2026/12/0001',
      docDate: '2026-12-07',
      statusBadge: 'AKTIF',
      meta: [
        { label: 'Kepada Yth.', value: 'Kepala Operasional' },
        { label: 'Unit Penerbit', value: 'Backoffice SYSPro POS' },
        { label: 'Referensi', value: 'Contoh Tata Letak Global' },
      ],
      columns: [
        { key: 'no', label: 'No', align: 'center', width: '40px' },
        { key: 'uraian', label: 'Uraian Dokumen' },
        { key: 'ket', label: 'Keterangan' },
      ],
      rows: [
        { no: 1, uraian: 'Pengaturan Kop Surat Global', ket: 'Berlaku otomatis di seluruh dokumen cetak' },
        { no: 2, uraian: 'Prioritas Alamat Kop Surat', ket: 'Branch → Entitas (PT) → Tenant (Holding)' },
      ],
      signatures: [
        { role: 'Disiapkan Oleh', name: 'Staff Administrasi' },
        { role: 'Mengetahui', name: 'Kepala Operasional' },
      ],
      footerNote: 'Tampilan Kop Surat dapat dikustomisasi kapan saja melalui menu Desainer Dokumen.',
    }),
  },
  {
    docType: 'EVENT_MANAGEMENT_BRIEF',
    name: 'Laporan & Pemberitahuan Acara (Atasan)',
    category: 'Acara & Wisata Quran',
    description:
      'Dokumen pemberitahuan resmi pelaksanaan Wisata Quran, Kunjungan, Pameran, atau Bazaar yang diajukan kepada Kepala Operasional / Pimpinan.',
    availableVariables: [
      { key: 'event_category', desc: 'Kategori acara (mis. Wisata Quran, Pameran)' },
      { key: 'event_name', desc: 'Nama acara / rombongan' },
      { key: 'date_range', desc: 'Tanggal pelaksanaan' },
      { key: 'time_range', desc: 'Jam / sesi pelaksanaan' },
      { key: 'location', desc: 'Lokasi / venue acara' },
      { key: 'pic_name', desc: 'Nama PIC pelaksana' },
      { key: 'actor_name', desc: 'Nama SPV pembuat dokumen' },
    ],
    defaultConfig: {
      preferredPaper: 'A4_PORTRAIT',
      density: 'normal',
      title: 'DOKUMEN RENCANA & PEMBERITAHUAN ACARA',
      subtitle: 'Laporan Pelaksanaan {{event_category}}',
      recipientLabel: 'Kepada Yth.',
      recipientValue: 'Kepala Operasional',
      showCallout: true,
      calloutTone: 'info',
      calloutTitle: 'PERIHAL: PEMBERITAHUAN & PERSETUJUAN PELAKSANAAN {{event_category_upper}}',
      calloutMessage:
        'Dengan hormat, bersama ini kami sampaikan rencana pelaksanaan "{{event_name}}" pada {{date_range}} ({{time_range}}) bertempat di {{location}} untuk diketahui dan disetujui.',
      showQrCode: true,
      showSignatures: true,
      signatures: [
        { role: 'Diajukan Oleh (SPV Acara)', defaultName: '{{actor_name}}' },
        { role: 'PIC Pelaksana', defaultName: '{{pic_name}}' },
        { role: 'Mengetahui / Menyetujui (Kepala Operasional)', defaultName: '' },
      ],
      footerNote:
        'Dokumen pemberitahuan resmi pelaksanaan acara. Salinan dukungan fasilitas & parkir diterbitkan terpisah kepada General Affairs (GA) & Security.',
    },
    buildSampleDoc: () => ({
      id: 'sample-event-brief',
      templateKey: 'EVENT_MANAGEMENT_BRIEF',
      templateVars: {
        event_category: 'Wisata Quran',
        event_category_upper: 'WISATA QURAN',
        event_name: 'Wisata Quran — Komunitas Majelis Taklim Al-Hidayah',
        date_range: '2026-12-09',
        time_range: 'SESI_1 • 09:00–11:30 WIB',
        location: 'Galeri & Percetakan Syaamil Quran',
        pic_name: 'Muhammad Dzikri',
        actor_name: 'SPV Event',
      },
      title: 'DOKUMEN RENCANA & PEMBERITAHUAN ACARA',
      subtitle: 'Laporan Pelaksanaan Wisata Quran',
      docNumber: 'EVT-RPT/WQ-20261209-3RR62V',
      docDate: '2026-12-07',
      statusBadge: 'DISETUJUI / TERKUNCI',
      callout: {
        tone: 'info',
        title: 'PERIHAL: PEMBERITAHUAN & PERSETUJUAN PELAKSANAAN WISATA QURAN',
        message:
          'Dengan hormat, bersama ini kami sampaikan rencana pelaksanaan "Wisata Quran — Komunitas Majelis Taklim Al-Hidayah" pada 2026-12-09 (SESI_1 • 09:00–11:30 WIB) bertempat di Galeri & Percetakan Syaamil Quran untuk diketahui dan disetujui.',
      },
      meta: [
        { label: 'Kepada Yth.', value: 'Kepala Operasional' },
        { label: 'Dari', value: 'SPV Acara / Event (SPV Event)' },
        { label: 'Kode Acara', value: 'WQ-20261209-3RR62V' },
        { label: 'Tanggal Pelaksanaan', value: '2026-12-09 • SESI_1 • 09:00–11:30 WIB' },
        { label: 'Lokasi / Venue', value: 'Galeri & Percetakan Syaamil Quran' },
        { label: 'PIC Pelaksana', value: 'Muhammad Dzikri' },
      ],
      columns: [
        { key: 'param', label: 'Aspek Acara', width: '32%' },
        { key: 'detail', label: 'Keterangan / Rincian' },
      ],
      rows: [
        { param: 'Jenis & Sumber Acara', detail: 'Wisata Quran — Reservasi Kalender Publik (LP)' },
        { param: 'Lembaga / Instansi Tamu', detail: 'Majelis Taklim Al-Hidayah (Bandung)' },
        { param: 'Estimasi Peserta & Armada', detail: '45 orang • 1 unit Bus Besar' },
        { param: 'PIC Pelaksana Internal', detail: 'Muhammad Dzikri' },
      ],
      qrCode: { value: 'https://syspropos.sygmacorp.com/wisata-quran/reserv-WQ-20261209-3RR62V', label: 'QR Status Live', caption: 'WQ-20261209-3RR62V' },
      signatures: [
        { role: 'Diajukan Oleh (SPV Acara)', name: 'SPV Event' },
        { role: 'PIC Pelaksana', name: 'Muhammad Dzikri' },
        { role: 'Mengetahui / Menyetujui (Kepala Operasional)', name: '' },
      ],
      footerNote:
        'Dokumen pemberitahuan resmi pelaksanaan acara. Salinan dukungan fasilitas & parkir diterbitkan terpisah kepada General Affairs (GA) & Security.',
    }),
  },
  {
    docType: 'EVENT_GA_SECURITY_MEMO',
    name: 'Surat Permohonan Dukungan GA & Security',
    category: 'Acara & Wisata Quran',
    description:
      'Surat permohonan resmi kepada General Affairs (GA) & Security untuk penyiapan lokasi acara, area parkir bus/kendaraan, dan pengamanan.',
    availableVariables: [
      { key: 'event_name', desc: 'Nama acara / rombongan' },
      { key: 'vehicle_summary', desc: 'Ringkasan armada parkir (mis. 1 unit Bus Besar)' },
      { key: 'visitor_count', desc: 'Jumlah peserta' },
      { key: 'location', desc: 'Lokasi / titik drop-off' },
      { key: 'arrival_prep', desc: 'Pesan persiapan 30 menit sebelum acara' },
      { key: 'actor_name', desc: 'Nama pemohon (SPV Acara)' },
    ],
    defaultConfig: {
      preferredPaper: 'A4_PORTRAIT',
      density: 'normal',
      title: 'SURAT PERMOHONAN DUKUNGAN ACARA — GA & SECURITY',
      subtitle: 'Permohonan Penyiapan Lokasi Acara, Area Parkir & Keamanan (Security)',
      recipientLabel: 'Kepada Yth.',
      recipientValue: 'Kepala Bagian General Affairs (GA) & Koordinator Security',
      showCallout: true,
      calloutTone: 'warning',
      calloutTitle: 'PERMOHONAN PARKIR & KEAMANAN: {{vehicle_summary_upper}}{{visitor_badge}}',
      calloutMessage: '{{arrival_prep}} Lokasi acara: {{location}}.',
      showQrCode: true,
      showSignatures: true,
      signatures: [
        { role: 'Pemohon (SPV Acara)', defaultName: '{{actor_name}}' },
        { role: 'Mengetahui (Kepala Operasional)', defaultName: '' },
        { role: 'General Affairs (GA)', defaultName: '' },
        { role: 'Koordinator Security / Parkir', defaultName: '' },
      ],
      footerNote:
        'Surat permohonan dukungan internal kepada General Affairs (GA) & Security. Harap ditempel di Pos Security / papan jadwal parkir pada hari pelaksanaan.',
    },
    buildSampleDoc: () => ({
      id: 'sample-ga-memo',
      templateKey: 'EVENT_GA_SECURITY_MEMO',
      templateVars: {
        event_name: 'Wisata Quran — Majelis Taklim Al-Hidayah',
        vehicle_summary: '1 unit Bus Besar',
        vehicle_summary_upper: '1 UNIT BUS BESAR',
        visitor_count: '45',
        visitor_badge: ' • 45 PESERTA',
        location: 'Galeri & Percetakan Syaamil Quran',
        arrival_prep: 'Mohon bantuan penyiapan lokasi, area parkir & pengamanan gerbang minimal 30 menit sebelum pukul 09:00 WIB.',
        actor_name: 'SPV Event',
      },
      title: 'SURAT PERMOHONAN DUKUNGAN ACARA — GA & SECURITY',
      subtitle: 'Permohonan Penyiapan Lokasi Acara, Area Parkir & Keamanan (Security)',
      docNumber: 'REQ-GA/WQ-20261209-3RR62V',
      docDate: '2026-12-07',
      statusBadge: 'DISETUJUI / TERKUNCI',
      callout: {
        tone: 'warning',
        title: 'PERMOHONAN PARKIR & KEAMANAN: 1 UNIT BUS BESAR • 45 PESERTA',
        message: 'Mohon bantuan penyiapan lokasi, area parkir & pengamanan gerbang minimal 30 menit sebelum pukul 09:00 WIB. Lokasi acara: Galeri & Percetakan Syaamil Quran.',
      },
      meta: [
        { label: 'Kepada Yth.', value: 'Kepala Bagian General Affairs (GA) & Koordinator Security' },
        { label: 'Dari (Pemohon)', value: 'SPV Acara / Event (SPV Event)' },
        { label: 'Tanggal & Jam', value: '2026-12-09 • SESI_1 • 09:00–11:30 WIB' },
        { label: 'Armada & Parkir', value: '1 unit Bus Besar' },
      ],
      columns: [
        { key: 'no', label: 'No', align: 'center', width: '6%' },
        { key: 'item', label: 'Permohonan Dukungan GA & Security', width: '30%' },
        { key: 'kebutuhan', label: 'Rincian Kebutuhan' },
        { key: 'cek', label: 'Status', align: 'center', width: '14%' },
      ],
      rows: [
        { no: 1, item: 'Alokasi Area Parkir Bus / Kendaraan', kebutuhan: '1 unit Bus Besar — sterilisasi & jalur keluar-masuk', cek: '[   ] Siap' },
        { no: 2, item: 'Pengamanan Gerbang & Drop-Off Tamu', kebutuhan: 'Estimasi 45 peserta di Galeri & Percetakan', cek: '[   ] Siap' },
        { no: 3, item: 'Penyiapan Lokasi, Toilet & Mushola', kebutuhan: 'Area Galeri & Percetakan Syaamil Quran', cek: '[   ] Siap' },
      ],
      signatures: [
        { role: 'Pemohon (SPV Acara)', name: 'SPV Event' },
        { role: 'Mengetahui (Kepala Operasional)', name: '' },
        { role: 'General Affairs (GA)', name: '' },
        { role: 'Koordinator Security / Parkir', name: '' },
      ],
      footerNote:
        'Surat permohonan dukungan internal kepada General Affairs (GA) & Security. Harap ditempel di Pos Security / papan jadwal parkir pada hari pelaksanaan.',
    }),
  },
  {
    docType: 'EVENT_GA_PARKING_SCHEDULE',
    name: 'Rekap Jadwal Acara & Parkir Bulanan (GA / Security)',
    category: 'Acara & Wisata Quran',
    description: 'Tabel rekap bulanan A4 Landscape khusus jadwal kendaraan, beban parkir, dan peserta untuk pos Security & GA.',
    availableVariables: [
      { key: 'period_label', desc: 'Label bulan/periode (mis. Desember 2026)' },
      { key: 'period_label_upper', desc: 'Label periode huruf kapital' },
    ],
    defaultConfig: {
      preferredPaper: 'A4_LANDSCAPE',
      density: 'normal',
      title: 'JADWAL EVENT & PERMOHONAN AREA PARKIR (GA / SECURITY) — {{period_label_upper}}',
      subtitle: 'Rekap Permohonan Penyiapan Lokasi, Alokasi Parkir Bus/Kendaraan & Keamanan',
      recipientLabel: 'Kepada Yth.',
      recipientValue: 'Kepala Bagian General Affairs (GA) & Koordinator Security',
      showCallout: true,
      showSignatures: true,
      signatures: [
        { role: 'Pemohon (SPV Acara)' },
        { role: 'Mengetahui (Kepala Operasional)' },
        { role: 'General Affairs (GA)' },
        { role: 'Koordinator Security / Parkir' },
      ],
      footerNote: 'Jadwal khusus permohonan dukungan GA & Security (jadwal ditolak/batal otomatis disembunyikan).',
    },
    buildSampleDoc: () => ({
      id: 'sample-ga-sched',
      templateKey: 'EVENT_GA_PARKING_SCHEDULE',
      templateVars: { period_label: 'Desember 2026', period_label_upper: 'DESEMBER 2026' },
      title: 'JADWAL EVENT & PERMOHONAN AREA PARKIR (GA / SECURITY) — DESEMBER 2026',
      subtitle: 'Rekap Permohonan Penyiapan Lokasi, Alokasi Parkir Bus/Kendaraan & Keamanan',
      docNumber: 'GA-PARK/2026-12',
      docDate: '2026-12-07',
      statusBadge: '2 JADWAL',
      preferredPaper: 'A4_LANDSCAPE',
      meta: [
        { label: 'Kepada Yth.', value: 'Kepala Bagian General Affairs (GA) & Koordinator Security' },
        { label: 'Periode', value: 'Desember 2026' },
      ],
      columns: [
        { key: 'tanggal', label: 'Tanggal & Jam', width: '20%' },
        { key: 'nama', label: 'Event / Rombongan & Lokasi', width: '34%' },
        { key: 'parkir', label: 'Kendaraan / Parkir', width: '20%' },
        { key: 'peserta', label: 'Peserta', align: 'right', width: '10%' },
        { key: 'pic', label: 'PIC', width: '16%' },
      ],
      rows: [
        { tanggal: '2026-12-09 • 09:00–11:30', nama: 'Majelis Taklim Al-Hidayah — Galeri Pusat', parkir: '1 unit Bus Besar', peserta: 45, pic: 'M. Dzikri' },
        { tanggal: '2026-12-12 • 13:00–15:30', nama: 'SDIT Insan Kamil — Percetakan', parkir: '2 unit Hiace', peserta: 30, pic: 'M. Dzikri' },
      ],
      signatures: [
        { role: 'Pemohon (SPV Acara)' },
        { role: 'Mengetahui (Kepala Operasional)' },
        { role: 'General Affairs (GA)' },
        { role: 'Koordinator Security / Parkir' },
      ],
    }),
  },
  {
    docType: 'EVENT_CALENDAR_SCHEDULE',
    name: 'Rekap Kalender Acara & Wisata Quran (Pimpinan)',
    category: 'Acara & Wisata Quran',
    description: 'Rekapitulasi kalender event bulanan (A4 Landscape) untuk Kepala Operasional / Pimpinan.',
    availableVariables: [
      { key: 'period_label', desc: 'Label periode' },
      { key: 'period_label_upper', desc: 'Label periode kapital' },
    ],
    defaultConfig: {
      preferredPaper: 'A4_LANDSCAPE',
      density: 'normal',
      title: 'JADWAL KALENDER EVENT & WISATA QURAN — {{period_label_upper}}',
      subtitle: 'Rekapitulasi Jadwal Wisata Quran, Kunjungan, Pameran & Bazaar',
      recipientLabel: 'Kepada Yth.',
      recipientValue: 'Kepala Operasional',
      showSignatures: true,
      signatures: [
        { role: 'Diajukan Oleh (SPV Acara)' },
        { role: 'Koordinator PIC' },
        { role: 'Mengetahui (Kepala Operasional)' },
      ],
      footerNote: 'Dokumen resmi jadwal event terpadu SYSPro POS.',
    },
    buildSampleDoc: () => ({
      id: 'sample-cal-sched',
      templateKey: 'EVENT_CALENDAR_SCHEDULE',
      templateVars: { period_label: 'Desember 2026', period_label_upper: 'DESEMBER 2026' },
      title: 'JADWAL KALENDER EVENT & WISATA QURAN — DESEMBER 2026',
      subtitle: 'Rekapitulasi Jadwal Wisata Quran, Kunjungan, Pameran & Bazaar',
      docNumber: 'EVT-CAL/2026-12',
      docDate: '2026-12-07',
      preferredPaper: 'A4_LANDSCAPE',
      meta: [
        { label: 'Kepada Yth.', value: 'Kepala Operasional' },
        { label: 'Periode', value: 'Desember 2026' },
      ],
      columns: [
        { key: 'tanggal', label: 'Tanggal & Jam' },
        { key: 'kategori', label: 'Tipe' },
        { key: 'nama', label: 'Acara / Rombongan' },
        { key: 'peserta', label: 'Peserta', align: 'right' },
      ],
      rows: [
        { tanggal: '2026-12-09 • 09:00–11:30', kategori: 'Wisata Quran', nama: 'Majelis Taklim Al-Hidayah', peserta: 45 },
      ],
      signatures: [
        { role: 'Diajukan Oleh (SPV Acara)' },
        { role: 'Koordinator PIC' },
        { role: 'Mengetahui (Kepala Operasional)' },
      ],
    }),
  },
  {
    docType: 'SCM_PURCHASE_ORDER',
    name: 'Purchase Order (Surat Pesanan Pembelian)',
    category: 'Supply Chain & Gudang',
    description: 'Dokumen PO resmi yang diterbitkan kepada mitra supplier.',
    availableVariables: [{ key: 'supplier_name', desc: 'Nama supplier tujuan' }],
    defaultConfig: {
      preferredPaper: 'A4_PORTRAIT',
      title: 'PURCHASE ORDER (SURAT PESANAN PEMBELIAN)',
      subtitle: 'Kepada Supplier: {{supplier_name}}',
      showQrCode: true,
      showSignatures: true,
      signatures: [
        { role: 'Dibuat Oleh', subtitle: 'Purchasing / Procurement' },
        { role: 'Disetujui Oleh', subtitle: 'Kepala Operasional / Finance' },
        { role: 'Konfirmasi Supplier', subtitle: 'Stempel & Tanda Tangan' },
      ],
    },
    buildSampleDoc: () => ({
      id: 'sample-po',
      templateKey: 'SCM_PURCHASE_ORDER',
      templateVars: { supplier_name: 'PT Mitra Penerbit Nusantara' },
      title: 'PURCHASE ORDER (SURAT PESANAN PEMBELIAN)',
      subtitle: 'Kepada Supplier: PT Mitra Penerbit Nusantara',
      docNumber: 'PO-2612-00012',
      docDate: '2026-12-07',
      statusBadge: 'ISSUED',
      columns: [
        { key: 'no', label: 'No', align: 'center', width: '36px' },
        { key: 'nama', label: 'Nama Barang' },
        { key: 'qty', label: 'Qty', align: 'right', width: '70px' },
        { key: 'total', label: 'Subtotal', align: 'right', width: '110px' },
      ],
      rows: [{ no: 1, nama: 'Al-Quran Hafalan Tikrar A5', qty: 100, total: 'Rp 7.500.000' }],
      signatures: [
        { role: 'Dibuat Oleh', subtitle: 'Purchasing / Procurement' },
        { role: 'Disetujui Oleh', subtitle: 'Kepala Operasional / Finance' },
        { role: 'Konfirmasi Supplier', subtitle: 'Stempel & Tanda Tangan' },
      ],
    }),
  },
  {
    docType: 'SCM_GOODS_RECEIPT',
    name: 'Bukti Penerimaan Barang (GRN)',
    category: 'Supply Chain & Gudang',
    description: 'Dokumen berita acara penerimaan barang masuk ke gudang / toko.',
    availableVariables: [],
    defaultConfig: {
      preferredPaper: 'A4_PORTRAIT',
      title: 'BUKTI PENERIMAAN BARANG (GOODS RECEIPT NOTE)',
      showQrCode: true,
      showSignatures: true,
      signatures: [
        { role: 'Diterima & Diperiksa', subtitle: 'Petugas Gudang' },
        { role: 'Diserahkan Oleh', subtitle: 'Kurir / Pengirim' },
        { role: 'Diketahui Oleh', subtitle: 'Kepala Gudang / SPV' },
      ],
    },
    buildSampleDoc: () => ({
      id: 'sample-grn',
      templateKey: 'SCM_GOODS_RECEIPT',
      title: 'BUKTI PENERIMAAN BARANG (GOODS RECEIPT NOTE)',
      docNumber: 'GRN-2612-00018',
      docDate: '2026-12-07',
      statusBadge: 'POSTED',
      columns: [
        { key: 'no', label: 'No', align: 'center', width: '36px' },
        { key: 'nama', label: 'Nama Barang' },
        { key: 'qty', label: 'Qty Diterima', align: 'right', width: '90px' },
      ],
      rows: [{ no: 1, nama: 'Al-Quran Hafalan Tikrar A5', qty: 100 }],
      signatures: [
        { role: 'Diterima & Diperiksa', subtitle: 'Petugas Gudang' },
        { role: 'Diserahkan Oleh', subtitle: 'Kurir / Pengirim' },
        { role: 'Diketahui Oleh', subtitle: 'Kepala Gudang / SPV' },
      ],
    }),
  },
  {
    docType: 'SCM_INVENTORY_REQUEST',
    name: 'Formulir Permintaan Barang (Inventory Request)',
    category: 'Supply Chain & Gudang',
    description: 'Formulir permintaan stok dari toko / pameran ke gudang pusat.',
    availableVariables: [],
    defaultConfig: {
      preferredPaper: 'A4_PORTRAIT',
      title: 'FORMULIR PERMINTAAN BARANG (INVENTORY REQUEST)',
      showSignatures: true,
      signatures: [
        { role: 'Diminta Oleh', subtitle: 'Unit Toko / Pameran' },
        { role: 'Disetujui Oleh', subtitle: 'Supervisor / Manager' },
        { role: 'Diterima & Disiapkan', subtitle: 'Gudang Pengirim' },
      ],
    },
    buildSampleDoc: () => ({
      id: 'sample-ir',
      templateKey: 'SCM_INVENTORY_REQUEST',
      title: 'FORMULIR PERMINTAAN BARANG (INVENTORY REQUEST)',
      docNumber: 'IR-2612-00005',
      docDate: '2026-12-07',
      columns: [
        { key: 'no', label: 'No', align: 'center', width: '36px' },
        { key: 'nama', label: 'Nama Barang' },
        { key: 'qty', label: 'Qty Diminta', align: 'right', width: '90px' },
      ],
      rows: [{ no: 1, nama: 'Al-Quran Yasmina B6', qty: 50 }],
      signatures: [
        { role: 'Diminta Oleh', subtitle: 'Unit Toko / Pameran' },
        { role: 'Disetujui Oleh', subtitle: 'Supervisor / Manager' },
        { role: 'Diterima & Disiapkan', subtitle: 'Gudang Pengirim' },
      ],
    }),
  },
  {
    docType: 'SCM_STOCK_TRANSFER',
    name: 'Surat Jalan & Transfer Stok (DO)',
    category: 'Supply Chain & Gudang',
    description: 'Dokumen pengiriman / mutasi barang antar gudang atau antar entitas.',
    availableVariables: [],
    defaultConfig: {
      preferredPaper: 'A4_PORTRAIT',
      title: 'SURAT JALAN & TRANSFER STOK (DELIVERY ORDER)',
      showQrCode: true,
      showSignatures: true,
      signatures: [
        { role: 'Pengirim (Gudang Asal)' },
        { role: 'Ekspedisi / Supir' },
        { role: 'Penerima (Gudang Tujuan)' },
      ],
    },
    buildSampleDoc: () => ({
      id: 'sample-trf',
      templateKey: 'SCM_STOCK_TRANSFER',
      title: 'SURAT JALAN & TRANSFER STOK (DELIVERY ORDER)',
      docNumber: 'TRF-2612-00009',
      docDate: '2026-12-07',
      columns: [
        { key: 'no', label: 'No', align: 'center', width: '36px' },
        { key: 'nama', label: 'Nama Barang' },
        { key: 'qty', label: 'Qty Kirim', align: 'right', width: '90px' },
      ],
      rows: [{ no: 1, nama: 'Mushaf Miracle The Reference', qty: 25 }],
      signatures: [
        { role: 'Pengirim (Gudang Asal)' },
        { role: 'Ekspedisi / Supir' },
        { role: 'Penerima (Gudang Tujuan)' },
      ],
    }),
  },
  {
    docType: 'SCM_SUPPLIER_SETTLEMENT',
    name: 'Laporan Settlement Konsinyasi Supplier',
    category: 'Supply Chain & Gudang',
    description: 'Berita acara closing penjualan konsinyasi & dasar pembayaran transfer ke supplier.',
    availableVariables: [],
    defaultConfig: {
      preferredPaper: 'A4_PORTRAIT',
      title: 'BERITA ACARA SETTLEMENT PENJUALAN SUPPLIER',
      showQrCode: true,
      showSignatures: true,
      signatures: [
        { role: 'Disiapkan Oleh', subtitle: 'Inventory / Purchasing' },
        { role: 'Diperiksa & Disetujui', subtitle: 'Finance / Accounting' },
        { role: 'Diterima Oleh', subtitle: 'Mitra Supplier' },
      ],
    },
    buildSampleDoc: () => ({
      id: 'sample-stl',
      templateKey: 'SCM_SUPPLIER_SETTLEMENT',
      title: 'BERITA ACARA SETTLEMENT PENJUALAN SUPPLIER',
      docNumber: 'STL-2612-00001',
      docDate: '2026-12-07',
      statusBadge: 'APPROVED',
      columns: [
        { key: 'no', label: 'No', align: 'center', width: '36px' },
        { key: 'nama', label: 'Produk Terjual' },
        { key: 'qty', label: 'Qty Net', align: 'right', width: '75px' },
        { key: 'net', label: 'Nilai Dibayar', align: 'right', width: '120px' },
      ],
      rows: [{ no: 1, nama: 'Produk Konsinyasi A', qty: 42, net: 'Rp 5.460.000' }],
      signatures: [
        { role: 'Disiapkan Oleh', subtitle: 'Inventory / Purchasing' },
        { role: 'Diperiksa & Disetujui', subtitle: 'Finance / Accounting' },
        { role: 'Diterima Oleh', subtitle: 'Mitra Supplier' },
      ],
    }),
  },
  {
    docType: 'POS_SALES_INVOICE',
    name: 'Faktur Penjualan Pameran / POS (A4/A5)',
    category: 'Penjualan & Kasir',
    description: 'Faktur penjualan resmi format A4/A5 dari modul Daftar Transaksi Penjualan.',
    availableVariables: [],
    defaultConfig: {
      preferredPaper: 'A5_LANDSCAPE',
      title: 'FAKTUR PENJUALAN',
      showSignatures: true,
      signatures: [
        { role: 'Kasir / Penjual' },
        { role: 'Pembeli / Penerima' },
      ],
      footerNote: 'Terima kasih atas kepercayaan Anda berbelanja di Syaamil Group.',
    },
    buildSampleDoc: () => ({
      id: 'sample-inv',
      templateKey: 'POS_SALES_INVOICE',
      title: 'FAKTUR PENJUALAN',
      docNumber: 'INV-261207-0014',
      docDate: '2026-12-07',
      preferredPaper: 'A5_LANDSCAPE',
      columns: [
        { key: 'no', label: 'No', align: 'center', width: '36px' },
        { key: 'nama', label: 'Nama Produk' },
        { key: 'qty', label: 'Qty', align: 'right', width: '60px' },
        { key: 'subtotal', label: 'Subtotal', align: 'right', width: '110px' },
      ],
      rows: [{ no: 1, nama: 'Al-Quran Tajwid Warna A5', qty: 2, subtotal: 'Rp 198.000' }],
      signatures: [
        { role: 'Kasir / Penjual' },
        { role: 'Pembeli / Penerima' },
      ],
      footerNote: 'Terima kasih atas kepercayaan Anda berbelanja di Syaamil Group.',
    }),
  },
  {
    docType: 'SHIFT_EOD_REPORT',
    name: 'Berita Acara Tutup Kasir / Shift EOD',
    category: 'Penjualan & Kasir',
    description: 'Laporan serah terima kas & selisih kasir saat penutupan shift EOD.',
    availableVariables: [],
    defaultConfig: {
      preferredPaper: 'A4_PORTRAIT',
      title: 'BERITA ACARA TUTUP KASIR & REKONSILIASI SHIFT (EOD)',
      showSignatures: true,
      signatures: [
        { role: 'Kasir Bertugas' },
        { role: 'Supervisor Outlet' },
        { role: 'Finance / Kasir Pusat' },
      ],
    },
    buildSampleDoc: () => ({
      id: 'sample-eod',
      templateKey: 'SHIFT_EOD_REPORT',
      title: 'BERITA ACARA TUTUP KASIR & REKONSILIASI SHIFT (EOD)',
      docNumber: 'SHIFT-261207-01',
      docDate: '2026-12-07',
      columns: [
        { key: 'metode', label: 'Metode Pembayaran' },
        { key: 'sistem', label: 'Nominal Sistem', align: 'right' },
        { key: 'fisik', label: 'Nominal Fisik', align: 'right' },
      ],
      rows: [
        { metode: 'Tunai (Cash)', sistem: 'Rp 3.450.000', fisik: 'Rp 3.450.000' },
        { metode: 'QRIS / Non-Tunai', sistem: 'Rp 4.120.000', fisik: 'Rp 4.120.000' },
      ],
      signatures: [
        { role: 'Kasir Bertugas' },
        { role: 'Supervisor Outlet' },
        { role: 'Finance / Kasir Pusat' },
      ],
    }),
  },
];

export function findDocumentTemplateDef(docType?: string | null): DocumentTemplateDefinition | undefined {
  if (!docType) return undefined;
  const key = docType.trim().toUpperCase();
  return DOCUMENT_TEMPLATE_CATALOG.find((d) => d.docType === key);
}
