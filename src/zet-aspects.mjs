import fs from 'node:fs';
import path from 'node:path';
import { ZET9_DIR, CP1251, angularDiff, formatOrb, BODY_BY_KEY } from './constants.mjs';

const ASPECTS_DIR = path.join(ZET9_DIR, 'ASPECTS');

const EN_NAME_MAP = {
  0: 'Conjunction',
  30: 'Semi-sextile',
  36: 'Semi-quintile',
  40: 'Novile',
  45: 'Semi-square',
  60: 'Sextile',
  72: 'Quintile',
  90: 'Square',
  108: 'Sesquiquintile',
  120: 'Trine',
  135: 'Sesquiquadrate',
  144: 'Biquintile',
  150: 'Quincunx',
  180: 'Opposition',
};

const TXT_CODE_MAP = {
  0: 'CNJ',
  30: 'SSX',
  45: 'SSQ',
  60: 'SXT',
  72: 'QNT',
  90: 'SQR',
  120: 'TRN',
  135: 'SQQ',
  144: 'BQN',
  150: 'INC',
  180: 'OPP',
};

const cache = new Map();

export function loadAspectSet(name = 'Натал.a2') {
  const fileName = name.endsWith('.a2') ? name : `${name}.a2`;
  const filePath = path.join(ASPECTS_DIR, fileName);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Aspect set not found: ${filePath}`);
  }
  const stat = fs.statSync(filePath);
  const hit = cache.get(filePath);
  if (hit && hit.mtimeMs === stat.mtimeMs) return hit.aspects;

  const text = CP1251.decode(fs.readFileSync(filePath));
  const aspects = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    const cols = line.split(';');
    if (cols.length < 24) continue;
    const angle = parseFloat(cols[3]);
    if (Number.isNaN(angle)) continue;
    // Columns 4..26 are per-body orbs (23 columns total); last col is aspect score/weight
    const orbs = cols.slice(4, 27).map((v) => {
      const n = parseFloat(v);
      return Number.isNaN(n) ? 1.0 : n;
    });
    const score = parseFloat(cols[cols.length - 1]);
    const rounded = Math.round(angle * 100) / 100;
    aspects.push({
      name: cols[0].trim(),
      nameEn: EN_NAME_MAP[Math.round(angle)] || cols[0].trim(),
      txtCode: TXT_CODE_MAP[Math.round(angle)] || `A${Math.round(angle)}`,
      code: parseInt(cols[1], 10) || 0,
      major: cols[2].trim().toUpperCase() === 'M',
      angle: rounded,
      orbs,
      score: Number.isNaN(score) ? 0 : score,
    });
  }
  cache.set(filePath, { mtimeMs: stat.mtimeMs, aspects });
  return aspects;
}

export function getOrb(aspect, bodyA, bodyB, mode = 'average') {
  const defA = BODY_BY_KEY[bodyA.key];
  const defB = BODY_BY_KEY[bodyB.key];
  const idxA = defA?.a2Idx ?? 10;
  const idxB = defB?.a2Idx ?? 10;
  const orbA = aspect.orbs[idxA] ?? 1.0;
  const orbB = aspect.orbs[idxB] ?? 1.0;
  if (mode === 'max') return Math.max(orbA, orbB);
  if (mode === 'min') return Math.min(orbA, orbB);
  if (mode === 'first') return orbA;
  return (orbA + orbB) / 2;
}

export function findAspect(bodyA, bodyB, aspects, opts = {}) {
  const { majorOnly = false, orbMode = 'average', orbScale = 1.0, maxOrb = null } = opts;
  const diff = angularDiff(bodyA.lon, bodyB.lon);
  let best = null;
  for (const asp of aspects) {
    if (majorOnly && !asp.major) continue;
    let allowed = getOrb(asp, bodyA, bodyB, orbMode) * orbScale;
    if (maxOrb !== null) allowed = Math.min(allowed, maxOrb);
    const orb = Math.abs(diff - asp.angle);
    if (orb <= allowed) {
      if (!best || orb < best.orb) {
        // Determine applying vs separating using speeds if available
        let applying = null;
        if (typeof bodyA.speedLon === 'number' && typeof bodyB.speedLon === 'number') {
          const dt = 0.01; // ~14.4 min
          const futureDiff = angularDiff(bodyA.lon + bodyA.speedLon * dt, bodyB.lon + bodyB.speedLon * dt);
          const futureOrb = Math.abs(futureDiff - asp.angle);
          applying = futureOrb < orb;
        }
        best = {
          a: bodyA.key,
          aRu: bodyA.ru || bodyA.key,
          b: bodyB.key,
          bRu: bodyB.ru || bodyB.key,
          aspect: asp.name,
          aspectEn: asp.nameEn,
          txtCode: asp.txtCode,
          angle: asp.angle,
          major: asp.major,
          exactAngle: Number(diff.toFixed(6)),
          exactAngleFormatted: formatOrb(diff),
          orb: Number(orb.toFixed(6)),
          orbFormatted: formatOrb(orb),
          allowedOrb: Number(allowed.toFixed(2)),
          applying,
          score: asp.score,
        };
      }
    }
  }
  return best;
}

export function findNatalAspects(bodies, aspectSetName = 'Натал.a2', opts = {}) {
  const aspects = loadAspectSet(aspectSetName);
  const found = [];
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const hit = findAspect(bodies[i], bodies[j], aspects, opts);
      if (hit) found.push(hit);
    }
  }
  found.sort((x, y) => x.orb - y.orb);
  return found;
}

export function findCrossAspects(listA, listB, aspectSetName = 'Транзит.a2', opts = {}) {
  const aspects = loadAspectSet(aspectSetName);
  const found = [];
  for (const a of listA) {
    for (const b of listB) {
      const hit = findAspect(a, b, aspects, opts);
      if (hit) found.push(hit);
    }
  }
  found.sort((x, y) => x.orb - y.orb);
  return found;
}

export function detectPatterns(bodies, natalAspects) {
  const patterns = [];
  const mainKeys = new Set(['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto']);
  const mainBodies = bodies.filter((b) => mainKeys.has(b.key));

  // Stelliums: 3+ main planets in the same sign
  const bySign = new Map();
  for (const b of mainBodies) {
    const s = Math.floor(((b.lon % 360) + 360) % 360 / 30);
    if (!bySign.has(s)) bySign.set(s, []);
    bySign.get(s).push(b.ru || b.key);
  }
  for (const [signIdx, list] of bySign.entries()) {
    if (list.length >= 3) {
      patterns.push({ type: 'Стеллиум (знак)', signIdx, planets: list });
    }
  }

  // Helper to check major aspect between two keys
  const hasAsp = (k1, k2, angle) =>
    natalAspects.some((a) => a.angle === angle && ((a.a === k1 && a.b === k2) || (a.a === k2 && a.b === k1)));

  const keys = mainBodies.map((b) => b.key);
  const nameOf = (k) => mainBodies.find((b) => b.key === k)?.ru || k;

  // Grand Trine
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      if (!hasAsp(keys[i], keys[j], 120)) continue;
      for (let k = j + 1; k < keys.length; k++) {
        if (hasAsp(keys[i], keys[k], 120) && hasAsp(keys[j], keys[k], 120)) {
          patterns.push({ type: 'Большой тригон', planets: [nameOf(keys[i]), nameOf(keys[j]), nameOf(keys[k])] });
        }
      }
    }
  }

  // T-Square
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      if (!hasAsp(keys[i], keys[j], 180)) continue;
      for (let k = 0; k < keys.length; k++) {
        if (k === i || k === j) continue;
        if (hasAsp(keys[i], keys[k], 90) && hasAsp(keys[j], keys[k], 90)) {
          patterns.push({ type: 'Тау-квадрат', apex: nameOf(keys[k]), opposition: [nameOf(keys[i]), nameOf(keys[j])] });
        }
      }
    }
  }

  // Grand Cross
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      if (!hasAsp(keys[i], keys[j], 180)) continue;
      for (let k = i + 1; k < keys.length; k++) {
        if (k === j) continue;
        for (let l = k + 1; l < keys.length; l++) {
          if (l === j) continue;
          if (hasAsp(keys[k], keys[l], 180) && hasAsp(keys[i], keys[k], 90) && hasAsp(keys[j], keys[k], 90)) {
            patterns.push({ type: 'Большой крест', planets: [nameOf(keys[i]), nameOf(keys[j]), nameOf(keys[k]), nameOf(keys[l])] });
          }
        }
      }
    }
  }

  // Yod (Finger of God): sextile + two quincunxes
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      if (!hasAsp(keys[i], keys[j], 60)) continue;
      for (let k = 0; k < keys.length; k++) {
        if (k === i || k === j) continue;
        if (hasAsp(keys[i], keys[k], 150) && hasAsp(keys[j], keys[k], 150)) {
          patterns.push({ type: 'Йод (Перст судьбы)', apex: nameOf(keys[k]), base: [nameOf(keys[i]), nameOf(keys[j])] });
        }
      }
    }
  }

  return patterns;
}
