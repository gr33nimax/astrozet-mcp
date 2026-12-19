import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const PROJECT_ROOT = path.resolve(__dirname, '..');
export const ZET9_DIR = process.env.ZET9_DIR || 'C:\\ZET 9';
export const BRIDGE_EXE = process.env.ZET9_BRIDGE_EXE || path.join(PROJECT_ROOT, 'bin', 'zet-sweph-bridge.exe');

export const CP1251 = new TextDecoder('windows-1251');

// Swiss Ephemeris constants
export const SEFLG_SWIEPH = 2;
export const SEFLG_MOSEPH = 4;
export const SEFLG_HELCTR = 8;
export const SEFLG_SPEED = 256;
export const SEFLG_SIDEREAL = 64 * 1024;
export const SE_GREG_CAL = 1;

export const SE_CALC_RISE = 1;
export const SE_CALC_SET = 2;
export const SE_CALC_MTRANSIT = 4;
export const SE_CALC_ITRANSIT = 8;

// Bodies supported natively via swedll32.dll + C:\ZET 9\Swiss\
// `a2Index` maps to column index of orbs in ZET 9 .a2 files (after name;code;major;angle)
export const BODIES = [
  { key: 'Sun',      code: 'SUN', seId: 0,  ru: 'Солнце',      en: 'Sun',         txtCode: 'SOL', a2Idx: 0,  defaultMajor: true },
  { key: 'Moon',     code: 'MON', seId: 1,  ru: 'Луна',        en: 'Moon',        txtCode: 'MON', a2Idx: 1,  defaultMajor: true },
  { key: 'Mercury',  code: 'MER', seId: 2,  ru: 'Меркурий',    en: 'Mercury',     txtCode: 'MER', a2Idx: 2,  defaultMajor: true },
  { key: 'Venus',    code: 'VEN', seId: 3,  ru: 'Венера',      en: 'Venus',       txtCode: 'VEN', a2Idx: 3,  defaultMajor: true },
  { key: 'Mars',     code: 'MAR', seId: 4,  ru: 'Марс',        en: 'Mars',        txtCode: 'MAR', a2Idx: 4,  defaultMajor: true },
  { key: 'Jupiter',  code: 'JUP', seId: 5,  ru: 'Юпитер',      en: 'Jupiter',     txtCode: 'JUP', a2Idx: 5,  defaultMajor: true },
  { key: 'Saturn',   code: 'SAT', seId: 6,  ru: 'Сатурн',      en: 'Saturn',      txtCode: 'SAT', a2Idx: 6,  defaultMajor: true },
  { key: 'Uranus',   code: 'URA', seId: 7,  ru: 'Уран',        en: 'Uranus',      txtCode: 'URA', a2Idx: 7,  defaultMajor: true },
  { key: 'Neptune',  code: 'NEP', seId: 8,  ru: 'Нептун',      en: 'Neptune',     txtCode: 'NEP', a2Idx: 8,  defaultMajor: true },
  { key: 'Pluto',    code: 'PLU', seId: 9,  ru: 'Плутон',      en: 'Pluto',       txtCode: 'PLU', a2Idx: 9,  defaultMajor: true },
  { key: 'MeanNode', code: 'NOD', seId: 10, ru: 'Узел',        en: 'Mean Node',   txtCode: 'NOD', a2Idx: 10, defaultMajor: true },
  { key: 'TrueNode', code: 'TNO', seId: 11, ru: 'Ист.Узел',    en: 'True Node',   txtCode: 'NOD', a2Idx: 10, defaultMajor: false },
  { key: 'Lilith',   code: 'LIL', seId: 12, ru: 'Лилит',       en: 'Lilith',      txtCode: 'LIL', a2Idx: 11, defaultMajor: true },
  { key: 'OscLilith',code: 'OLI', seId: 13, ru: 'Ист.Лилит',   en: 'Osc. Lilith', txtCode: 'LIL', a2Idx: 11, defaultMajor: false },
  { key: 'Chiron',   code: 'CHI', seId: 15, ru: 'Хирон',       en: 'Chiron',      txtCode: 'CHI', a2Idx: 12, defaultMajor: false },
  { key: 'Pholus',   code: 'PHO', seId: 16, ru: 'Фол',         en: 'Pholus',      txtCode: 'PHO', a2Idx: 13, defaultMajor: false },
  { key: 'Ceres',    code: 'CER', seId: 17, ru: 'Церера',      en: 'Ceres',       txtCode: 'CER', a2Idx: 14, defaultMajor: false },
  { key: 'Pallas',   code: 'PAL', seId: 18, ru: 'Паллада',     en: 'Pallas',      txtCode: 'PAL', a2Idx: 15, defaultMajor: false },
  { key: 'Juno',     code: 'JUN', seId: 19, ru: 'Юнона',       en: 'Juno',        txtCode: 'JUN', a2Idx: 16, defaultMajor: false },
  { key: 'Vesta',    code: 'VES', seId: 20, ru: 'Веста',       en: 'Vesta',       txtCode: 'VES', a2Idx: 17, defaultMajor: false },
];

export const BODY_BY_KEY = Object.fromEntries(BODIES.map((b) => [b.key, b]));
export const BODY_BY_RU = Object.fromEntries(BODIES.map((b) => [b.ru.toLowerCase(), b]));
export const BODY_BY_CODE = Object.fromEntries(BODIES.map((b) => [b.code.toLowerCase(), b]));

export const DEFAULT_NATAL_BODIES = [
  'Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn',
  'Uranus', 'Neptune', 'Pluto', 'MeanNode', 'Lilith', 'Chiron',
];

export const ZET_CORE_PLANETS = [
  'Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn',
  'Uranus', 'Neptune', 'Pluto', 'MeanNode', 'Lilith',
];

export const SIGNS = [
  { idx: 0,  code: 'ARI', ru: 'Овен',      en: 'Aries',       element: 'Fire',  modality: 'Cardinal', ruler: 'Mars',    modernRuler: 'Mars',    exalt: 'Sun',     detriment: 'Venus',   fall: 'Saturn' },
  { idx: 1,  code: 'TAU', ru: 'Телец',     en: 'Taurus',      element: 'Earth', modality: 'Fixed',    ruler: 'Venus',   modernRuler: 'Venus',   exalt: 'Moon',    detriment: 'Mars',    fall: null },
  { idx: 2,  code: 'GEM', ru: 'Близнецы',  en: 'Gemini',      element: 'Air',   modality: 'Mutable',  ruler: 'Mercury', modernRuler: 'Mercury', exalt: null,      detriment: 'Jupiter', fall: null },
  { idx: 3,  code: 'CAN', ru: 'Рак',       en: 'Cancer',      element: 'Water', modality: 'Cardinal', ruler: 'Moon',    modernRuler: 'Moon',    exalt: 'Jupiter', detriment: 'Saturn',  fall: 'Mars' },
  { idx: 4,  code: 'LEO', ru: 'Лев',       en: 'Leo',         element: 'Fire',  modality: 'Fixed',    ruler: 'Sun',     modernRuler: 'Sun',     exalt: null,      detriment: 'Saturn',  fall: null },
  { idx: 5,  code: 'VIR', ru: 'Дева',      en: 'Virgo',       element: 'Earth', modality: 'Mutable',  ruler: 'Mercury', modernRuler: 'Mercury', exalt: 'Mercury', detriment: 'Jupiter', fall: 'Venus' },
  { idx: 6,  code: 'LIB', ru: 'Весы',      en: 'Libra',       element: 'Air',   modality: 'Cardinal', ruler: 'Venus',   modernRuler: 'Venus',   exalt: 'Saturn',  detriment: 'Mars',    fall: 'Sun' },
  { idx: 7,  code: 'SCO', ru: 'Скорпион',  en: 'Scorpio',     element: 'Water', modality: 'Fixed',    ruler: 'Mars',    modernRuler: 'Pluto',   exalt: null,      detriment: 'Venus',   fall: 'Moon' },
  { idx: 8,  code: 'SAG', ru: 'Стрелец',   en: 'Sagittarius', element: 'Fire',  modality: 'Mutable',  ruler: 'Jupiter', modernRuler: 'Jupiter', exalt: null,      detriment: 'Mercury', fall: null },
  { idx: 9,  code: 'CAP', ru: 'Козерог',   en: 'Capricorn',   element: 'Earth', modality: 'Cardinal', ruler: 'Saturn',  modernRuler: 'Saturn',  exalt: 'Mars',    detriment: 'Moon',    fall: 'Jupiter' },
  { idx: 10, code: 'AQU', ru: 'Водолей',   en: 'Aquarius',    element: 'Air',   modality: 'Fixed',    ruler: 'Saturn',  modernRuler: 'Uranus',  exalt: null,      detriment: 'Sun',     fall: null },
  { idx: 11, code: 'PIS', ru: 'Рыбы',      en: 'Pisces',      element: 'Water', modality: 'Mutable',  ruler: 'Jupiter', modernRuler: 'Neptune', exalt: 'Venus',   detriment: 'Mercury', fall: 'Mercury' },
];

export const HOUSE_SYSTEMS = {
  P: 'Placidus',
  K: 'Koch',
  O: 'Porphyrius',
  R: 'Regiomontanus',
  C: 'Campanus',
  E: 'Equal',
  A: 'Equal (Asc)',
  W: 'Whole Sign',
  B: 'Alcabitius',
  M: 'Morinus',
  V: 'Vehlow Equal',
  T: 'Topocentric',
  X: 'Meridian',
  H: 'Azimuthal',
};

// Traditional Chaldean order for planetary hours (starting from Saturn)
export const CHALDEAN_ORDER = ['Saturn', 'Jupiter', 'Mars', 'Sun', 'Venus', 'Mercury', 'Moon'];
// Day-of-week ruler (0=Sunday .. 6=Saturday)
export const DAY_RULERS = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'];

export const DEFAULT_FIXED_STARS = [
  'Algol', 'Alcyone', 'Aldebaran', 'Rigel', 'Capella', 'Betelgeuse',
  'Sirius', 'Castor', 'Pollux', 'Procyon', 'Regulus', 'Spica',
  'Arcturus', 'Antares', 'Vega', 'Altair', 'Fomalhaut', 'Deneb',
  'Scheat', 'Alpheratz', 'Zubenelgenubi', 'Zubeneschamali', 'Acrux', 'Polaris',
];

export function norm360(deg) {
  let d = deg % 360;
  if (d < 0) d += 360;
  return d;
}

export function angularDiff(a, b) {
  let d = Math.abs(norm360(a) - norm360(b));
  if (d > 180) d = 360 - d;
  return d;
}

export function signedAngleDiff(a, b) {
  let d = (norm360(a) - norm360(b)) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

export function formatDeg(deg) {
  const n = norm360(deg);
  const signIdx = Math.floor(n / 30);
  const inSign = n - signIdx * 30;
  let d = Math.floor(inSign);
  const mFull = (inSign - d) * 60;
  let m = Math.floor(mFull);
  let s = Math.round((mFull - m) * 60);
  if (s >= 60) { s -= 60; m += 1; }
  if (m >= 60) { m -= 60; d += 1; }
  const finalSign = SIGNS[(signIdx + Math.floor(d / 30)) % 12];
  d = d % 30;
  return {
    longitude: Number(n.toFixed(6)),
    signIdx: finalSign.idx,
    sign: finalSign.ru,
    signEn: finalSign.en,
    signCode: finalSign.code,
    degree: d,
    minute: m,
    second: s,
    formatted: `${d}°${String(m).padStart(2, '0')}'${String(s).padStart(2, '0')}" ${finalSign.ru}`,
  };
}

export function formatOrb(deg) {
  const a = Math.abs(deg);
  let d = Math.floor(a);
  const mFull = (a - d) * 60;
  let m = Math.floor(mFull);
  let s = Math.round((mFull - m) * 60);
  if (s >= 60) { s -= 60; m += 1; }
  if (m >= 60) { m -= 60; d += 1; }
  return `${d}°${String(m).padStart(2, '0')}'${String(s).padStart(2, '0')}"`;
}

export function findHouse(lon, cusps) {
  const x = norm360(lon);
  for (let i = 0; i < 12; i++) {
    const start = norm360(cusps[i]);
    const end = norm360(cusps[(i + 1) % 12]);
    if (start < end) {
      if (x >= start && x < end) return i + 1;
    } else {
      if (x >= start || x < end) return i + 1;
    }
  }
  return 1;
}

export function parseCoord(str, isLat) {
  if (typeof str === 'number') return str;
  const s = String(str).trim().replace(',', '.');
  const m = s.match(/^([+-]?)(\d+(?:\.\d+)?)\s*([nNsSeEwWсСюЮвВзЗ°dD])\s*(\d+(?:\.\d+)?)?[''′]?\s*(\d+(?:\.\d+)?)?[""″]?$/);
  if (m) {
    const signChar = m[3].toLowerCase();
    let val = parseFloat(m[2]) + (m[4] ? parseFloat(m[4]) / 60 : 0) + (m[5] ? parseFloat(m[5]) / 3600 : 0);
    if (m[1] === '-' || signChar === 's' || signChar === 'w' || signChar === 'ю' || signChar === 'з') {
      val = -val;
    }
    return val;
  }
  const num = Number(s);
  if (!Number.isNaN(num)) return num;
  throw new Error(`Invalid ${isLat ? 'latitude' : 'longitude'}: ${str}`);
}

export function formatCoordZet(deg, isLat) {
  const neg = deg < 0;
  const abs = Math.abs(deg);
  let d = Math.floor(abs);
  let m = Math.round((abs - d) * 60);
  if (m >= 60) { m -= 60; d += 1; }
  const dir = isLat ? (neg ? 's' : 'n') : (neg ? 'w' : 'e');
  return `${d}${dir}${String(m).padStart(2, '0')}`;
}

export function parseTzOffset(tz) {
  if (typeof tz === 'number') return tz;
  if (tz == null || tz === '') return 0;
  const s = String(tz).trim().replace(/^GMT/i, '').replace(/^UTC/i, '').trim();
  if (!s) return 0;
  const m = s.match(/^([+-]?)(\d+)(?::(\d+))?(?::(\d+))?$/);
  if (!m) {
    const n = Number(s);
    if (!Number.isNaN(n)) return n;
    return null; // might be an IANA timezone name
  }
  const sign = m[1] === '-' ? -1 : 1;
  const h = parseInt(m[2], 10);
  const min = m[3] ? parseInt(m[3], 10) : 0;
  const sec = m[4] ? parseInt(m[4], 10) : 0;
  return sign * (h + min / 60 + sec / 3600);
}

export function formatTzOffset(hours) {
  const sign = hours < 0 ? '-' : '+';
  const abs = Math.abs(hours);
  const h = Math.floor(abs);
  const m = Math.round((abs - h) * 60);
  return m === 0 ? `${sign}${h}` : `${sign}${h}:${String(m).padStart(2, '0')}`;
}

export function resolveTzOffsetForDate(tz, dateStr, timeStr = '12:00') {
  const num = parseTzOffset(tz);
  if (num !== null) return { offsetHours: num, source: 'explicit' };
  // Try IANA timezone via built-in Intl.DateTimeFormat
  try {
    const [y, mo, d] = parseDateParts(dateStr);
    const [hh, mm, ss] = parseTimeParts(timeStr);
    const approxUtc = new Date(Date.UTC(y, mo - 1, d, hh, mm, ss));
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: String(tz),
      timeZoneName: 'longOffset',
    });
    const parts = fmt.formatToParts(approxUtc);
    const tzName = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT';
    const parsed = parseTzOffset(tzName);
    if (parsed !== null) {
      return { offsetHours: parsed, source: `iana:${tz}` };
    }
  } catch {
    // ignore
  }
  throw new Error(`Invalid timezone offset or IANA name: ${tz}`);
}

export function parseDateParts(dateStr) {
  const s = String(dateStr).trim();
  // YYYY-MM-DD
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)];
  // DD.MM.YYYY
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (m) return [parseInt(m[3], 10), parseInt(m[2], 10), parseInt(m[1], 10)];
  // DD/MM/YYYY
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return [parseInt(m[3], 10), parseInt(m[2], 10), parseInt(m[1], 10)];
  throw new Error(`Invalid date format (expected YYYY-MM-DD or DD.MM.YYYY): ${dateStr}`);
}

export function parseTimeParts(timeStr) {
  if (!timeStr && timeStr !== 0) return [12, 0, 0];
  const s = String(timeStr).trim();
  const m = s.match(/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?$/);
  if (!m) throw new Error(`Invalid time format (expected HH:MM or HH:MM:SS): ${timeStr}`);
  return [parseInt(m[1], 10), parseInt(m[2], 10), m[3] ? parseFloat(m[3]) : 0];
}

export function jdToIso(jd, tzOffsetHours = 0) {
  // Unix epoch JD = 2440587.5
  const ms = (jd - 2440587.5) * 86400000 + tzOffsetHours * 3600000;
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  const y = d.getUTCFullYear();
  const mo = pad(d.getUTCMonth() + 1);
  const da = pad(d.getUTCDate());
  const h = pad(d.getUTCHours());
  const mi = pad(d.getUTCMinutes());
  const s = pad(d.getUTCSeconds());
  return `${y}-${mo}-${da} ${h}:${mi}:${s}${tzOffsetHours === 0 ? ' UTC' : ` (GMT${formatTzOffset(tzOffsetHours)})`}`;
}

export function resolveBody(name) {
  if (!name) return null;
  if (BODY_BY_KEY[name]) return BODY_BY_KEY[name];
  const lo = String(name).trim().toLowerCase();
  for (const b of BODIES) {
    if (b.key.toLowerCase() === lo || b.code.toLowerCase() === lo || b.ru.toLowerCase() === lo || b.en.toLowerCase() === lo) {
      return b;
    }
  }
  return null;
}

export function readCp1251(filePath) {
  return CP1251;
}
