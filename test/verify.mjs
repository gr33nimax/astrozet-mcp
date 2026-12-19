import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import { PROJECT_ROOT, BODY_BY_KEY, angularDiff, parseDateParts, parseTimeParts } from '../src/constants.mjs';
import { sweph } from '../src/sweph-client.mjs';
import { searchCity } from '../src/zet-atlas.mjs';
import { getZonesStats, resolveZetTimezone } from '../src/zet-zones.mjs';
import { listTexts, lookupInterpretation, searchInterpretations } from '../src/zet-texts.mjs';
import {
  resolveChartInput, calculateNatal, calculateDignities, calculatePartsForChart, calculateFixedStarsForChart,
  calculateTransits, calculateReturn, calculateProgressions, calculateDirections,
  calculateSynastry, calculateComposite, getCurrentSky, calculateEclipses,
  findElectionWindows, calculateForecast,
} from '../src/astro-engine.mjs';

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}\n  ${err.stack || err.message}`);
    process.exitCode = 1;
  }
}

await test('1. Native swedll32.dll bridge version', async () => {
  const v = await sweph.version();
  assert.ok(v && v.length > 0, 'Empty version');
  console.log(`   swedll32.dll version = ${v}`);
});

await test('2. Reverse-engineered ATLAS (14,164 cities)', async () => {
  const spb = searchCity('Санкт-Петербург', 3);
  assert.equal(spb.totalCities, 14164);
  assert.ok(Math.abs(spb.results[0].lat - 59.9167) < 0.05);
  assert.ok(Math.abs(spb.results[0].lon - 30.25) < 0.1);
  const mo = searchCity('Москва', 3);
  assert.ok(Math.abs(mo.results[0].lat - 55.75) < 0.05);
  assert.ok(Math.abs(mo.results[0].lon - 37.5833) < 0.1);
  console.log(`   ATLAS OK: ${spb.results[0].nameRu} (${spb.results[0].lat}, ${spb.results[0].lon}), ${mo.results[0].nameRu} (${mo.results[0].lat}, ${mo.results[0].lon})`);
});

await test('3. Exact natal aspects match C:\\ZET 9\\Wrk\\aspects.txt', async () => {
  // Reference from Wrk\aspects.txt: 7 Sep 2006 12:56:07 GMT, 0n00 0e00
  const natal = await calculateNatal(
    { name: 'RefAspects', date: '2006-09-07', time: '12:56:07', tz: '+0', lat: 0, lon: 0 },
    { bodies: ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'MeanNode', 'Lilith'], majorOnly: true }
  );
  const oppSunMoon = natal.aspects.find((a) => a.a === 'Sun' && a.b === 'Moon' && a.angle === 180);
  const cnjSunMer = natal.aspects.find((a) => a.a === 'Sun' && a.b === 'Mercury' && a.angle === 0);
  const sxtSunJup = natal.aspects.find((a) => a.a === 'Sun' && a.b === 'Jupiter' && a.angle === 60);
  const oppSatNep = natal.aspects.find((a) => a.a === 'Saturn' && a.b === 'Neptune' && a.angle === 180);
  assert.ok(oppSunMoon, 'Missing Sun-Moon opposition');
  assert.ok(cnjSunMer, 'Missing Sun-Mercury conjunction');
  assert.ok(sxtSunJup, 'Missing Sun-Jupiter sextile');
  assert.ok(oppSatNep, 'Missing Saturn-Neptune opposition');

  // ZET 9 Wrk\aspects.txt exact angles:
  // Sun-Moon: 176°34'58" = 176.58278°
  // Sun-Mercury: 5°46'49" = 5.78028°
  // Sun-Jupiter: 59°37'16" = 59.62111°
  // Saturn-Neptune: 178°57'34" = 178.95944°
  assert.ok(Math.abs(oppSunMoon.exactAngle - 176.58278) < 0.002, `Sun-Moon mismatch: ${oppSunMoon.exactAngleFormatted}`);
  assert.ok(Math.abs(cnjSunMer.exactAngle - 5.78028) < 0.002, `Sun-Mercury mismatch: ${cnjSunMer.exactAngleFormatted}`);
  assert.ok(Math.abs(sxtSunJup.exactAngle - 59.62111) < 0.002, `Sun-Jupiter mismatch: ${sxtSunJup.exactAngleFormatted}`);
  assert.ok(Math.abs(oppSatNep.exactAngle - 178.95944) < 0.002, `Saturn-Neptune mismatch: ${oppSatNep.exactAngleFormatted}`);
  console.log(`   Sun-Moon=${oppSunMoon.exactAngleFormatted} (ref 176°34'58"), Sun-Mer=${cnjSunMer.exactAngleFormatted} (ref 5°46'49"), Sat-Nep=${oppSatNep.exactAngleFormatted} (ref 178°57'34")`);
});

await test('4. Exact transit peak precision (synthetic chart)', async () => {
  const refInput = { name: 'SyntheticRef', date: '1990-05-15', time: '14:30', tz: '+4', city: 'Москва' };
  const natal = await calculateNatal(refInput);
  const tr = await calculateTransits(refInput, '2026-10-05', '2026-10-12', {
    tz: '+3',
    transitBodies: ['Sun', 'Moon'],
    majorOnly: true,
  });
  const peaks = tr.events.filter((e) => e.exact);
  assert.ok(peaks.length >= 5, `Expected >=5 exact transits, got ${peaks.length}`);
  for (const e of peaks.slice(0, 5)) {
    const m = e.exact.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/);
    assert.ok(m, `Bad exact timestamp: ${e.exact}`);
    const [y, mo, d] = parseDateParts(m[1]);
    const [h, mi, s] = parseTimeParts(m[2]);
    const jd = await sweph.julday(y, mo, d, h + mi / 60 + s / 3600 - 3, 1);
    const tPos = await sweph.calc(jd, BODY_BY_KEY[e.transit].seId);
    const nBody = natal.bodies.find((b) => b.key === e.natal);
    const actualAngle = angularDiff(tPos.lon, nBody.lon);
    const err = Math.abs(actualAngle - e.aspectAngle);
    assert.ok(err < 0.01, `Transit peak angle error too large for ${e.transit}-${e.natal}: ${err.toFixed(5)}°`);
  }
  console.log(`   Verified ${Math.min(5, peaks.length)}/${peaks.length} exact transit peaks (< 0.01° error)`);
});

await test('5. Dignities, Parts, Fixed Stars', async () => {
  const sample = { name: 'Sample', date: '1990-05-15', time: '14:30', tz: '+4', city: 'Москва' };
  const dig = await calculateDignities(sample);
  assert.equal(dig.planets.length, 7);
  const parts = await calculatePartsForChart(sample, { partSet: 'Parts.prs', limit: 15 });
  assert.ok(parts.count >= 10, `Too few parts: ${parts.count}`);
  const stars = await calculateFixedStarsForChart(sample, { maxOrb: 2.0 });
  assert.ok(Array.isArray(stars.conjunctions));
  console.log(`   strongest=${dig.strongestPlanet}, parts=${parts.count}, stars=${stars.conjunctions.length}`);
});

await test('6. Returns, Progressions, Directions, Synastry, Composite', async () => {
  const a = { name: 'A', date: '1990-05-15', time: '14:30', tz: '+4', city: 'Москва' };
  const b = { name: 'B', date: '1992-08-22', time: '09:15', tz: '+4', city: 'Санкт-Петербург' };
  const sr = await calculateReturn(a, 'Sun', 2026);
  assert.ok(sr.returnMoment.utc.startsWith('2026-05-'));
  const pr = await calculateProgressions(a, '2026-12-19');
  assert.ok(pr.ageYears > 36 && pr.ageYears < 37);
  const dr = await calculateDirections(a, '2026-12-19', { method: 'solar_arc' });
  assert.ok(dr.arcDeg > 30 && dr.arcDeg < 42);
  const syn = await calculateSynastry(a, b);
  assert.ok(syn.aspects.length > 5);
  const comp = await calculateComposite(a, b, { method: 'midpoint' });
  assert.ok(comp.bodies.length > 10);
  const dav = await calculateComposite(a, b, { method: 'davison' });
  assert.ok(dav.bodies.length > 10);
  console.log(`   SR=${sr.returnMoment.local}, progAge=${pr.ageYears}, SA=${dr.arcFormatted}, synAspects=${syn.aspects.length}`);
});

await test('7. Sky, Eclipses, Election, Forecast', async () => {
  const sky = await getCurrentSky({ date: '2026-12-19', time: '17:50', tz: '+3', lat: 55.75, lon: 37.58 });
  assert.ok(sky.moon.phaseName && sky.planetaryHour?.ruler);
  const ecl = await calculateEclipses('2026-01-01', 4, { date: '1990-05-15', time: '14:30', tz: '+4', city: 'Москва' });
  assert.equal(ecl.eclipses.length, 4);
  const elec = await findElectionWindows('2026-12-20', '2026-12-27', { focus: 'business', stepHours: 6 });
  assert.ok(elec.bestWindows.length > 0);
  const fc = await calculateForecast({ date: '1990-05-15', time: '14:30', tz: '+4', city: 'Москва' }, '2026-12-19', '2026-12-26', { limit: 15 });
  assert.ok(fc.transits.totalEvents >= 0 && fc.upcomingEclipses.length === 4);
  console.log(`   Moon=${sky.moon.phaseName} (${sky.moon.illuminationPct}%), Hour=${sky.planetaryHour.ruler}, Eclipses=${ecl.eclipses.length}`);
});

await test('8. Russian interpretation libraries (Sakoyan, Globa, Business)', async () => {
  const texts = listTexts();
  assert.ok(texts.length >= 25);
  const sak = lookupInterpretation('Sakoyan. Planet in sign.txt', '01.01');
  assert.ok(sak.matched && sak.body.length > 100);
  const glo = lookupInterpretation('Globa. Transit.txt', 'SOL.CNJ.MON');
  assert.ok(glo.matched && glo.body.length > 50);
  const hits = searchInterpretations('романтик', 'Globa', 3);
  assert.ok(hits.length > 0);
  console.log(`   libraries=${texts.length}, Sakoyan/Globa lookups OK, search hits=${hits.length}`);
});

await test('9. MCP stdio protocol handshake & tool calls', async () => {
  const serverPath = path.join(PROJECT_ROOT, 'src', 'server.mjs');
  const proc = spawn(process.execPath, [serverPath], { stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  proc.stderr.on('data', (c) => { stderr += c.toString(); });
  const rl = readline.createInterface({ input: proc.stdout, crlfDelay: Infinity });
  const pending = new Map();
  let parseErrors = 0;
  rl.on('line', (line) => {
    try {
      const msg = JSON.parse(line);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    } catch {
      parseErrors += 1;
      console.error('Non-JSON stdout:', line);
    }
  });
  const call = (id, method, params = {}) => new Promise((res, rej) => {
    pending.set(id, res);
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    setTimeout(() => rej(new Error(`Timeout on ${method}`)), 10000);
  });

  const init = await call(1, 'initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'verify', version: '1.0' } });
  assert.equal(init.result.serverInfo.name, 'astrozet-mcp');
  proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const list = await call(2, 'tools/list');
  assert.ok(list.result.tools.length >= 25, `Expected >=25 tools, got ${list.result.tools.length}`);
  const status = await call(3, 'tools/call', { name: 'zet_status', arguments: {} });
  assert.equal(status.result.isError, false);
  const statusObj = JSON.parse(status.result.content[0].text);
  assert.equal(statusObj.atlasCityCount, 14164);
  assert.equal(statusObj.zones.zoneCount, 2809);
  const tzRes = await call(4, 'tools/call', { name: 'lookup_timezone', arguments: { city: 'Москва', date: '1985-07-15', time: '12:00' } });
  assert.equal(tzRes.result.isError, false);
  const tzObj = JSON.parse(tzRes.result.content[0].text);
  assert.equal(tzObj.recommended.offsetHours, 4);
  assert.ok(tzObj.recommended.source.startsWith('zet9-zones:'));
  assert.equal(parseErrors, 0, 'Stdout must contain strictly JSON-RPC messages');

  proc.stdin.end();
  await new Promise((res) => proc.on('exit', res));
  console.log(`   MCP OK: ${list.result.tools.length} tools, swedll32=${statusObj.swedll32Version}, zones=${statusObj.zones.zoneCount}, stderr=${stderr.length}B`);
});

await test('10. Reverse-engineered Zones\\tables.dat historical timezones', async () => {
  const stats = getZonesStats();
  assert.equal(stats.available, true);
  assert.equal(stats.zoneCount, 2809);
  // Moscow 1985 summer (+4) vs winter (+3) from ZET 9 tables.dat
  const mSummer = resolveZetTimezone('06', '1985-07-15', '12:00');
  const mWinter = resolveZetTimezone('06', '1985-01-15', '12:00');
  assert.equal(mSummer.offsetHours, 4);
  assert.equal(mWinter.offsetHours, 3);
  // Novosibirsk 1995-07-15 (+7 from ZET 9)
  const nsk1995 = await resolveChartInput({ city: 'Новосибирск', date: '1995-07-15', time: '12:00' });
  assert.equal(nsk1995.tzOffsetHours, 7);
  assert.ok(nsk1995.tzSource.startsWith('zet9-zones:76USSR76'));
  // Moscow 2026-12-19 (ZET 9 table ends Mar 2011 -> detects stale +4 and uses IANA +3!)
  const msk2026 = await resolveChartInput({ city: 'Москва', date: '2026-12-19', time: '12:00' });
  assert.equal(msk2026.tzOffsetHours, 3);
  assert.ok(msk2026.tzSource.startsWith('iana-after-zet-table:'));
  // New York 2014 summer EDT (-4), London 2014 summer BST (+1), Tokyo 1990 (+9)
  const ny = resolveZetTimezone('UW', '2014-07-15', '12:00');
  const lon = resolveZetTimezone('<b', '2014-07-15', '12:00');
  const tky = resolveZetTimezone('AO', '1990-01-01', '12:00');
  assert.equal(ny.offsetHours, -4);
  assert.equal(lon.offsetHours, 1);
  assert.equal(tky.offsetHours, 9);
  console.log(`   zones=${stats.zoneCount}, Moscow 85-sum=+${mSummer.offsetHours}/win=+${mWinter.offsetHours}, Nsk95=+${nsk1995.tzOffsetHours} (${nsk1995.tzSource}), Msk26=+${msk2026.tzOffsetHours} (${msk2026.tzSource})`);
});

await sweph.close();
console.log(`\nSummary: ${passed} / 10 passed`);
