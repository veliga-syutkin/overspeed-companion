// Overspeed Companion — the analysis of compare_logs.py, in the browser.
//
// From the text of several speed logs: sort the runs by course (same road,
// same direction), line every run up on the best one's line metre by
// metre, cut them to the stretch of road they all cover, and compute what
// report.js draws: speed, time gap and pedals along the road, sector times,
// corners. Same methods and numbers as the Python tools (compare_logs.py,
// driving_detail.py), on a 5 m grid.
'use strict';

(function () {
  // Translations (i18n/core.js), English without them (tests under node).
  const fill = (text, vars) => String(text).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? vars[k] : m));
  const t = (text, vars) => (globalThis.OC && OC.t ? OC.t(text, vars) : fill(text, vars));
  const tn = (one, other, n, vars) => (globalThis.OC && OC.tn ? OC.tn(one, other, n, vars)
    : fill(n === 1 ? one : other, Object.assign({ n }, vars)));
  const STEP = 5;            // m, grid of the report
  const RADIUS2 = 60 * 60;   // m², farther than this from a line = off it
  const MIN_DROP = 10;       // km/h slow-down that makes a corner
  const EXIT_M = 80;
  const SECTORS = 8;
  const BACK_M = 100, AHEAD_M = 500;   // alignment search window along the reference

  // ---- reading -------------------------------------------------------------

  // Text of a log -> { settings, rows, events }; rows: t (s), kmh, dist, x,
  // y, z, thr, brk, rpm, gear (null when the column is missing).
  function parseLog(text) {
    const settings = {};
    const rows = [], events = [];
    let car = '';
    // Logs from before 2.1.2 can hold the feed's nitrous glitch (about 752
    // bottles too many while burning): same correction as content/main.js.
    let nosOk = null, nosOff = null;
    const fixNos = (v) => {
      if (v === null || Number.isNaN(v)) return v;
      if (v <= 2.01) { nosOk = v; nosOff = null; return v; }
      if (nosOff === null) nosOff = nosOk === null ? v - 2 : v - nosOk;
      return Math.max(0, Math.min(2, v - nosOff));
    };
    let columns = ['time', 'raw_ocr', 'smoothed_kmh', 'event'];
    for (const raw of text.split('\n')) {
      const line = raw.replace(/\r$/, '');
      if (line.startsWith('# settings:')) {
        for (const m of line.matchAll(/(\w+)=([\d.]+)/g)) settings[m[1]] = Number(m[2]);
      }
      if (line.startsWith('# time\t')) columns = line.slice(2).split('\t');
      if (!car && line.startsWith('# car: ')) car = line.slice(7).trim();
      if (!line || line.startsWith('#')) continue;
      const values = line.split('\t');
      if (values.length < 2) continue;
      const r = {};
      columns.forEach((c, k) => { r[c] = values[k]; });
      const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d(?:\.\d+)?)$/.exec(r.time || '');
      if (!m) continue;
      const t = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0).getTime() / 1000 + Number(m[6]);
      if (r.event) { events.push([t, r.event]); continue; }
      // Nitrous burning: the game's power level (1, 1.4 or 1.7, by the bottles
      // left), 0 when not burning.
      // Wheelspin by the SLIP lamp's rule (OC.spinning in common.js): 1 or 0.
      const spinning = (spin, kmh) => (spin === null ? null : spin >= Math.max(1.5, 0.15 * kmh / 3.6) ? 1 : 0);
      const nosLevel = (on, left) => (on === null ? null : !on ? 0 : left > 1.7 ? 1.7 : left > 1.4 ? 1.4 : 1);
      const num = (k) => (r[k] === undefined || r[k] === '' ? null : Number(r[k]));
      const kmh = num('kmh') ?? num('smoothed_kmh');
      if (kmh === null || Number.isNaN(kmh)) continue;
      rows.push({ t, kmh, dist: num('distance_m'), x: num('x'), y: num('y'), z: num('z'),
        thr: num('throttle'), brk: num('brake'), rpm: num('rpm'), gear: num('gear'), lap: num('lap'),
        // 2.0 logs: handbrake, steering, nitrous, slip angle, wetness, off the road.
        hb: num('handbrake'), steer: num('steer'), nos: nosLevel(num('nitrous_on'), fixNos(num('nitrous'))), slip: num('slip_deg'), wet: num('wet'),
        spin: kmh === null || Number.isNaN(kmh) ? null : spinning(num('wheelspin'), kmh),
        off: r.state === undefined ? null : (/\boffroad\b/.test(r.state) ? 1 : 0) });
    }
    return { settings, rows, events, car };
  }

  // The laps of a race lapped two times or more ([] otherwise).
  function lapsOf(parsed) {
    const laps = new Set(parsed.rows.map((r) => r.lap).filter((l) => l !== null && l >= 1));
    return laps.size >= 2 ? [...laps].sort((a, b) => a - b) : [];
  }

  // One run, from the first reading at or above startKmh to the last one
  // (of source.lap only, when given). source.parsed: parseLog's result.
  function makeRun(source, label, startKmh = 20) {
    const parsed = source.parsed || parseLog(source.text);
    const settings = parsed.settings;
    const rows = source.lap === undefined || source.lap === null
      ? parsed.rows : parsed.rows.filter((r) => r.lap === source.lap);
    const moving = rows.map((r, i) => (r.kmh >= startKmh ? i : -1)).filter((i) => i >= 0);
    if (!moving.length) throw new Error(t('{run}: never at {speed} km/h or more', { run: label, speed: startKmh }));
    const kept = rows.slice(moving[0], moving[moving.length - 1] + 1);
    if (kept.some((r) => r.dist === null || r.x === null)) {
      throw new Error(t('{run}: no positions (an old log?)', { run: label }));
    }
    const t0 = kept[0].t, d0 = kept[0].dist, t1 = kept[kept.length - 1].t;
    const launch = launchOf(rows, moving[0]);
    const flags = {};
    for (const k of ['z', 'thr', 'brk', 'gear', 'rpm', 'hb', 'steer', 'nos', 'slip', 'wet', 'spin']) {
      flags[k] = kept.every((r) => r[k] !== null && r[k] !== undefined && !Number.isNaN(r[k]));
    }
    flags.off = flags.hb;     // the offroad flag exists since the same version
    const has = (k) => flags[k];
    const col = (k) => (has(k) ? kept.map((r) => r[k]) : null);
    // The game's own time of this lap (LAP <n> <s> events), when cut to a lap.
    let gameLap = null;
    if (source.lap !== undefined && source.lap !== null) {
      const ev = parsed.events.find(([, text]) => new RegExp(`^LAP ${source.lap} `).test(text));
      if (ev) gameLap = Number(ev[1].split(' ')[2]);
    }
    const cup = waterOf(parsed.events, kept);
    const within = (re) => parsed.events.filter(([tm, text]) => re.test(text) && tm >= t0 && tm <= t1);
    // Jumps: each landing after 0.15 s or more in the air, and the speed it
    // gained (the game's landing gives up to 20-40 km/h): from 0.35 s before
    // the game counts the landing to 0.15 s after (the wheels' burst between).
    const kt = kept.map((r) => r.t), kv = kept.map((r) => r.kmh);
    const jumps = within(/^LANDING /).map(([tm, text]) => [tm, Number((/air=([\d.]+)/.exec(text) || [])[1]) || 0])
      .filter(([tm, air]) => air >= 0.15 && tm - 0.35 >= t0 && tm + 0.15 <= t1)
      .map(([tm, air]) => [tm - t0, interp(kt, kv, tm + 0.15) - interp(kt, kv, tm - 0.35), air]);
    return {
      label, source, settings, date: new Date(t0 * 1000), car: String(source.car || parsed.car || ''),
      // The water cup: % left at each reading (NaN while no cup runs), and its
      // spills (s from the start, ml); contacts with walls and cars (s, dv m/s).
      cup,
      spills: within(/^CUP SPILL /).map(([tm, text]) => [tm - t0, Number((/ml=([\d.]+)/.exec(text) || [])[1]) || 0]),
      hits: within(/^IMPACT /).filter(([, text]) => !/\(bump\)/.test(text))
        .map(([tm, text]) => [tm - t0, Number((/dv=([\d.]+)/.exec(text) || [])[1]) || 0]),
      // The moments marked with the "mark" hotkey, s from the start.
      marks: parsed.events.filter(([t, text]) => /^MARK\b/.test(text) && t >= t0 && t <= t1).map(([t]) => t - t0),
      jumps,      // [s from the start, km/h gained, s in the air]
      t: kept.map((r) => r.t - t0), v: kept.map((r) => r.kmh),
      odo: kept.map((r) => r.dist - d0),
      pts: kept.map((r) => (has('z') ? [r.x, r.y, r.z] : [r.x, r.y])),
      thr: has('thr') ? kept.map((r) => r.thr) : null,
      brk: has('brk') ? kept.map((r) => r.brk) : null,
      gear: has('gear') ? kept.map((r) => r.gear) : null,
      rpm: col('rpm'),
      hb: col('hb'), steer: col('steer'), nos: col('nos'), slip: col('slip'), wet: col('wet'), off: col('off'),
      spin: col('spin'),
      gameLap, launch,
    };
  }

  // A standing start just before the run: the times from moving off to 100
  // and 200 km/h and to 400 m, from the log's lines (null when the run starts
  // rolling). The game's world is not at real scale: for comparing runs.
  function launchOf(rows, first) {
    let i0 = -1;
    for (let i = first; i >= 0; i--) if (rows[i].kmh < 3) { i0 = i; break; }
    if (i0 < 0 || first - i0 > 400) return null;
    while (i0 + 1 < rows.length && rows[i0 + 1].kmh < 1) i0++;       // the last line standing still
    const r0 = rows[i0], out = { t100: null, t200: null, t400: null };
    for (let i = i0 + 1; i < rows.length && rows[i].t - r0.t < 60; i++) {
      const a = rows[i - 1], b = rows[i];
      const cross = (key, level) => a[key] < level && b[key] >= level
        ? a.t + (b.t - a.t) * (level - a[key]) / (b[key] - a[key] || 1) - r0.t : null;
      if (out.t100 === null) out.t100 = cross('kmh', 100);
      if (out.t200 === null) out.t200 = cross('kmh', 200);
      if (out.t400 === null && a.dist !== null && b.dist !== null && r0.dist !== null) {
        out.t400 = a.dist - r0.dist < 400 && b.dist - r0.dist >= 400
          ? a.t + (b.t - a.t) * (r0.dist + 400 - a.dist) / (b.dist - a.dist || 1) - r0.t : null;
      }
      if (out.t200 !== null && out.t400 !== null) break;
      if (b.kmh < 3) break;            // stopped again: no clean launch
    }
    return out.t100 === null ? null : out;
  }

  // The water cup's level at each of `rows` from the log's CUP events: 100 at
  // its start, the % left after each spill, nothing after its end. Null when
  // no cup ran.
  function waterOf(events, rows) {
    const cupEvents = events.filter(([, text]) => /^CUP (START|SPILL|END)\b/.test(text));
    if (!cupEvents.length) return null;
    let k = 0, level = NaN, any = false;
    const out = rows.map((r) => {
      while (k < cupEvents.length && cupEvents[k][0] <= r.t) {
        const text = cupEvents[k][1];
        if (/^CUP START/.test(text)) level = 100;
        else if (/^CUP SPILL/.test(text)) level = Number((/left=(\d+)/.exec(text) || [])[1]);
        else level = NaN;
        k++;
      }
      if (!Number.isNaN(level)) any = true;
      return level;
    });
    return any ? out : null;
  }

  // ---- lining up -----------------------------------------------------------

  // Nearest point of `path` to p between indices lo and hi: [index, m²].
  // The path is kept flat (x, y, z per point) for speed.
  const FLAT = new WeakMap();
  function nearest(path, p, lo, hi) {
    let flat = FLAT.get(path);
    if (!flat) {
      flat = new Float64Array(path.length * 3);
      path.forEach((q, j) => { flat[3 * j] = q[0]; flat[3 * j + 1] = q[1]; flat[3 * j + 2] = q.length > 2 ? q[2] : 0; });
      FLAT.set(path, flat);
    }
    const px = p[0], py = p[1], pz = p.length > 2 && path[0].length > 2 ? p[2] : null;
    let best = lo, bestD = Infinity;
    for (let j = lo; j < hi; j++) {
      const dx = flat[3 * j] - px, dy = flat[3 * j + 1] - py;
      let d = dx * dx + dy * dy;
      if (pz !== null) { const dz = flat[3 * j + 2] - pz; d += dz * dz; }
      if (d < bestD) { bestD = d; best = j; }
    }
    return [best, bestD];
  }

  // This run's position along ref's line, for each of its readings (NaN
  // before it first comes near the line). As SpeedLog.align_on in Python.
  function alignOn(run, ref, refD) {
    const path = ref.pts, n = path.length;
    const out = new Array(run.pts.length);
    let i = null, previous = null;
    for (let k = 0; k < run.pts.length; k++) {
      const p = run.pts[k];
      let j, d;
      if (i === null) {
        [j, d] = nearest(path, p, 0, Math.min(n, Math.max(10, Math.floor(n / 10))));
        if (d > RADIUS2) [j, d] = nearest(path, p, 0, n);
        if (d > RADIUS2) { out[k] = NaN; continue; }
      } else {
        // From 100 m behind to 500 m ahead of where the run is, in metres
        // (on a loop drawn with few points, a car on the grid just behind the
        // line must not be taken for one at the finish).
        const lo = Math.max(0, bisect(refD, previous - BACK_M));
        const hi = Math.min(n, Math.max(lo + 2, bisect(refD, previous + AHEAD_M) + 2));
        [j, d] = nearest(path, p, lo, hi);
        if (d > RADIUS2 && previous !== null) {
          previous += run.odo[k] - run.odo[k - 1];
          out[k] = previous;
          continue;
        }
      }
      i = j;
      let pos = refD[j];
      if (j + 1 < n) {
        const a = path[j], b = path[j + 1];
        let dot = 0, len2 = 0;
        for (let c = 0; c < Math.min(a.length, p.length); c++) {
          dot += (p[c] - a[c]) * (b[c] - a[c]);
          len2 += (b[c] - a[c]) ** 2;
        }
        const f = len2 ? Math.min(1, Math.max(0, dot / len2)) : 0;
        pos = refD[j] + f * (refD[j + 1] - refD[j]);
      }
      out[k] = pos;
      previous = pos;
    }
    let top = -Infinity;
    for (let k = 0; k < out.length; k++) {          // never backwards
      if (Number.isNaN(out[k])) continue;
      top = Math.max(top, out[k]);
      out[k] = top;
    }
    return out;
  }

  // Share of the run's points on ref's road, share of steps going forwards.
  function courseMatch(run, ref) {
    const picks = Math.min(40, run.pts.length);
    const hits = [];
    for (let s = 0; s < picks; s++) {
      const p = run.pts[Math.round(s * (run.pts.length - 1) / Math.max(1, picks - 1))];
      const [j, d] = nearest(ref.pts, p, 0, ref.pts.length);
      if (d <= RADIUS2) hits.push(j);
    }
    if (hits.length < 2) return [hits.length / picks, 0];
    let fwd = 0;
    for (let k = 1; k < hits.length; k++) if (hits[k] >= hits[k - 1]) fwd++;
    return [hits.length / picks, fwd / (hits.length - 1)];
  }

  function groupRuns(runs) {
    const groups = [];
    const bySize = [...runs].sort((a, b) => b.odo[b.odo.length - 1] - a.odo[a.odo.length - 1]);
    for (const run of bySize) {
      const g = groups.find((group) => {
        const [onRoad, forwards] = courseMatch(run, group[0]);
        return onRoad >= 0.5 && forwards >= 0.8;
      });
      if (g) g.push(run); else groups.push([run]);
    }
    const order = new Map(runs.map((r, k) => [r, k]));
    return groups.map((g) => g.sort((a, b) => order.get(a) - order.get(b)))
      .sort((a, b) => order.get(a[0]) - order.get(b[0]));
  }

  // ---- grid ---------------------------------------------------------------

  function bisect(xs, x) {        // last index with xs[i] <= x
    let lo = 0, hi = xs.length - 1;
    if (x < xs[0]) return 0;
    if (x >= xs[hi]) return hi;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid; else hi = mid;
    }
    return lo;
  }

  function interp(xs, ys, x) {
    const i = bisect(xs, x);
    if (i >= xs.length - 1) return ys[xs.length - 1];
    const span = xs[i + 1] - xs[i];
    const f = span > 0 ? Math.min(1, Math.max(0, (x - xs[i]) / span)) : 0;
    return ys[i] + f * (ys[i + 1] - ys[i]);
  }

  // The run on the common stretch [d0, d1] of the reference line, every STEP m.
  function onGrid(run, aligned, d0, d1) {
    const first = aligned.findIndex((d) => !Number.isNaN(d));
    const ds = aligned.slice(first);
    const col = (arr) => (arr ? arr.slice(first) : null);
    const t = col(run.t), v = col(run.v), x = col(run.pts.map((p) => p[0])), y = col(run.pts.map((p) => p[1]));
    const z = run.pts[0].length > 2 ? col(run.pts.map((p) => p[2])) : null;
    const thr = col(run.thr), brk = col(run.brk);
    const hb = col(run.hb), steer = col(run.steer), nos = col(run.nos), slip = col(run.slip), off = col(run.off);
    const spin = col(run.spin), gearCol = col(run.gear), rpm = col(run.rpm);
    const L = d1 - d0;
    const count = Math.floor(L / STEP) + 1;
    const grid = Array.from({ length: count }, (_, k) => k * STEP);
    if (grid[grid.length - 1] < L) grid.push(L);
    const at = (arr) => (arr ? grid.map((g) => interp(ds, arr, d0 + g)) : null);
    const gt = at(t);
    const t0 = gt[0];
    // Marked moments, where they are along the stretch.
    const along = (tm) => aligned[Math.max(0, Math.min(aligned.length - 1, bisect(run.t, tm)))];
    const marks = (run.marks || []).map(along).filter((a) => !Number.isNaN(a) && a >= d0 && a <= d1).map((a) => a - d0);
    // Spills and contacts, where they are along the stretch: [m, ml or dv].
    const placed = (list) => (list || []).map(([tm, ...rest]) => [along(tm), ...rest])
      .filter(([a]) => !Number.isNaN(a) && a >= d0 && a <= d1).map(([a, ...rest]) => [a - d0, ...rest]);
    // The cup's level: the step of the reading before, not a blend of two.
    const cupCol = col(run.cup);
    const cup = cupCol ? grid.map((g) => cupCol[bisect(ds, d0 + g)]) : null;
    const gear = gearCol ? grid.map((g) => gearCol[bisect(ds, d0 + g)]) : null;    // a step, never between two
    return {
      d: grid, t: gt.map((s) => s - t0), v: at(v), x: at(x), y: at(y), z: at(z), thr: at(thr), brk: at(brk),
      hb: at(hb), steer: at(steer), nos: at(nos), slip: at(slip), off: at(off), spin: at(spin), rpm: at(rpm),
      time: gt[gt.length - 1] - t0, marks, cup, gear, spills: placed(run.spills), hits: placed(run.hits),
      jumps: placed(run.jumps),
    };
  }

  // Align `runs` on `ref`, drop those covering under minCover of its line,
  // and put the rest on the grid of the stretch they all cover. When two
  // runs or more cover the whole line (start and end within 5 % of it, 300 m
  // at least: a lap cut a little short still counts), the course is theirs: the runs stopped short (a crash, a
  // canyon run lost on the way) are left out instead of cutting the end (or
  // the start) off every run.
  function commonStretch(runs, ref, minCover, least = 2) {
    const refD = ref.odo;
    const spans = runs.map((run) => {
      const aligned = run === ref ? ref.odo.slice() : alignOn(run, ref, refD);
      const valid = aligned.filter((d) => !Number.isNaN(d));
      return { run, aligned, span: valid.length ? [valid[0], valid[valid.length - 1]] : null };
    });
    const refLen = refD[refD.length - 1];
    const kept = [], dropped = [];
    for (const s of spans) {
      const covered = s.span ? (s.span[1] - s.span[0]) / refLen : 0;
      if (covered < minCover) dropped.push({ run: s.run, why: t('covers {pct}% of the course', { pct: Math.round(100 * covered) }) });
      else kept.push(s);
    }
    if (kept.length < least) return { kept: [], dropped };
    const lo = Math.min(...kept.map((s) => s.span[0])), hi = Math.max(...kept.map((s) => s.span[1]));
    const slack = Math.max(300, 0.05 * refLen);
    const whole = kept.filter((s) => s.span[0] <= lo + slack && s.span[1] >= hi - slack);
    if (whole.length >= Math.max(2, least) && whole.length < kept.length) {
      const a = Math.max(...whole.map((s) => s.span[0])), b = Math.min(...whole.map((s) => s.span[1]));
      for (const s of kept.splice(0)) {
        if (s.span[0] <= a + 1 && s.span[1] >= b - 1) kept.push(s);
        else dropped.push({ run: s.run, why: t('covers {pct}% of the course', { pct: Math.round(100 * (s.span[1] - s.span[0]) / refLen) }) });
      }
    }
    const d0 = Math.max(...kept.map((s) => s.span[0]));
    const d1 = Math.min(...kept.map((s) => s.span[1]));
    return { kept: kept.map((s) => ({ run: s.run, grid: onGrid(s.run, s.aligned, d0, d1) })), dropped, d0, d1 };
  }

  // ---- corners --------------------------------------------------------------

  function smooth(v, n) {
    const pad = n >> 1;
    return v.map((_, i) => {
      let s = 0;
      for (let k = i - pad; k <= i + pad; k++) s += v[Math.min(v.length - 1, Math.max(0, k))];
      return s / n;
    });
  }

  function findCorners(best, stretch = 0) {
    const v = smooth(best.v, 7);
    const turns = [];
    let mode = 'up', hi = 0, lo = 0;
    for (let i = 0; i < v.length; i++) {
      if (mode === 'up') {
        if (v[i] >= v[hi]) hi = i;
        else if (v[hi] - v[i] >= MIN_DROP) { turns.push(['max', hi]); mode = 'down'; lo = i; }
      } else if (v[i] <= v[lo]) lo = i;
      else if (v[i] - v[lo] >= MIN_DROP) { turns.push(['min', lo]); mode = 'up'; hi = i; }
    }
    const maxima = turns.filter((t) => t[0] === 'max').map((t) => t[1]);
    const minima = turns.filter((t) => t[0] === 'min').map((t) => t[1]);
    const xs = smooth(best.x, 9), ys = smooth(best.y, 9);
    const grad = (a, i) => (i === 0 ? a[1] - a[0] : i === a.length - 1 ? a[i] - a[i - 1] : (a[i + 1] - a[i - 1]) / 2);
    const heading = [];
    for (let i = 0; i < xs.length; i++) {
      let h = Math.atan2(grad(ys, i), grad(xs, i));
      if (i) while (h - heading[i - 1] > Math.PI) h -= 2 * Math.PI;
      if (i) while (h - heading[i - 1] < -Math.PI) h += 2 * Math.PI;
      heading.push(h);
    }
    const last = best.d.length - 1;
    const corners = [];
    minima.forEach((apex, k) => {
      const start = k < maxima.length ? maxima[k] : 0;
      if (start > apex) return;
      const a = Math.max(start, apex - 30), b = Math.min(last, apex + 30);
      const turn = (heading[b] - heading[a]) * 180 / Math.PI;
      corners.push({ number: corners.length + 1, start: best.d[start], apex: best.d[apex], end: best.d[last], turn });
    });
    if (corners.length) {
      if (corners[0].start > 0) corners.unshift({ number: 0, start: 0, apex: 0, end: corners[0].start, turn: 0 });
      corners[corners.length - 1].end = best.d[last];
      for (let k = 0; k + 1 < corners.length; k++) corners[k].end = corners[k + 1].start;
    }
    for (const c of corners) {
      c.name = c.number ? `C${c.number}` : t('Start');
      const deg = Math.abs(c.turn).toFixed(0);
      c.label = !c.number ? t('to the 1st braking') : Math.abs(c.turn) < 15 ? t('kink')
        : c.turn > 0 ? t('left {deg}°', { deg }) : t('right {deg}°', { deg });
    }
    return stretch > 0 ? withStretches(corners, stretch, heading, best) : corners;
  }

  // Stretches: each corner kept from its braking to its exit (apex + EXIT_M),
  // and the road between two corners (or before the first one) cut in equal
  // pieces of at most `stretch` metres, T1, T2…, named by their shape: the
  // curves taken with no slowing down worth a corner get a row of their own.
  function withStretches(corners, stretch, heading, best) {
    const last = best.d.length - 1, L = best.d[last];
    const at = (d) => Math.max(0, Math.min(last, Math.round(d / STEP)));
    const out = [];
    let n = 0;
    const pieces = (from, to) => {
      const len = to - from;
      if (len < 1) return;
      const k = Math.max(1, Math.ceil(len / stretch - 0.25));    // no sliver at the end
      for (let i = 0; i < k; i++) {
        const start = from + len * i / k, end = from + len * (i + 1) / k;
        const turn = (heading[at(end)] - heading[at(start)]) * 180 / Math.PI;
        const deg = Math.abs(turn).toFixed(0);
        out.push({ number: 0, stretch: true, start, end, apex: (start + end) / 2, turn, name: `T${++n}`,
          label: Math.abs(turn) < 15 ? t('straight') : turn > 0 ? t('curve left {deg}°', { deg }) : t('curve right {deg}°', { deg }) });
      }
    };
    for (const c of corners) {
      if (!c.number) {            // the start: kept whole up to the first stretch's length
        if (c.end - c.start <= stretch) { out.push(c); continue; }
        out.push(Object.assign({}, c, { end: c.start + stretch }));
        pieces(c.start + stretch, c.end);
        continue;
      }
      let exit = Math.min(c.end, c.apex + EXIT_M);
      if (c.end - exit < 30) exit = c.end;          // too short for a stretch: left to the corner
      out.push(Object.assign({}, c, { end: exit }));
      pieces(exit, Math.min(c.end, L));
    }
    return out;
  }

  function cornerRun(g, c) {
    const s = Math.round(c.start / STEP), e = Math.min(g.d.length - 1, Math.round(c.end / STEP));
    const out = { time: g.t[e] - g.t[s] };
    if (!c.number) {
      // The start, or a stretch: its speeds in and out, and the lowest in it.
      let low = g.v[s];
      for (let i = s; i <= e; i++) low = Math.min(low, g.v[i]);
      return { ...out, kind: 'flat', brake: 0, entry: g.v[s], apex: c.stretch ? low : g.v[s], exit: g.v[e], apexAt: 0 };
    }
    let apexI = s, low = Infinity;
    for (let i = s; i <= e; i++) {
      if (Math.abs(g.d[i] - c.apex) <= 100 && g.v[i] < low) { low = g.v[i]; apexI = i; }
    }
    let first = s;
    while (first < apexI && g.d[first] < c.apex - 400) first++;
    let top = first;
    for (let i = first; i <= apexI; i++) if (g.v[i] > g.v[top]) top = i;
    first = top;
    let kind = 'flat', at = first;
    for (let i = first; i <= apexI; i++) {
      if ((g.thr && g.thr[i] < 0.5) || (g.brk && g.brk[i] >= 0.5)) {
        at = i;
        kind = 'lift';
        if (g.brk) {
          for (let k = i; k <= Math.min(apexI, i + 40 / STEP); k++) if (g.brk[k] >= 0.5) { kind = 'brake'; break; }
        }
        break;
      }
    }
    const exitD = Math.min(g.d[apexI] + EXIT_M, g.d[e]);
    // Through the corner (braking to exit): the most slip angle, the handbrake.
    let slipMax = null, handbrake = null;
    const last = Math.min(e, Math.round(exitD / STEP));
    if (g.slip) { slipMax = 0; for (let i = at; i <= last; i++) slipMax = Math.max(slipMax, Math.abs(g.slip[i])); }
    if (g.hb) { handbrake = false; for (let i = at; i <= last; i++) if (g.hb[i] >= 0.5) handbrake = true; }
    return { ...out, kind, brake: g.d[at], entry: g.v[at], apex: g.v[apexI], apexAt: g.d[apexI],
      exit: interp(g.d.slice(s, e + 1), g.v.slice(s, e + 1), exitD), slipMax, handbrake,
      gear: g.gear ? g.gear[apexI] : null };
  }

  // Metres to the left of the best line at grid index i.
  function offset(g, best, i) {
    const a = Math.max(0, i - 1), b = Math.min(best.d.length - 1, i + 1);
    const hx = best.x[b] - best.x[a], hy = best.y[b] - best.y[a];
    const norm = Math.hypot(hx, hy) || 1;
    return (hx * (g.y[i] - best.y[i]) - hy * (g.x[i] - best.x[i])) / norm;
  }

  // ---- your courses and their history ------------------------------------------
  //
  // The same library as tools/courses.py (courses.json): { version: 1,
  // courses: [{ name, created, length_m, path: [[x, y, z]...] every 10 m,
  // runs: [{ file, lap, date, time, sectors: [8 times] }] }] }.

  const POINT_STEP = 10;
  const pad2 = (n) => String(n).padStart(2, '0');
  function stamp(date, seconds = true) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} `
      + `${pad2(date.getHours())}:${pad2(date.getMinutes())}${seconds ? ':' + pad2(date.getSeconds()) : ''}`;
  }

  // A stored course as a run-like line (pts, odo).
  const LINES = new WeakMap();
  function courseLine(course) {
    let line = LINES.get(course);
    if (!line) {
      const pts = course.path, odo = [0];
      for (let k = 1; k < pts.length; k++) {
        let d2 = 0;
        for (let c = 0; c < Math.min(pts[k].length, pts[k - 1].length); c++) d2 += (pts[k][c] - pts[k - 1][c]) ** 2;
        odo.push(odo[k - 1] + Math.sqrt(d2));
      }
      line = { pts, odo, length: odo[odo.length - 1] };
      LINES.set(course, line);
    }
    return line;
  }

  // The best run's line on the common stretch, as a run-like line.
  function gridLine(g) {
    return { pts: g.d.map((_, i) => (g.z ? [g.x[i], g.y[i], g.z[i]] : [g.x[i], g.y[i]])), odo: g.d };
  }

  const carOf = (course) => String(course.car || '');

  // The stored course of this car that this line drives (same road, same
  // direction, most of it), or null.
  function recognise(library, line, car = '') {
    for (const course of library) {
      if (carOf(course) !== car) continue;
      const stored = courseLine(course);
      const [onRoad, forwards] = courseMatch(line, stored);
      const [covered, back] = courseMatch(stored, line);
      if (onRoad >= 0.8 && forwards >= 0.8 && covered >= 0.7 && back >= 0.8) return course;
    }
    return null;
  }

  function addCourse(library, line, date, car = '') {
    const L = line.odo[line.odo.length - 1];
    const path = [];
    for (let d = 0; d < L; d += POINT_STEP) {
      path.push(line.pts[0].map((_, c) => Number(interp(line.odo, line.pts.map((p) => p[c]), d).toFixed(2))));
    }
    path.push(line.pts[line.pts.length - 1].map((v) => Number(v.toFixed(2))));
    let number = 1;
    while (library.some((c) => carOf(c) === car && c.name.toLowerCase() === `course ${number}`)) number++;
    const course = { name: `course ${number}`, created: stamp(date, false), length_m: Number(L.toFixed(1)), path, runs: [] };
    if (car) course.car = car;
    library.push(course);
    return course;
  }

  // [time on the whole stored course, [time per sector]], or null when the
  // run does not cover all of it.
  function runOnCourse(run, course) {
    const line = courseLine(course);
    const aligned = alignOn(run, line, line.odo);
    const ds = [], ts = [];
    aligned.forEach((d, k) => { if (!Number.isNaN(d)) { ds.push(d); ts.push(run.t[k]); } });
    if (ds.length < 2 || ds[0] > 25 || ds[ds.length - 1] < line.length - 25) return null;
    // The time the run first reaches x (past the end of the stored line its
    // position stays at the end for a while), from the last reading at 0.
    const reach = (x) => {
      const k = ds.findIndex((d) => d >= x);
      if (k < 0) return ts[ts.length - 1];      // ends a few metres short: its last reading
      if (k === 0) return ts[0];
      const f = ds[k] > ds[k - 1] ? (x - ds[k - 1]) / (ds[k] - ds[k - 1]) : 1;
      return ts[k - 1] + f * (ts[k] - ts[k - 1]);
    };
    const at = Array.from({ length: SECTORS + 1 }, (_, k) => (k ? reach(line.length * k / SECTORS) : interp(ds, ts, 0)));
    return [at[SECTORS] - at[0], at.slice(1).map((t, k) => Number((t - at[k]).toFixed(3)))];
  }

  // Add the own runs to the course's history, once each: [added, partial].
  function record(course, runs) {
    const known = new Set(course.runs.map((r) => `${r.file}|${r.lap ?? null}|${r.date}`));
    let added = 0, partial = 0;
    for (const run of runs) {
      if (!run.source.own || run.car !== carOf(course)) continue;
      const date = stamp(run.date);
      const lap = run.source.lap ?? null;
      const key = `${run.source.file}|${lap}|${date}`;
      if (known.has(key)) continue;
      const result = runOnCourse(run, course);
      if (!result) { partial++; continue; }
      course.runs.push({ file: run.source.file, lap, date, time: Number(result[0].toFixed(3)), sectors: result[1] });
      known.add(key);
      added++;
    }
    course.runs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return [added, partial];
  }

  // [[day, [runs]]], oldest first (a session is a day).
  function sessions(course) {
    const days = new Map();
    for (const r of course.runs) {
      const day = r.date.slice(0, 10);
      if (!days.has(day)) days.set(day, []);
      days.get(day).push(r);
    }
    return [...days.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }

  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const std = (xs) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };

  // Spread of each sector's time between the runs (s), or null with fewer than 2 runs.
  function sectorSpread(runs) {
    if (runs.length < 2) return null;
    return runs[0].sectors.map((_, k) => std(runs.map((r) => r.sectors[k])));
  }
  function regularity(runs) {
    const spread = sectorSpread(runs);
    return spread ? mean(spread) : null;
  }
  // The best sectors of these runs put together.
  function ideal(runs) {
    return runs[0].sectors.reduce((sum, _, k) => sum + Math.min(...runs.map((r) => r.sectors[k])), 0);
  }

  // A course of another library (courses.json of the Python tools, or an
  // export) merged into this one: same car, same road, same direction ->
  // runs merged. The course's own car wins over `car`.
  function mergeCourse(library, incoming, car = '') {
    car = String(incoming.car || car || '');
    const mine = recognise(library, courseLine(incoming), car);
    if (!mine) {
      const course = JSON.parse(JSON.stringify(incoming));
      if (car) course.car = car; else delete course.car;
      let name = course.name, n = 2;
      while (library.some((c) => carOf(c) === car && c.name.toLowerCase() === name.toLowerCase())) name = `${course.name} (${n++})`;
      course.name = name;
      library.push(course);
      return name === incoming.name ? t('added') : t('added as {name}', { name });
    }
    // Keep the player's name for it over an automatic one.
    const auto = (n) => /^course \d+$/i.test(n);
    if (auto(mine.name) && !auto(incoming.name)
      && !library.some((c) => c !== mine && carOf(c) === car && c.name.toLowerCase() === incoming.name.toLowerCase())) {
      mine.name = incoming.name;
    }
    const known = new Set(mine.runs.map((r) => `${r.file}|${r.lap ?? null}|${r.date}`));
    for (const r of incoming.runs) {
      if (!known.has(`${r.file}|${r.lap ?? null}|${r.date}`)) mine.runs.push(r);
    }
    mine.runs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return t('merged into {name}', { name: mine.name });
  }

  // ---- colours --------------------------------------------------------------

  const PLASMA = [[13, 8, 135], [126, 3, 168], [204, 71, 120], [248, 149, 64], [240, 249, 33]];
  function plasma(f) {
    const x = Math.min(1, Math.max(0, f)) * (PLASMA.length - 1);
    const i = Math.min(PLASMA.length - 2, Math.floor(x)), u = x - i;
    const c = PLASMA[i].map((v, k) => Math.round(v + u * (PLASMA[i + 1][k] - v)));
    return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  // ---- the whole analysis -----------------------------------------------------

  // The places a run left the road. (The road's wetness is logged too, but
  // the game keeps the same grip wet or dry: nothing to say about it.)
  function conditionNotes(name, kept, notes) {
    for (const k of kept) {
      const off = k.grid.off;
      if (!off) continue;
      const places = [];
      for (let i = 0; i < off.length; i++) {
        if (off[i] >= 0.5 && (i === 0 || off[i - 1] < 0.5)) places.push((k.grid.d[i] / 1000).toFixed(2));
      }
      if (places.length) {
        notes.push(t('{course}: {run} off the road at km {places}.', { course: name, run: k.run.label,
          places: places.slice(0, 8).join(', ') + (places.length > 8 ? '…' : '') }));
      }
    }
  }

  // Each lapped race cut into its laps (options.laps: 'whole', 'all', or
  // 'flying': without lap 1, which starts from the grid).
  function expandLaps(sources, laps, notes) {
    const out = [];
    for (const s of sources) {
      const parsed = s.parsed || parseLog(s.text);
      const numbers = laps === 'whole' ? [] : lapsOf(parsed);
      if (!numbers.length) { out.push(Object.assign({}, s, { parsed })); continue; }
      let kept = laps === 'flying' ? numbers.filter((n) => n !== 1) : numbers;
      // A race of one lap keeps it: something to look at all the same.
      if (!kept.length) kept = numbers;
      if (kept.length < numbers.length) notes.push(t('{run}: lap 1 left out (standing start).', { run: s.label }));
      for (const n of kept) out.push(Object.assign({}, s, { parsed, lap: n, label: `${s.label} ${t('lap {n}', { n })}` }));
    }
    return out;
  }

  // The runs of a log (one per lap of a lapped race), unusable ones left out.
  function runsOf(source, laps) {
    const out = [];
    for (const s of expandLaps([source], laps, [])) {
      try { out.push(makeRun(s, s.label)); } catch (e) { /* not a run */ }
    }
    return out;
  }

  // The stored course this log drives: its car's, else one with no car
  // (saved before the cars); or null.
  function courseOf(library, source, laps = 'flying') {
    for (const run of runsOf(source, laps)) {
      const course = recognise(library, run, run.car) || (run.car ? recognise(library, run, '') : null);
      if (course) return course;
    }
    return null;
  }

  // Do these two logs drive the same road in the same direction?
  function sameRoad(a, b, laps = 'flying') {
    const ra = runsOf(a, laps), rb = runsOf(b, laps);
    return ra.some((x) => rb.some((y) => {
      const [onRoad, forwards] = courseMatch(x, y);
      const [covered, back] = courseMatch(y, x);
      return onRoad >= 0.8 && forwards >= 0.8 && covered >= 0.7 && back >= 0.8;
    }));
  }

  // sources: [{ label, text, own, file, car }]. options: { library, laps }.
  // Returns { courses: [report data], notes: [text] }.
  function analyse(sources, options = {}) {
    const minCover = options.minCover ?? 0.6;
    const notes = [];
    const runs = [];
    for (const s of expandLaps(sources, options.laps || 'flying', notes)) {
      try { runs.push(makeRun(s, s.label, options.startKmh ?? 20)); } catch (e) { notes.push(t('Left out: {why}.', { why: e.message })); }
    }
    const courses = [];
    groupRuns(runs).forEach((group, n) => {
      const name = t('Course {n}', { n: n + 1 });
      // A run alone on its road: shown by itself (the map, speed, pedals,
      // corners), nothing compared and nothing kept under Your courses.
      if (group.length < 2) {
        const solo = commonStretch(group, group[0], 0, 1);
        if (!solo.kept.length || solo.d1 - solo.d0 < 200) {
          notes.push(t('{course}: {run} alone on its road (or in its direction), nothing to compare it with.', { course: name, run: group[0].label }));
          return;
        }
        notes.push(t('{course}: {run} alone on its road (or in its direction), shown by itself.', { course: name, run: group[0].label }));
        const data = report(solo.kept, name, group[0].settings.activate_kmh, options.stretch);
        data.solo = true;
        courses.push(data);
        return;
      }
      // First on the run covering the most ground, then on the best run's line.
      const longest = group.reduce((a, b) => (b.odo[b.odo.length - 1] > a.odo[a.odo.length - 1] ? b : a));
      let res = commonStretch(group, longest, minCover);
      if (res.kept.length >= 2) {
        const best = res.kept.reduce((a, b) => (b.grid.time < a.grid.time ? b : a)).run;
        res = commonStretch(group, best, minCover);
      }
      res.dropped.forEach((d) => notes.push(t('{course}: left out {run} ({why}).', { course: name, run: d.run.label, why: d.why })));
      if (res.kept.length < 2 || res.d1 - res.d0 < 200) {
        notes.push(t('{course}: fewer than two runs share this road, nothing to compare.', { course: name }));
        return;
      }
      conditionNotes(name, res.kept, notes);
      // Your courses: one per car you drove here.
      let course = null;
      const library = options.library;
      const own = res.kept.filter((k) => k.run.source.own);
      if (library && own.length) {
        const bestK = res.kept.reduce((a, b) => (b.grid.time < a.grid.time ? b : a));
        const bestOwn = own.reduce((a, b) => (b.grid.time < a.grid.time ? b : a));
        const line = gridLine(bestK.grid);
        for (const car of [...new Set(own.map((k) => k.run.car))]) {
          const carName = car || t('no car');
          let mine = recognise(library, line, car);
          // A course saved before the cars (no car) is not taken over: its
          // runs may be of another car. The player gives it its car.
          if (!mine && car && recognise(library, line, '')) {
            notes.push(t("{course}: you have this course with no car under Your courses; if its runs are {car}'s, "
              + 'type {car} in its car field (a new course is started for {car} meanwhile).', { course: name, car }));
          }
          if (!mine) {
            mine = addCourse(library, line, bestK.run.date, car);
            notes.push(t('{course}: new course ({car}), saved as "{name}" (rename it under Your courses).', { course: name, car: carName, name: mine.name }));
          }
          const [added, partial] = record(mine, own.map((k) => k.run));
          if (added) {
            const what = tn('{n} new run in its history', '{n} new runs in its history', added)
              + (partial ? ', ' + t('{n} not covering all of it', { n: partial }) : '')
              + ', ' + t('{n} in all.', { n: mine.runs.length });
            notes.push(t('{course} ({car}): {what}', { course: mine.name, car: carName, what }));
          }
          if (car === bestOwn.run.car) course = mine;
        }
      }
      const data = report(res.kept, course ? course.name : name, group[0].settings.activate_kmh, options.stretch);
      if (course) {
        data.courseName = course.name;
        data.courseCar = carOf(course);
        if (course.runs.length) data.record = Math.min(...course.runs.map((r) => r.time));
      }
      courses.push(data);
    });
    return { courses, notes };
  }

  function report(kept, title, threshold, stretch = 200) {
    kept.sort((a, b) => a.run.date - b.run.date);
    const bestK = kept.reduce((a, b) => (b.grid.time < a.grid.time ? b : a));
    const best = bestK.grid;
    const L = best.d[best.d.length - 1];
    const corners = findCorners(best, Number(stretch) || 0);
    const bounds = Array.from({ length: SECTORS + 1 }, (_, k) => L * k / SECTORS);
    const runs = [], cornerRuns = {}, times = {};
    const bestWays = corners.map((c) => cornerRun(best, c));
    kept.forEach((k, idx) => {
      const g = k.grid, id = `r${idx}`;
      const round = (arr, digits) => (arr ? arr.map((v) => Number(v.toFixed(digits))) : undefined);
      runs.push({
        id, label: k.run.label, best: k === bestK, time: Number(g.time.toFixed(3)),
        colour: plasma(0.3 + 0.65 * idx / Math.max(1, kept.length - 1)),
        d: round(g.d, 1), t: round(g.t, 3), v: round(g.v, 1), x: round(g.x, 2), y: round(g.y, 2), z: round(g.z, 1),
        rpm: round(g.rpm, 0),
        gap: round(g.t.map((t, i) => t - best.t[i]), 3), thr: round(g.thr, 2), brk: round(g.brk, 2),
        marks: round(g.marks, 1),
        hb: round(g.hb, 2), steer: round(g.steer, 2), nos: round(g.nos, 1), slip: round(g.slip, 1), off: round(g.off, 1),
        spin: round(g.spin, 1),
        cup: g.cup ? g.cup.map((v) => (Number.isNaN(v) ? null : v)) : undefined,
        cupLeft: g.cup ? (g.cup.filter((v) => !Number.isNaN(v)).pop() ?? null) : null,
        spills: g.spills.map(([d, ml]) => [Number(d.toFixed(1)), Number(ml.toFixed(1))]),
        hits: g.hits.map(([d, dv]) => [Number(d.toFixed(1)), Number(dv.toFixed(1))]),
        jumps: g.jumps.map(([d, gain, air]) => [Number(d.toFixed(1)), Number(gain.toFixed(1)), Number(air.toFixed(2))]),
        gameLap: k.run.gameLap ?? null,
        gear: g.gear || undefined,
        launch: k.run.launch ? Object.fromEntries(Object.entries(k.run.launch).map(([key, v]) => [key, v === null ? null : Number(v.toFixed(2))])) : null,
      });
      cornerRuns[id] = corners.map((c, ci) => {
        const w = cornerRun(g, c);
        let inside = 0;
        if (c.number && k !== bestK) {
          const i = Math.round(bestWays[ci].apexAt / STEP);
          inside = offset(g, best, Math.min(i, g.d.length - 1)) * (c.turn > 0 ? 1 : -1);
        }
        return { kind: w.kind, brake: w.brake, entry: w.entry, apex: w.apex, exit: w.exit, time: w.time, inside,
          slipMax: w.slipMax === null || w.slipMax === undefined ? null : Number(w.slipMax.toFixed(1)),
          handbrake: w.handbrake ?? null, gear: w.gear ?? null };
      });
      const ts = bounds.map((b) => interp(g.d, g.t, b));
      times[id] = ts.slice(1).map((t, s) => Number((t - ts[s]).toFixed(3)));
    });
    const bestSectors = bounds.slice(1).map((_, s) => Math.min(...runs.map((r) => times[r.id][s])));
    // Detailed run: the latest one, or the second best when the latest is the best.
    let focus = runs.length - 1;
    if (runs[focus].best && runs.length > 1) {
      const others = runs.filter((r) => !r.best).sort((a, b) => a.time - b.time);
      focus = runs.indexOf(others[0]);
    }
    return {
      title, length: Number(L.toFixed(1)), threshold: threshold || null, runs, focus,
      corners: corners.map((c) => ({ number: c.number, name: c.name, label: c.label, start: c.start, apex: c.apex,
        end: c.end, stretch: !!c.stretch })),
      cornerRuns, sectors: { best: bestSectors, times },
    };
  }

  const api = { parseLog, analyse, courseOf, sameRoad, sessions, regularity, sectorSpread, ideal, mergeCourse, carOf, SECTORS };
  if (typeof window !== 'undefined') window.OCEngine = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
