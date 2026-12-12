export type RegionalDateFormat = 'DD/MM/YYYY' | 'DD-MM-YYYY' | 'DD MMM YYYY' | 'YYYY-MM-DD';
export type RegionalTimeFormat = '24H' | '12H';

export interface RegionalSettings {
  locale: string;
  timezone: string;
  dateFormat: RegionalDateFormat;
  timeFormat: RegionalTimeFormat;
  currencyCode: string;
}

export const DEFAULT_REGIONAL_SETTINGS: RegionalSettings = {
  locale: 'id-ID',
  timezone: 'Asia/Jakarta',
  dateFormat: 'DD/MM/YYYY',
  timeFormat: '24H',
  currencyCode: 'IDR',
};

const STORAGE_KEY = 'syspro_regional_settings_v1';
const CHANGE_EVENT = 'syspro:regional-changed';

const VALID_DATE_FORMATS: RegionalDateFormat[] = [
  'DD/MM/YYYY',
  'DD-MM-YYYY',
  'DD MMM YYYY',
  'YYYY-MM-DD',
];

const ID_MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const EN_MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function normalizeRegional(raw?: Partial<RegionalSettings> | null): RegionalSettings {
  const locale = (raw?.locale || '').trim() || DEFAULT_REGIONAL_SETTINGS.locale;
  const timezone = (raw?.timezone || '').trim() || DEFAULT_REGIONAL_SETTINGS.timezone;
  const df = (raw?.dateFormat || '').trim().toUpperCase() as RegionalDateFormat;
  const dateFormat = VALID_DATE_FORMATS.includes(df) ? df : DEFAULT_REGIONAL_SETTINGS.dateFormat;
  const tf = (raw?.timeFormat || '').trim().toUpperCase();
  const timeFormat: RegionalTimeFormat = tf === '12H' ? '12H' : '24H';
  const currencyCode = (raw?.currencyCode || '').trim().toUpperCase() || DEFAULT_REGIONAL_SETTINGS.currencyCode;
  return { locale, timezone, dateFormat, timeFormat, currencyCode };
}

function loadFromStorage(): RegionalSettings {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const s = window.localStorage.getItem(STORAGE_KEY);
      if (s) return normalizeRegional(JSON.parse(s) as Partial<RegionalSettings>);
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_REGIONAL_SETTINGS };
}

let activeRegional: RegionalSettings = loadFromStorage();

export function getRegionalSettings(): RegionalSettings {
  return activeRegional;
}

export function setRegionalSettings(partial: Partial<RegionalSettings>): RegionalSettings {
  const next = normalizeRegional({ ...activeRegional, ...partial });
  const changed =
    next.locale !== activeRegional.locale ||
    next.timezone !== activeRegional.timezone ||
    next.dateFormat !== activeRegional.dateFormat ||
    next.timeFormat !== activeRegional.timeFormat ||
    next.currencyCode !== activeRegional.currencyCode;

  activeRegional = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
    if (changed && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: next }));
    }
  } catch {
    // ignore
  }
  return activeRegional;
}

export function syncRegionalFromPOSSettings(cfg?: {
  regional_locale?: string;
  regional_timezone?: string;
  regional_date_format?: string;
  regional_time_format?: string;
  regional_currency_code?: string;
} | null): RegionalSettings {
  if (!cfg) return activeRegional;
  if (
    !cfg.regional_locale &&
    !cfg.regional_timezone &&
    !cfg.regional_date_format &&
    !cfg.regional_time_format &&
    !cfg.regional_currency_code
  ) {
    return activeRegional;
  }
  return setRegionalSettings({
    locale: cfg.regional_locale || activeRegional.locale,
    timezone: cfg.regional_timezone || activeRegional.timezone,
    dateFormat: (cfg.regional_date_format as RegionalDateFormat) || activeRegional.dateFormat,
    timeFormat: (cfg.regional_time_format as RegionalTimeFormat) || activeRegional.timeFormat,
    currencyCode: cfg.regional_currency_code || activeRegional.currencyCode,
  });
}

export function subscribeRegionalChange(listener: (cfg: RegionalSettings) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener(activeRegional);
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
}

interface ParsedParts {
  y: string;
  m: string;
  d: string;
  hh: string;
  mm: string;
  ss: string;
  hasTime: boolean;
}

function parseToParts(input: string | Date | null | undefined, tz: string): ParsedParts | null {
  if (input === null || input === undefined) return null;

  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;

    const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (isoDateOnly) {
      return { y: isoDateOnly[1], m: isoDateOnly[2], d: isoDateOnly[3], hh: '00', mm: '00', ss: '00', hasTime: false };
    }

    const timeOnly = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
    if (timeOnly) {
      return { y: '2000', m: '01', d: '01', hh: timeOnly[1], mm: timeOnly[2], ss: timeOnly[3] || '00', hasTime: true };
    }
  }

  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) return null;

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(dt);

    const map: Record<string, string> = {};
    for (const p of parts) map[p.type] = p.value;
    const hh = map.hour === '24' ? '00' : (map.hour || '00').padStart(2, '0');
    return {
      y: map.year || '2000',
      m: (map.month || '01').padStart(2, '0'),
      d: (map.day || '01').padStart(2, '0'),
      hh,
      mm: (map.minute || '00').padStart(2, '0'),
      ss: (map.second || '00').padStart(2, '0'),
      hasTime: true,
    };
  } catch {
    const wib = new Date(dt.getTime() + 7 * 60 * 60 * 1000);
    const iso = wib.toISOString();
    return {
      y: iso.slice(0, 4),
      m: iso.slice(5, 7),
      d: iso.slice(8, 10),
      hh: iso.slice(11, 13),
      mm: iso.slice(14, 16),
      ss: iso.slice(17, 19),
      hasTime: true,
    };
  }
}

export function formatAppDate(
  input: string | Date | null | undefined,
  override?: Partial<RegionalSettings>,
): string {
  const cfg = override ? normalizeRegional({ ...activeRegional, ...override }) : activeRegional;
  const p = parseToParts(input, cfg.timezone);
  if (!p) return typeof input === 'string' && input.trim() ? input.trim() : '-';

  switch (cfg.dateFormat) {
    case 'DD-MM-YYYY':
      return `${p.d}-${p.m}-${p.y}`;
    case 'YYYY-MM-DD':
      return `${p.y}-${p.m}-${p.d}`;
    case 'DD MMM YYYY': {
      const idx = Math.max(0, Math.min(11, Number(p.m) - 1));
      const months = cfg.locale.toLowerCase().startsWith('id') ? ID_MONTHS_SHORT : EN_MONTHS_SHORT;
      return `${p.d} ${months[idx]} ${p.y}`;
    }
    case 'DD/MM/YYYY':
    default:
      return `${p.d}/${p.m}/${p.y}`;
  }
}

export function formatAppTime(
  input: string | Date | null | undefined,
  includeSeconds = false,
  override?: Partial<RegionalSettings>,
): string {
  const cfg = override ? normalizeRegional({ ...activeRegional, ...override }) : activeRegional;
  const p = parseToParts(input, cfg.timezone);
  if (!p) return '-';

  if (cfg.timeFormat === '12H') {
    const h24 = Number(p.hh);
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    const h12 = String(h24 % 12 || 12).padStart(2, '0');
    return includeSeconds ? `${h12}:${p.mm}:${p.ss} ${ampm}` : `${h12}:${p.mm} ${ampm}`;
  }
  return includeSeconds ? `${p.hh}:${p.mm}:${p.ss}` : `${p.hh}:${p.mm}`;
}

export function formatAppDateTime(
  input: string | Date | null | undefined,
  includeSeconds = false,
  override?: Partial<RegionalSettings>,
): string {
  const d = formatAppDate(input, override);
  if (d === '-') return '-';
  return `${d} ${formatAppTime(input, includeSeconds, override)}`;
}

export function getAppTodayIso(overrideTimezone?: string): string {
  const tz = (overrideTimezone || activeRegional.timezone || 'Asia/Jakarta').trim();
  const p = parseToParts(new Date(), tz);
  if (!p) return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return `${p.y}-${p.m}-${p.d}`;
}

export function getAppMonthStartIso(overrideTimezone?: string): string {
  return `${getAppTodayIso(overrideTimezone).slice(0, 8)}01`;
}

export function getTimezoneShortLabel(tz?: string): string {
  const z = (tz || activeRegional.timezone || 'Asia/Jakarta').trim();
  if (z === 'Asia/Makassar') return 'WITA';
  if (z === 'Asia/Jayapura') return 'WIT';
  return 'WIB';
}

export function parseDisplayDateToIso(raw: string): string | null {
  const s = raw.trim();
  if (!s) return '';

  let y = 0;
  let m = 0;
  let d = 0;

  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);

  if (iso) {
    y = Number(iso[1]);
    m = Number(iso[2]);
    d = Number(iso[3]);
  } else if (dmy) {
    d = Number(dmy[1]);
    m = Number(dmy[2]);
    y = Number(dmy[3]);
  } else {
    return null;
  }

  if (y < 1900 || y > 2199 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() + 1 !== m ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function formatAppTimeSeconds(
  input: string | Date | null | undefined,
  override?: Partial<RegionalSettings>,
): string {
  return formatAppTime(input, true, override);
}

export function formatAppDateTimeSeconds(
  input: string | Date | null | undefined,
  override?: Partial<RegionalSettings>,
): string {
  return formatAppDateTime(input, true, override);
}