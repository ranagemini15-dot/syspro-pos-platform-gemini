import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Building2,
  Bus,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Gift,
  Mail,
  MapPin,
  MessageSquareHeart,
  Phone,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import {
  publicWisataQuranApi,
  type EventPackageItem,
  type PublicBookingStatusResult,
  type PublicCalendarSlotStatus,
  type VisitorGroupCategory,
} from '../../lib/backoffice/eventCalendarApi';
import { formatCurrency } from '../../lib/format';
import { formatIndonesianDate } from './PublicWisataQuranCalendar';
import {
  VehicleMixInput,
  summarizeVehicleMix,
  type EventVehicleItem,
} from './VehicleMixInput';

const REFERRAL_OPTIONS = [
  'Tim penjualan Syaamil',
  'Media Sosial',
  'Website Syaamil',
  'Keluarga/sahabat/rekan',
];

interface WisataQuranReservationModalProps {
  tenantId?: number;
  bookingTier?: 'REGULAR' | 'VIP';
  allowVIPBooking?: boolean;
  visitDate: string;
  slot?: PublicCalendarSlotStatus;
  vipConfig?: {
    minParticipants: number;
    maxParticipants: number;
    earliestTime: string;
    latestTime: string;
  };
  packages: EventPackageItem[];
  visitorCategories?: VisitorGroupCategory[];
  onSuccess: (receipt: PublicBookingStatusResult) => void;
  onClose: () => void;
}

const VIP_TIME_PRESETS = [
  { label: 'Pagi (09:00 – 11:30)', start: '09:00', end: '11:30' },
  { label: 'Siang (13:00 – 15:30)', start: '13:00', end: '15:30' },
  { label: 'Sore (16:00 – 18:00)', start: '16:00', end: '18:00' },
  { label: 'Malam (19:00 – 21:00)', start: '19:00', end: '21:00' },
];

export function WisataQuranReservationModal({
  tenantId,
  bookingTier = 'REGULAR',
  allowVIPBooking = true,
  visitDate,
  slot,
  vipConfig,
  packages,
  visitorCategories = [],
  onSuccess,
  onClose,
}: WisataQuranReservationModalProps) {
  const [activeTier, setActiveTier] = useState<'REGULAR' | 'VIP'>(bookingTier);
  const isVIP = activeTier === 'VIP';
  const minPax = isVIP
    ? vipConfig?.minParticipants || 10
    : slot && slot.min_participants > 0
      ? slot.min_participants
      : 30;
  const maxPax = isVIP
    ? vipConfig?.maxParticipants || 150
    : slot && slot.max_participants > 0
      ? slot.max_participants
      : 150;
  const vipEarliest = vipConfig?.earliestTime || '08:00';
  const vipLatest = vipConfig?.latestTime || '21:00';

  const tierPackages = useMemo(() => {
    return packages.filter((p) => {
      const t = (p.package_tier || 'REGULAR').toUpperCase();
      return isVIP ? t === 'VIP' || t === 'ALL' : t === 'REGULAR' || t === 'ALL';
    });
  }, [packages, isVIP]);

  const firstAvailablePkg = useMemo(
    () =>
      tierPackages.find((p) => p.is_available && p.is_active)?.package_code ||
      (isVIP ? 'VIP-CUSTOM' : 'TANPA-PAKET'),
    [tierPackages, isVIP],
  );

  const [customStartTime, setCustomStartTime] = useState('10:00');
  const [customEndTime, setCustomEndTime] = useState('12:30');
  const [visitorCategoryId, setVisitorCategoryId] = useState<string>('');
  const [orgName, setOrgName] = useState('');
  const [email, setEmail] = useState('');
  const [visitorCount, setVisitorCount] = useState(String(minPax));
  const [originCity, setOriginCity] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicleBreakdown, setVehicleBreakdown] = useState<EventVehicleItem[]>([
    { type: 'Bus Pariwisata', count: 1 },
  ]);
  const [packageCode, setPackageCode] = useState(firstAvailablePkg);
  const [referrals, setReferrals] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [dataConfirmed, setDataConfirmed] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const paxNum = Math.max(0, Math.floor(Number(visitorCount) || 0));
  const paxOutOfRange = paxNum < minPax || paxNum > maxPax;

  const selectedPackage = useMemo(
    () => tierPackages.find((p) => p.package_code === packageCode) ?? null,
    [tierPackages, packageCode],
  );
  const estimatedTotal = useMemo(
    () => (selectedPackage ? paxNum * selectedPackage.price_per_pax : 0),
    [selectedPackage, paxNum],
  );

  const toggleReferral = (item: string) => {
    setReferrals((prev) => (prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isVIP) {
      if (!customStartTime || !customEndTime || customEndTime <= customStartTime) {
        setError('Jam selesai kunjungan VIP harus lebih besar dari jam mulai.');
        return;
      }
      if (customStartTime < vipEarliest || customEndTime > vipLatest) {
        setError(`Jam kunjungan VIP harus berada di rentang ${vipEarliest} – ${vipLatest} WIB.`);
        return;
      }
    }
    if (paxOutOfRange) {
      setError(`Jumlah peserta wajib antara ${minPax} hingga ${maxPax} orang.`);
      return;
    }
    if (!dataConfirmed) {
      setError('Mohon centang konfirmasi "Semua data sudah sesuai" terlebih dahulu.');
      return;
    }

    const veh = summarizeVehicleMix(vehicleBreakdown);
    if (veh.totalCount <= 0) {
      setError('Mohon pilih minimal 1 jenis kendaraan rombongan.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await publicWisataQuranApi.submitBooking({
        tenant_id: tenantId,
        booking_tier: isVIP ? 'VIP' : 'REGULAR',
        visit_date: visitDate,
        slot_code: isVIP ? 'VIP_CUSTOM' : slot?.slot_code || 'SESI_1',
        custom_start_time: isVIP ? customStartTime : undefined,
        custom_end_time: isVIP ? customEndTime : undefined,
        visitor_category_id: visitorCategoryId ? Number(visitorCategoryId) : null,
        visitor_org_name: orgName.trim(),
        visitor_email: email.trim(),
        visitor_count: paxNum,
        visitor_origin_city: originCity.trim(),
        visitor_contact_name: contactName.trim(),
        visitor_phone: phone.trim(),
        vehicle_type: veh.summary,
        vehicle_count: veh.totalCount,
        vehicle_breakdown: vehicleBreakdown.filter((v) => v.type.trim() && v.count > 0),
        package_code: packageCode,
        referral_sources: referrals,
        data_confirmed: dataConfirmed,
        notes: notes.trim() || undefined,
      });
      onSuccess(res);
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal mengirim reservasi kunjungan Wisata Quran.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-2xl bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-emerald-200/80 overflow-hidden flex flex-col max-h-[95dvh] sm:max-h-[92vh]">
        {/* Modern Header */}
        <div
          className={`px-5 py-4 text-white flex items-start justify-between gap-3 shrink-0 ${
            isVIP
              ? 'bg-gradient-to-r from-amber-700 via-amber-600 to-orange-600'
              : 'bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-700'
          }`}
        >
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-100 flex items-center gap-1.5">
              {isVIP ? <Crown className="h-3.5 w-3.5 text-amber-200" /> : <CalendarCheck2 className="h-3.5 w-3.5 text-amber-300" />}
              {isVIP ? "Reservasi Kunjungan VIP — Wisata Qur'an" : "Reservasi Kunjungan — Wisata Qur'an"}
            </div>
            <h2 className="text-base sm:text-lg font-black mt-0.5 leading-snug">
              {formatIndonesianDate(visitDate)}
            </h2>
            <div className="inline-flex items-center gap-1.5 mt-1 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-bold text-white">
              <Clock className="h-3 w-3 text-amber-200" />
              {isVIP
                ? `Jadwal Fleksibel VIP (${customStartTime} – ${customEndTime} WIB)`
                : `${slot?.slot_label ?? 'Sesi Kunjungan'} (${slot?.start_time ?? ''} – ${slot?.end_time ?? ''} WIB)`}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
            aria-label="Tutup modal reservasi"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* Mode Layanan: Reguler (Min. 30) vs VIP (Fleksibel) */}
          {allowVIPBooking && slot && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5">
              <div>
                <div className="font-extrabold text-slate-800">Tipe Layanan Kunjungan</div>
                <div className="text-[11px] text-slate-500">
                  {isVIP
                    ? `Mode VIP: peserta mulai ${vipConfig?.minParticipants || 10} orang & jam fleksibel (${vipEarliest}–${vipLatest} WIB).`
                    : `Mode Reguler: minimal ${slot.min_participants || 30} peserta sesuai jadwal sesi resmi.`}
                </div>
              </div>
              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTier('REGULAR');
                    const regMin = slot.min_participants > 0 ? slot.min_participants : 30;
                    if (Number(visitorCount) < regMin) setVisitorCount(String(regMin));
                  }}
                  className={`px-2.5 py-1 rounded-md transition ${
                    !isVIP ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Reguler (Min. {slot.min_participants || 30})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTier('VIP')}
                  className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 transition ${
                    isVIP ? 'bg-amber-500 text-slate-950 font-black' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Crown className="h-3 w-3" /> VIP (Fleksibel)
                </button>
              </div>
            </div>
          )}

          {isVIP && (
            <div className="rounded-xl border-2 border-amber-300 bg-amber-50/70 p-3.5 space-y-2.5">
              <div className="font-extrabold text-amber-950 flex items-center gap-1.5">
                <Crown className="h-4 w-4 text-amber-600" /> Atur Waktu Kunjungan VIP ({vipEarliest} – {vipLatest} WIB)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {VIP_TIME_PRESETS.map((pr) => (
                  <button
                    key={pr.label}
                    type="button"
                    onClick={() => {
                      setCustomStartTime(pr.start);
                      setCustomEndTime(pr.end);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                      customStartTime === pr.start && customEndTime === pr.end
                        ? 'bg-amber-500 border-amber-600 text-slate-950'
                        : 'bg-white border-amber-300 text-amber-900 hover:bg-amber-100'
                    }`}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-amber-950">Jam Mulai (WIB) *</label>
                  <input
                    type="time"
                    required
                    min={vipEarliest}
                    max={vipLatest}
                    value={customStartTime}
                    onChange={(e) => setCustomStartTime(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-amber-300 bg-white px-3 py-2 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-amber-950">Jam Selesai (WIB) *</label>
                  <input
                    type="time"
                    required
                    min={vipEarliest}
                    max={vipLatest}
                    value={customEndTime}
                    onChange={(e) => setCustomEndTime(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-amber-300 bg-white px-3 py-2 font-bold"
                  />
                </div>
              </div>
            </div>
          )}
          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-bold text-rose-700 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {!isVIP && slot?.status === 'PENDING_CONFIRMATION' && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-[11px] text-amber-900">
              <strong>Info Sesi:</strong> Saat ini ada {slot.pending_count} pengajuan lain pada sesi ini yang berstatus{' '}
              <em>Sedang Dikonfirmasi</em>. Slot akan dikunci secara permanen untuk rombongan pertama yang disetujui oleh SPV Event.
            </div>
          )}

          {/* 1. Identitas Lembaga & Peserta */}
          <div className="space-y-3">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5 border-b border-emerald-100 pb-1.5">
              <Building2 className="h-3.5 w-3.5" /> 1. Data Lembaga / Komunitas &amp; Peserta
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {visitorCategories.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    Kategori Rombongan / Komunitas *
                  </label>
                  <select
                    required
                    value={visitorCategoryId}
                    onChange={(e) => setVisitorCategoryId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 outline-none"
                  >
                    <option value="">-- Pilih Kategori Lembaga / Komunitas --</option>
                    {(['PENDIDIKAN', 'KEAGAMAAN', 'KOMUNITAS_INSTANSI'] as const).map((grp) => {
                      const list = visitorCategories.filter((c) => c.category_group === grp);
                      if (list.length === 0) return null;
                      const grpTitle =
                        grp === 'PENDIDIKAN'
                          ? 'Pendidikan Formal'
                          : grp === 'KEAGAMAAN'
                            ? 'Pendidikan Islam & Keagamaan'
                            : 'Komunitas, Instansi & Umum';
                      return (
                        <optgroup key={grp} label={grpTitle}>
                          {list.map((c) => (
                            <option key={c.category_id} value={String(c.category_id)}>
                              {c.category_name}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Nama Lembaga / Komunitas *</label>
                <input
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Isi dengan nama sekolah, pesantren, majelis, atau komunitas"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                  <Mail className="h-3 w-3 text-slate-400" /> Email *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="contoh@lembaga.sch.id"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-slate-400" /> Asal Daerah *
                </label>
                <input
                  required
                  value={originCity}
                  onChange={(e) => setOriginCity(e.target.value)}
                  placeholder="Contoh: Kota Bandung / Kab. Bekasi"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                  <Users className="h-3 w-3 text-slate-400" /> Jumlah Peserta *
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={minPax}
                    max={maxPax}
                    required
                    value={visitorCount}
                    onChange={(e) => setVisitorCount(e.target.value)}
                    className={`w-full rounded-xl border bg-white pl-3.5 pr-16 py-2.5 text-sm font-extrabold tabular-nums focus:ring-2 outline-none ${
                      paxOutOfRange
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200 text-rose-700'
                        : 'border-slate-300 focus:border-emerald-500 focus:ring-emerald-200 text-slate-900'
                    }`}
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    orang
                  </span>
                </div>
                <p className={`text-[11px] mt-1 ${paxOutOfRange ? 'text-rose-600 font-bold' : 'text-slate-500'}`}>
                  Min. {minPax} orang • Maks. {maxPax} orang per sesi kunjungan.
                </p>
              </div>
            </div>
          </div>

          {/* 2. Penanggung Jawab & Transportasi */}
          <div className="space-y-3">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5 border-b border-emerald-100 pb-1.5">
              <Bus className="h-3.5 w-3.5" /> 2. Penanggung Jawab &amp; Transportasi
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                  <User className="h-3 w-3 text-slate-400" /> Nama Penanggungjawab *
                </label>
                <input
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Nama koordinator rombongan"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                  <Phone className="h-3 w-3 text-emerald-600" /> WA Penanggungjawab *
                </label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono font-bold focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <VehicleMixInput
                  surface="light"
                  requireAtLeastOne
                  value={vehicleBreakdown}
                  onChange={setVehicleBreakdown}
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Bisa menambahkan lebih dari 1 jenis kendaraan (mis. 1 Bus Pariwisata + 3 Angkot). Kapasitas area parkir
                  setara maksimal 3 bus pariwisata.
                </p>
              </div>
            </div>
          </div>

          {/* 3. Pilih Paket Mushaf */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-emerald-100 pb-1.5">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                <Gift className="h-3.5 w-3.5" />{' '}
                {isVIP ? "3. Pilih Paket Eksklusif VIP Wisata Qur'an" : "3. Pilih Paket Mushaf Wisata Qur'an"}
              </span>
              {estimatedTotal > 0 && (
                <span className="text-[11px] font-extrabold text-emerald-700 tabular-nums">
                  Est. Total: {formatCurrency(estimatedTotal)}
                </span>
              )}
            </div>

            <div className="space-y-2">
              {tierPackages.map((pkg) => {
                const disabled = !pkg.is_available;
                const checked = packageCode === pkg.package_code;
                return (
                  <button
                    key={pkg.package_code}
                    type="button"
                    disabled={disabled}
                    onClick={() => setPackageCode(pkg.package_code)}
                    className={`w-full text-left rounded-xl border-2 p-3 transition flex items-start justify-between gap-3 ${
                      disabled
                        ? 'bg-slate-50 border-slate-200 opacity-55 cursor-not-allowed'
                        : checked
                          ? 'bg-emerald-50/90 border-emerald-600 shadow-xs'
                          : 'bg-white border-slate-200 hover:border-emerald-300'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`mt-0.5 h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          checked ? 'border-emerald-600 bg-emerald-600' : 'border-slate-300 bg-white'
                        }`}
                      >
                        {checked && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                      </span>
                      <div className="min-w-0">
                        <div className={`font-bold text-xs ${disabled ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                          {pkg.package_name}
                        </div>
                        {pkg.description && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{pkg.description}</div>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      {disabled ? (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-black">
                          HABIS
                        </span>
                      ) : pkg.price_per_pax > 0 ? (
                        <span className="font-extrabold text-xs text-emerald-700 tabular-nums">
                          {formatCurrency(pkg.price_per_pax)}/pax
                        </span>
                      ) : (
                        <span className="text-[11px] font-bold text-slate-400">Gratis</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Mengetahui dari mana & Konfirmasi */}
          <div className="space-y-3">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5 border-b border-emerald-100 pb-1.5">
              <MessageSquareHeart className="h-3.5 w-3.5" /> 4. Mengetahui Tentang Wisata Qur&apos;an Dari?
            </div>

            <div className="grid grid-cols-2 gap-2">
              {REFERRAL_OPTIONS.map((opt) => {
                const active = referrals.includes(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => toggleReferral(opt)}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold flex items-center gap-2 transition ${
                      active
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-900 font-bold'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className={`h-4 w-4 rounded flex items-center justify-center border shrink-0 ${
                        active ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                      }`}
                    >
                      {active && <Check className="h-3 w-3" />}
                    </span>
                    <span className="truncate">{opt}</span>
                  </button>
                );
              })}
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Catatan Tambahan (Opsional)</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Kebutuhan khusus rombongan, permintaan aula, dsb..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs focus:border-emerald-500 outline-none"
              />
            </div>

            {/* Required Confirmation Box */}
            <label className="flex items-start gap-2.5 rounded-xl border-2 border-emerald-200 bg-emerald-50/60 p-3.5 cursor-pointer">
              <input
                type="checkbox"
                checked={dataConfirmed}
                onChange={(e) => setDataConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
              />
              <div>
                <div className="font-extrabold text-emerald-950 flex items-center gap-1">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" /> Konfirmasi: Semua data sudah sesuai *
                </div>
                <p className="text-[11px] text-emerald-800/85 mt-0.5 leading-snug">
                  Jadwal akan tercatat dengan status <strong>Sedang Dikonfirmasi</strong> dan masuk ke tim PIC &amp; SPV Event.
                  Notifikasi persetujuan &amp; penguncian jadwal akan dikirimkan melalui WhatsApp Penanggungjawab.
                </p>
              </div>
            </label>
          </div>

          {/* Sticky Submit Footer */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 hover:bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || !dataConfirmed || paxOutOfRange}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 text-white px-6 py-2.5 text-xs sm:text-sm font-extrabold shadow-md transition"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? 'Menyimpan Reservasi...' : 'Simpan & Ajukan Reservasi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
