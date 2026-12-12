import { getAppTodayIso } from '../../lib/regional';
import type {
  EventCalendarItem,
  OrgHierarchyResult,
  PromotionProgramRow,
  TenantBranding,
} from '../../lib/backofficeApi';
import {
  resolveDocumentLetterhead,
  type PrintableDocument,
} from '../../lib/documentPrintStandard';
import { formatCurrency } from '../../lib/format';
import { categoryBadgeStyle, isVisitEventCategory } from './EventCalendarGrid';
import { formatMonthLabel } from './PublicWisataQuranCalendar';

export interface PrintableEventSource {
  event_id: number;
  kode_event: string;
  booking_code?: string | null;
  nama_event: string;
  event_category?: string | null;
  booking_tier?: string | null;
  source_channel?: string | null;
  approval_status?: string | null;
  slot_code?: string | null;
  location_name?: string | null;
  event_desc?: string | null;
  event_start_date?: string | null;
  event_end_date?: string | null;
  is_all_day?: boolean;
  event_start_time?: string | null;
  event_end_time?: string | null;
  is_active?: boolean;
  event_closed_at?: string | null;
  pic_name?: string | null;
  pic_type?: string | null;
  event_sls_comm_prctg?: number;
  promotion_ids?: number[];
  visitor_category_id?: number | null;
  visitor_category_name?: string | null;
  visitor_org_name?: string | null;
  visitor_origin_city?: string | null;
  visitor_contact_name?: string | null;
  visitor_phone?: string | null;
  visitor_count?: number;
  vehicle_type?: string | null;
  vehicle_count?: number;
  vehicle_breakdown?: { type: string; count: number }[];
  package_code?: string | null;
  package_name?: string | null;
  estimated_package_total?: number;
  approved_by?: string | null;
  approval_notes?: string | null;
  cancel_reason?: string | null;
}

function dateOnly(val?: string | null): string {
  const s = (val ?? '').trim();
  return s.length >= 10 ? s.slice(0, 10) : s;
}

function timeHHMM(val?: string | null): string {
  const s = (val ?? '').trim();
  return s.length >= 5 ? s.slice(0, 5) : s;
}

function todayWIB(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return getAppTodayIso();
  }
}

export function formatEventVehicleSummary(
  ev: Pick<PrintableEventSource, 'vehicle_type' | 'vehicle_count' | 'vehicle_breakdown'>,
): string {
  const breakdown = (ev.vehicle_breakdown ?? []).filter((b) => b.type?.trim() && b.count > 0);
  if (breakdown.length > 0) {
    const total = breakdown.reduce((acc, b) => acc + b.count, 0);
    const joined = breakdown.map((b) => `${b.count} ${b.type.trim()}`).join(' + ');
    return breakdown.length > 1 ? `${joined} (Total ${total} unit)` : `${breakdown[0].count} unit ${breakdown[0].type.trim()}`;
  }
  const count = Number(ev.vehicle_count ?? 0);
  const vType = (ev.vehicle_type ?? '').trim();
  if (vType && (vType.includes('+') || /^\d+\s+/.test(vType))) {
    return count > 0 && vType.includes('+') ? `${vType} (Total ${count} unit)` : vType;
  }
  if (count > 0 && vType) return `${count} unit ${vType}`;
  if (count > 0) return `${count} unit kendaraan`;
  if (vType) return vType;
  return 'Belum diisi / Koordinasi PIC';
}

function formatEventTimeRange(ev: PrintableEventSource): string {
  const sTime = timeHHMM(ev.event_start_time);
  const eTime = timeHHMM(ev.event_end_time);
  if (ev.is_all_day === false && sTime && eTime) {
    return `${ev.slot_code ? `${ev.slot_code} • ` : ''}${sTime}–${eTime} WIB`;
  }
  if (sTime && eTime) {
    return `${sTime}–${eTime} WIB`;
  }
  return 'All Day (Sepanjang Hari)';
}

function formatApprovalLabel(ev: PrintableEventSource): string {
  const status = (ev.approval_status ?? '').toUpperCase();
  if (status === 'PENDING_CONFIRMATION') return 'Menunggu Konfirmasi SPV';
  if (status === 'APPROVED') return ev.is_active === false ? 'Nonaktif / Batal' : 'Disetujui / Terkunci';
  if (status === 'REJECTED') return 'Ditolak';
  if (status === 'CANCELLED') return 'Dibatalkan';
  return ev.is_active === false || ev.event_closed_at ? 'Nonaktif / Batal' : 'Aktif';
}

function buildPublicStatusUrl(ev: PrintableEventSource): string {
  const isVisit = isVisitEventCategory(ev.event_category);
  const code = (ev.booking_code || ev.kode_event || '').trim();
  if (!isVisit || !code) return '';
  const path = `/wisata-quran/reserv-${encodeURIComponent(code)}`;
  return typeof window !== 'undefined' ? `${window.location.origin}${path}` : path;
}

/**
 * Only returns an explicit letterhead when full org hierarchy is supplied;
 * otherwise leaves undefined so PrintDocumentViewer automatically resolves
 * Branch -> Entity -> Tenant -> Outlet letterhead with full address & logo.
 */
function optionalLetterhead(org?: Partial<OrgHierarchyResult> | null, branding?: TenantBranding | null) {
  if (!org) return undefined;
  return resolveDocumentLetterhead(org, branding ?? null);
}

/**
 * Dokumen 1: Dokumen Resmi Acara untuk Atasan / Pimpinan (A4 Portrait).
 * Menyajikan rencana, profil rombongan/acara, jadwal, lokasi, PIC pelaksana (tanpa % komisi internal),
 * kebutuhan parkir, dan kolom persetujuan Atasan / Pimpinan.
 */
export function buildEventManagementBriefDoc(
  ev: PrintableEventSource,
  opts: {
    promoPrograms?: PromotionProgramRow[];
    org?: Partial<OrgHierarchyResult> | null;
    branding?: TenantBranding | null;
    actorName?: string;
  } = {},
): PrintableDocument {
  const catBadge = categoryBadgeStyle(ev.event_category);
  const isFromLP = (ev.source_channel ?? '').toUpperCase() === 'PUBLIC_LP';
  const isVisit =
    isVisitEventCategory(ev.event_category) ||
    Boolean(ev.visitor_org_name || ev.visitor_contact_name || (ev.visitor_count ?? 0) > 0);
  const startDate = dateOnly(ev.event_start_date) || '-';
  const endDate = dateOnly(ev.event_end_date) || startDate;
  const dateRange = startDate === endDate ? startDate : `${startDate} s/d ${endDate}`;
  const timeRange = formatEventTimeRange(ev);
  const code = (ev.booking_code || ev.kode_event || `EVT-${ev.event_id}`).trim();
  const publicUrl = buildPublicStatusUrl(ev);
  const locationLabel = (ev.location_name ?? '').trim() || 'Galeri & Percetakan Syaamil Quran';
  const visitorCount = Number(ev.visitor_count ?? 0);
  const vehicleSummary = formatEventVehicleSummary(ev);

  const promoNames = (ev.promotion_ids ?? []).map((pid) => {
    const found = opts.promoPrograms?.find((p) => p.promotion_id === pid);
    return found ? found.promotion_name : `Promo #${pid}`;
  });

  const infoRows: Array<Record<string, string | number>> = [
    {
      param: 'Jenis & Sumber Acara',
      detail: `${catBadge.label}${ev.booking_tier === 'VIP' ? ' (Layanan VIP)' : ''} — ${isFromLP ? 'Reservasi Kalender Publik (LP)' : 'Penjadwalan Internal Backoffice'}`,
    },
    { param: 'Nama Acara / Rombongan', detail: ev.nama_event },
    { param: 'Tanggal & Waktu Pelaksanaan', detail: `${dateRange} • ${timeRange}` },
    { param: 'Lokasi / Venue Acara', detail: locationLabel },
    { param: 'PIC Pelaksana Internal', detail: ev.pic_name || 'Menunggu penugasan PIC' },
    { param: 'Status Jadwal', detail: formatApprovalLabel(ev) },
  ];

  if (isVisit) {
    infoRows.push(
      {
        param: 'Lembaga / Instansi Tamu',
        detail: `${ev.visitor_org_name || '-'}${ev.visitor_category_name ? ` [${ev.visitor_category_name}]` : ''}${ev.visitor_origin_city ? ` (${ev.visitor_origin_city})` : ''}`,
      },
      {
        param: 'Koordinator Tamu & Kontak',
        detail: `${ev.visitor_contact_name || '-'}${ev.visitor_phone ? ` • WA: ${ev.visitor_phone}` : ''}`,
      },
      {
        param: 'Estimasi Peserta & Armada',
        detail: `${visitorCount} orang • ${vehicleSummary}`,
      },
    );
    if (ev.package_name) {
      infoRows.push({
        param: 'Paket Pilihan Rombongan',
        detail: `${ev.package_name}${
          (ev.estimated_package_total ?? 0) > 0
            ? ` (Estimasi Nilai: ${formatCurrency(ev.estimated_package_total ?? 0)})`
            : ''
        }`,
      });
    }
  } else {
    infoRows.push({
      param: 'Kebutuhan Armada / Logistik',
      detail: vehicleSummary,
    });
  }

  if (promoNames.length > 0) {
    infoRows.push({ param: 'Program Promo Terkait', detail: promoNames.join(', ') });
  }
  if (ev.event_desc) {
    infoRows.push({ param: 'Agenda / Deskripsi Acara', detail: ev.event_desc });
  }
  if (ev.approval_notes) {
    infoRows.push({ param: 'Catatan SPV Acara', detail: ev.approval_notes });
  }

  return {
    id: `dokumen-atasan-${ev.event_id}`,
    templateKey: 'EVENT_MANAGEMENT_BRIEF',
    templateVars: {
      event_category: catBadge.label,
      event_category_upper: catBadge.label.toUpperCase(),
      event_name: ev.nama_event,
      date_range: dateRange,
      time_range: timeRange,
      location: locationLabel,
      pic_name: ev.pic_name || '',
      actor_name: opts.actorName || ev.approved_by || '',
    },
    title: 'DOKUMEN RENCANA & PEMBERITAHUAN ACARA',
    subtitle: `Laporan Pelaksanaan ${catBadge.label}`,
    docNumber: `EVT-RPT/${code}`,
    docDate: todayWIB(),
    statusBadge: formatApprovalLabel(ev).toUpperCase(),
    letterhead: optionalLetterhead(opts.org, opts.branding),
    callout: {
      tone: 'info',
      title: `PERIHAL: PEMBERITAHUAN & PERSETUJUAN PELAKSANAAN ${catBadge.label.toUpperCase()}`,
      message: `Dengan hormat, bersama ini kami sampaikan rencana pelaksanaan "${ev.nama_event}" pada ${dateRange} (${timeRange}) bertempat di ${locationLabel} untuk diketahui dan disetujui.`,
    },
    meta: [
      { label: 'Kepada Yth.', value: 'Kepala Operasional' },
      { label: 'Dari', value: `SPV Acara / Event (${opts.actorName || 'Backoffice'})` },
      { label: 'Kode Acara', value: code },
      { label: 'Tanggal Pelaksanaan', value: `${dateRange} • ${timeRange}` },
      { label: 'Lokasi / Venue', value: locationLabel },
      { label: 'PIC Pelaksana', value: ev.pic_name || 'Menunggu penugasan PIC' },
    ],
    columns: [
      { key: 'param', label: 'Aspek Acara', align: 'left', width: '32%' },
      { key: 'detail', label: 'Keterangan / Rincian', align: 'left' },
    ],
    rows: infoRows,
    qrCode: publicUrl
      ? {
          value: publicUrl,
          label: 'QR Status Live',
          caption: code,
        }
      : undefined,
    signatures: [
      { role: 'Diajukan Oleh (SPV Acara)', name: opts.actorName || ev.approved_by || '' },
      { role: 'PIC Pelaksana', name: ev.pic_name || '' },
      { role: 'Mengetahui / Menyetujui (Kepala Operasional)', name: '' },
    ],
    footerNote:
      'Dokumen pemberitahuan resmi pelaksanaan acara. Salinan dukungan fasilitas & parkir diterbitkan terpisah kepada General Affairs (GA) & Security.',
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `Dokumen-Acara-Atasan-${code.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
  };
}

/**
 * Dokumen 2: Surat Permohonan Dukungan Operasional ke General Affairs (GA) & Security (A4 Portrait).
 * Fokus 100% pada penyiapan lokasi acara, alokasi area parkir bus/kendaraan, pengamanan gerbang,
 * dan kesiapan fasilitas umum — tanpa bocoran data komersial/komisi internal.
 */
export function buildEventGASecurityMemoDoc(
  ev: PrintableEventSource,
  opts: {
    org?: Partial<OrgHierarchyResult> | null;
    branding?: TenantBranding | null;
    actorName?: string;
  } = {},
): PrintableDocument {
  const startDate = dateOnly(ev.event_start_date) || '-';
  const endDate = dateOnly(ev.event_end_date) || startDate;
  const dateRange = startDate === endDate ? startDate : `${startDate} s/d ${endDate}`;
  const timeRange = formatEventTimeRange(ev);
  const code = (ev.booking_code || ev.kode_event || `EVT-${ev.event_id}`).trim();
  const vehicleSummary = formatEventVehicleSummary(ev);
  const visitorCount = Number(ev.visitor_count ?? 0);
  const publicUrl = buildPublicStatusUrl(ev);

  const locationLabel = (ev.location_name ?? '').trim() || 'Galeri & Percetakan Syaamil Quran';
  const orgLabel = ev.visitor_org_name
    ? `${ev.visitor_org_name}${ev.visitor_origin_city ? ` (${ev.visitor_origin_city})` : ''}`
    : ev.nama_event;

  const sTime = timeHHMM(ev.event_start_time);
  const arrivalPrep = sTime
    ? `Mohon bantuan penyiapan lokasi, area parkir & pengamanan gerbang minimal 30 menit sebelum pukul ${sTime} WIB.`
    : 'Mohon bantuan penyiapan lokasi acara, alokasi area parkir & pengamanan sebelum acara dimulai.';

  const checklistRows: Array<Record<string, string | number>> = [
    {
      no: 1,
      item: 'Alokasi Area Parkir Bus / Kendaraan',
      kebutuhan: `${vehicleSummary} — mohon sterilisasi & penataan jalur keluar-masuk parkir`,
      pic: 'Security / Parkir',
      cek: '[   ] Siap',
    },
    {
      no: 2,
      item: 'Pengamanan Gerbang & Titik Drop-Off Tamu',
      kebutuhan: `${visitorCount > 0 ? `Estimasi ${visitorCount} peserta` : 'Tamu & peserta acara'} di ${locationLabel}`,
      pic: 'Security Pos Depan',
      cek: '[   ] Siap',
    },
    {
      no: 3,
      item: 'Penyiapan Lokasi Acara, Kebersihan, Toilet & Mushola',
      kebutuhan: `Area ${locationLabel}${ev.booking_tier === 'VIP' ? ' (Prioritas Layanan VIP)' : ''}`,
      pic: 'General Affairs (GA)',
      cek: '[   ] Siap',
    },
    {
      no: 4,
      item: 'Dukungan Kelistrikan, Audio & Akses Loading/Booth',
      kebutuhan: isVisitEventCategory(ev.event_category)
        ? 'Mic, proyektor / audio ruang sambutan, AC/kipas & jalur kunjungan'
        : 'Sumber listrik booth, meja display, tenda/banner & akses bongkar muat',
      pic: 'GA / Teknisi',
      cek: '[   ] Siap',
    },
    {
      no: 5,
      item: 'Koordinasi Kedatangan Lapangan',
      kebutuhan: `PIC Acara: ${ev.pic_name || 'Koordinasi SPV'} • Koordinator Tamu: ${ev.visitor_contact_name || '-'} (${ev.visitor_phone || '-'})`,
      pic: ev.pic_name || 'PIC Acara',
      cek: '[   ] Siap',
    },
  ];

  const notesParts: string[] = [];
  if (ev.event_desc) notesParts.push(`Catatan Acara: ${ev.event_desc}`);
  if (ev.approval_notes) notesParts.push(`Arahan SPV: ${ev.approval_notes}`);
  if (notesParts.length > 0) {
    checklistRows.push({
      no: 6,
      item: 'Permintaan / Catatan Tambahan',
      kebutuhan: notesParts.join(' | '),
      pic: 'GA / Security',
      cek: '[   ] Dicatat',
    });
  }

  return {
    id: `permohonan-ga-security-${ev.event_id}`,
    templateKey: 'EVENT_GA_SECURITY_MEMO',
    templateVars: {
      event_name: ev.nama_event,
      vehicle_summary: vehicleSummary,
      vehicle_summary_upper: vehicleSummary.toUpperCase(),
      visitor_count: String(visitorCount),
      visitor_badge: visitorCount > 0 ? ` • ${visitorCount} PESERTA` : '',
      location: locationLabel,
      arrival_prep: arrivalPrep,
      actor_name: opts.actorName || ev.approved_by || '',
    },
    title: 'SURAT PERMOHONAN DUKUNGAN ACARA — GA & SECURITY',
    subtitle: 'Permohonan Penyiapan Lokasi Acara, Area Parkir & Keamanan (Security)',
    docNumber: `REQ-GA/${code}`,
    docDate: todayWIB(),
    statusBadge: formatApprovalLabel(ev).toUpperCase(),
    letterhead: optionalLetterhead(opts.org, opts.branding),
    callout: {
      tone: Number(ev.vehicle_count ?? 0) > 0 ? 'warning' : 'info',
      title: `PERMOHONAN PARKIR & KEAMANAN: ${vehicleSummary.toUpperCase()}${visitorCount > 0 ? ` • ${visitorCount} PESERTA` : ''}`,
      message: `${arrivalPrep} Lokasi acara: ${locationLabel}.`,
    },
    meta: [
      { label: 'Kepada Yth.', value: 'Kepala Bagian General Affairs (GA) & Koordinator Security' },
      { label: 'Dari (Pemohon)', value: `SPV Acara / Event (${opts.actorName || 'Backoffice'})` },
      { label: 'Perihal', value: `Permohonan Penyiapan Lokasi, Parkir & Keamanan — ${ev.nama_event}` },
      { label: 'Tanggal & Jam', value: `${dateRange} • ${timeRange}` },
      { label: 'Tamu / Rombongan', value: orgLabel },
      { label: 'Lokasi / Titik Drop-Off', value: locationLabel },
      { label: 'Armada & Parkir', value: vehicleSummary },
      { label: 'Estimasi Peserta', value: visitorCount > 0 ? `${visitorCount} orang` : 'Sesuai koordinasi lapangan' },
      { label: 'Koordinator Tamu & WA', value: `${ev.visitor_contact_name || '-'} ${ev.visitor_phone ? `(${ev.visitor_phone})` : ''}`.trim() },
      { label: 'PIC Pendamping Internal', value: ev.pic_name || 'Koordinasi SPV Acara' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '6%' },
      { key: 'item', label: 'Permohonan Dukungan GA & Security', width: '28%' },
      { key: 'kebutuhan', label: 'Rincian Kebutuhan Lokasi, Parkir & Keamanan', width: '38%' },
      { key: 'pic', label: 'Unit Pelaksana', width: '16%' },
      { key: 'cek', label: 'Status Siap', align: 'center', width: '12%' },
    ],
    rows: checklistRows,
    qrCode: publicUrl
      ? {
          value: publicUrl,
          label: 'QR Status Live',
          caption: code,
        }
      : undefined,
    signatures: [
      { role: 'Pemohon (SPV Acara)', name: opts.actorName || ev.approved_by || '' },
      { role: 'Mengetahui (Kepala Operasional)', name: '' },
      { role: 'General Affairs (GA)', name: '' },
      { role: 'Koordinator Security / Parkir', name: '' },
    ],
    footerNote:
      'Surat permohonan dukungan internal kepada General Affairs (GA) & Security. Harap ditempel di Pos Security / papan jadwal parkir pada hari pelaksanaan.',
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `Permohonan-GA-Security-${code.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
  };
}

/**
 * Paket Lengkap 2 Dokumen dalam 1 Preview/PDF:
 * Hal. 1: Dokumen Rencana & Pemberitahuan Acara (Untuk Atasan)
 * Hal. 2: Surat Permohonan Dukungan Lokasi, Parkir & Keamanan (Untuk GA & Security)
 */
export function buildEventDocumentPack(
  ev: PrintableEventSource,
  opts: {
    promoPrograms?: PromotionProgramRow[];
    org?: Partial<OrgHierarchyResult> | null;
    branding?: TenantBranding | null;
    actorName?: string;
  } = {},
): PrintableDocument[] {
  return [
    buildEventManagementBriefDoc(ev, opts),
    buildEventGASecurityMemoDoc(ev, opts),
  ];
}

/**
 * Backward-compatible alias for buildEventManagementBriefDoc.
 */
export const buildEventSummaryDoc = buildEventManagementBriefDoc;

/**
 * Rekap Jadwal Event & Kebutuhan Parkir GA / Security (A4 Landscape).
 */
export function buildEventGASecurityScheduleDoc(
  events: PrintableEventSource[],
  opts: {
    periodLabel: string;
    periodCode: string;
    categoryFilter?: string;
    org?: Partial<OrgHierarchyResult> | null;
    branding?: TenantBranding | null;
    actorName?: string;
    mode?: 'GA_PARKING' | 'FULL_CALENDAR';
    publicLPUrl?: string;
  },
): PrintableDocument {
  const mode = opts.mode ?? 'GA_PARKING';

  const eligible =
    mode === 'GA_PARKING'
      ? events.filter((ev) => {
          const st = (ev.approval_status ?? '').toUpperCase();
          if (st === 'REJECTED' || st === 'CANCELLED') return false;
          if (ev.is_active === false && st !== 'PENDING_CONFIRMATION') return false;
          return true;
        })
      : events;

  const sorted = [...eligible].sort((a, b) => {
    const da = `${dateOnly(a.event_start_date)} ${timeHHMM(a.event_start_time) || '00:00'}`;
    const db = `${dateOnly(b.event_start_date)} ${timeHHMM(b.event_start_time) || '00:00'}`;
    return da.localeCompare(db);
  });

  let totalParticipants = 0;
  let totalVehicles = 0;
  const vehicleBreakdown = new Map<string, number>();

  for (const ev of sorted) {
    totalParticipants += Number(ev.visitor_count ?? 0);
    const vCount = Number(ev.vehicle_count ?? 0);
    if (vCount > 0) {
      totalVehicles += vCount;
      const vKey = (ev.vehicle_type ?? 'Kendaraan').trim() || 'Kendaraan';
      vehicleBreakdown.set(vKey, (vehicleBreakdown.get(vKey) ?? 0) + vCount);
    }
  }

  const breakdownSummary =
    vehicleBreakdown.size > 0
      ? Array.from(vehicleBreakdown.entries())
          .map(([k, v]) => `${v} ${k}`)
          .join(', ')
      : 'Belum ada data unit kendaraan tercatat';

  const isGA = mode === 'GA_PARKING';

  return {
    id: `${isGA ? 'jadwal-ga-parkir' : 'kalender-event'}-${opts.periodCode}`,
    templateKey: isGA ? 'EVENT_GA_PARKING_SCHEDULE' : 'EVENT_CALENDAR_SCHEDULE',
    templateVars: {
      period_label: opts.periodLabel,
      period_label_upper: opts.periodLabel.toUpperCase(),
    },
    title: isGA
      ? `JADWAL EVENT & PERMOHONAN AREA PARKIR (GA / SECURITY) — ${opts.periodLabel.toUpperCase()}`
      : `JADWAL KALENDER EVENT & WISATA QURAN — ${opts.periodLabel.toUpperCase()}`,
    subtitle: isGA
      ? 'Rekap Permohonan Penyiapan Lokasi, Alokasi Parkir Bus/Kendaraan & Keamanan untuk General Affairs (GA) & Security'
      : 'Rekapitulasi Jadwal Wisata Quran, Kunjungan, Pameran & Bazaar',
    docNumber: `${isGA ? 'GA-PARK' : 'EVT-CAL'}/${opts.periodCode}`,
    docDate: todayWIB(),
    statusBadge: `${sorted.length} JADWAL`,
    letterhead: optionalLetterhead(opts.org, opts.branding),
    callout: isGA
      ? {
          tone: 'warning',
          title: `RINGKASAN BEBAN PARKIR: ${totalVehicles} UNIT KENDARAAN • ${totalParticipants} PESERTA`,
          message: `Rincian armada: ${breakdownSummary}. Mohon tim General Affairs (GA) & Security menyiapkan area parkir dan pengamanan gerbang minimal 30 menit sebelum jadwal sesi.`,
        }
      : undefined,
    meta: [
      { label: 'Kepada Yth.', value: isGA ? 'Kepala General Affairs (GA) & Koordinator Security' : 'Kepala Operasional' },
      { label: 'Periode', value: opts.periodLabel },
      { label: 'Filter Kategori', value: opts.categoryFilter || 'ALL' },
      { label: 'Disiapkan Oleh', value: opts.actorName || 'SPV Acara / Event' },
      ...(opts.publicLPUrl ? [{ label: 'Landing Page Publik', value: opts.publicLPUrl }] : []),
    ],
    columns: [
      { key: 'tanggal', label: 'Tanggal & Jam', width: '15%' },
      { key: 'kategori', label: 'Tipe', width: '10%' },
      { key: 'nama', label: 'Event / Rombongan & Lokasi', width: '24%' },
      { key: 'parkir', label: 'Kendaraan / Parkir', width: '15%' },
      { key: 'peserta', label: 'Peserta', align: 'right', width: '7%' },
      { key: 'koordinator', label: 'Koordinator Tamu & WA', width: '15%' },
      { key: 'pic', label: 'PIC & Status', width: '14%' },
    ],
    rows: sorted.map((ev) => {
      const sDate = dateOnly(ev.event_start_date) || '-';
      const eDate = dateOnly(ev.event_end_date) || sDate;
      const dateStr = sDate === eDate ? sDate : `${sDate} s/d ${eDate}`;
      const orgTitle = ev.visitor_org_name
        ? `${ev.visitor_org_name}${ev.visitor_origin_city ? ` (${ev.visitor_origin_city})` : ''}`
        : ev.nama_event;
      const locStr = (ev.location_name ?? '').trim();
      return {
        tanggal: `${dateStr} • ${formatEventTimeRange(ev)}`,
        kategori: categoryBadgeStyle(ev.event_category).label,
        nama: locStr ? `${orgTitle} — Lokasi: ${locStr}` : orgTitle,
        parkir: formatEventVehicleSummary(ev),
        peserta: Number(ev.visitor_count ?? 0),
        koordinator: `${ev.visitor_contact_name || '-'}${ev.visitor_phone ? ` / ${ev.visitor_phone}` : ''}`,
        pic: `${ev.pic_name || '-'} (${formatApprovalLabel(ev)})`,
      };
    }),
    totals: [
      { label: 'Total Jadwal Event Aktif / Terjadwal', value: `${sorted.length} Event` },
      { label: 'Total Estimasi Peserta', value: `${totalParticipants} Orang` },
      { label: 'Total Kebutuhan Parkir Armada', value: `${totalVehicles} Unit (${breakdownSummary})`, bold: true },
    ],
    signatures: isGA
      ? [
          { role: 'Pemohon (SPV Acara)', name: opts.actorName || '' },
          { role: 'Mengetahui (Kepala Operasional)', name: '' },
          { role: 'General Affairs (GA)', name: '' },
          { role: 'Koordinator Security / Parkir', name: '' },
        ]
      : [
          { role: 'Diajukan Oleh (SPV Acara)', name: opts.actorName || '' },
          { role: 'Koordinator PIC', name: '' },
          { role: 'Mengetahui (Kepala Operasional)', name: '' },
        ],
    footerNote: isGA
      ? 'Jadwal khusus permohonan dukungan GA & Security (hanya memuat jadwal aktif & menunggu konfirmasi; jadwal ditolak/batal otomatis disembunyikan).'
      : 'Dokumen resmi jadwal event terpadu SYSPro POS.',
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `${isGA ? 'Permohonan-Parkir-GA-Security' : 'Jadwal-Acara-Atasan'}-${opts.periodCode.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
  };
}

export function buildMonthlyEventScheduleDoc(
  month: string,
  events: EventCalendarItem[],
  opts: {
    categoryFilter?: string;
    org?: Partial<OrgHierarchyResult> | null;
    branding?: TenantBranding | null;
    actorName?: string;
    mode: 'GA_PARKING' | 'FULL_CALENDAR';
    publicLPUrl?: string;
  },
): PrintableDocument {
  return buildEventGASecurityScheduleDoc(events, {
    periodLabel: formatMonthLabel(month),
    periodCode: month,
    categoryFilter: opts.categoryFilter,
    org: opts.org,
    branding: opts.branding,
    actorName: opts.actorName,
    mode: opts.mode,
    publicLPUrl: opts.publicLPUrl,
  });
}
