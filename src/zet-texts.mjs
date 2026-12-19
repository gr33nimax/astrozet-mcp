import fs from 'node:fs';
import path from 'node:path';
import { ZET9_DIR, CP1251 } from './constants.mjs';

const TXT_DIR = path.join(ZET9_DIR, 'LANGUAGE', 'Russian', 'Txt');
const fileCache = new Map();

export function listTexts() {
  if (!fs.existsSync(TXT_DIR)) return [];
  return fs.readdirSync(TXT_DIR)
    .filter((f) => f.toLowerCase().endsWith('.txt'))
    .map((f) => {
      const full = path.join(TXT_DIR, f);
      const stat = fs.statSync(full);
      const header = readTextHeader(full);
      return {
        file: f,
        sizeBytes: stat.size,
        title: header,
      };
    })
    .sort((a, b) => a.file.localeCompare(b.file, 'ru'));
}

function readTextHeader(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(512);
    const bytesRead = fs.readSync(fd, buf, 0, 512, 0);
    fs.closeSync(fd);
    const head = CP1251.decode(buf.subarray(0, bytesRead));
    const lines = head.split(/\r?\n/)
      .filter((l) => l.trim().startsWith('//'))
      .map((l) => l.replace(/^\/\/\s*/, '').trim())
      .filter(Boolean);
    return lines.slice(0, 2).join(' — ');
  } catch {
    return '';
  }
}

export function loadTextSections(fileName) {
  const fullPath = path.isAbsolute(fileName) ? fileName : path.join(TXT_DIR, fileName);
  if (!fs.existsSync(fullPath)) throw new Error(`Text library not found: ${fullPath}`);
  const stat = fs.statSync(fullPath);
  const hit = fileCache.get(fullPath);
  if (hit && hit.mtimeMs === stat.mtimeMs) return hit.sections;

  const text = CP1251.decode(fs.readFileSync(fullPath));
  const lines = text.split(/\r?\n/);
  const sections = [];
  let curKey = null;
  let curTitle = '';
  let curLines = [];

  const flush = () => {
    if (curKey !== null) {
      sections.push({
        key: curKey,
        title: curTitle,
        body: curLines.join('\n').trim(),
      });
    }
  };

  for (const line of lines) {
    const m = line.match(/^\s*\[([^\]]+)\]\s*(.*)$/);
    if (m) {
      flush();
      curKey = m[1].trim();
      curTitle = m[2].trim();
      curLines = [];
    } else if (curKey !== null) {
      curLines.push(line);
    }
  }
  flush();

  fileCache.set(fullPath, { mtimeMs: stat.mtimeMs, sections });
  return sections;
}

export function lookupInterpretation(fileName, key) {
  const sections = loadTextSections(fileName);
  const q = String(key).trim().toLowerCase();
  const exact = sections.find((s) => s.key.toLowerCase() === q);
  if (exact) return { file: fileName, matched: true, ...exact };
  // Handle reversed aspect keys like SOL.CNJ.MAR <-> MAR.CNJ.SOL
  const parts = q.split('.');
  if (parts.length === 3) {
    const rev = `${parts[2]}.${parts[1]}.${parts[0]}`;
    const exactRev = sections.find((s) => s.key.toLowerCase() === rev);
    if (exactRev) return { file: fileName, matched: true, ...exactRev };
  }
  // Partial match on key or title
  const partial = sections.filter((s) => s.key.toLowerCase().includes(q) || s.title.toLowerCase().includes(q)).slice(0, 5);
  return {
    file: fileName,
    matched: false,
    suggestions: partial.map((s) => ({ key: s.key, title: s.title })),
  };
}

export function searchInterpretations(query, fileFilter = '', limit = 10) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const files = listTexts().filter((t) => !fileFilter || t.file.toLowerCase().includes(fileFilter.toLowerCase()));
  const hits = [];
  for (const t of files) {
    let sections;
    try { sections = loadTextSections(t.file); } catch { continue; }
    for (const s of sections) {
      const hay = `${s.key} ${s.title} ${s.body}`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({
          file: t.file,
          key: s.key,
          title: s.title,
          excerpt: s.body.length > 600 ? s.body.slice(0, 600) + '…' : s.body,
        });
        if (hits.length >= limit) return hits;
      }
    }
  }
  return hits;
}

// Convenience helpers for standard ZET 9 library keys
const PLANET_NUM = {
  Sun: '01', Moon: '02', Mercury: '03', Venus: '04', Mars: '05',
  Jupiter: '06', Saturn: '07', Uranus: '08', Neptune: '09', Pluto: '10',
  MeanNode: '11', TrueNode: '11', Lilith: '12', Chiron: '13',
};

export function lookupSakoyanPlanetInSign(bodyKey, signIdx) {
  const pn = PLANET_NUM[bodyKey];
  if (!pn) return null;
  const key = `${pn}.${String(signIdx + 1).padStart(2, '0')}`;
  try { return lookupInterpretation('Sakoyan. Planet in sign.txt', key); } catch { return null; }
}

export function lookupSakoyanPlanetInHouse(bodyKey, house) {
  const pn = PLANET_NUM[bodyKey];
  if (!pn) return null;
  const key = `${pn}.${String(house).padStart(2, '0')}`;
  try { return lookupInterpretation('Sakoyan. Planet in house.txt', key); } catch { return null; }
}

export function lookupTransitText(transitTxtCode, aspectTxtCode, natalTxtCode, preferredFile = 'Globa. Transit.txt') {
  const key = `${transitTxtCode}.${aspectTxtCode}.${natalTxtCode}`;
  try {
    const r = lookupInterpretation(preferredFile, key);
    if (r.matched) return r;
  } catch { }
  if (preferredFile !== 'Transit - Business.txt') {
    try {
      const r2 = lookupInterpretation('Transit - Business.txt', key);
      if (r2.matched) return r2;
    } catch { }
  }
  return null;
}

export function lookupMoonDayText(day) {
  const k = String(day).padStart(2, '0');
  for (const cand of [String(day), k, `MD${k}`]) {
    try {
      const r = lookupInterpretation('Globa. Moon Days.txt', cand);
      if (r.matched) return r;
    } catch { }
  }
  return null;
}
