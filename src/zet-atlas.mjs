import fs from 'node:fs';
import path from 'node:path';
import { ZET9_DIR, CP1251 } from './constants.mjs';
import { normalizeZoneCode, getZoneTable } from './zet-zones.mjs';

const ATLAS_DIR = path.join(ZET9_DIR, 'ATLAS');
const COUNTRY_ATL = path.join(ZET9_DIR, 'Country.atl');

let citiesCache = null;
let countriesCache = null;

// Common country code -> default IANA timezone (fallback since Zones/tables.dat is obfuscated)
const COUNTRY_TO_IANA = {
  RU: 'Europe/Moscow',
  UA: 'Europe/Kyiv',
  BY: 'Europe/Minsk',
  KZ: 'Asia/Almaty',
  UZ: 'Asia/Tashkent',
  GE: 'Asia/Tbilisi',
  AM: 'Asia/Yerevan',
  AZ: 'Asia/Baku',
  KG: 'Asia/Bishkek',
  MD: 'Europe/Chisinau',
  LV: 'Europe/Riga',
  LT: 'Europe/Vilnius',
  EE: 'Europe/Tallinn',
  PL: 'Europe/Warsaw',
  DE: 'Europe/Berlin',
  FR: 'Europe/Paris',
  IT: 'Europe/Rome',
  ES: 'Europe/Madrid',
  PT: 'Europe/Lisbon',
  GB: 'Europe/London',
  UK: 'Europe/London',
  NL: 'Europe/Amsterdam',
  BE: 'Europe/Brussels',
  CH: 'Europe/Zurich',
  AT: 'Europe/Vienna',
  CZ: 'Europe/Prague',
  TR: 'Europe/Istanbul',
  IL: 'Asia/Jerusalem',
  AE: 'Asia/Dubai',
  TH: 'Asia/Bangkok',
  JP: 'Asia/Tokyo',
  CN: 'Asia/Shanghai',
  IN: 'Asia/Kolkata',
  US: 'America/New_York',
  CA: 'America/Toronto',
  BR: 'America/Sao_Paulo',
  AU: 'Australia/Sydney',
};

function loadCountries() {
  if (countriesCache) return countriesCache;
  countriesCache = new Map();
  if (!fs.existsSync(COUNTRY_ATL)) return countriesCache;
  const text = CP1251.decode(fs.readFileSync(COUNTRY_ATL));
  for (const raw of text.split(/\r?\n/)) {
    const cols = raw.split(';');
    if (cols.length >= 3) {
      countriesCache.set(cols[2].trim().toUpperCase(), {
        en: cols[0].trim(),
        ru: cols[1].trim(),
        code: cols[2].trim().toUpperCase(),
      });
    }
  }
  return countriesCache;
}

/**
 * Reverse-engineered ZET 9 ATLAS parser:
 * Cityc.dat: N records × 42 bytes LE:
 *   0..3   uint32 id (1-based)
 *   4..7   float32 lat (radians)
 *   8..11  float32 lon (radians)
 *   12..15 uint32 offset in Citye.dat
 *   16..19 uint32 offset in Cityr.dat
 *   20..23 uint32 reserved
 *   24     uint8 lenEn
 *   25     uint8 lenRu
 *   26..31 char[6] feature code ('PPPL  ', 'TISLS ', ...)
 *   32..33 char[2] country code
 *   34..37 char[4] region code
 *   38..41 char[4] zone code
 */
export function loadAtlas() {
  if (citiesCache) return citiesCache;
  const citycPath = path.join(ATLAS_DIR, 'Cityc.dat');
  const cityePath = path.join(ATLAS_DIR, 'Citye.dat');
  const cityrPath = path.join(ATLAS_DIR, 'Cityr.dat');
  if (!fs.existsSync(citycPath)) {
    citiesCache = [];
    return citiesCache;
  }
  const cityc = fs.readFileSync(citycPath);
  const citye = fs.readFileSync(cityePath);
  const cityr = fs.readFileSync(cityrPath);
  const countries = loadCountries();

  const REC = 42;
  const count = Math.floor(cityc.length / REC);
  const list = new Array(count);
  const RAD2DEG = 180 / Math.PI;

  for (let i = 0; i < count; i++) {
    const o = i * REC;
    const id = cityc.readUInt32LE(o);
    const lat = cityc.readFloatLE(o + 4) * RAD2DEG;
    const lon = cityc.readFloatLE(o + 8) * RAD2DEG;
    const offEn = cityc.readUInt32LE(o + 12);
    const offRu = cityc.readUInt32LE(o + 16);
    const lenEn = cityc.readUInt8(o + 24);
    const lenRu = cityc.readUInt8(o + 25);
    const feature = cityc.subarray(o + 26, o + 32).toString('ascii').trim();
    const countryCode = cityc.subarray(o + 32, o + 34).toString('ascii').trim().toUpperCase();
    const regionCode = cityc.subarray(o + 34, o + 38).toString('ascii').trim();
    const rawZoneCode = cityc.subarray(o + 38, o + 42).toString('ascii');
    const zoneCode = normalizeZoneCode(rawZoneCode);

    const nameEn = CP1251.decode(citye.subarray(offEn, offEn + lenEn));
    const nameRu = CP1251.decode(cityr.subarray(offRu, offRu + lenRu));
    const country = countries.get(countryCode);

    list[i] = {
      id,
      nameRu,
      nameEn,
      lat: Number(lat.toFixed(4)),
      lon: Number(lon.toFixed(4)),
      feature,
      countryCode,
      countryRu: country?.ru || countryCode,
      countryEn: country?.en || countryCode,
      regionCode,
      zoneCode,
      zoneRaw: rawZoneCode.trim(),
      suggestedIanaTz: guessIanaTz(countryCode, lon),
    };
  }
  citiesCache = list;
  return list;
}

function guessIanaTz(countryCode, lon) {
  if (countryCode === 'RU') {
    if (lon < 23) return 'Europe/Kaliningrad';
    if (lon < 45) return 'Europe/Moscow';
    if (lon < 58) return 'Europe/Samara';
    if (lon < 74) return 'Asia/Yekaterinburg';
    if (lon < 88) return 'Asia/Novosibirsk';
    if (lon < 103) return 'Asia/Krasnoyarsk';
    if (lon < 118) return 'Asia/Irkutsk';
    if (lon < 135) return 'Asia/Yakutsk';
    if (lon < 150) return 'Asia/Vladivostok';
    return 'Asia/Kamchatka';
  }
  return COUNTRY_TO_IANA[countryCode] || null;
}

export function searchCity(query, limit = 15) {
  const cities = loadAtlas();
  const q = String(query || '').trim().toLowerCase();
  if (!q) return { totalCities: cities.length, results: [] };

  const exact = [];
  const starts = [];
  const contains = [];
  for (const c of cities) {
    const ru = c.nameRu.toLowerCase();
    const en = c.nameEn.toLowerCase();
    if (ru === q || en === q) exact.push(c);
    else if (ru.startsWith(q) || en.startsWith(q)) starts.push(c);
    else if (ru.includes(q) || en.includes(q)) contains.push(c);
  }
  // Prefer populated places (PPPL / PPLC) over islands/features
  const rank = (c) => (c.feature.startsWith('PPLC') ? 0 : c.feature.startsWith('PPP') ? 1 : 2);
  exact.sort((a, b) => rank(a) - rank(b));
  starts.sort((a, b) => rank(a) - rank(b));
  contains.sort((a, b) => rank(a) - rank(b));

  const results = [...exact, ...starts, ...contains].slice(0, limit).map((c) => {
    const zt = c.zoneCode ? getZoneTable(c.zoneCode) : null;
    return {
      ...c,
      zoneIndexTag: zt?.indexTag || null,
      zoneHeader: zt?.header || null,
      zoneLastTransition: zt?.lastTransitionDate || null,
    };
  });
  return {
    query,
    totalCities: cities.length,
    matches: results.length,
    note: 'Координаты из C:\\ZET 9\\ATLAS\\Cityc.dat, исторические часовые пояса из C:\\ZET 9\\Zones\\tables.dat (2809 зон). Для дат новее zoneLastTransition автоматически сверяется с IANA.',
    results,
  };
}
