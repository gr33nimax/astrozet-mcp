import { sweph } from './sweph-client.mjs';
import {
  BODIES, BODY_BY_KEY, DEFAULT_NATAL_BODIES, DEFAULT_FIXED_STARS, SIGNS, HOUSE_SYSTEMS,
  CHALDEAN_ORDER, DAY_RULERS, SEFLG_SWIEPH, SEFLG_SPEED, SE_CALC_RISE, SE_CALC_SET,
  norm360, angularDiff, signedAngleDiff, formatDeg, formatOrb, findHouse,
  parseDateParts, parseTimeParts, parseCoord, resolveTzOffsetForDate, jdToIso, resolveBody,
} from './constants.mjs';
import { getChart } from './zet-dbase.mjs';
import { searchCity } from './zet-atlas.mjs';
import { resolveZetTimezone } from './zet-zones.mjs';
import { loadAspectSet, findNatalAspects, findCrossAspects, detectPatterns, getOrb } from './zet-aspects.mjs';
import { evaluateDignities } from './zet-dignities.mjs';
import { calculateParts } from './zet-parts.mjs';
import { lookupSakoyanPlanetInSign, lookupSakoyanPlanetInHouse, lookupTransitText, lookupMoonDayText } from './zet-texts.mjs';

const TROPICAL_YEAR = 365.24219878;

export async function resolveChartInput(input) {
  if (!input) throw new Error('Chart input is required');
  if (typeof input === 'string') {
    const c = getChart(input);
    return {
      name: c.name,
      date: c.date,
      time: c.time,
      tzOffsetHours: c.tzOffsetHours,
      tzSource: `dbase:${c.database}`,
      place: c.place,
      lat: c.lat,
      lon: c.lon,
      gender: c.gender,
      comment: c.comment,
    };
  }
  if (input.chartName) {
    const c = getChart(input.chartName, input.database);
    return {
      name: c.name,
      date: c.date,
      time: c.time,
      tzOffsetHours: c.tzOffsetHours,
      tzSource: `dbase:${c.database}`,
      place: c.place,
      lat: c.lat,
      lon: c.lon,
      gender: c.gender,
      comment: c.comment,
    };
  }
  if (!input.date) throw new Error('Provide either chartName or date (YYYY-MM-DD / DD.MM.YYYY)');
  let lat = input.lat !== undefined ? parseCoord(input.lat, true) : null;
  let lon = input.lon !== undefined ? parseCoord(input.lon, false) : null;
  let place = input.place || input.city || '';
  let suggestedTz = null;
  let zoneCode = null;

  if ((lat === null || lon === null) && place) {
    const found = searchCity(place, 1);
    if (found.results.length > 0) {
      const city = found.results[0];
      lat = city.lat;
      lon = city.lon;
      place = `${city.nameRu || city.nameEn}, ${city.countryRu}`;
      suggestedTz = city.suggestedIanaTz;
      zoneCode = city.zoneCode;
    } else {
      throw new Error(`City not found in ZET 9 ATLAS: ${place}. Provide lat/lon explicitly.`);
    }
  }
  if (lat === null) lat = 55.75;
  if (lon === null) lon = 37.5833;

  const time = input.time || '12:00';
  let tzOffsetHours = 0;
  let tzSource = 'default-utc';
  let tzWarning = null;
  if (input.tz !== undefined && input.tz !== null && input.tz !== '') {
    const r = resolveTzOffsetForDate(input.tz, input.date, time);
    tzOffsetHours = r.offsetHours;
    tzSource = r.source;
  } else if (input.tzOffsetHours !== undefined && input.tzOffsetHours !== null) {
    tzOffsetHours = Number(input.tzOffsetHours);
    tzSource = 'explicit';
  } else if (zoneCode) {
    const zetTz = resolveZetTimezone(zoneCode, input.date, time, lon);
    if (zetTz && !zetTz.isAfterLastTransition) {
      tzOffsetHours = zetTz.offsetHours;
      tzSource = `zet9-zones:${zetTz.indexTag}`;
    } else if (suggestedTz) {
      const r = resolveTzOffsetForDate(suggestedTz, input.date, time);
      tzOffsetHours = r.offsetHours;
      tzSource = `iana-after-zet-table:${suggestedTz}`;
      if (zetTz && zetTz.offsetHours !== tzOffsetHours) {
        tzWarning = `Таблица ZET 9 (${zetTz.indexTag}) заканчивается ${zetTz.lastTransitionDate} (там ${zetTz.offsetFormatted}); использован актуальный IANA ${suggestedTz}.`;
      }
    } else if (zetTz) {
      tzOffsetHours = zetTz.offsetHours;
      tzSource = `zet9-zones:${zetTz.indexTag}`;
    }
  } else if (suggestedTz) {
    const r = resolveTzOffsetForDate(suggestedTz, input.date, time);
    tzOffsetHours = r.offsetHours;
    tzSource = r.source;
  }

  return {
    name: input.name || place || 'Chart',
    date: input.date,
    time,
    tzOffsetHours,
    tzSource,
    ...(tzWarning ? { tzWarning } : {}),
    place,
    lat: Number(lat.toFixed(6)),
    lon: Number(lon.toFixed(6)),
    gender: input.gender || '',
    comment: input.comment || '',
  };
}

export async function toJdUt(dateStr, timeStr = '12:00', tzOffsetHours = 0) {
  const [y, mo, d] = parseDateParts(dateStr);
  const [h, mi, s] = parseTimeParts(timeStr);
  const localHours = h + mi / 60 + s / 3600;
  const utHours = localHours - tzOffsetHours;
  return await sweph.julday(y, mo, d, utHours, 1);
}

export async function calculateBodiesAtJd(jd, bodyKeys = DEFAULT_NATAL_BODIES, cusps = null) {
  const defs = bodyKeys
    .map((k) => resolveBody(k))
    .filter(Boolean);
  const ipls = defs.map((d) => d.seId);
  const [row] = await sweph.batchCalc(ipls, [jd], SEFLG_SWIEPH | SEFLG_SPEED);
  const result = [];
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i];
    const p = row[i];
    if (!p || Number.isNaN(p.lon)) continue;
    const fmt = formatDeg(p.lon);
    const signObj = SIGNS[fmt.signIdx];
    result.push({
      key: d.key,
      code: d.code,
      txtCode: d.txtCode,
      ru: d.ru,
      en: d.en,
      lon: fmt.longitude,
      lat: Number(p.lat.toFixed(6)),
      speedLon: Number(p.speedLon.toFixed(6)),
      retrograde: d.key !== 'Sun' && d.key !== 'Moon' && p.speedLon < 0,
      signIdx: fmt.signIdx,
      sign: fmt.sign,
      signEn: fmt.signEn,
      element: signObj.element,
      modality: signObj.modality,
      degree: fmt.degree,
      minute: fmt.minute,
      second: fmt.second,
      formatted: fmt.formatted,
      house: cusps ? findHouse(fmt.longitude, cusps) : null,
    });
  }
  return result;
}

export async function calculateNatal(input, opts = {}) {
  const chart = await resolveChartInput(input);
  const jd = await toJdUt(chart.date, chart.time, chart.tzOffsetHours);
  const houseSystem = (opts.houseSystem || 'P').toUpperCase();
  const bodyKeys = opts.bodies || DEFAULT_NATAL_BODIES;
  const aspectSet = opts.aspectSet || 'Натал.a2';
  const includeInterpretations = Boolean(opts.includeInterpretations);
  const includeParts = Boolean(opts.includeParts);
  const includeStars = Boolean(opts.includeStars);

  const housesData = await sweph.houses(jd, chart.lat, chart.lon, houseSystem);
  const bodies = await calculateBodiesAtJd(jd, bodyKeys, housesData.cusps);
  const aspects = findNatalAspects(bodies, aspectSet, {
    majorOnly: Boolean(opts.majorOnly),
    orbMode: opts.orbMode || 'average',
    orbScale: opts.orbScale ?? 1.0,
  });
  const patterns = detectPatterns(bodies, aspects);

  // Houses summary with rulers
  const houses = housesData.cusps.map((cusp, i) => {
    const fmt = formatDeg(cusp);
    const signObj = SIGNS[fmt.signIdx];
    const planetsInHouse = bodies.filter((b) => b.house === i + 1).map((b) => b.ru);
    return {
      house: i + 1,
      longitude: fmt.longitude,
      formatted: fmt.formatted,
      sign: fmt.sign,
      ruler: BODY_BY_KEY[signObj.ruler]?.ru || signObj.ruler,
      modernRuler: BODY_BY_KEY[signObj.modernRuler]?.ru || signObj.modernRuler,
      planets: planetsInHouse,
    };
  });

  // Elements & modalities balance (10 main planets)
  const mainKeys = new Set(['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto']);
  const elements = { Fire: 0, Earth: 0, Air: 0, Water: 0 };
  const modalities = { Cardinal: 0, Fixed: 0, Mutable: 0 };
  const hemispheres = { north: 0, south: 0, east: 0, west: 0 };
  for (const b of bodies) {
    if (!mainKeys.has(b.key)) continue;
    elements[b.element] += 1;
    modalities[b.modality] += 1;
    if (b.house <= 6) hemispheres.north += 1; else hemispheres.south += 1;
    if ([10, 11, 12, 1, 2, 3].includes(b.house)) hemispheres.east += 1; else hemispheres.west += 1;
  }

  const out = {
    chart: { ...chart, jd: Number(jd.toFixed(7)), utIso: jdToIso(jd, 0), localIso: jdToIso(jd, chart.tzOffsetHours) },
    houseSystem: `${houseSystem} (${HOUSE_SYSTEMS[houseSystem] || 'Custom'})`,
    angles: {
      ASC: formatDeg(housesData.asc),
      MC: formatDeg(housesData.mc),
      DSC: formatDeg(norm360(housesData.asc + 180)),
      IC: formatDeg(norm360(housesData.mc + 180)),
      Vertex: formatDeg(housesData.vertex),
    },
    bodies,
    houses,
    balance: { elements, modalities, hemispheres },
    aspectSet,
    aspects,
    patterns,
  };

  if (includeParts) {
    out.parts = calculateParts(bodies, housesData.cusps, opts.partSet || 'Parts.prs', opts.partLimit || 25);
  }
  if (includeStars) {
    out.fixedStars = await calculateFixedStarConjunctions(jd, bodies, housesData, opts.starOrb || 1.2);
  }
  if (includeInterpretations) {
    const interps = [];
    for (const b of bodies.slice(0, 12)) {
      const sText = lookupSakoyanPlanetInSign(b.key, b.signIdx);
      const hText = b.house ? lookupSakoyanPlanetInHouse(b.key, b.house) : null;
      interps.push({
        planet: b.ru,
        inSign: sText?.matched ? { title: sText.title, excerpt: sText.body.slice(0, 500) } : null,
        inHouse: hText?.matched ? { title: hText.title, excerpt: hText.body.slice(0, 500) } : null,
      });
    }
    out.interpretations = interps;
  }

  return out;
}

export async function calculateDignities(input, opts = {}) {
  const natal = await calculateNatal(input, { houseSystem: opts.houseSystem || 'P', bodies: ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'] });
  return {
    chart: natal.chart,
    ...evaluateDignities(natal.bodies, natal.houses, opts),
  };
}

export async function calculatePartsForChart(input, opts = {}) {
  const natal = await calculateNatal(input, { houseSystem: opts.houseSystem || 'P', bodies: DEFAULT_NATAL_BODIES });
  const cusps = natal.houses.map((h) => h.longitude);
  return {
    chart: natal.chart,
    ...calculateParts(natal.bodies, cusps, opts.partSet || 'Parts.prs', opts.limit || 40),
  };
}

export async function calculateFixedStarConjunctions(jd, bodies, housesData = null, maxOrb = 1.2, starList = DEFAULT_FIXED_STARS) {
  const targets = bodies.map((b) => ({ key: b.key, ru: b.ru, lon: b.lon }));
  if (housesData) {
    targets.push({ key: 'ASC', ru: 'ASC', lon: housesData.asc });
    targets.push({ key: 'MC', ru: 'MC', lon: housesData.mc });
  }
  const hits = [];
  for (const s of starList) {
    let star;
    try { star = await sweph.fixstar(jd, s); } catch { continue; }
    for (const t of targets) {
      const orb = angularDiff(star.lon, t.lon);
      if (orb <= maxOrb) {
        hits.push({
          star: star.name,
          starLon: formatDeg(star.lon).formatted,
          magnitude: Number(star.mag.toFixed(2)),
          target: t.ru,
          orb: Number(orb.toFixed(4)),
          orbFormatted: formatOrb(orb),
        });
      }
    }
  }
  hits.sort((a, b) => a.orb - b.orb);
  return hits;
}

export async function calculateFixedStarsForChart(input, opts = {}) {
  const natal = await calculateNatal(input, { houseSystem: opts.houseSystem || 'P' });
  const hd = { asc: natal.angles.ASC.longitude, mc: natal.angles.MC.longitude };
  const hits = await calculateFixedStarConjunctions(natal.chart.jd, natal.bodies, hd, opts.maxOrb || 1.2, opts.stars || DEFAULT_FIXED_STARS);
  return { chart: natal.chart, maxOrb: opts.maxOrb || 1.2, conjunctions: hits };
}

// Bisection helper to refine signed angle diff = 0 (exact aspect)
async function refineExactAngle(seId, targetLon, targetAngle, jdA, jdB) {
  const f = async (jd) => {
    const c = await sweph.calc(jd, seId);
    // Pick whichever side of targetLon yields targetAngle
    const d1 = signedAngleDiff(c.lon, targetLon + targetAngle);
    const d2 = signedAngleDiff(c.lon, targetLon - targetAngle);
    return Math.abs(d1) <= Math.abs(d2) ? d1 : d2;
  };
  let lo = jdA;
  let hi = jdB;
  let flo = await f(lo);
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const fmid = await f(mid);
    if (Math.abs(fmid) < 1e-6) return mid;
    if ((flo <= 0 && fmid <= 0) || (flo >= 0 && fmid >= 0)) {
      lo = mid;
      flo = fmid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2;
}

export async function calculateTransits(natalInput, startDate, endDate, opts = {}) {
  const natal = await calculateNatal(natalInput, {
    houseSystem: opts.houseSystem || 'P',
    bodies: opts.natalBodies || DEFAULT_NATAL_BODIES.slice(0, 12),
  });
  const displayTz = opts.tz !== undefined ? resolveTzOffsetForDate(opts.tz, startDate).offsetHours : natal.chart.tzOffsetHours;
  const jdStart = await toJdUt(startDate, opts.startTime || '00:00', displayTz);
  const jdEnd = await toJdUt(endDate, opts.endTime || '23:59:59', displayTz);
  if (jdEnd <= jdStart) throw new Error('endDate must be after startDate');

  const spanDays = jdEnd - jdStart;
  const transitKeys = opts.transitBodies || ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];
  const transitDefs = transitKeys.map(resolveBody).filter(Boolean);
  const aspectSet = opts.aspectSet || 'Транзит.a2';
  const aspects = loadAspectSet(aspectSet).filter((a) => !opts.majorOnly || a.major);
  const orbScale = opts.orbScale ?? 1.0;
  const includeInterpretations = Boolean(opts.includeInterpretations);

  // Target natal points (planets + optional angles)
  const natalTargets = natal.bodies.map((b) => ({ key: b.key, ru: b.ru, txtCode: b.txtCode, lon: b.lon, a2Idx: BODY_BY_KEY[b.key]?.a2Idx ?? 10 }));
  if (opts.includeAngles) {
    natalTargets.push({ key: 'ASC', ru: 'ASC', txtCode: 'ASC', lon: natal.angles.ASC.longitude, a2Idx: 0 });
    natalTargets.push({ key: 'MC', ru: 'MC', txtCode: 'MC', lon: natal.angles.MC.longitude, a2Idx: 0 });
  }

  // Choose sampling step depending on span & fastest planet
  const hasMoon = transitDefs.some((d) => d.key === 'Moon');
  let stepDays = hasMoon ? (spanDays <= 10 ? 0.05 : spanDays <= 45 ? 0.125 : 0.25) : (spanDays <= 60 ? 0.5 : 1.0);
  if (spanDays / stepDays > 1600) stepDays = spanDays / 1600; // cap samples for speed

  const jds = [];
  for (let jd = jdStart; jd < jdEnd; jd += stepDays) jds.push(jd);
  jds.push(jdEnd);

  const ipls = transitDefs.map((d) => d.seId);
  const grid = await sweph.batchCalc(ipls, jds, SEFLG_SWIEPH | SEFLG_SPEED);

  const events = [];
  for (let ti = 0; ti < transitDefs.length; ti++) {
    const tDef = transitDefs[ti];
    for (const nat of natalTargets) {
      for (const asp of aspects) {
        const allowed = getOrb(asp, tDef, nat, 'average') * orbScale;
        // Track exact crossings across the grid
        const targetAngles = asp.angle === 0 || asp.angle === 180 ? [asp.angle] : [asp.angle, -asp.angle];
        for (const ta of targetAngles) {
          let prevDiff = null;
          let inOrb = false;
          let curStart = null;
          let curExact = null;
          let curExactSpeed = 0;

          for (let j = 0; j < jds.length; j++) {
            const cell = grid[j][ti];
            const d = signedAngleDiff(cell.lon, nat.lon + ta);
            const absD = Math.abs(d);

            if (absD <= allowed && !inOrb) {
              inOrb = true;
              curStart = jds[j];
            }
            if (prevDiff !== null && Math.abs(d - prevDiff) < 90) {
              if ((prevDiff < 0 && d >= 0) || (prevDiff > 0 && d <= 0) || d === 0) {
                curExact = await refineExactAngle(tDef.seId, nat.lon, Math.abs(ta), jds[j - 1], jds[j]);
                const c = await sweph.calc(curExact, tDef.seId);
                curExactSpeed = c.speedLon;
                if (!curStart) curStart = jds[j - 1];
              }
            }
            if (absD > allowed && inOrb) {
              const ev = {
                transit: tDef.key,
                transitRu: tDef.ru,
                aspect: asp.name,
                aspectAngle: asp.angle,
                major: asp.major,
                natal: nat.key,
                natalRu: nat.ru,
                startJd: curStart,
                exactJd: curExact,
                endJd: jds[j],
                start: jdToIso(curStart, displayTz),
                exact: curExact ? jdToIso(curExact, displayTz) : null,
                end: jdToIso(jds[j], displayTz),
                retrogradeAtExact: curExact ? curExactSpeed < 0 : null,
                score: asp.score,
              };
              if (ev.exactJd || opts.includeOngoingWithoutPeak) {
                if (includeInterpretations && asp.major) {
                  const txt = lookupTransitText(tDef.txtCode, asp.txtCode, nat.txtCode, opts.textFile || 'Globa. Transit.txt');
                  if (txt) ev.interpretation = { file: txt.file, key: txt.key, excerpt: txt.body.slice(0, 450) };
                }
                events.push(ev);
              }
              inOrb = false;
              curStart = null;
              curExact = null;
            }
            prevDiff = d;
          }
          if (inOrb) {
            const ev = {
              transit: tDef.key,
              transitRu: tDef.ru,
              aspect: asp.name,
              aspectAngle: asp.angle,
              major: asp.major,
              natal: nat.key,
              natalRu: nat.ru,
              startJd: curStart,
              exactJd: curExact,
              endJd: null,
              start: jdToIso(curStart, displayTz),
              exact: curExact ? jdToIso(curExact, displayTz) : null,
              end: null,
              retrogradeAtExact: curExact ? curExactSpeed < 0 : null,
              score: asp.score,
            };
            if (ev.exactJd || opts.includeOngoingWithoutPeak) {
              if (includeInterpretations && asp.major) {
                const txt = lookupTransitText(tDef.txtCode, asp.txtCode, nat.txtCode, opts.textFile || 'Globa. Transit.txt');
                if (txt) ev.interpretation = { file: txt.file, key: txt.key, excerpt: txt.body.slice(0, 450) };
              }
              events.push(ev);
            }
          }
        }
      }
    }
  }

  events.sort((a, b) => (a.exactJd ?? a.startJd ?? 0) - (b.exactJd ?? b.startJd ?? 0));
  const limit = opts.limit || 80;
  return {
    chart: natal.chart,
    period: { startDate, endDate, tzOffsetHours: displayTz, aspectSet, sampleStepDays: Number(stepDays.toFixed(4)) },
    totalEvents: events.length,
    events: events.slice(0, limit).map(({ startJd, exactJd, endJd, ...rest }) => rest),
  };
}

export async function calculateReturn(natalInput, bodyName = 'Sun', yearOrDate = null, opts = {}) {
  const natal = await calculateNatal(natalInput, { houseSystem: opts.houseSystem || 'P' });
  const bodyDef = resolveBody(bodyName) || BODY_BY_KEY.Sun;
  const target = natal.bodies.find((b) => b.key === bodyDef.key);
  if (!target) throw new Error(`Body ${bodyDef.key} not present in natal chart`);

  const now = new Date();
  let searchStartJd;
  let searchStep;
  let maxDays;

  if (bodyDef.key === 'Sun') {
    const yr = typeof yearOrDate === 'number' ? yearOrDate : (yearOrDate ? parseDateParts(String(yearOrDate))[0] : now.getUTCFullYear());
    const [, mo, d] = parseDateParts(natal.chart.date);
    searchStartJd = await sweph.julday(yr, mo, d, 0, 1) - 3;
    searchStep = 0.5;
    maxDays = 7;
  } else if (bodyDef.key === 'Moon') {
    const refDate = yearOrDate ? String(yearOrDate) : `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
    searchStartJd = await toJdUt(refDate, '00:00', natal.chart.tzOffsetHours);
    searchStep = 0.5;
    maxDays = 32;
  } else {
    const refDate = yearOrDate ? (String(yearOrDate).includes('-') || String(yearOrDate).includes('.') ? String(yearOrDate) : `${yearOrDate}-01-01`) : `${now.getUTCFullYear()}-01-01`;
    searchStartJd = await toJdUt(refDate, '00:00', natal.chart.tzOffsetHours);
    searchStep = bodyDef.key === 'Saturn' || bodyDef.key === 'Jupiter' ? 5 : 2;
    maxDays = bodyDef.key === 'Saturn' ? 365 * 30 : bodyDef.key === 'Jupiter' ? 365 * 13 : 365 * 3;
  }

  let returnJd = null;
  let prevJd = searchStartJd;
  let prevDiff = signedAngleDiff((await sweph.calc(prevJd, bodyDef.seId)).lon, target.lon);
  for (let jd = searchStartJd + searchStep; jd <= searchStartJd + maxDays; jd += searchStep) {
    const d = signedAngleDiff((await sweph.calc(jd, bodyDef.seId)).lon, target.lon);
    if (Math.abs(d - prevDiff) < 90 && ((prevDiff < 0 && d >= 0) || (prevDiff > 0 && d <= 0) || d === 0)) {
      returnJd = await refineExactAngle(bodyDef.seId, target.lon, 0, prevJd, jd);
      break;
    }
    prevJd = jd;
    prevDiff = d;
  }
  if (!returnJd) throw new Error(`No ${bodyDef.ru} return found in search window`);

  const lat = opts.lat !== undefined ? parseCoord(opts.lat, true) : natal.chart.lat;
  const lon = opts.lon !== undefined ? parseCoord(opts.lon, false) : natal.chart.lon;
  const tz = opts.tz !== undefined ? resolveTzOffsetForDate(opts.tz, natal.chart.date).offsetHours : natal.chart.tzOffsetHours;
  const houseSystem = (opts.houseSystem || 'P').toUpperCase();
  const housesData = await sweph.houses(returnJd, lat, lon, houseSystem);
  const bodies = await calculateBodiesAtJd(returnJd, DEFAULT_NATAL_BODIES, housesData.cusps);
  const natalAspects = findNatalAspects(bodies, 'Натал.a2', { majorOnly: true });
  const toNatalAspects = findCrossAspects(bodies, natal.bodies, 'Транзит.a2', { majorOnly: true });

  return {
    type: `${bodyDef.ru} return`,
    natalChart: natal.chart,
    returnMoment: {
      jd: Number(returnJd.toFixed(7)),
      utc: jdToIso(returnJd, 0),
      local: jdToIso(returnJd, tz),
      location: { lat, lon },
    },
    angles: {
      ASC: formatDeg(housesData.asc),
      MC: formatDeg(housesData.mc),
    },
    bodies,
    aspectsInReturn: natalAspects,
    aspectsToNatal: toNatalAspects.slice(0, 25),
  };
}

export async function calculateProgressions(natalInput, targetDate, opts = {}) {
  const natal = await calculateNatal(natalInput, { houseSystem: opts.houseSystem || 'P' });
  const targetJd = await toJdUt(targetDate, opts.targetTime || '12:00', natal.chart.tzOffsetHours);
  const ageYears = (targetJd - natal.chart.jd) / TROPICAL_YEAR;
  // Secondary progressions: 1 day after birth = 1 tropical year
  const progJd = natal.chart.jd + ageYears;
  const houseSystem = (opts.houseSystem || 'P').toUpperCase();
  const housesData = await sweph.houses(progJd, natal.chart.lat, natal.chart.lon, houseSystem);
  const progBodies = await calculateBodiesAtJd(progJd, DEFAULT_NATAL_BODIES, housesData.cusps);
  const toNatal = findCrossAspects(progBodies, natal.bodies, 'Натал.a2', { majorOnly: true, orbScale: 0.25, maxOrb: 2.0 });
  const internal = findNatalAspects(progBodies, 'Натал.a2', { majorOnly: true, orbScale: 0.25, maxOrb: 2.0 });

  return {
    method: 'Вторичные прогрессии (1 день = 1 год)',
    natalChart: natal.chart,
    targetDate,
    ageYears: Number(ageYears.toFixed(3)),
    progressedMomentUt: jdToIso(progJd, 0),
    progressedAngles: {
      ASC: formatDeg(housesData.asc),
      MC: formatDeg(housesData.mc),
    },
    progressedBodies: progBodies,
    progressedToNatalAspects: toNatal,
    progressedInternalAspects: internal,
  };
}

export async function calculateDirections(natalInput, targetDate, opts = {}) {
  const natal = await calculateNatal(natalInput, { houseSystem: opts.houseSystem || 'P' });
  const method = opts.method || 'solar_arc'; // 'solar_arc' | 'symbolic'
  const targetJd = await toJdUt(targetDate, opts.targetTime || '12:00', natal.chart.tzOffsetHours);
  const ageYears = (targetJd - natal.chart.jd) / TROPICAL_YEAR;

  let arc;
  if (method === 'symbolic') {
    arc = ageYears; // 1 deg per year
  } else {
    const progJd = natal.chart.jd + ageYears;
    const progSun = await sweph.calc(progJd, 0);
    const natalSun = natal.bodies.find((b) => b.key === 'Sun');
    arc = norm360(progSun.lon - natalSun.lon);
  }

  const dirBodies = natal.bodies.map((b) => {
    const dLon = norm360(b.lon + arc);
    const fmt = formatDeg(dLon);
    return {
      key: b.key,
      ru: b.ru,
      natalFormatted: b.formatted,
      lon: fmt.longitude,
      formatted: fmt.formatted,
      sign: fmt.sign,
    };
  });
  const dirAsc = formatDeg(norm360(natal.angles.ASC.longitude + arc));
  const dirMc = formatDeg(norm360(natal.angles.MC.longitude + arc));

  const targets = [
    ...natal.bodies.map((b) => ({ key: b.key, ru: b.ru, lon: b.lon })),
    { key: 'ASC', ru: 'ASC', lon: natal.angles.ASC.longitude },
    { key: 'MC', ru: 'MC', lon: natal.angles.MC.longitude },
  ];
  const directedWithAngles = [
    ...dirBodies,
    { key: 'ASC', ru: 'ASC', lon: dirAsc.longitude },
    { key: 'MC', ru: 'MC', lon: dirMc.longitude },
  ];
  const aspects = findCrossAspects(directedWithAngles, targets, 'Натал.a2', { majorOnly: true, maxOrb: opts.maxOrb || 1.5 });

  return {
    method: method === 'symbolic' ? 'Символические дирекции (1° = 1 год)' : 'Дирекции солнечной дуги (Solar Arc)',
    natalChart: natal.chart,
    targetDate,
    ageYears: Number(ageYears.toFixed(3)),
    arcDeg: Number(arc.toFixed(4)),
    arcFormatted: formatOrb(arc),
    directedAngles: { ASC: dirAsc, MC: dirMc },
    directedBodies: dirBodies,
    aspectsToNatal: aspects,
  };
}

export async function calculateSynastry(chartAInput, chartBInput, opts = {}) {
  const a = await calculateNatal(chartAInput, { houseSystem: opts.houseSystem || 'P' });
  const b = await calculateNatal(chartBInput, { houseSystem: opts.houseSystem || 'P' });
  const aspects = findCrossAspects(a.bodies, b.bodies, opts.aspectSet || 'Натал.a2', {
    majorOnly: opts.majorOnly ?? true,
    orbScale: opts.orbScale ?? 0.85,
  });

  const cuspsA = a.houses.map((h) => h.longitude);
  const cuspsB = b.houses.map((h) => h.longitude);
  const bInAHouses = b.bodies.slice(0, 10).map((p) => ({ planet: p.ru, inHouseOfA: findHouse(p.lon, cuspsA) }));
  const aInBHouses = a.bodies.slice(0, 10).map((p) => ({ planet: p.ru, inHouseOfB: findHouse(p.lon, cuspsB) }));

  let harmony = 0;
  let tension = 0;
  for (const asp of aspects) {
    if (asp.score > 0) harmony += asp.score;
    else tension += Math.abs(asp.score);
  }

  return {
    chartA: a.chart,
    chartB: b.chart,
    balance: {
      harmonyScore: Number(harmony.toFixed(2)),
      tensionScore: Number(tension.toFixed(2)),
      aspectCount: aspects.length,
    },
    aspects,
    bInAHouses,
    aInBHouses,
  };
}

export async function calculateComposite(chartAInput, chartBInput, opts = {}) {
  const a = await calculateNatal(chartAInput, { houseSystem: opts.houseSystem || 'P' });
  const b = await calculateNatal(chartBInput, { houseSystem: opts.houseSystem || 'P' });
  const method = opts.method || 'midpoint'; // 'midpoint' | 'davison'

  if (method === 'davison') {
    const midJd = (a.chart.jd + b.chart.jd) / 2;
    const midLat = (a.chart.lat + b.chart.lat) / 2;
    let dLon = b.chart.lon - a.chart.lon;
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    const midLon = ((a.chart.lon + dLon / 2 + 540) % 360) - 180;
    const housesData = await sweph.houses(midJd, midLat, midLon, (opts.houseSystem || 'P').toUpperCase());
    const bodies = await calculateBodiesAtJd(midJd, DEFAULT_NATAL_BODIES, housesData.cusps);
    const aspects = findNatalAspects(bodies, 'Натал.a2', { majorOnly: true });
    return {
      method: 'Карта Дэвисона (среднее время и координаты)',
      chartA: a.chart,
      chartB: b.chart,
      midpointMomentUt: jdToIso(midJd, 0),
      midpointLocation: { lat: Number(midLat.toFixed(4)), lon: Number(midLon.toFixed(4)) },
      angles: { ASC: formatDeg(housesData.asc), MC: formatDeg(housesData.mc) },
      bodies,
      aspects,
    };
  }

  // Shortest-arc midpoint composite
  const midLon = (x, y) => {
    const d = signedAngleDiff(y, x);
    return norm360(x + d / 2);
  };
  const asc = midLon(a.angles.ASC.longitude, b.angles.ASC.longitude);
  const mc = midLon(a.angles.MC.longitude, b.angles.MC.longitude);
  const cusps = a.houses.map((ha, i) => midLon(ha.longitude, b.houses[i].longitude));
  const bodies = a.bodies.map((ba) => {
    const bb = b.bodies.find((x) => x.key === ba.key);
    const lon = bb ? midLon(ba.lon, bb.lon) : ba.lon;
    const fmt = formatDeg(lon);
    return {
      key: ba.key,
      ru: ba.ru,
      lon: fmt.longitude,
      formatted: fmt.formatted,
      sign: fmt.sign,
      house: findHouse(lon, cusps),
    };
  });
  const aspects = findNatalAspects(bodies, 'Натал.a2', { majorOnly: true });
  return {
    method: 'Композитная карта (средние точки планет)',
    chartA: a.chart,
    chartB: b.chart,
    angles: { ASC: formatDeg(asc), MC: formatDeg(mc) },
    bodies,
    aspects,
  };
}

export async function getCurrentSky(opts = {}) {
  const now = new Date();
  const dateStr = opts.date || `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
  const timeStr = opts.time || `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}:${String(now.getUTCSeconds()).padStart(2, '0')}`;
  const tzHours = opts.tz !== undefined ? resolveTzOffsetForDate(opts.tz, dateStr, timeStr).offsetHours : 0;
  const lat = opts.lat !== undefined ? parseCoord(opts.lat, true) : 55.75;
  const lon = opts.lon !== undefined ? parseCoord(opts.lon, false) : 37.5833;

  const jd = await toJdUt(dateStr, timeStr, tzHours);
  const bodies = await calculateBodiesAtJd(jd, DEFAULT_NATAL_BODIES);
  const sun = bodies.find((b) => b.key === 'Sun');
  const moon = bodies.find((b) => b.key === 'Moon');
  const moonPheno = await sweph.pheno(jd, 1);

  const elongation = norm360(moon.lon - sun.lon);
  const waxing = elongation < 180;
  let phaseName = 'Новолуние';
  if (elongation < 10 || elongation > 350) phaseName = 'Новолуние';
  else if (elongation < 80) phaseName = 'Растущий серп';
  else if (elongation < 100) phaseName = 'Первая четверть';
  else if (elongation < 170) phaseName = 'Растущая Луна';
  else if (elongation < 190) phaseName = 'Полнолуние';
  else if (elongation < 260) phaseName = 'Убывающая Луна';
  else if (elongation < 280) phaseName = 'Последняя четверть';
  else phaseName = 'Убывающий серп';

  // Approximate lunar day (1..30) from elongation
  const approxLunarDay = Math.floor(elongation / 12) + 1;
  const moonDayText = lookupMoonDayText(approxLunarDay);

  // Void-of-Course Moon check: does Moon form any exact major aspect before leaving current sign?
  const degToSignEnd = 30 - (moon.lon % 30);
  const hoursToIngress = (degToSignEnd / Math.max(moon.speedLon, 11)) * 24;
  const majorAngles = [0, 60, 90, 120, 180];
  let nextMoonAspect = null;
  const planets = bodies.filter((b) => b.key !== 'Moon' && ['Sun', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'].includes(b.key));
  for (const p of planets) {
    for (const ang of majorAngles) {
      for (const sAng of ang === 0 || ang === 180 ? [ang] : [ang, -ang]) {
        const diffNow = norm360((p.lon + sAng) - moon.lon);
        const relSpeed = moon.speedLon - p.speedLon;
        if (relSpeed > 0 && diffNow < degToSignEnd) {
          const hrs = (diffNow / relSpeed) * 24;
          if (!nextMoonAspect || hrs < nextMoonAspect.inHours) {
            nextMoonAspect = { planet: p.ru, angle: ang, inHours: Number(hrs.toFixed(2)), at: jdToIso(jd + hrs / 24, tzHours) };
          }
        }
      }
    }
  }

  // Sunrise, Sunset & Planetary Hour
  let sunrise = null, sunset = null, planetaryHour = null;
  try {
    const dayStartJd = Math.floor(jd - 0.5 + tzHours / 24) + 0.5 - tzHours / 24;
    const riseJd = await sweph.riseTrans(dayStartJd, 0, SE_CALC_RISE, lon, lat);
    const setJd = await sweph.riseTrans(riseJd, 0, SE_CALC_SET, lon, lat);
    sunrise = jdToIso(riseJd, tzHours);
    sunset = jdToIso(setJd, tzHours);
    const nextRiseJd = await sweph.riseTrans(setJd, 0, SE_CALC_RISE, lon, lat);
    const localDay = new Date((jd - 2440587.5) * 86400000 + tzHours * 3600000).getUTCDay();
    const dayRuler = DAY_RULERS[localDay];
    const startIdx = CHALDEAN_ORDER.indexOf(dayRuler);
    let hourIdx;
    if (jd >= riseJd && jd < setJd) {
      const hourLen = (setJd - riseJd) / 12;
      hourIdx = Math.floor((jd - riseJd) / hourLen);
    } else {
      const refSet = jd >= setJd ? setJd : await sweph.riseTrans(dayStartJd - 1, 0, SE_CALC_SET, lon, lat);
      const refRise = jd >= setJd ? nextRiseJd : riseJd;
      const hourLen = (refRise - refSet) / 12;
      hourIdx = 12 + Math.floor((jd - refSet) / hourLen);
    }
    const hourRuler = CHALDEAN_ORDER[(startIdx + hourIdx) % 7];
    planetaryHour = {
      dayRuler: BODY_BY_KEY[dayRuler]?.ru || dayRuler,
      hourNumber: (hourIdx % 12) + 1,
      isDayHour: hourIdx < 12,
      ruler: BODY_BY_KEY[hourRuler]?.ru || hourRuler,
    };
  } catch { }

  const retrogrades = bodies.filter((b) => b.retrograde && !['MeanNode', 'TrueNode', 'Lilith', 'OscLilith'].includes(b.key)).map((b) => b.ru);
  const skyAspects = findNatalAspects(bodies.slice(0, 10), 'Натал.a2', { majorOnly: true, maxOrb: 5 });

  return {
    moment: { jd: Number(jd.toFixed(6)), utc: jdToIso(jd, 0), local: jdToIso(jd, tzHours), lat, lon },
    moon: {
      position: moon.formatted,
      phaseName,
      waxing,
      elongationDeg: Number(elongation.toFixed(2)),
      illuminationPct: Number((moonPheno.illumination * 100).toFixed(1)),
      approxLunarDay,
      lunarDayText: moonDayText?.matched ? { title: moonDayText.title, excerpt: moonDayText.body.slice(0, 400) } : null,
      hoursUntilNextSign: Number(hoursToIngress.toFixed(2)),
      voidOfCourse: nextMoonAspect === null,
      nextMajorAspectBeforeIngress: nextMoonAspect,
    },
    sunTimes: { sunrise, sunset },
    planetaryHour,
    retrogrades,
    bodies,
    skyAspects,
  };
}

export async function calculateEclipses(startDate, count = 6, natalInput = null, opts = {}) {
  const startJd = await toJdUt(startDate, '00:00', 0);
  const eclipses = [];
  let solJd = startJd;
  let lunJd = startJd;
  for (let i = 0; i < count; i++) {
    const s = await sweph.solEclipse(solJd, false);
    const l = await sweph.lunEclipse(lunJd, false);
    if (s.maxJd <= l.maxJd) {
      const sunPos = await sweph.calc(s.maxJd, 0);
      eclipses.push({
        type: (s.flags & 4) ? 'Полное солнечное затмение' : (s.flags & 8) ? 'Кольцеобразное солнечное затмение' : 'Частное солнечное затмение',
        kind: 'solar',
        jd: s.maxJd,
        utc: jdToIso(s.maxJd, 0),
        position: formatDeg(sunPos.lon),
      });
      solJd = s.maxJd + 20;
    } else {
      const moonPos = await sweph.calc(l.maxJd, 1);
      eclipses.push({
        type: (l.flags & 4) ? 'Полное лунное затмение' : (l.flags & 16) ? 'Частное лунное затмение' : 'Полутеневое лунное затмение',
        kind: 'lunar',
        jd: l.maxJd,
        utc: jdToIso(l.maxJd, 0),
        position: formatDeg(moonPos.lon),
      });
      lunJd = l.maxJd + 20;
    }
  }

  if (natalInput) {
    const natal = await calculateNatal(natalInput, { houseSystem: opts.houseSystem || 'P' });
    const targets = [
      ...natal.bodies.slice(0, 10).map((b) => ({ key: b.key, ru: b.ru, lon: b.lon })),
      { key: 'ASC', ru: 'ASC', lon: natal.angles.ASC.longitude },
      { key: 'MC', ru: 'MC', lon: natal.angles.MC.longitude },
    ];
    for (const e of eclipses) {
      const hits = [];
      for (const t of targets) {
        for (const ang of [0, 90, 180]) {
          const orb = Math.abs(angularDiff(e.position.longitude, t.lon) - ang);
          if (orb <= 3.0) {
            hits.push({ target: t.ru, angle: ang, orb: Number(orb.toFixed(2)) });
          }
        }
      }
      e.natalHits = hits;
    }
  }

  return {
    startDate,
    count: eclipses.length,
    eclipses: eclipses.map(({ jd, ...rest }) => rest),
  };
}

export async function findElectionWindows(startDate, endDate, opts = {}) {
  const tzHours = opts.tz !== undefined ? resolveTzOffsetForDate(opts.tz, startDate).offsetHours : 3;
  const stepHours = opts.stepHours || 6;
  const jdStart = await toJdUt(startDate, '00:00', tzHours);
  const jdEnd = await toJdUt(endDate, '23:59', tzHours);
  if (jdEnd <= jdStart) throw new Error('endDate must be after startDate');

  let natal = null;
  if (opts.natal) {
    natal = await calculateNatal(opts.natal);
  }

  const jds = [];
  for (let jd = jdStart; jd <= jdEnd; jd += stepHours / 24) jds.push(jd);
  const keys = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];
  const ipls = keys.map((k) => BODY_BY_KEY[k].seId);
  const grid = await sweph.batchCalc(ipls, jds, SEFLG_SWIEPH | SEFLG_SPEED);

  const aspectDefs = loadAspectSet('Транзит.a2').filter((a) => a.major);
  const preferWaxing = opts.preferWaxing !== undefined ? Boolean(opts.preferWaxing) : true;
  const focus = opts.focus || 'general'; // 'business' | 'love' | 'travel' | 'general'

  const scored = [];
  for (let j = 0; j < jds.length; j++) {
    const row = grid[j];
    const bodies = keys.map((k, idx) => ({
      key: k,
      ru: BODY_BY_KEY[k].ru,
      lon: row[idx].lon,
      speedLon: row[idx].speedLon,
    }));
    const sun = bodies[0];
    const moon = bodies[1];
    const merc = bodies[2];
    const venus = bodies[3];
    const mars = bodies[4];
    const jup = bodies[5];

    let score = 0;
    const reasons = [];

    const elong = norm360(moon.lon - sun.lon);
    const waxing = elong < 180;
    if (preferWaxing && waxing) { score += 1.5; reasons.push('Растущая Луна'); }
    if (!preferWaxing && !waxing) { score += 1.5; reasons.push('Убывающая Луна'); }

    // Penalize Mercury retro for business/travel
    if (merc.speedLon < 0 && (focus === 'business' || focus === 'travel')) {
      score -= 3;
      reasons.push('Ретроградный Меркурий');
    }
    if (venus.speedLon < 0 && focus === 'love') {
      score -= 3;
      reasons.push('Ретроградная Венера');
    }

    // Benefic Moon aspects to Jupiter / Venus / Sun
    const moonFocus = focus === 'love' ? [venus, jup] : focus === 'business' ? [jup, sun, merc] : [jup, venus, sun];
    for (const target of moonFocus) {
      const diff = angularDiff(moon.lon, target.lon);
      if (Math.abs(diff - 60) <= 4 || Math.abs(diff - 120) <= 4 || diff <= 4) {
        score += 2;
        reasons.push(`Луна в гармонии с ${target.ru}`);
      }
      if (Math.abs(diff - 90) <= 3 || Math.abs(diff - 180) <= 3) {
        score -= 2;
        reasons.push(`Луна в напряжении с ${target.ru}`);
      }
    }
    if (focus === 'general' || focus === 'business') {
      const dm = angularDiff(moon.lon, mars.lon);
      if (Math.abs(dm - 90) <= 3 || Math.abs(dm - 180) <= 3) {
        score -= 1.5;
        reasons.push('Луна напряжена Марсом');
      }
    }

    // Check Moon VOC roughly
    const degLeft = 30 - (moon.lon % 30);
    let voc = true;
    for (let i = 0; i < bodies.length; i++) {
      if (i === 1) continue;
      for (const ang of [0, 60, 90, 120, 180]) {
        const diffNow = norm360((bodies[i].lon + ang) - moon.lon);
        if (diffNow < degLeft) { voc = false; break; }
      }
      if (!voc) break;
    }
    if (voc) { score -= 4; reasons.push('Луна без курса'); }

    // Optional bonus/penalty vs natal chart
    if (natal) {
      const hits = findCrossAspects([moon, venus, jup], natal.bodies.slice(0, 7), 'Транзит.a2', { majorOnly: true, maxOrb: 2.5 });
      for (const h of hits) {
        score += h.score * 0.5;
        if (Math.abs(h.score) >= 2) reasons.push(`${h.aRu} ${h.aspect.toLowerCase()} нат. ${h.bRu}`);
      }
    }

    scored.push({
      time: jdToIso(jds[j], tzHours),
      moon: formatDeg(moon.lon).formatted,
      score: Number(score.toFixed(2)),
      reasons: reasons.slice(0, 6),
      voidOfCourse: voc,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return {
    period: { startDate, endDate, stepHours, focus, tzOffsetHours: tzHours },
    bestWindows: scored.slice(0, opts.limit || 10),
    worstWindows: scored.slice(-5).reverse(),
  };
}

export async function calculateForecast(natalInput, startDate, endDate, opts = {}) {
  const [transits, progressions, directions, eclipses, sky] = await Promise.all([
    calculateTransits(natalInput, startDate, endDate, {
      ...opts,
      majorOnly: opts.majorOnly ?? false,
      includeInterpretations: true,
      limit: opts.limit || 50,
    }),
    calculateProgressions(natalInput, startDate, opts),
    calculateDirections(natalInput, startDate, { method: 'solar_arc', maxOrb: 1.5 }),
    calculateEclipses(startDate, 4, natalInput),
    getCurrentSky({ date: startDate, tz: opts.tz }),
  ]);

  return {
    chart: transits.chart,
    period: transits.period,
    currentSkyAtStart: {
      moon: sky.moon,
      retrogrades: sky.retrogrades,
    },
    transits: {
      totalEvents: transits.totalEvents,
      events: transits.events,
    },
    secondaryProgressions: {
      ageYears: progressions.ageYears,
      progressedAngles: progressions.progressedAngles,
      toNatalAspects: progressions.progressedToNatalAspects,
    },
    solarArcDirections: {
      arcFormatted: directions.arcFormatted,
      directedAngles: directions.directedAngles,
      aspectsToNatal: directions.aspectsToNatal,
    },
    upcomingEclipses: eclipses.eclipses,
  };
}
