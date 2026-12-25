// The "launch bug" of online races, seen live from the local car alone.
//
// Seen on nfsu2.xyz (two logs of 25 Dec 2026, a client in an online race):
// from the green light, the car covers about 1.21 times the distance its own
// speed gives, for about 25 s, while the race clock keeps to real time; then
// the clock steps back (-0.232 s in one line) and all is normal again, but the
// ~5 s of physics gained stay won. The cause is not known.
//
// Measured on the feed only (speed, position, race clock, accel_long), over a
// sliding one-second window:
//   ratio  distance between positions / (speed x real time)  (1.000 at 60 fps,
//          about 1.013 in all the 3.1.1 logs of one player, 1.21 in the bug)
//   accel  speed's change / accel_long's (about 1.2 in the bug)
//   clock  race clock / real time
// Events (in the speed log, like IMPACT):
//   LAUNCH_BUG start t=+2.4s ratio=1.21 accel=1.20 clock=1.015
//   CLOCK_RESYNC jump=-0.232s t=+24.76s
//   LAUNCH_BUG end t=+24.8s dur=22.4s gain=4.8s
//   LAUNCH_SUMMARY start=bugged dur=22.4s gain=4.8s resync=-0.232s base=1.013
// t is the time since the green light (the end of the countdown), or the race
// clock when no countdown was seen.

OC.launchDetector = function () {
  const WINDOW = 1.0;          // s
  const HIGH = 1.10;           // ratio for the bug (the 1.013 base well under it)
  const LOW = 1.05;            // back to normal under it
  const HOLD = 2.0;            // s above HIGH (or under LOW) before it counts
  const MIN_V = 20 / 3.6;      // m/s: a real move
  const MIN_E = 20;            // m expected in the window
  const MAX_DT = 0.3;          // s between two samples (more: the feed stopped)
  const BAD = ['menu', 'paused', 'cutscene', 'finished', 'autopilot', 'replay', 'photo', 'drone'];

  let prev = null, win = [], race = null;

  function newRace() {
    return { countdown: false, green: null, phase: null, hi: null, lo: null,
      bugs: 0, dur: 0, gain: 0, resync: null, baseD: 0, baseE: 0, seen: 0 };
  }
  const fmt = (v, d) => (v >= 0 ? '+' : '') + v.toFixed(d);

  // m: the feed's car message; t: seconds (real time). Returns the events.
  function feed(m, t) {
    const out = [];
    const s = m.state || {};
    const inRace = !!s.race && !!m.car;
    if (!inRace) {
      if (race) out.push(...close());
      prev = null; win = [];
      return out;
    }
    // Finished (the results), or a restart's new countdown: this race is over.
    if (race && race.seen && (s.finished || s.countdown)) out.push(...close());
    if (s.finished) { prev = null; win = []; return out; }
    if (!race) race = newRace();
    const r = m.race || {};
    if (s.countdown) { race.countdown = true; race.green = null; }
    else if (race.countdown && race.green === null) race.green = t;
    const lapTime = Number(r.lapTime) || 0;
    const since = () => (race.green !== null ? t - race.green : lapTime);
    const cur = { t, v: Number(m.speed) || 0, pos: (m.pos || []).map(Number), lap: Number(r.lap) || 0, lapTime,
      a: Number((m.accel || [])[0]) || 0, ok: !BAD.some((k) => s[k]) && m.pos && m.pos.length >= 3 };
    const p = prev;
    prev = cur;
    if (!p || !p.ok || !cur.ok) return out;
    const dt = t - p.t;
    if (!(dt > 0) || dt > MAX_DT) return out;

    // The race clock stepping back (or ahead of real time): the resync.
    if (cur.lap === p.lap && p.lapTime > 0 && cur.lapTime > 0) {
      const dl = cur.lapTime - p.lapTime;
      const jump = dl < -0.05 ? dl : dl > dt + 0.1 ? dl - dt : 0;
      if (jump) {
        race.resync = jump;
        out.push({ kind: 'resync', text: `CLOCK_RESYNC jump=${fmt(jump, 3)}s t=${fmt(since(), 2)}s` });
      }
    }

    const vm = (p.v + cur.v) / 2;
    if (vm < MIN_V) return out;
    const e = vm * dt;
    const d = Math.hypot(cur.pos[0] - p.pos[0], cur.pos[1] - p.pos[1], cur.pos[2] - p.pos[2]);
    if (d > 1.8 * e + 0.5) return out;          // a jump: reset on the road, menu, teleport
    const dl = cur.lap === p.lap && p.lapTime > 0 ? cur.lapTime - p.lapTime : dt;
    const pair = { t, dt, d, e, dv: cur.v - p.v, adt: (p.a + cur.a) / 2 * dt, dl, g: (d - e) / vm };
    win.push(pair);
    while (win.length && win[0].t <= t - WINDOW) win.shift();
    race.seen++;

    const sum = (k) => win.reduce((a, w) => a + w[k], 0);
    const E = sum('e');
    if (race.phase) { race.phase.gain += pair.g; race.phase.d += d; race.phase.e += e; }
    else { race.baseD += d; race.baseE += e; }
    if (E < MIN_E) return out;
    const R = sum('d') / E;

    if (!race.phase) {
      if (R >= HIGH) {
        if (!race.hi) race.hi = { t0: t, gain: 0, d: 0, e: 0, dv: 0, adt: 0, dl: 0, dt: 0 };
        const h = race.hi;
        h.gain += pair.g; h.d += d; h.e += e; h.dv += pair.dv; h.adt += pair.adt; h.dl += pair.dl; h.dt += dt;
        if (t - h.t0 >= HOLD) {
          // Started HOLD ago: what was counted as normal meanwhile moves to the bug.
          race.baseD -= h.d; race.baseE -= h.e;
          race.phase = { t0: h.t0, start: since() - (t - h.t0), gain: h.gain, d: h.d, e: h.e };
          race.bugs++;
          const ratio = h.d / h.e;
          const accel = Math.abs(h.adt) > 2 ? ` accel=${(h.dv / h.adt).toFixed(2)}` : '';
          out.push({ kind: 'start', ratio, text: `LAUNCH_BUG start t=${fmt(race.phase.start, 1)}s ratio=${ratio.toFixed(2)}${accel} clock=${(h.dl / h.dt).toFixed(3)}` });
          race.hi = null;
        }
      } else race.hi = null;
    } else if (R < LOW) {
      // Dated from when it fell back; the HOLD seconds after it are normal.
      const ph = race.phase;
      if (!race.lo) race.lo = { t, since: since(), gain: ph.gain - pair.g, d: ph.d - d, e: ph.e - e };
      if (t - race.lo.t >= HOLD) {
        race.baseD += ph.d - race.lo.d; race.baseE += ph.e - race.lo.e;
        Object.assign(ph, { gain: race.lo.gain, d: race.lo.d, e: race.lo.e });
        out.push(endPhase(race.lo.t, race.lo.since));
      }
    } else race.lo = null;
    return out;
  }

  function endPhase(t, sinceNow) {
    const ph = race.phase;
    race.phase = null; race.lo = null;
    const dur = t - ph.t0;
    race.dur += dur; race.gain += ph.gain;
    return { kind: 'end', gain: ph.gain, text: `LAUNCH_BUG end t=${fmt(sinceNow, 1)}s dur=${dur.toFixed(1)}s gain=${ph.gain.toFixed(1)}s ratio=${(ph.d / ph.e).toFixed(2)}` };
  }

  // The race is over (or left): the summary, if there was enough to measure.
  function close() {
    const out = [];
    if (race.phase && prev) out.push(endPhase(prev.t, race.green !== null ? prev.t - race.green : prev.lapTime));
    if (race.baseE > 200 || race.bugs) {
      const base = race.baseE > 50 ? ` base=${(race.baseD / race.baseE).toFixed(3)}` : '';
      out.push({ kind: 'summary', text: race.bugs
        ? `LAUNCH_SUMMARY start=bugged dur=${race.dur.toFixed(1)}s gain=${race.gain.toFixed(1)}s${race.resync !== null ? ` resync=${fmt(race.resync, 3)}s` : ''}${base}`
        : `LAUNCH_SUMMARY start=normal${race.resync !== null ? ` resync=${fmt(race.resync, 3)}s` : ''}${base}` });
    }
    race = null;
    return out;
  }

  return { feed };
};

// Live: the detector on every car message, its events in the speed log, and
// a banner over the game when the bug starts and ends (launchAlert).
OC.launch = {
  det: OC.launchDetector(),
  el: null,
  hideAt: 0,

  create(root) {
    this.el = document.createElement('div');
    this.el.className = 'oc-launch';
    this.el.style.display = 'none';
    root.appendChild(this.el);
  },

  // For the dashboards: the bug going on (its ratio), or the time it won in
  // this race; both forgotten at the next race's countdown.
  live: null,
  last: null,

  update(m) {
    const kmh = 3.6 * (Number(m.speed) || 0);
    if (m.state && m.state.countdown) { this.live = null; this.last = null; }
    for (const ev of this.det.feed(m, performance.now() / 1000)) {
      if (OC.logger.active) OC.logger.event(ev.text, kmh);
      if (ev.kind === 'start') { this.live = { ratio: ev.ratio }; this.last = null; }
      else if (ev.kind === 'end') { this.live = null; this.last = { gain: ev.gain }; }
      if (!OC.settings.launchAlert || !this.el) continue;
      const num = (v, d) => v.toLocaleString(OC.lang(), { minimumFractionDigits: d, maximumFractionDigits: d });
      if (ev.kind === 'start') this.show(OC.t('Launch bug ×{ratio}', { ratio: num(ev.ratio, 2) }), 8000);
      else if (ev.kind === 'end') this.show(OC.t('Launch bug over: {s} s ahead', { s: num(ev.gain, 1) }), 6000);
    }
    if (this.el && this.hideAt && performance.now() > this.hideAt) { this.el.style.display = 'none'; this.hideAt = 0; }
  },

  show(text, ms) {
    this.el.textContent = text;
    this.el.style.display = '';
    this.hideAt = performance.now() + ms;
  },
};
