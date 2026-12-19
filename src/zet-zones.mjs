import fs from 'node:fs';
import path from 'node:path';
import { ZET9_DIR, CP1251, parseDateParts, parseTimeParts, formatTzOffset } from './constants.mjs';

const ZONES_DIR = path.join(ZET9_DIR, 'Zones');
// Reverse-engineered 7-byte repeating additive key in C:\ZET 9\Zones\tables.dat
// Each zone table consists of 32-byte records starting at record index r0 from zones.dat.
// Record k (0-based within the zone), byte i (0..31):
//   plain[i] = (raw[(r0 + k) * 32 + i] - KEY[(3 + k + i) % 7] + 0x20) & 0xFF
const ZONE_KEY = [0x01, 0x06, 0x09, 0x11, 0x09, 0x0d, 0x04];

const MONTH_MAP = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

let metaCache = null;
const decodedZoneCache = new Map();

export function normalizeZoneCode(rawCode) {
  if (!rawCode) return '';
  const s = String(rawCode).slice(0, 2);
  if (s.length === 2 && s[0] === ' ' && s[1] !== ' ') {
    return '0' + s[1];
  }
  return s;
}

function loadMeta() {
  if (metaCache) return metaCache;
  const idxPath = path.join(ZONES_DIR, 'index.dat');
  const zPath = path.join(ZONES_DIR, 'zones.dat');
  const tPath = path.join(ZONES_DIR, 'tables.dat');
  if (!fs.existsSync(idxPath) || !fs.existsSync(zPath) || !fs.existsSync(tPath)) {
    metaCache = { available: false, byCode: new Map(), indexLines: [], starts: [], ends: [], tables: null };
    return metaCache;
  }
  const indexLines = CP1251.decode(fs.readFileSync(idxPath))
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  const zBuf = fs.readFileSync(zPath);
  const count = Math.floor(zBuf.length / 4);
  const ends = new Uint32Array(count);
  const starts = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    ends[i] = zBuf.readUInt32LE(i * 4);
    starts[i] = i === 0 ? 0 : ends[i - 1];
  }
  const byCode = new Map();
  for (let i = 0; i < Math.min(indexLines.length, count); i++) {
    const code = indexLines[i].slice(0, 2);
    byCode.set(code, i);
  }
  const tables = fs.readFileSync(tPath);
  metaCache = { available: true, byCode, indexLines, starts, ends, tables, zoneCount: count };
  return metaCache;
}

export function getZonesStats() {
  const meta = loadMeta();
  return {
    available: meta.available,
    zoneCount: meta.zoneCount || 0,
    indexCount: meta.indexLines.length,
    tablesBytes: meta.tables ? meta.tables.length : 0,
  };
}

function parseOffsetStr(str) {
  const m = str.match(/^([+-])(\d{2}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  const sign = m[1] === '-' ? -1 : 1;
  return sign * (parseInt(m[2], 10) + parseInt(m[3], 10) / 60 + parseInt(m[4], 10) / 3600);
}

function parseTransitionLine(line) {
  // Format: "27 Mar 2011 02:00     +04:00:00 "
  //         "06 Nov 1927 02:00 OZD1 +12:30:00"
  const m = line.match(/^(\d{2})\s+([A-Za-z]{3})\s+(\d{4})\s+(\d{2}):(\d{2})\s+(.*?)\s*([+-]\d{2}:\d{2}:\d{2})\s*$/);
  if (!m) return null;
  const day = parseInt(m[1], 10);
  const month = MONTH_MAP[m[2].toLowerCase()];
  const year = parseInt(m[3], 10);
  const hour = parseInt(m[4], 10);
  const minute = parseInt(m[5], 10);
  const abbr = m[6].trim();
  const offsetHours = parseOffsetStr(m[7]);
  if (!month || offsetHours === null) return null;
  const sortKey = year * 100000000 + month * 1000000 + day * 10000 + hour * 100 + minute;
  const dateIso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const timeIso = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return {
    year, month, day, hour, minute,
    date: dateIso,
    time: timeIso,
    abbr,
    offsetRaw: m[7],
    offsetHours,
    sortKey,
  };
}

export function getZoneTable(rawCode) {
  const code = normalizeZoneCode(rawCode);
  if (!code) return null;
  if (decodedZoneCache.has(code)) return decodedZoneCache.get(code);

  const meta = loadMeta();
  if (!meta.available) return null;
  const zi = meta.byCode.get(code);
  if (zi === undefined) return null;

  const r0 = meta.starts[zi];
  const r1 = meta.ends[zi];
  const lines = [];
  const rawBuf = Buffer.alloc(32);

  for (let k = 0; k < r1 - r0; k++) {
    const off = (r0 + k) * 32;
    for (let i = 0; i < 32; i++) {
      rawBuf[i] = (meta.tables[off + i] - ZONE_KEY[(3 + k + i) % 7] + 0x20) & 0xFF;
    }
    lines.push(CP1251.decode(rawBuf));
  }

  const header = (lines[0] || '').trim();
  const transitions = [];
  for (let i = 1; i < lines.length; i++) {
    const tr = parseTransitionLine(lines[i]);
    if (tr) transitions.push(tr);
  }
  const realTransitions = transitions.filter((t) => t.year < 9000);
  const lastReal = realTransitions.length > 0 ? realTransitions[realTransitions.length - 1] : null;

  const data = {
    code,
    zoneIndex: zi,
    indexTag: meta.indexLines[zi] || '',
    header,
    lastTransitionDate: lastReal ? lastReal.date : null,
    lastTransitionOffset: lastReal ? lastReal.offsetHours : null,
    transitions,
  };
  decodedZoneCache.set(code, data);
  return data;
}

export function resolveZetTimezone(zoneCode, dateStr, timeStr = '12:00', lonDeg = null) {
  const table = getZoneTable(zoneCode);
  if (!table || table.transitions.length === 0) return null;

  const [y, mo, d] = parseDateParts(dateStr);
  const [h, mi] = parseTimeParts(timeStr);
  const targetKey = y * 100000000 + mo * 1000000 + d * 10000 + h * 100 + mi;

  let active = table.transitions[0];
  for (const tr of table.transitions) {
    if (tr.year >= 9000) break;
    if (tr.sortKey <= targetKey) active = tr;
    else break;
  }

  // Handle LMT (Local Mean Time) when longitude is known
  let offsetHours = active.offsetHours;
  let isLmt = false;
  if (active.abbr === 'LMT' && offsetHours === 0 && lonDeg !== null) {
    offsetHours = lonDeg / 15;
    isLmt = true;
  }

  const isAfterLastTransition = Boolean(
    table.lastTransitionDate && targetKey > (
      parseInt(table.lastTransitionDate.slice(0, 4), 10) * 100000000 +
      parseInt(table.lastTransitionDate.slice(5, 7), 10) * 1000000 +
      parseInt(table.lastTransitionDate.slice(8, 10), 10) * 10000 + 2359
    )
  );

  return {
    code: table.code,
    indexTag: table.indexTag,
    header: table.header,
    offsetHours: Number(offsetHours.toFixed(6)),
    offsetFormatted: formatTzOffset(offsetHours),
    abbr: active.abbr,
    isLmt,
    ruleDate: active.date,
    ruleTime: active.time,
    lastTransitionDate: table.lastTransitionDate,
    isAfterLastTransition,
  };
}
