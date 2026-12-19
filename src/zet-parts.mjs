import fs from 'node:fs';
import path from 'node:path';
import { ZET9_DIR, CP1251, SIGNS, norm360, formatDeg, findHouse } from './constants.mjs';

const PARSES_DIR = path.join(ZET9_DIR, 'Parses');

const TOKEN_TO_BODY = {
  sun: 'Sun',
  sol: 'Sun',
  lun: 'Moon',
  mon: 'Moon',
  mer: 'Mercury',
  ven: 'Venus',
  mar: 'Mars',
  jup: 'Jupiter',
  sat: 'Saturn',
  ura: 'Uranus',
  nep: 'Neptune',
  plu: 'Pluto',
  nod: 'MeanNode',
  lil: 'Lilith',
  chi: 'Chiron',
};

export function listPartSets() {
  if (!fs.existsSync(PARSES_DIR)) return [];
  return fs.readdirSync(PARSES_DIR).filter((f) => f.toLowerCase().endsWith('.prs'));
}

export function loadPartSet(fileName = 'Parts.prs') {
  const clean = fileName.endsWith('.prs') ? fileName : `${fileName}.prs`;
  const filePath = path.join(PARSES_DIR, clean);
  if (!fs.existsSync(filePath)) throw new Error(`Part set not found: ${filePath}`);
  const text = CP1251.decode(fs.readFileSync(filePath));
  const parts = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    const cols = line.split(';');
    if (cols.length < 3) continue;
    const code = cols[0].trim();
    const name = cols[1].trim();
    const formula = cols[2].trim();
    const comment = (cols[3] || '').trim();
    if (!name || !formula || formula === '0') continue;
    parts.push({ code, name, formula, comment });
  }
  return parts;
}

function resolveTerm(token, bodyMap, cusps) {
  const t = token.trim().toLowerCase();
  if (/^\d+(?:\.\d+)?$/.test(t)) return parseFloat(t);
  // H1..H12 = house cusp
  const hm = t.match(/^h(\d{1,2})$/);
  if (hm) {
    const idx = parseInt(hm[1], 10) - 1;
    if (idx >= 0 && idx < 12) return cusps[idx];
  }
  // D1..D12 = ruler of house 1..12
  const dm = t.match(/^d(\d{1,2})$/);
  if (dm) {
    const idx = parseInt(dm[1], 10) - 1;
    if (idx >= 0 && idx < 12) {
      const sign = SIGNS[Math.floor(norm360(cusps[idx]) / 30)];
      const rulerKey = sign.ruler;
      if (bodyMap[rulerKey] !== undefined) return bodyMap[rulerKey];
    }
  }
  // AS / ASC / MC / IC / DS / DSC
  if (t === 'as' || t === 'asc') return cusps[0];
  if (t === 'ic') return cusps[3];
  if (t === 'ds' || t === 'dsc') return cusps[6];
  if (t === 'mc') return cusps[9];
  // Planet token
  const key = TOKEN_TO_BODY[t];
  if (key && bodyMap[key] !== undefined) return bodyMap[key];
  return null;
}

function evalSimpleExpr(expr, bodyMap, cusps) {
  // Supports sequences like A + B - C
  const tokens = expr.match(/[+-]?[^+-]+/g);
  if (!tokens) return null;
  let sum = 0;
  for (const raw of tokens) {
    const s = raw.trim();
    if (!s) continue;
    let sign = 1;
    let tok = s;
    if (tok.startsWith('+')) tok = tok.slice(1).trim();
    else if (tok.startsWith('-')) { sign = -1; tok = tok.slice(1).trim(); }
    const val = resolveTerm(tok, bodyMap, cusps);
    if (val === null) return null;
    sum += sign * val;
  }
  return sum;
}

export function evaluatePartFormula(formula, bodyMap, cusps, isDay) {
  // Replace [A-B] with day (A-B) or night (B-A) reversal
  let expanded = formula.replace(/\[([^\]]+)\]/g, (_, inner) => {
    const m = inner.trim().match(/^([A-Za-z0-9]+)\s*-\s*([A-Za-z0-9]+)$/);
    if (!m) return inner;
    return isDay ? `${m[1]}-${m[2]}` : `${m[2]}-${m[1]}`;
  });
  // Normalize signs like + - or - -
  expanded = expanded.replace(/\+\s*-/g, '-').replace(/-\s*-/g, '+').replace(/\+\s*\+/g, '+');
  const val = evalSimpleExpr(expanded, bodyMap, cusps);
  if (val === null || Number.isNaN(val)) return null;
  return norm360(val);
}

export function calculateParts(bodies, cusps, fileName = 'Parts.prs', limit = 40) {
  const bodyMap = {};
  for (const b of bodies) bodyMap[b.key] = b.lon;
  const sun = bodies.find((b) => b.key === 'Sun');
  const isDay = sun ? (sun.house >= 7 && sun.house <= 12) : true;

  const defs = loadPartSet(fileName);
  const results = [];
  for (const p of defs) {
    const lon = evaluatePartFormula(p.formula, bodyMap, cusps, isDay);
    if (lon === null) continue;
    const fmt = formatDeg(lon);
    results.push({
      name: p.name,
      formula: p.formula,
      longitude: fmt.longitude,
      formatted: fmt.formatted,
      sign: fmt.sign,
      house: findHouse(lon, cusps),
      comment: p.comment || undefined,
    });
    if (results.length >= limit) break;
  }
  return {
    partSet: fileName,
    sect: isDay ? 'day' : 'night',
    count: results.length,
    parts: results,
  };
}
