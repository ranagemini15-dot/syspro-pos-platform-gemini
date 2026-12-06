import { Bus, Plus, Trash2 } from 'lucide-react';

export interface EventVehicleItem {
  type: string;
  count: number;
}

export const VEHICLE_TYPE_PRESETS = [
  'Bus Pariwisata',
  'Minibus / Elf / HiAce',
  'Angkot / Angkutan Umum',
  'Minivan / Mobil Pribadi',
  'Sepeda Motor / Lainnya',
];

export function summarizeVehicleMix(items: EventVehicleItem[]): { summary: string; totalCount: number } {
  const valid = items.filter((it) => it.type.trim() && it.count > 0);
  if (valid.length === 0) return { summary: '', totalCount: 0 };
  const totalCount = valid.reduce((acc, it) => acc + Math.max(0, Math.floor(it.count)), 0);
  const summary = valid.map((it) => `${Math.floor(it.count)} ${it.type.trim()}`).join(' + ');
  return { summary, totalCount };
}

export function parseVehicleMixFromLegacy(
  vehicleType?: string | null,
  vehicleCount?: number | null,
  breakdown?: EventVehicleItem[] | null,
): EventVehicleItem[] {
  if (breakdown && breakdown.length > 0) {
    return breakdown
      .filter((b) => b.type?.trim() && b.count > 0)
      .map((b) => ({ type: b.type.trim(), count: b.count }));
  }
  const vt = (vehicleType ?? '').trim();
  const vc = Number(vehicleCount ?? 0);
  if (vt && vt.includes('+')) {
    const parsed: EventVehicleItem[] = [];
    for (const part of vt.split('+')) {
      const m = part.trim().match(/^(\d+)\s+(.+)$/);
      if (m) {
        parsed.push({ count: Number(m[1]) || 1, type: m[2].trim() });
      }
    }
    if (parsed.length > 0) return parsed;
  }
  if (vt && vc > 0) {
    return [{ type: vt, count: vc }];
  }
  return [];
}

interface VehicleMixInputProps {
  value: EventVehicleItem[];
  onChange: (next: EventVehicleItem[]) => void;
  compact?: boolean;
  requireAtLeastOne?: boolean;
  /** 'light' forces clean light-surface inputs (e.g. inside light-only Public LP modals even if OS/app is in dark mode). */
  surface?: 'auto' | 'light';
}

export function VehicleMixInput({
  value,
  onChange,
  compact = false,
  requireAtLeastOne = false,
  surface = 'auto',
}: VehicleMixInputProps) {
  const isLightOnly = surface === 'light';
  const rows: EventVehicleItem[] =
    value.length > 0 ? value : requireAtLeastOne ? [{ type: VEHICLE_TYPE_PRESETS[0], count: 1 }] : [];

  const updateRow = (idx: number, patch: Partial<EventVehicleItem>) => {
    const base = rows.length > 0 ? rows : [{ type: VEHICLE_TYPE_PRESETS[0], count: 1 }];
    const next = base.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    onChange(next);
  };

  const addRow = () => {
    const used = new Set(rows.map((r) => r.type));
    const nextPreset = VEHICLE_TYPE_PRESETS.find((p) => !used.has(p)) ?? VEHICLE_TYPE_PRESETS[0];
    onChange([...rows, { type: nextPreset, count: 1 }]);
  };

  const removeRow = (idx: number) => {
    if (requireAtLeastOne && rows.length <= 1) return;
    onChange(rows.filter((_, i) => i !== idx));
  };

  const { summary, totalCount } = summarizeVehicleMix(rows);

  const labelClass = isLightOnly
    ? `${compact ? 'text-[10px]' : 'text-xs'} font-bold text-slate-700 flex items-center gap-1`
    : `${compact ? 'text-[10px]' : 'text-xs'} font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1`;

  const addBtnClass = isLightOnly
    ? 'inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-2.5 py-1 text-[11px] font-bold transition'
    : 'inline-flex items-center gap-1 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 px-2 py-1 text-[10px] font-bold transition';

  const inputBaseClass = isLightOnly
    ? 'rounded-xl border border-slate-300 bg-white text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 outline-none'
    : 'rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100';

  const summaryClass = isLightOnly
    ? 'rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-3 py-2 text-[11px] font-semibold text-emerald-900'
    : 'rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 px-2.5 py-1.5 text-[10.5px] font-semibold text-amber-900 dark:text-amber-200';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className={labelClass}>
          <Bus className={`h-3.5 w-3.5 ${isLightOnly ? 'text-emerald-600' : 'text-amber-600'}`} />
          Kendaraan / Armada Parkir {totalCount > 0 ? `(Total ${totalCount} unit)` : ''}
        </span>
        <button type="button" onClick={addRow} className={addBtnClass}>
          <Plus className="h-3 w-3" /> Tambah Jenis Kendaraan
        </button>
      </div>

      {rows.length === 0 ? (
        <div
          className={`rounded-xl border border-dashed px-3 py-2 text-[10.5px] text-slate-500 flex items-center justify-between ${
            isLightOnly ? 'border-slate-300 bg-slate-50/60' : 'border-slate-300 dark:border-slate-700'
          }`}
        >
          <span>Belum ada kendaraan dipilih (klik Tambah untuk pilih Bus, Angkot, Elf, Mobil, dll.)</span>
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((row, idx) => {
            const isCustom = !VEHICLE_TYPE_PRESETS.includes(row.type);
            return (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-8">
                  <select
                    value={isCustom ? '__CUSTOM__' : row.type}
                    onChange={(e) => {
                      const v = e.target.value;
                      updateRow(idx, { type: v === '__CUSTOM__' ? '' : v });
                    }}
                    className={`w-full ${inputBaseClass} ${
                      compact ? 'px-2 py-1.5 text-xs' : 'px-3.5 py-2.5 text-sm'
                    } font-semibold`}
                  >
                    {VEHICLE_TYPE_PRESETS.map((preset) => (
                      <option key={preset} value={preset}>
                        {preset}
                      </option>
                    ))}
                    {isCustom && <option value="__CUSTOM__">{row.type || 'Lainnya (Ketik Manual)'}</option>}
                  </select>
                </div>
                <div className="col-span-3">
                  <div className="relative">
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={row.count}
                      onChange={(e) => updateRow(idx, { count: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
                      className={`w-full ${inputBaseClass} ${
                        compact ? 'pl-2 pr-8 py-1.5 text-xs' : 'pl-3.5 pr-11 py-2.5 text-sm'
                      } font-bold text-right tabular-nums`}
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 font-semibold">
                      unit
                    </span>
                  </div>
                </div>
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    disabled={requireAtLeastOne && rows.length <= 1}
                    onClick={() => removeRow(idx)}
                    title="Hapus baris kendaraan"
                    className={`p-1.5 rounded-lg text-rose-500 disabled:opacity-30 ${
                      isLightOnly ? 'hover:bg-rose-50' : 'hover:bg-rose-50 dark:hover:bg-rose-950/50'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {summary && (
        <div className={summaryClass}>
          Ringkasan Parkir GA/Security: <strong>{summary}</strong> (Total {totalCount} unit)
        </div>
      )}
    </div>
  );
}
