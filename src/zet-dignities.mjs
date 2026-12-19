import fs from 'node:fs';
import path from 'node:path';
import { ZET9_DIR, CP1251, SIGNS, norm360, angularDiff } from './constants.mjs';

// ZET 9 classic planet numbering: 1=Sun, 2=Moon, 3=Mercury, 4=Venus, 5=Mars, 6=Jupiter, 7=Saturn
const ZET_NUM_TO_PLANET = {
  1: 'Sun',
  2: 'Moon',
  3: 'Mercury',
  4: 'Venus',
  5: 'Mars',
  6: 'Jupiter',
  7: 'Saturn',
};

const RU_NAME = {
  Sun: 'Солнце',
  Moon: 'Луна',
  Mercury: 'Меркурий',
  Venus: 'Венера',
  Mars: 'Марс',
  Jupiter: 'Юпитер',
  Saturn: 'Сатурн',
};

const cache = new Map();

export function listDignityTables() {
  const files = fs.readdirSync(ZET9_DIR);
  return {
    terms: files.filter((f) => f.toLowerCase().endsWith('.ter')),
    triplicities: files.filter((f) => f.toLowerCase().endsWith('.trr')),
    decans: files.filter((f) => f.toLowerCase().endsWith('.dec')),
  };
}

export function loadTermsTable(fileName = 'Ptolemy.ter') {
  const clean = fileName.endsWith('.ter') ? fileName : `${fileName}.ter`;
  const filePath = path.join(ZET9_DIR, clean);
  if (cache.has(filePath)) return cache.get(filePath);
  const text = CP1251.decode(fs.readFileSync(filePath));
  const entries = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split('//')[0].trim();
    if (!line) continue;
    const m = line.match(/^(\d+(?:\.\d+)?)\s*[,;]\s*(\d+)$/);
    if (!m) continue;
    entries.push({
      endDeg: parseFloat(m[1]),
      planet: ZET_NUM_TO_PLANET[parseInt(m[2], 10)] || null,
    });
  }
  cache.set(filePath, entries);
  return entries;
}

export function loadTriplicityTable(fileName = 'Ptolemy.trr') {
  const clean = fileName.endsWith('.trr') ? fileName : `${fileName}.trr`;
  const filePath = path.join(ZET9_DIR, clean);
  if (cache.has(filePath)) return cache.get(filePath);
  const text = CP1251.decode(fs.readFileSync(filePath));
  const map = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split('//')[0].trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts.length >= 3) {
      map[parts[0]] = {
        day: parts[1],
        night: parts[2],
        participating: parts[3] || null,
      };
    }
  }
  cache.set(filePath, map);
  return map;
}

export function loadDecansTable(fileName = 'Chaldean.dec') {
  const clean = fileName.endsWith('.dec') ? fileName : `${fileName}.dec`;
  const filePath = path.join(ZET9_DIR, clean);
  if (cache.has(filePath)) return cache.get(filePath);
  const text = CP1251.decode(fs.readFileSync(filePath)).trim();
  const nums = (text.match(/\d+/g) || []).map((n) => ZET_NUM_TO_PLANET[parseInt(n, 10)]).filter(Boolean);
  cache.set(filePath, nums);
  return nums;
}

export function getTermRuler(lon, tableName = 'Ptolemy.ter') {
  const deg = norm360(lon);
  const entries = loadTermsTable(tableName);
  for (const e of entries) {
    if (deg < e.endDeg) return e.planet;
  }
  return entries[entries.length - 1]?.planet || null;
}

export function getTriplicityRuler(lon, isDay, tableName = 'Ptolemy.trr') {
  const sign = SIGNS[Math.floor(norm360(lon) / 30)];
  const map = loadTriplicityTable(tableName);
  const row = map[sign.element];
  if (!row) return null;
  return isDay ? row.day : row.night;
}

export function getDecanRuler(lon, tableName = 'Chaldean.dec') {
  const deg = norm360(lon);
  const decanIdx = Math.floor(deg / 10); // 0..35
  const seq = loadDecansTable(tableName);
  if (seq.length === 0) return null;
  return seq[decanIdx % seq.length];
}

// Average daily speeds (deg/day) for swift/slow evaluation
const AVG_SPEED = {
  Sun: 0.9856,
  Moon: 13.176,
  Mercury: 1.383,
  Venus: 1.2,
  Mars: 0.524,
  Jupiter: 0.083,
  Saturn: 0.033,
};

export function evaluateDignities(bodies, houses, opts = {}) {
  const {
    termsTable = 'Ptolemy.ter',
    triplicityTable = 'Ptolemy.trr',
    decansTable = 'Chaldean.dec',
  } = opts;

  const sun = bodies.find((b) => b.key === 'Sun');
  // Sect: day chart if Sun is above the horizon (houses 7..12)
  const isDay = sun ? (sun.house >= 7 && sun.house <= 12) : true;
  const classical = new Set(['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn']);

  const rows = [];
  for (const b of bodies) {
    if (!classical.has(b.key)) continue;
    const sign = SIGNS[Math.floor(norm360(b.lon) / 30)];
    const termRuler = getTermRuler(b.lon, termsTable);
    const triplicityRuler = getTriplicityRuler(b.lon, isDay, triplicityTable);
    const decanRuler = getDecanRuler(b.lon, decansTable);

    // Classic Lilly scoring
    let score = 0;
    const essential = [];
    if (sign.ruler === b.key) { score += 5; essential.push('Обитель (+5)'); }
    if (sign.exalt === b.key) { score += 4; essential.push('Экзальтация (+4)'); }
    if (triplicityRuler === b.key) { score += 3; essential.push('Триплицитет (+3)'); }
    if (termRuler === b.key) { score += 2; essential.push('Терм (+2)'); }
    if (decanRuler === b.key) { score += 1; essential.push('Декан/фас (+1)'); }
    if (sign.detriment === b.key) { score -= 5; essential.push('Изгнание (-5)'); }
    if (sign.fall === b.key) { score -= 4; essential.push('Падение (-4)'); }
    if (essential.length === 0) essential.push('Перегрин (0)');

    // Accidental dignities
    const accidental = [];
    let accScore = 0;
    if ([1, 10].includes(b.house)) { accScore += 5; accidental.push(`Угловой дом ${b.house} (+5)`); }
    else if ([4, 7].includes(b.house)) { accScore += 4; accidental.push(`Угловой дом ${b.house} (+4)`); }
    else if ([2, 5, 8, 11].includes(b.house)) { accScore += 2; accidental.push(`Последующий дом ${b.house} (+2)`); }
    else if ([6, 12].includes(b.house)) { accScore -= 2; accidental.push(`Падающий дом ${b.house} (-2)`); }

    if (typeof b.speedLon === 'number') {
      const avg = AVG_SPEED[b.key];
      if (b.key !== 'Sun' && b.key !== 'Moon') {
        if (Math.abs(b.speedLon) < avg * 0.1) { accidental.push('Стационарная'); }
        else if (b.speedLon < 0) { accScore -= 5; accidental.push('Ретроградная (-5)'); }
        else if (b.speedLon > avg) { accScore += 2; accidental.push('Быстрая (+2)'); }
      }
    }

    if (sun && b.key !== 'Sun') {
      const sunDist = angularDiff(b.lon, sun.lon);
      if (sunDist <= 0.2833) { accScore += 5; accidental.push('Казими / в сердце Солнца (+5)'); }
      else if (sunDist <= 8.5) { accScore -= 5; accidental.push(`Сожжение (${sunDist.toFixed(1)}°) (-5)`); }
      else if (sunDist <= 17) { accScore -= 2; accidental.push(`Под лучами Солнца (${sunDist.toFixed(1)}°) (-2)`); }
    }

    rows.push({
      planet: b.key,
      planetRu: b.ru,
      sign: sign.ru,
      house: b.house,
      dispositor: RU_NAME[sign.ruler] || sign.ruler,
      termRuler: RU_NAME[termRuler] || termRuler,
      triplicityRuler: RU_NAME[triplicityRuler] || triplicityRuler,
      decanRuler: RU_NAME[decanRuler] || decanRuler,
      essential,
      essentialScore: score,
      accidental,
      accidentalScore: accScore,
      totalScore: score + accScore,
    });
  }

  // Mutual receptions (by domicile)
  const receptions = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      if (a.dispositor === b.planetRu && b.dispositor === a.planetRu) {
        receptions.push({ type: 'Взаимная рецепция по обители', planets: [a.planetRu, b.planetRu] });
      }
    }
  }

  // Almuten (highest essential score)
  const sorted = [...rows].sort((x, y) => y.totalScore - x.totalScore);
  return {
    sect: isDay ? 'День (дневная карта)' : 'Ночь (ночная карта)',
    tablesUsed: { termsTable, triplicityTable, decansTable },
    planets: rows,
    mutualReceptions: receptions,
    strongestPlanet: sorted[0]?.planetRu || null,
    weakestPlanet: sorted[sorted.length - 1]?.planetRu || null,
  };
}
