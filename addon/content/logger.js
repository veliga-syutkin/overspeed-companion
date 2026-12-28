// Speed logs, tab-separated, so the Python tools (tools/compare_logs.py,
// tools/map_log.py) read the exported files.
//
// Storage (extension storage, this browser only):
//   logs:index        [{ id, name, player, kind, start, lines, own, car }]
//   log:<id>:<n>      text chunks of about 200 KB
// Only the `logKeep` most recent own logs are kept; imported logs (other
// players) are kept until deleted. A log that never reached 20 km/h (menus,
// parked) is deleted when it stops: there is nothing in it to analyse.
// The car is written in a comment line, "# car: <name>", once known.
'use strict';

// Columns are read by name (here and in the Python tools): new ones go at the end.
OC.HEADER = '# time\tkmh\tevent\tdistance_m\tx\ty\tz\trace\tlap\tlap_time\trpm\tgear\tthrottle\tbrake\tstate'
  + '\thandbrake\tsteer\tnitrous\tnitrous_on\tslip_deg\taccel_long\taccel_lat\twheelspin\tlock\tposition\twet'
  + '\taccel_up\troll_rate\tpitch_rate\tyaw_rate'
  + '\tcruise_kmh\tgps_bearing\tgps_m\tbrake_temp_f\tbrake_temp_r\tgrip_min\n';

// Grounds that are off the road (two wheels or more on them: "offroad" in the
// state column; one wheel is a cut corner).
const OFFROAD = new Set(['GRASS', 'DIRT', 'GRAVEL', 'DEEP_WATER', 'PLANT']);
const CHUNK = 200000;
const MOVING_KMH = 20;      // a log that never reaches this speed is empty

OC.logger = {
  current: null,        // { id, meta, chunk, text, auto } while logging
  lastLine: 0,
  flushTimer: null,

  async index() {
    return (await OC.api.storage.local.get('logs:index'))['logs:index'] || [];
  },

  async saveIndex(index) {
    await OC.api.storage.local.set({ 'logs:index': index });
  },

  get active() { return this.current !== null; },

  async start(kind) {
    if (this.current) return;
    const now = new Date();
    const stamp = OC.stamp(now).slice(0, 19).replace(' ', '_').replace(/:/g, '-');
    const id = `${Date.now()}`;
    const name = `speed_${stamp}${kind ? '_' + kind.replace(/[^a-z0-9]/gi, '').toLowerCase() : ''}.log`;
    const meta = { id, name, player: 'Me', kind: kind || 'free run', start: now.getTime(), lines: 0, own: true };
    const text = '# overspeed_companion speed log (source: U2Revived game feed)\n'
      + `# addon: ${OC.api.runtime.getManifest().version}\n`
      + `# settings: activate_kmh=${OC.settings.activateKmh} deactivate_kmh=${OC.settings.deactivateKmh}\n`
      + OC.HEADER;
    this.current = { id, meta, chunk: 0, text, auto: false, maxKmh: 0, lastLap: null, laps: 0 };
    this.marks = 0;
    const index = await this.index();
    index.push(meta);
    await this.saveIndex(index);
    await this.prune();
    this.flushTimer = setInterval(() => this.flush(), 3000);
    OC.refresh();
  },

  // Resolves to true when the log was deleted as empty.
  async stop() {
    if (!this.current) return false;
    clearInterval(this.flushTimer);
    await this.flush();
    const done = this.current;
    this.current = null;
    const empty = done.maxKmh < MOVING_KMH;
    if (empty) {
      await this.remove(done.id);
      if (OC.panel.f.logNote) OC.panel.f.logNote.textContent = OC.t('Log deleted: the car never reached {speed} {unit}.', { speed: Math.round(OC.toUnit(MOVING_KMH)), unit: OC.unitLabel() });
    }
    OC.refresh();
    return empty;
  },

  async flush() {
    const cur = this.current;
    if (!cur || !OC.alive()) return;
    await OC.api.storage.local.set({ [`log:${cur.id}:${cur.chunk}`]: cur.text });
    if (cur.text.length > CHUNK) {        // start a new chunk
      cur.chunk += 1;
      cur.text = '';
    }
    const index = await this.index();
    const entry = index.find((e) => e.id === cur.id);
    if (entry) {
      entry.lines = cur.meta.lines;
      if (cur.meta.car) entry.car = cur.meta.car;
      if (cur.meta.place) entry.place = cur.meta.place;
      entry.chunks = cur.chunk + 1;
      await this.saveIndex(index);
    }
  },

  write(fields, wall) {
    if (!this.current) return;
    this.current.text += OC.stamp(new Date(wall)) + '\t' + fields.join('\t') + '\n';
    this.current.meta.lines += 1;
  },

  // One line per game frame, at most logHz per second.
  sample(m, wall) {
    const cur = this.current;
    if (!cur) return;
    this.lapEvents(m, wall);
    // A few ms of slack: the game's frames do not come exactly on time.
    if (wall - this.lastLine < 1000 / OC.clamp(Number(OC.settings.logHz) || 20, 1, 60) - 4) return;
    this.lastLine = wall;
    if (!cur.meta.car && m.car) {
      const car = OC.carName(m.carModel);
      if (car) {
        cur.meta.car = car;
        cur.text += `# car: ${car}\n` + (m.carKey ? `# car_key: ${m.carKey}\n` : '');
        cur.meta.place = `map=${m.map || '-'} track=${Number(m.track) || 0}${m.mode && m.mode.canyon && m.mode.canyon.on ? ' canyon' : ''}`;
        cur.text += `# place: ${cur.meta.place}\n`;
      }
    }
    // The car's sheet from the feed's car-info, as one JSON comment line:
    // two cars that drive alike can still differ in their tuning. Only when
    // ticked (logCarInfo): a shared log would show the player's tuning.
    if (cur.meta.car && OC.settings.logCarInfo && OC.carInfo && cur.carInfoObj !== OC.carInfo) {
      cur.carInfoObj = OC.carInfo;
      let json = null;
      try { json = JSON.stringify(OC.carInfo); } catch (e) { /* not serialisable */ }
      if (json && json !== cur.carInfo) { cur.carInfo = json; cur.text += `# car_info: ${json}\n`; }
    }
    cur.maxKmh = Math.max(cur.maxKmh, 3.6 * (m.speed || 0));
    const race = m.race || {};
    const pos = (m.pos || []).concat([0, 0, 0]);
    const state = Object.entries(m.state || {}).filter(([, v]) => v).map(([k]) => k);
    if (m.airborne) state.push('airborne');
    const wheels = m.wheels || {};
    const ground = wheels.ground || [], surface = wheels.surface || [];
    if (surface.filter((s, k) => ground[k] !== false && OFFROAD.has(s)).length >= 2) state.push('offroad');
    const f = (v, digits = 2) => (Number(v) || 0).toFixed(digits);
    // Slip angle: the car's travel against where it points (positive: sliding to the left).
    const vl = m.velLocal || [0, 0, 0];
    const slip = (m.speed || 0) > 3 ? Math.atan2(Number(vl[1]) || 0, Math.abs(Number(vl[0]) || 0)) * 180 / Math.PI : 0;
    const acc = m.accel || [0, 0, 0];
    const av = m.angVel || [0, 0, 0];   // roll, pitch, yaw rates, rad/s
    const { spin, lock } = OC.wheelSlip(m, OC.rearShare);
    // Cruise control's speed (0: off), the GPS route (degrees off the nose,
    // + right; metres to the waypoint), the brakes' heat (°C, front and rear
    // averages, Hot Brakes only) and the least tyre grip (multiplier).
    const cruise = m.cruise && m.cruise.on ? 3.6 * (Number(m.cruise.target) || 0) : 0;
    const gps = m.gps || {};
    const bt = wheels.hotBrakes && Array.isArray(wheels.brakeTemp) ? wheels.brakeTemp.map(Number) : null;
    const grip = Array.isArray(wheels.grip) && wheels.grip.length ? Math.min(...wheels.grip.map(Number)) : 0;
    this.write([
      f(3.6 * (m.speed || 0), 1), '', f(m.distance, 1), f(pos[0]), f(pos[1]), f(pos[2]),
      m.mode && m.mode.canyon && m.mode.canyon.on ? 'canyon' : race.kind || '', String(race.lap || 0), f(race.lapTime, 3),
      f(m.rpm, 0), String(m.gear ?? ''), f(m.throttle), f(m.brake), state.join(','),
      f(m.handbrake), f(m.steer), f(m.nitrous, 3), m.nitrousOn ? '1' : '0', f(slip, 1),
      f(acc[0], 1), f(acc[1], 1), f(spin, 1), f(lock, 1),
      String(race.position || 0), f(m.wet),
      f(acc[2], 1), f(av[0], 3), f(av[1], 3), f(av[2], 3),
      f(cruise, 0), gps.on && typeof gps.bearing === 'number' ? f(gps.bearing, 0) : '', gps.on ? f(gps.distance, 0) : '',
      bt ? f((bt[0] + bt[1]) / 2, 0) : '', bt ? f((bt[2] + bt[3]) / 2, 0) : '', f(grip),
    ], wall);
  },

  // The game's own lap times (LAP <n> <s>), every one, whatever the line rate,
  // and how each race ended (FINISH <reason> place=<n> time=<s>: the line,
  // outrun won or lost, a blown engine, a totalled car, out of time).
  lapEvents(m, wall) {
    const cur = this.current, race = m.race || {};
    const ev = m.events || {}, reason = ev.finishReason || null;
    const finishKey = `${Number(ev.raceFinishes) || 0}|${reason}`;
    if (cur.finishKey !== undefined && finishKey !== cur.finishKey && reason) {
      this.write(['', `FINISH ${reason}${ev.finishPlace ? ` place=${ev.finishPlace}` : ''}${ev.finishTime ? ` time=${Number(ev.finishTime).toFixed(3)}` : ''}`], wall);
    }
    cur.finishKey = finishKey;
    const last = Number(race.lastLap) || 0;
    if (cur.lastLap === null) { cur.lastLap = last; return; }   // the previous race's, if any
    if (last > 0 && last !== cur.lastLap) {
      cur.laps += 1;
      this.write(['', `LAP ${cur.laps} ${last.toFixed(3)}${race.bestLap ? ` best=${Number(race.bestLap).toFixed(3)}` : ''}`], wall);
    }
    cur.lastLap = last;
  },

  event(text, kmh) {
    this.write([kmh == null ? '' : Number(kmh).toFixed(1), text], Date.now());
  },

  // Keep only the logKeep most recent own logs.
  async prune() {
    const index = await this.index();
    const own = index.filter((e) => e.own).sort((a, b) => a.start - b.start);
    const extra = own.slice(0, Math.max(0, own.length - Math.max(1, OC.settings.logKeep)));
    for (const e of extra) await this.remove(e.id, index);
  },

  async remove(id, index) {
    index = index || await this.index();
    const entry = index.find((e) => e.id === id);
    if (!entry || (this.current && this.current.id === id)) return;
    const keys = [];
    for (let n = 0; n < (entry.chunks || 1) + 1; n++) keys.push(`log:${id}:${n}`);
    await OC.api.storage.local.remove(keys);
    index.splice(index.indexOf(entry), 1);
    await this.saveIndex(index);
  },

  async text(entry) {
    const keys = [];
    for (let n = 0; n < (entry.chunks || 1) + 1; n++) keys.push(`log:${entry.id}:${n}`);
    const got = await OC.api.storage.local.get(keys);
    return keys.map((k) => got[k] || '').join('');
  },

  // Download as a file, readable by the Python tools.
  async exportLog(entry) {
    if (this.current && this.current.id === entry.id) await this.flush();
    const blob = new Blob([await this.text(entry)], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = entry.player === 'Me' ? entry.name : `${entry.player}__${entry.name}`;
    document.documentElement.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  },

  // Every log in one zip file (stored, not compressed): one download, which
  // the Python tools read as it is (tools/compare_logs.py logs.zip).
  // ids: only these logs (a selection), every log otherwise.
  async exportAll(ids) {
    if (this.current) await this.flush();
    let index = await this.index();
    if (ids) index = index.filter((e) => ids.has(e.id));
    if (!index.length) return 0;
    const enc = new TextEncoder();
    const files = [];
    for (const entry of [...index].sort((a, b) => a.start - b.start)) {
      files.push({
        name: entry.player === 'Me' ? entry.name : `${entry.player}__${entry.name}`,
        data: enc.encode(await this.text(entry)), date: new Date(entry.start),
      });
    }
    const blob = OC.zip(files);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `overspeed-logs_${OC.stamp(new Date()).slice(0, 10)}.zip`;
    document.documentElement.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    return files.length;
  },

  // Other players' logs: .log files and zip files of logs (an Export all of
  // theirs). A file named <player>__speed_….log keeps that player's name;
  // the others are kept under `player`. Logs already here are skipped.
  // Returns { imported, skipped, unnamed, bad }.
  async importFiles(files, player) {
    const items = [];
    let bad = 0;
    for (const file of files) {
      if (/\.zip$/i.test(file.name)) {
        try {
          for (const z of await OC.unzip(await file.arrayBuffer())) {
            if (/\.log$/i.test(z.name)) items.push({ name: z.name.split('/').pop(), text: () => new TextDecoder().decode(z.data) });
          }
        } catch (e) { bad++; }
      } else {
        items.push({ name: file.name, text: () => file.text() });
      }
    }
    const result = { imported: 0, skipped: 0, unnamed: 0, bad };
    const index = await this.index();
    const have = new Set(index.map((e) => `${e.player}|${e.name}`));
    for (const item of items) {
      const named = item.name.includes('__');
      const who = named ? item.name.split('__')[0].replace(/[^\w -]/g, '').trim().slice(0, 20) : player;
      const base = named ? item.name.split('__').slice(1).join('__') : item.name;
      if (!who) { result.unnamed++; continue; }
      if (have.has(`${who}|${base}`)) { result.skipped++; continue; }
      try {
        await this.importText(base, await item.text(), who);
        have.add(`${who}|${base}`);
        result.imported++;
      } catch (e) { result.bad++; }
    }
    return result;
  },

  async importText(base, text, player) {
    if (!/^# time\t/m.test(text)) throw new Error('not a speed log');
    const kind = (/_\d\d-\d\d-\d\d_([a-z]+)\.log$/.exec(base) || [])[1] || 'free run';
    const first = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)/m.exec(text);
    const car = (/^# car: (.+)$/m.exec(text) || [])[1];
    const place = (/^# place: (.+)$/m.exec(text) || [])[1];
    const id = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
    const chunks = [];
    for (let i = 0; i < text.length; i += CHUNK) chunks.push(text.slice(i, i + CHUNK));
    const store = {};
    chunks.forEach((c, n) => { store[`log:${id}:${n}`] = c; });
    await OC.api.storage.local.set(store);
    const index = await this.index();
    index.push({
      id, name: base, player, kind, own: false, chunks: chunks.length, car: car ? car.trim() : undefined,
      place: place ? place.trim() : undefined,
      start: first ? new Date(first[1].replace(' ', 'T')).getTime() : Date.now(),
      lines: text.split('\n').length,
    });
    await this.saveIndex(index);
  },
};

// The files of a zip file: [{ name, data: Uint8Array }]. Stored or deflated
// entries (any zip tool's), read from the central directory.
OC.unzip = async function (buffer) {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('not a zip file');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const out = [];
  for (let n = 0; n < count; n++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('damaged zip file');
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true), extraLen = view.getUint16(at + 30, true);
    const commentLen = view.getUint16(at + 32, true), local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const raw = bytes.subarray(start, start + size);
    let data;
    if (method === 0) data = raw.slice();
    else if (method === 8) {
      const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      data = new Uint8Array(await new Response(stream).arrayBuffer());
    } else continue;
    out.push({ name, data });
  }
  return out;
};

// A zip file of [{ name, data: Uint8Array, date }], stored (no compression).
OC.zip = (files) => {
  const table = OC.zip.table || (OC.zip.table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  }));
  const crc32 = (bytes) => {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), d = f.date;
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const local = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, time, 2], [12, date, 2], [14, crc, 4],
      [18, f.data.length, 4], [22, f.data.length, 4], [26, name.length, 2], [28, 0, 2]]
      .forEach(([at, v, size]) => (size === 4 ? local.setUint32(at, v, true) : local.setUint16(at, v, true)));
    const entry = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, time, 2], [14, date, 2],
      [16, crc, 4], [20, f.data.length, 4], [24, f.data.length, 4], [28, name.length, 2], [30, 0, 2], [32, 0, 2],
      [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, offset, 4]]
      .forEach(([at, v, size]) => (size === 4 ? entry.setUint32(at, v, true) : entry.setUint16(at, v, true)));
    parts.push(local, name, f.data);
    central.push(entry, name);
    offset += 30 + name.length + f.data.length;
  }
  const size = central.reduce((s, p) => s + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, files.length, 2], [10, files.length, 2], [12, size, 4],
    [16, offset, 4], [20, 0, 2]]
    .forEach(([at, v, s]) => (s === 4 ? end.setUint32(at, v, true) : end.setUint16(at, v, true)));
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
};
