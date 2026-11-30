// Speed logs, in the same tab-separated format as the desktop app, so the
// Python tools (compare_logs.py, map_log.py) read the exported files.
//
// Storage (extension storage, this browser only):
//   logs:index        [{ id, name, player, kind, start, lines, own }]
//   log:<id>:<n>      text chunks of about 200 KB
// Only the `logKeep` most recent own logs are kept; imported logs (other
// players) are kept until deleted.
'use strict';

OC.HEADER = '# time\tkmh\tevent\tdistance_m\tx\ty\tz\trace\tlap\tlap_time\trpm\tgear\tthrottle\tbrake\tstate\n';
const CHUNK = 200000;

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
      + `# settings: activate_kmh=${OC.settings.activateKmh} deactivate_kmh=${OC.settings.deactivateKmh}\n`
      + OC.HEADER;
    this.current = { id, meta, chunk: 0, text, auto: false };
    const index = await this.index();
    index.push(meta);
    await this.saveIndex(index);
    await this.prune();
    this.flushTimer = setInterval(() => this.flush(), 3000);
    OC.refresh();
  },

  async stop() {
    if (!this.current) return;
    clearInterval(this.flushTimer);
    await this.flush();
    this.current = null;
    OC.refresh();
  },

  async flush() {
    const cur = this.current;
    if (!cur) return;
    await OC.api.storage.local.set({ [`log:${cur.id}:${cur.chunk}`]: cur.text });
    if (cur.text.length > CHUNK) {        // start a new chunk
      cur.chunk += 1;
      cur.text = '';
    }
    const index = await this.index();
    const entry = index.find((e) => e.id === cur.id);
    if (entry) {
      entry.lines = cur.meta.lines;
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
    if (!this.current || wall - this.lastLine < 1000 / Math.max(1, OC.settings.logHz)) return;
    this.lastLine = wall;
    const race = m.race || {};
    const pos = (m.pos || []).concat([0, 0, 0]);
    const state = Object.entries(m.state || {}).filter(([, v]) => v).map(([k]) => k);
    if (m.airborne) state.push('airborne');
    const f = (v, digits = 2) => Number(v || 0).toFixed(digits);
    this.write([
      f(3.6 * (m.speed || 0), 1), '', f(m.distance, 1), f(pos[0]), f(pos[1]), f(pos[2]),
      race.kind || '', String(race.lap || 0), f(race.lapTime, 3),
      f(m.rpm, 0), String(m.gear ?? ''), f(m.throttle), f(m.brake), state.join(','),
    ], wall);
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

  // Another player's log, kept under their name.
  async importLog(file, player) {
    const text = await file.text();
    if (!/^# time\t/m.test(text)) throw new Error('not a speed log');
    const base = file.name.includes('__') ? file.name.split('__').slice(1).join('__') : file.name;
    const kind = (/_\d\d-\d\d-\d\d_([a-z]+)\.log$/.exec(base) || [])[1] || 'free run';
    const first = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)/m.exec(text);
    const id = `${Date.now()}`;
    const chunks = [];
    for (let i = 0; i < text.length; i += CHUNK) chunks.push(text.slice(i, i + CHUNK));
    const store = {};
    chunks.forEach((c, n) => { store[`log:${id}:${n}`] = c; });
    await OC.api.storage.local.set(store);
    const index = await this.index();
    index.push({
      id, name: base, player, kind, own: false, chunks: chunks.length,
      start: first ? new Date(first[1].replace(' ', 'T')).getTime() : Date.now(),
      lines: text.split('\n').length,
    });
    await this.saveIndex(index);
  },
};
