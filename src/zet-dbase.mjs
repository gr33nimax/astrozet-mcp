import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  ZET9_DIR, CP1251, parseCoord, parseTzOffset, formatCoordZet, formatTzOffset,
  parseDateParts, parseTimeParts,
} from './constants.mjs';

const DBASE_DIR = path.join(ZET9_DIR, 'DBase');
const CHARTS_DIR = path.join(ZET9_DIR, 'Charts');

// Windows-1251 encoder for writing .zbs / chart.dat cleanly without external iconv
const CP1251_ENCODE_MAP = (() => {
  const map = new Map();
  for (let b = 0; b < 256; b++) {
    const ch = CP1251.decode(Uint8Array.from([b]));
    if (!map.has(ch)) map.set(ch, b);
  }
  return map;
})();

export function encodeCp1251(str) {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    bytes[i] = CP1251_ENCODE_MAP.get(ch) ?? 0x3F; // '?'
  }
  return Buffer.from(bytes);
}

export function listDatabases() {
  if (!fs.existsSync(DBASE_DIR)) return [];
  return fs.readdirSync(DBASE_DIR)
    .filter((f) => f.toLowerCase().endsWith('.zbs'))
    .map((f) => {
      const full = path.join(DBASE_DIR, f);
      const stat = fs.statSync(full);
      const count = parseZbsFile(full).length;
      return {
        name: f.replace(/\.zbs$/i, ''),
        file: f,
        path: full,
        sizeBytes: stat.size,
        chartCount: count,
      };
    });
}

export function parseZbsLine(line, idx = 0) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('//')) return null;
  const cols = trimmed.split(';').map((c) => c.trim());
  if (cols.length < 7) return null;
  const [name, dateStr, timeStr, tzStr, place, latStr, lonStr, gender = '', comment = ''] = cols;
  if (!dateStr || !latStr || !lonStr) return null;
  let lat, lon, tzOffset, dateIso, timeNorm;
  try {
    lat = parseCoord(latStr, true);
    lon = parseCoord(lonStr, false);
    tzOffset = parseTzOffset(tzStr) ?? 0;
    const [y, mo, d] = parseDateParts(dateStr);
    const [h, mi, s] = parseTimeParts(timeStr);
    dateIso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    timeNorm = s
      ? `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(Math.floor(s)).padStart(2, '0')}`
      : `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
  } catch {
    return null;
  }
  return {
    index: idx,
    name,
    date: dateIso,
    dateRaw: dateStr,
    time: timeNorm,
    timeRaw: timeStr,
    tz: formatTzOffset(tzOffset),
    tzOffsetHours: tzOffset,
    place,
    lat: Number(lat.toFixed(6)),
    lon: Number(lon.toFixed(6)),
    latRaw: latStr,
    lonRaw: lonStr,
    gender,
    comment,
  };
}

export function parseZbsFile(filePath) {
  const buf = fs.readFileSync(filePath);
  const text = CP1251.decode(buf);
  const lines = text.split(/\r?\n/);
  const charts = [];
  for (let i = 0; i < lines.length; i++) {
    const c = parseZbsLine(lines[i], charts.length);
    if (c) charts.push(c);
  }
  return charts;
}

function resolveDbPath(dbName = '!Текущая') {
  const clean = dbName.endsWith('.zbs') ? dbName : `${dbName}.zbs`;
  return path.join(DBASE_DIR, clean);
}

export function listCharts(dbName = '!Текущая', query = '') {
  const filePath = resolveDbPath(dbName);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Database not found: ${filePath}`);
  }
  const all = parseZbsFile(filePath);
  if (!query) return all;
  const q = query.toLowerCase();
  return all.filter((c) => c.name.toLowerCase().includes(q) || c.place.toLowerCase().includes(q) || c.comment.toLowerCase().includes(q));
}

export function getChart(nameOrQuery, dbName) {
  const dbs = dbName ? [dbName] : listDatabases().map((d) => d.name);
  const q = String(nameOrQuery).trim().toLowerCase();
  for (const db of dbs) {
    const charts = listCharts(db);
    const exact = charts.find((c) => c.name.toLowerCase() === q);
    if (exact) return { database: db, ...exact };
    const partial = charts.find((c) => c.name.toLowerCase().includes(q));
    if (partial) return { database: db, ...partial };
  }
  throw new Error(`Chart not found: ${nameOrQuery}`);
}

export function formatZbsLine(chart) {
  const [y, mo, d] = parseDateParts(chart.date);
  const [h, mi, s] = parseTimeParts(chart.time || '12:00');
  const dateZet = `${d}.${String(mo).padStart(2, '0')}.${y}`;
  const timeZet = s
    ? `${h}:${String(mi).padStart(2, '0')}:${String(Math.floor(s)).padStart(2, '0')}`
    : `${h}:${String(mi).padStart(2, '0')}`;
  const tzHours = chart.tzOffsetHours ?? parseTzOffset(chart.tz) ?? 0;
  const tzZet = formatTzOffset(tzHours);
  const latZet = formatCoordZet(chart.lat, true);
  const lonZet = formatCoordZet(chart.lon, false);
  const gender = chart.gender || '';
  const comment = chart.comment || '';
  const place = chart.place || '';
  return `${chart.name}; ${dateZet}; ${timeZet}; ${tzZet}; ${place}; ${latZet}; ${lonZet}; ${gender}; ${comment};`;
}

export function saveChart(chart, dbName = '!Текущая') {
  if (!fs.existsSync(DBASE_DIR)) fs.mkdirSync(DBASE_DIR, { recursive: true });
  const filePath = resolveDbPath(dbName);
  const line = formatZbsLine(chart) + '\r\n';
  fs.appendFileSync(filePath, encodeCp1251(line));
  return {
    saved: true,
    database: dbName,
    path: filePath,
    line: line.trim(),
  };
}

export function openInZet(chart) {
  if (!fs.existsSync(CHARTS_DIR)) fs.mkdirSync(CHARTS_DIR, { recursive: true });
  const chartDatPath = path.join(CHARTS_DIR, 'chart.dat');
  const line = formatZbsLine(chart) + '\r\n';
  fs.writeFileSync(chartDatPath, encodeCp1251(line));
  const zetExe = path.join(ZET9_DIR, 'zet.exe');
  if (!fs.existsSync(zetExe)) {
    throw new Error(`zet.exe not found at ${zetExe}`);
  }
  const child = spawn(zetExe, ['/RunD'], {
    cwd: ZET9_DIR,
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();
  return {
    launched: true,
    chartDatPath,
    command: `"${zetExe}" /RunD`,
    line: line.trim(),
    pid: child.pid,
  };
}
