import { spawn } from 'node:child_process';
import fs from 'node:fs';
import readline from 'node:readline';
import { BRIDGE_EXE, ZET9_DIR, SEFLG_SWIEPH, SEFLG_SPEED, SE_GREG_CAL } from './constants.mjs';

export class SwephClient {
  constructor(zetDir = ZET9_DIR, bridgeExe = BRIDGE_EXE) {
    this.zetDir = zetDir;
    this.bridgeExe = bridgeExe;
    this.proc = null;
    this.rl = null;
    this.queue = [];
    this.closed = false;
  }

  ensureStarted() {
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) return;
    if (!fs.existsSync(this.bridgeExe)) {
      throw new Error(`Bridge executable not found: ${this.bridgeExe}. Run "npm run build:bridge" first.`);
    }
    this.closed = false;
    this.proc = spawn(this.bridgeExe, [this.zetDir], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.rl = readline.createInterface({ input: this.proc.stdout, crlfDelay: Infinity });
    this.rl.on('line', (line) => {
      const pending = this.queue.shift();
      if (!pending) return;
      if (line.startsWith('OK\t')) {
        pending.resolve(line.slice(3).split('\t'));
      } else if (line.startsWith('ERR\t')) {
        pending.reject(new Error(line.slice(4)));
      } else {
        pending.reject(new Error(`Unexpected bridge response: ${line}`));
      }
    });
    this.proc.stderr.on('data', (chunk) => {
      process.stderr.write(`[zet-sweph-bridge] ${chunk}`);
    });
    this.proc.on('exit', (code) => {
      const err = new Error(`zet-sweph-bridge exited with code ${code}`);
      while (this.queue.length > 0) {
        this.queue.shift().reject(err);
      }
      this.proc = null;
      this.rl = null;
    });
  }

  send(cmdLine) {
    this.ensureStarted();
    return new Promise((resolve, reject) => {
      this.queue.push({ resolve, reject });
      this.proc.stdin.write(cmdLine + '\n', 'utf8');
    });
  }

  async version() {
    const [v] = await this.send('version');
    return v;
  }

  async julday(year, month, day, hourUt, gregFlag = SE_GREG_CAL) {
    const [jd] = await this.send(`julday\t${year}\t${month}\t${day}\t${hourUt}\t${gregFlag}`);
    return parseFloat(jd);
  }

  async revjul(jd, gregFlag = SE_GREG_CAL) {
    const [y, m, d, h] = await this.send(`revjul\t${jd}\t${gregFlag}`);
    return { year: parseInt(y, 10), month: parseInt(m, 10), day: parseInt(d, 10), hour: parseFloat(h) };
  }

  async calc(jd, ipl, iflag = SEFLG_SWIEPH | SEFLG_SPEED) {
    const [rc, lon, lat, dist, speedLon, speedLat, speedDist, warn] = await this.send(`calc\t${jd}\t${ipl}\t${iflag}`);
    return {
      rc: parseInt(rc, 10),
      lon: parseFloat(lon),
      lat: parseFloat(lat),
      dist: parseFloat(dist),
      speedLon: parseFloat(speedLon),
      speedLat: parseFloat(speedLat),
      speedDist: parseFloat(speedDist),
      warning: warn || '',
    };
  }

  async batchCalc(ipls, jds, iflag = SEFLG_SWIEPH | SEFLG_SPEED) {
    if (ipls.length === 0 || jds.length === 0) return [];
    const CHUNK = 200; // keep command line compact
    const results = [];
    for (let k = 0; k < jds.length; k += CHUNK) {
      const slice = jds.slice(k, k + CHUNK);
      const [payload] = await this.send(`batch_calc\t${iflag}\t${ipls.join(',')}\t${slice.join(',')}`);
      const rows = payload ? payload.split('|') : [];
      for (const row of rows) {
        results.push(
          row.split(';').map((cell) => {
            const [lon, spd, lat] = cell.split(',');
            return { lon: parseFloat(lon), speedLon: parseFloat(spd), lat: parseFloat(lat) };
          })
        );
      }
    }
    return results;
  }

  async houses(jd, lat, lon, hsys = 'P', iflag = SEFLG_SWIEPH) {
    const [cuspsStr, ascmcStr] = await this.send(`houses\t${jd}\t${lat}\t${lon}\t${hsys}\t${iflag}`);
    const cusps = cuspsStr.split(',').map(parseFloat);
    const ascmc = ascmcStr.split(',').map(parseFloat);
    return {
      cusps, // 12 house cusps (index 0 = H1 .. 11 = H12)
      asc: ascmc[0],
      mc: ascmc[1],
      armc: ascmc[2],
      vertex: ascmc[3],
      eqAsc: ascmc[4],
      coAscKoch: ascmc[5],
      coAscMunkasey: ascmc[6],
      polarAsc: ascmc[7],
    };
  }

  async fixstar(jd, starName, iflag = SEFLG_SWIEPH) {
    const [name, lon, lat, mag] = await this.send(`fixstar\t${jd}\t${starName}\t${iflag}`);
    return { name, lon: parseFloat(lon), lat: parseFloat(lat), mag: parseFloat(mag) };
  }

  async riseTrans(jd, ipl, rsmi, lon, lat, alt = 0) {
    const [tret] = await this.send(`rise_trans\t${jd}\t${ipl}\t${rsmi}\t${lon}\t${lat}\t${alt}\t${SEFLG_SWIEPH}`);
    return parseFloat(tret);
  }

  async pheno(jd, ipl) {
    const [phaseAngle, phaseIllum, elongation, diam, mag] = await this.send(`pheno\t${jd}\t${ipl}\t${SEFLG_SWIEPH}`);
    return {
      phaseAngle: parseFloat(phaseAngle),
      illumination: parseFloat(phaseIllum),
      elongation: parseFloat(elongation),
      apparentDiameter: parseFloat(diam),
      magnitude: parseFloat(mag),
    };
  }

  async solEclipse(jdStart, backward = false) {
    const res = await this.send(`sol_eclipse\t${jdStart}\t${backward ? 1 : 0}`);
    return {
      flags: parseInt(res[0], 10),
      maxJd: parseFloat(res[1]),
      centralBeginJd: parseFloat(res[2]),
      centralEndJd: parseFloat(res[3]),
      partialBeginJd: parseFloat(res[4]),
      partialEndJd: parseFloat(res[5]),
    };
  }

  async lunEclipse(jdStart, backward = false) {
    const res = await this.send(`lun_eclipse\t${jdStart}\t${backward ? 1 : 0}`);
    return {
      flags: parseInt(res[0], 10),
      maxJd: parseFloat(res[1]),
      partialBeginJd: parseFloat(res[2]),
      partialEndJd: parseFloat(res[3]),
      totalBeginJd: parseFloat(res[4]),
      totalEndJd: parseFloat(res[5]),
      penumbralBeginJd: parseFloat(res[6]),
    };
  }

  async deltat(jd) {
    const [dt] = await this.send(`deltat\t${jd}`);
    return parseFloat(dt);
  }

  async close() {
    if (this.closed || !this.proc) return;
    this.closed = true;
    try {
      await this.send('quit');
    } catch {
      try { this.proc.kill(); } catch { }
    }
  }
}

export const sweph = new SwephClient();
