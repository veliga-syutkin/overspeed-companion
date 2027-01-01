// Overspeed Companion — a fly-over video of a course, for a video's intro.
//
// OCFlyover.open(data) opens a workshop over the analysis page: a preview
// of the course in 3D (the best run's line, its heights), a camera flying
// over it, diving to the start and chasing the best run's ghost along the
// road, with the title, the sectors and the corners; three looks. "Make the
// video" draws it frame by frame at the size and rate picked, encodes it
// in the browser (WebCodecs, VP9 or VP8) and saves a .webm file; with no
// WebCodecs, the preview is recorded as it plays (MediaRecorder).
//
// Only the report's data is used (the runs' positions, times and speeds):
// nothing is sent anywhere. Plain DOM and canvas, no library.
'use strict';

(function () {
  const t = (text, vars) => (globalThis.OC && OC.t ? OC.t(text, vars) : String(text).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? vars[k] : m)));

  // ---- small helpers ------------------------------------------------------

  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') node.className = v;
      else if (k === 'style') node.style.cssText = v;
      else if (k in node && typeof v !== 'string') node[k] = v;
      else node.setAttribute(k, v);
    }
    for (const c of children) if (c !== null && c !== undefined && c !== false) node.append(c);
    return node;
  }
  function bisect(arr, value) {
    let lo = 0, hi = arr.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (arr[mid] <= value) lo = mid; else hi = mid - 1;
    }
    return lo;
  }
  function interp(xs, ys, x) {
    if (!xs.length) return 0;
    if (x <= xs[0]) return ys[0];
    if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
    const i = bisect(xs, x);
    const u = (x - xs[i]) / ((xs[i + 1] - xs[i]) || 1);
    return ys[i] + (ys[i + 1] - ys[i]) * u;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const lerp = (a, b, u) => a + (b - a) * u;
  const lerp3 = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
  function fmt(s) {
    if (s === null || s === undefined || !Number.isFinite(s)) return '-';
    const m = Math.floor(s / 60);
    return `${m}:${(s - m * 60).toFixed(2).padStart(5, '0')}`;
  }
  const fileSlug = (text) => String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50);
  // A repeatable pseudo-random series (the same picture for the same frame).
  function rand(seed) {
    let s = seed >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }

  // ---- the course, ready to draw ------------------------------------------

  const STEP = 3;          // metres between the road's points
  const ROAD = 12;         // the road's width drawn, metres
  const ZX = 1.3;          // heights stretched a little so the hills show

  function prepare(data) {
    const runs = data.runs;
    const best = runs.find((r) => r.best) || runs[0];
    const L = best.d[best.d.length - 1];
    const n = Math.max(2, Math.floor(L / STEP) + 1);
    const d = [], x = [], y = [], z = [];
    for (let i = 0; i < n; i++) {
      const di = Math.min(L, i * STEP);
      d.push(di); x.push(interp(best.d, best.x, di)); y.push(interp(best.d, best.y, di));
      z.push(best.z ? interp(best.d, best.z, di) : 0);
    }
    const minX = Math.min(...x), maxX = Math.max(...x), minY = Math.min(...y), maxY = Math.max(...y);
    const zLo = Math.min(...z), zHi = Math.max(...z);
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const P = x.map((xi, i) => [xi - cx, y[i] - cy, (z[i] - zLo) * ZX]);
    // The road's sides: across the direction of travel.
    const N = P.map((p, i) => {
      const a = P[Math.max(0, i - 2)], b = P[Math.min(n - 1, i + 2)];
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      return [-dy / len, dx / len];
    });
    // A smoothed line for the camera to follow (about 45 m either way).
    const W = Math.round(45 / STEP);
    const S = P.map((_, i) => {
      let sx = 0, sy = 0, sz = 0, c = 0;
      for (let k = Math.max(0, i - W); k <= Math.min(n - 1, i + W); k++) { sx += P[k][0]; sy += P[k][1]; sz += P[k][2]; c++; }
      return [sx / c, sy / c, sz / c];
    });
    const extent = Math.max(maxX - minX, maxY - minY, 200);
    const nSectors = data.sectors ? data.sectors.best.length : 0;
    const climb = best.z ? (() => {
      let up = 0, last = null;
      for (let i = 0; i < n; i += 5) { if (last !== null && z[i] > last) up += z[i] - last; last = z[i]; }
      return up;
    })() : 0;
    return {
      data, best, L, d, P, N, S, extent, zRange: zHi - zLo, climb, hasZ: !!best.z,
      spanX: maxX - minX, spanY: maxY - minY, nSectors,
      corners: (data.corners || []).filter((c) => c.number),
      loop: Math.hypot(P[0][0] - P[n - 1][0], P[0][1] - P[n - 1][1]) < 40,
    };
  }

  // A point of the road (or of the smoothed line) at a distance along it.
  function at(course, line, dist) {
    const f = clamp(dist, 0, course.L) / STEP, i = Math.min(line.length - 2, Math.floor(f)), u = f - i;
    return lerp3(line[i], line[i + 1], u);
  }

  // ---- the shot: where the camera is, what is shown, at time s -------------

  // The drawing only: a short lead in the fade, the pencil, a second held.
  const DRAW_LEAD = 0.3, DRAW_HOLD = 1, DRAW_MIN = 2, DRAW_MAX = 600, DRAW_DEFAULT = 5;
  const drawSecs = (v) => clamp(Number(v) || DRAW_DEFAULT, DRAW_MIN, DRAW_MAX);
  function timeline(course, cfg) {
    const bestTime = course.best.time;
    // The drawing only: the pencil draws the road at the best run's pace,
    // sped up or slowed down to last the seconds typed, under the title; it
    // holds a second and the video ends there (for the very start of an intro).
    if (cfg.length === 'draw') {
      const total = drawSecs(cfg.drawSecs);
      const rate = bestTime / (total - DRAW_LEAD - DRAW_HOLD);
      return { intro: total, dive: 0, chase: 0, outro: 0, total, rate, run: false, orbit: true, draw: true };
    }
    const D = cfg.length === 'real' ? null : Number(cfg.length);
    const orbit = cfg.show.orbit || !cfg.show.run, run = cfg.show.run;
    let intro = 0, dive = 0, chase = 0, outro = 0;
    if (run) {
      if (D === null) {
        intro = orbit ? 7 : 0; dive = orbit ? 2.5 : 0; chase = bestTime; outro = 4.5;
      } else {
        intro = orbit ? D * 0.24 : 0; dive = orbit ? D * 0.08 : 0; outro = D * 0.13;
        chase = D - intro - dive - outro;
      }
    } else {
      intro = D === null ? 14 : D * 0.85; outro = D === null ? 3 : D * 0.15;
    }
    return { intro, dive, chase, outro, total: intro + dive + chase + outro, rate: chase ? bestTime / chase : 1, run, orbit };
  }

  // High over the course, turning slowly round it; as far as it takes to
  // see the whole road (with a margin), whatever the angle.
  function orbitPose(course, u, far = 1) {
    const e = course.extent;
    const a = -2.2 + 1.9 * smooth(u * 0.9 + 0.05);
    const mid = [0, 0, course.zRange * ZX * 0.4];
    const dir = [Math.cos(a) * e * 0.8, Math.sin(a) * e * 0.8, e * 0.62 + course.zRange * ZX];
    const m = fitDistance(course, a, mid, dir) * far;
    return { pos: [mid[0] + dir[0] * m, mid[1] + dir[1] * m, mid[2] + dir[2] * m], target: mid };
  }
  function fitDistance(course, a, mid, dir) {
    course.fit = course.fit || new Map();
    const key = Math.round(a * 100);
    if (course.fit.has(key)) return course.fit.get(key);
    const pts = course.P.filter((_, i) => i % Math.max(1, Math.floor(course.P.length / 240)) === 0);
    const fits = (m) => {
      const cam = camera({ pos: [mid[0] + dir[0] * m, mid[1] + dir[1] * m, mid[2] + dir[2] * m], target: mid }, 1600, 900);
      return pts.every((p) => {
        const q = proj(cam, p[0], p[1], p[2]);
        return q && q[0] > 110 && q[0] < 1490 && q[1] > 70 && q[1] < 830;
      });
    };
    let lo = 0.3, hi = 4;
    if (!fits(hi)) hi = 8;
    for (let i = 0; i < 14; i++) { const mm = (lo + hi) / 2; if (fits(mm)) hi = mm; else lo = mm; }
    course.fit.set(key, hi);
    return hi;
  }
  function chasePose(course, dist) {
    const g = at(course, course.S, dist);
    const back = at(course, course.S, dist - 60), ahead = at(course, course.S, dist + 35);
    let dx = g[0] - back[0], dy = g[1] - back[1];
    const len = Math.hypot(dx, dy);
    if (len < 5) { dx = ahead[0] - g[0]; dy = ahead[1] - g[1]; }
    const l2 = Math.hypot(dx, dy) || 1;
    return {
      pos: [g[0] - dx / l2 * 58, g[1] - dy / l2 * 58, g[2] + 30],
      target: [ahead[0], ahead[1], ahead[2] + 2],
    };
  }

  function shot(course, tl, s) {
    const best = course.best;
    const o = { reveal: 1, ghost: null, runTime: null, title: 0, end: 0, hud: 0 };
    let pose;
    if (tl.draw) {
      pose = orbitPose(course, clamp(s / tl.total, 0, 1));
      const rt = Math.max(0, s - DRAW_LEAD) * tl.rate;
      o.reveal = clamp(interp(best.t, best.d, rt) / course.L, 0, 1);
      o.title = smooth((s - 0.2) / 0.6);
    } else if (s < tl.intro) {
      const u = s / tl.intro;
      pose = orbitPose(course, u);
      o.reveal = tl.run ? smooth(u / 0.75) : smooth(u / 0.5);
      o.title = smooth((u - 0.12) / 0.15) * (tl.run ? 1 - smooth((u - 0.85) / 0.12) : 1);
    } else if (s < tl.intro + tl.dive) {
      const u = smooth((s - tl.intro) / tl.dive);
      const a = orbitPose(course, 1), b = chasePose(course, 0);
      pose = { pos: lerp3(a.pos, b.pos, u), target: lerp3(a.target, b.target, u) };
      o.ghost = 0; o.runTime = 0; o.hud = u;
    } else if (s < tl.intro + tl.dive + tl.chase) {
      const rt = (s - tl.intro - tl.dive) * tl.rate;
      const dist = interp(best.t, best.d, rt);
      pose = chasePose(course, dist);
      o.ghost = dist; o.runTime = rt; o.hud = 1;
      if (!tl.orbit) o.title = smooth(rt / tl.rate / 0.6) * (1 - smooth((rt / tl.rate - 3.2) / 0.8));
    } else {
      const u = clamp((s - tl.intro - tl.dive - tl.chase) / (tl.outro || 1), 0, 1);
      const a = tl.run ? chasePose(course, course.L) : orbitPose(course, 1);
      const bb = orbitPose(course, 1, 1.05);
      const k = smooth(u / 0.7);
      pose = { pos: lerp3(a.pos, bb.pos, k), target: lerp3(a.target, bb.target, k) };
      if (tl.run) { o.ghost = course.L; o.runTime = best.time; o.hud = 1 - smooth(u / 0.3); }
      o.end = smooth((u - 0.25) / 0.3);
    }
    o.pose = pose;
    return o;
  }

  // ---- camera --------------------------------------------------------------

  function camera(pose, W, H) {
    const p = pose.pos, q = pose.target;
    let F = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const fl = Math.hypot(...F) || 1;
    F = F.map((v) => v / fl);
    let R = [F[1], -F[0], 0];
    const rl = Math.hypot(...R) || 1;
    R = R.map((v) => v / rl);
    const U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
    const f = H / 2 / Math.tan(0.5 * 50 * Math.PI / 180);
    return { p, F, R, U, f, W, H, near: 2, dist: fl };
  }
  // World point to camera space [right, up, depth].
  function view(cam, x, y, z) {
    const vx = x - cam.p[0], vy = y - cam.p[1], vz = z - cam.p[2];
    return [vx * cam.R[0] + vy * cam.R[1] + vz * cam.R[2], vx * cam.U[0] + vy * cam.U[1] + vz * cam.U[2],
      vx * cam.F[0] + vy * cam.F[1] + vz * cam.F[2]];
  }
  const screen = (cam, v) => [cam.W / 2 + cam.f * v[0] / v[2], cam.H / 2 - cam.f * v[1] / v[2], v[2]];
  function proj(cam, x, y, z) {
    const v = view(cam, x, y, z);
    return v[2] < cam.near ? null : screen(cam, v);
  }
  // A segment in camera space, cut at the near plane; null when all behind.
  function clipSeg(cam, a, b) {
    if (a[2] < cam.near && b[2] < cam.near) return null;
    if (a[2] < cam.near) { const u = (cam.near - a[2]) / (b[2] - a[2]); a = [lerp(a[0], b[0], u), lerp(a[1], b[1], u), cam.near]; }
    if (b[2] < cam.near) { const u = (cam.near - b[2]) / (a[2] - b[2]); b = [lerp(b[0], a[0], u), lerp(b[1], a[1], u), cam.near]; }
    return [screen(cam, a), screen(cam, b)];
  }

  // ---- the looks -----------------------------------------------------------

  const STYLES = {
    neon: {
      name: () => t('Retro glow'),
      sky: ['#02030a', '#061226', '#0a2138'], grid: [62, 230, 208], gridStep: 50, gridAlpha: 0.32,
      road: [8, 18, 24], edge: [62, 230, 208], edgeW: 1.6, centre: null, glow: true,
      ghost: '#8cff5a', trail: [140, 255, 90], sector: '#3ee6d0', corner: '#ffb000', start: '#8cff5a', finish: '#ff4a3d',
      font: '"DejaVu Sans Mono", Consolas, monospace', titleColour: '#3ee6d0', subColour: '#8cff5a', accent: '#ffb000',
      hudFg: '#8cff5a', hudDim: '#2f6b3a', panel: 'rgba(2,8,10,0.72)', scan: true,
    },
    clean: {
      name: () => t('Clean map'),
      sky: ['#0b0b0f', '#111116', '#15151c'], grid: [60, 60, 80], gridStep: 100, gridAlpha: 0.55,
      road: [74, 74, 88], edge: [200, 200, 215], edgeW: 0.8, centre: null, glow: false, shadow: true,
      ghost: '#9b7bff', trail: [155, 123, 255], sector: '#3ee6d0', corner: '#9b7bff', start: '#3ddc84', finish: '#ff6b6b',
      font: 'system-ui, sans-serif', titleColour: '#eeeef5', subColour: '#9a9aae', accent: '#9b7bff',
      hudFg: '#eeeef5', hudDim: '#6a6a80', panel: 'rgba(23,23,29,0.85)',
    },
    touge: {
      name: () => t('Night touge'),
      sky: ['#000003', '#05060f', '#0d1024'], grid: [40, 46, 80], gridStep: 100, gridAlpha: 0.22,
      road: [26, 26, 30], edge: [235, 235, 235], edgeW: 1.1, centre: [240, 200, 40], glow: false,
      ghost: '#ffffff', trail: [255, 60, 60], sector: '#f0c828', corner: '#ffffff', start: '#f0c828', finish: '#ff3b3b',
      font: '"Arial Black", Impact, "DejaVu Sans", sans-serif', italic: true, titleColour: '#ffffff', subColour: '#f0c828',
      accent: '#ff3b3b', hudFg: '#ffffff', hudDim: '#8a8aa0', panel: 'rgba(0,0,0,0.6)', lines: true,
    },
  };
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;

  // ---- drawing one frame -----------------------------------------------------

  function draw(ctx, W, H, course, cfg, tl, s) {
    const st = STYLES[cfg.style] || STYLES.neon;
    const k = H / 1080;
    const o = shot(course, tl, s);
    const cam = camera(o.pose, W, H);
    const fogNear = cam.dist * 0.7, fogFar = cam.dist * 2.6 + course.extent * 0.35;
    const fog = (z) => 1 - 0.85 * smooth((z - fogNear) / (fogFar - fogNear));

    // Sky.
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, st.sky[0]); sky.addColorStop(0.6, st.sky[1]); sky.addColorStop(1, st.sky[2]);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

    // The ground's grid, under the lowest point, fading with the distance.
    const g = st.gridStep, pad = Math.max(500, course.extent * 0.6);
    const x0 = Math.floor((-course.spanX / 2 - pad) / g) * g, x1 = -x0;
    const y0 = Math.floor((-course.spanY / 2 - pad) / g) * g, y1 = -y0;
    const gz = -4;
    ctx.lineWidth = Math.max(1, 1 * k);
    const buckets = Array.from({ length: 6 }, () => []);
    const addGrid = (ax, ay, bx, by) => {
      const seg = clipSeg(cam, view(cam, ax, ay, gz), view(cam, bx, by, gz));
      if (!seg) return;
      const a = fog((seg[0][2] + seg[1][2]) / 2);
      if (a <= 0.16) return;
      buckets[Math.min(5, Math.floor(a * 6))].push(seg);
    };
    for (let x = x0; x <= x1; x += g) for (let y = y0; y < y1; y += g) addGrid(x, y, x, y + g);
    for (let y = y0; y <= y1; y += g) for (let x = x0; x < x1; x += g) addGrid(x, y, x + g, y);
    buckets.forEach((segs, b) => {
      if (!segs.length) return;
      ctx.strokeStyle = rgba(st.grid, st.gridAlpha * (b + 0.5) / 6);
      ctx.beginPath();
      for (const [a, c] of segs) { ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); }
      ctx.stroke();
    });

    const n = course.P.length;
    const shown = Math.max(2, Math.round((n - 1) * o.reveal) + 1);

    // The road's shadow on the ground and posts up to it (the clean look).
    if (st.shadow && course.hasZ && course.zRange > 2) {
      ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = Math.max(2, 4 * k);
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i < shown; i++) {
        const p = proj(cam, course.P[i][0], course.P[i][1], gz);
        if (!p) { pen = false; continue; }
        if (pen) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
        pen = true;
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = Math.max(1, k);
      ctx.beginPath();
      for (let i = 0; i < shown; i += 8) {
        const seg = clipSeg(cam, view(cam, course.P[i][0], course.P[i][1], gz), view(cam, ...course.P[i]));
        if (seg) { ctx.moveTo(seg[0][0], seg[0][1]); ctx.lineTo(seg[1][0], seg[1][1]); }
      }
      ctx.stroke();
    }

    // The road: quads from the farthest to the nearest, then their sides.
    const L = [], R = [];
    for (let i = 0; i < shown; i++) {
      const p = course.P[i], nn = course.N[i], h = ROAD / 2;
      L.push(view(cam, p[0] + nn[0] * h, p[1] + nn[1] * h, p[2]));
      R.push(view(cam, p[0] - nn[0] * h, p[1] - nn[1] * h, p[2]));
    }
    const quads = [];
    for (let i = 0; i + 1 < shown; i++) {
      if (L[i][2] < cam.near || R[i][2] < cam.near || L[i + 1][2] < cam.near || R[i + 1][2] < cam.near) continue;
      const depth = (L[i][2] + R[i][2] + L[i + 1][2] + R[i + 1][2]) / 4;
      const a = screen(cam, L[i]), b = screen(cam, L[i + 1]), c = screen(cam, R[i + 1]), dd = screen(cam, R[i]);
      const minx = Math.min(a[0], b[0], c[0], dd[0]), maxx = Math.max(a[0], b[0], c[0], dd[0]);
      const miny = Math.min(a[1], b[1], c[1], dd[1]), maxy = Math.max(a[1], b[1], c[1], dd[1]);
      if (maxx < -50 || minx > W + 50 || maxy < -50 || miny > H + 50) continue;
      quads.push({ i, depth, a, b, c, d: dd });
    }
    quads.sort((p, q) => q.depth - p.depth);
    const ew = Math.max(1, st.edgeW * k);
    for (const q of quads) {
      const f = fog(q.depth);
      ctx.fillStyle = rgba(st.road, 0.35 + 0.65 * f);
      ctx.beginPath(); ctx.moveTo(q.a[0], q.a[1]); ctx.lineTo(q.b[0], q.b[1]); ctx.lineTo(q.c[0], q.c[1]); ctx.lineTo(q.d[0], q.d[1]);
      ctx.closePath(); ctx.fill();
      // Close to the camera the sides get wider, like real lines on a road.
      const wk = clamp(cam.f * 0.25 / q.depth, 1, 4);
      if (st.glow) {
        ctx.strokeStyle = rgba(st.edge, 0.16 * f); ctx.lineWidth = ew * wk * 4;
        ctx.beginPath(); ctx.moveTo(q.a[0], q.a[1]); ctx.lineTo(q.b[0], q.b[1]); ctx.moveTo(q.d[0], q.d[1]); ctx.lineTo(q.c[0], q.c[1]); ctx.stroke();
      }
      ctx.strokeStyle = rgba(st.edge, (0.35 + 0.65 * f)); ctx.lineWidth = ew * wk;
      ctx.beginPath(); ctx.moveTo(q.a[0], q.a[1]); ctx.lineTo(q.b[0], q.b[1]); ctx.moveTo(q.d[0], q.d[1]); ctx.lineTo(q.c[0], q.c[1]); ctx.stroke();
      if (st.centre && q.i % 4 < 2) {
        ctx.strokeStyle = rgba(st.centre, 0.9 * f); ctx.lineWidth = ew * wk * 0.8;
        ctx.beginPath();
        ctx.moveTo((q.a[0] + q.d[0]) / 2, (q.a[1] + q.d[1]) / 2); ctx.lineTo((q.b[0] + q.c[0]) / 2, (q.b[1] + q.c[1]) / 2);
        ctx.stroke();
      }
    }
    // The line being drawn: a bright head where the road grows.
    if (o.reveal < 1) {
      const p = course.P[shown - 1], q = proj(cam, p[0], p[1], p[2]);
      if (q) {
        ctx.fillStyle = st.ghost; ctx.shadowColor = st.ghost; ctx.shadowBlur = 18 * k;
        ctx.beginPath(); ctx.arc(q[0], q[1], 5 * k, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
      }
    }

    // Labels standing over the road: start, finish, sectors, corners.
    const label = (dist, text, colour, size, alpha, height = 14) => {
      if (dist > course.L * o.reveal + 1) return;
      const p = at(course, course.P, dist);
      const foot = view(cam, p[0], p[1], p[2]), top = view(cam, p[0], p[1], p[2] + height);
      if (foot[2] < cam.near || top[2] < cam.near) return;
      const a = screen(cam, foot), b = screen(cam, top);
      const f = fog(foot[2]) * alpha;
      if (f <= 0.05 || b[0] < -200 || b[0] > W + 200 || b[1] < -100 || b[1] > H + 100) return;
      const px = clamp(cam.f * 0.9 / foot[2], 0.55, 1.6) * size * k;
      ctx.strokeStyle = colour; ctx.globalAlpha = f; ctx.lineWidth = Math.max(1, 1.5 * k);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      ctx.font = `${st.italic ? 'italic ' : ''}bold ${Math.round(px)}px ${st.font}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      const w = ctx.measureText(text).width;
      ctx.fillStyle = st.panel; ctx.fillRect(b[0] - w / 2 - 5 * k, b[1] - px * 1.25, w + 10 * k, px * 1.3);
      ctx.fillStyle = colour; ctx.fillText(text, b[0], b[1] - px * 0.08);
      ctx.globalAlpha = 1;
    };
    const near = (dist) => (o.ghost === null ? 1 : smooth(1 - Math.abs(dist - o.ghost - 120) / 420));
    if (cfg.show.marks) {
      for (let kk = 1; kk < course.nSectors; kk++) {
        const dist = course.L * kk / course.nSectors;
        label(dist, `S${kk + 1}`, st.sector, 15, o.ghost === null ? 0.9 : near(dist), 10);
      }
      for (const c of course.corners) label(c.apex, c.name, st.corner, 13, o.ghost === null ? 0.75 : near(c.apex), 7);
    }
    if (course.loop) label(0, t('START / FINISH'), st.start, 16, 1, 18);
    else {
      label(0, t('START'), st.start, 16, 1, 18);
      label(course.L, t('FINISH'), st.finish, 16, 1, 18);
    }

    // The ghost and its trail (the last 2.5 s of the run).
    if (o.ghost !== null) {
      const best = course.best;
      const trail = [];
      // The last 45 m behind the ghost (in the chase, the camera is 58 m back).
      for (let j = 24; j >= 0; j--) {
        const dd = o.ghost - j * 45 / 24;
        if (dd < 0) continue;
        const p = at(course, course.P, dd);
        const q = proj(cam, p[0], p[1], p[2] + 0.8);
        if (q) trail.push(q);
      }
      ctx.lineCap = 'round';
      for (let j = 1; j < trail.length; j++) {
        ctx.strokeStyle = rgba(st.trail, 0.9 * j / trail.length);
        ctx.lineWidth = (2 + 6 * j / trail.length) * k;
        ctx.beginPath(); ctx.moveTo(trail[j - 1][0], trail[j - 1][1]); ctx.lineTo(trail[j][0], trail[j][1]); ctx.stroke();
      }
      ctx.lineCap = 'butt';
      const p = at(course, course.P, o.ghost), q = proj(cam, p[0], p[1], p[2] + 0.8);
      if (q) {
        const r = clamp(cam.f * 2.4 / q[2], 4, 14) * k;
        ctx.shadowColor = st.ghost; ctx.shadowBlur = 24 * k;
        ctx.fillStyle = st.ghost; ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 7); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(q[0], q[1], r * 0.45, 0, 7); ctx.fill();
      }
    }

    // Speed lines (the night look, while chasing).
    if (st.lines && o.hud > 0.5 && o.ghost !== null) {
      const v = interp(course.best.d, course.best.v, o.ghost);
      const amount = clamp((v - 90) / 160, 0, 1) * o.hud;
      if (amount > 0) {
        const rnd = rand(Math.floor(s * 30) + 7);
        ctx.strokeStyle = `rgba(255,255,255,${(0.10 + 0.16 * amount).toFixed(3)})`;
        for (let j = 0; j < 46 * amount; j++) {
          const a = rnd() * Math.PI * 2, r0 = (0.42 + rnd() * 0.3) * Math.hypot(W, H) / 2, len = (0.08 + rnd() * 0.2) * H;
          ctx.lineWidth = (1 + rnd() * 2) * k;
          ctx.beginPath();
          ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0);
          ctx.lineTo(W / 2 + Math.cos(a) * (r0 + len), H / 2 + Math.sin(a) * (r0 + len));
          ctx.stroke();
        }
      }
    }

    overlays(ctx, W, H, k, st, course, cfg, tl, o);

    // Scan lines and a darker edge (the glow look); a vignette for all.
    if (st.scan) {
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      const step = Math.max(2, Math.round(3 * k));
      for (let yy = 0; yy < H; yy += step * 2) ctx.fillRect(0, yy, W, step);
    }
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${st.lines ? 0.7 : 0.45})`);
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    // Fade in and out at both ends.
    // No fade at the end of the drawing only: it cuts straight to the video.
    const fade = Math.min(smooth(s / 0.6), tl.draw ? 1 : smooth((tl.total - s) / 0.6));
    if (fade < 1) { ctx.fillStyle = `rgba(0,0,0,${(1 - fade).toFixed(3)})`; ctx.fillRect(0, 0, W, H); }
  }

  // The title card, the chase's read-outs and the end card.
  function overlays(ctx, W, H, k, st, course, cfg, tl, o) {
    const data = course.data, best = course.best;
    const unit = data.speedUnit || 'km/h';
    const face = (size, bold = true) => `${st.italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${Math.round(size * k)}px ${st.font}`;
    const text = (str, x, y, size, colour, align = 'left', bold = true, glow = false) => {
      ctx.font = face(size, bold); ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = colour;
      if (glow) { ctx.shadowColor = colour; ctx.shadowBlur = 16 * k; }
      ctx.fillText(str, x, y);
      ctx.shadowBlur = 0;
      ctx.font = face(size, bold);
      return ctx.measureText(str).width;
    };
    const title = cfg.title || data.title || t('Runs of one course');
    const facts = [`${(course.L / 1000).toFixed(2)} km`];
    if (course.hasZ && course.zRange >= 3) facts.push(t('{m} m height difference', { m: Math.round(course.zRange) }));
    if (cfg.show.marks && course.nSectors) facts.push(t('{n} sectors', { n: course.nSectors }));
    if (cfg.show.marks && course.corners.length) facts.push(t('{n} corners', { n: course.corners.length }));
    const bestLine = t('best {time}', { time: fmt(best.time) }) + (cfg.subtitle ? ` · ${cfg.subtitle}` : '');

    // Without the best run, no best time: the end card repeats the title card,
    // and the line under the facts is only the subtitle.
    const extra = cfg.show.run ? bestLine : (cfg.subtitle || '');
    const card = (alpha, end) => {
      if (alpha <= 0.01 || !cfg.show.info) return;
      end = end && cfg.show.run;
      ctx.save(); ctx.globalAlpha = alpha;
      const slide = (1 - alpha) * 40 * k;
      if (cfg.style === 'clean') {
        const x = 70 * k - slide, y = H - 250 * k;
        ctx.font = face(54);
        let w = ctx.measureText(title).width;
        ctx.font = face(24, false);
        w = Math.max(w, ctx.measureText(end ? bestLine : facts.join('   ·   ')).width, end ? 0 : ctx.measureText(extra).width, 520 * k) + 80 * k;
        ctx.fillStyle = st.panel; ctx.fillRect(x - 30 * k, y - 30 * k, w, 200 * k);
        ctx.fillStyle = st.accent; ctx.fillRect(x - 30 * k, y - 30 * k, 6 * k, 200 * k);
        text(end ? t('Best run') : 'Overspeed Companion', x, y + 14 * k, 18, st.accent, 'left', true);
        text(title, x, y + 78 * k, 54, st.titleColour);
        text(end ? bestLine : facts.join('   ·   '), x, y + 125 * k, 24, st.subColour, 'left', false);
        if (!end && extra) text(extra, x, y + 158 * k, 20, st.subColour, 'left', false);
      } else if (cfg.style === 'touge') {
        const x = W / 2 + slide, y = H * 0.5;
        ctx.fillStyle = st.accent;
        ctx.beginPath(); ctx.moveTo(x - 520 * k, y + 22 * k); ctx.lineTo(x + 560 * k, y + 22 * k); ctx.lineTo(x + 540 * k, y + 34 * k); ctx.lineTo(x - 540 * k, y + 34 * k); ctx.fill();
        text(title.toUpperCase(), x, y, 96, st.titleColour, 'center');
        text(end ? bestLine : facts.join('  /  '), x, y + 90 * k, 30, st.subColour, 'center');
        if (!end && extra) text(extra, x, y + 134 * k, 24, '#ffffff', 'center', false);
      } else {
        const x = W / 2, y = H * 0.44 - slide;
        ctx.strokeStyle = rgba(STYLES.neon.edge, 0.8); ctx.lineWidth = 2 * k;
        ctx.beginPath(); ctx.moveTo(x - 420 * k, y - 80 * k); ctx.lineTo(x + 420 * k, y - 80 * k);
        ctx.moveTo(x - 420 * k, y + 110 * k); ctx.lineTo(x + 420 * k, y + 110 * k); ctx.stroke();
        text(end ? t('BEST RUN') : 'OVERSPEED COMPANION', x, y - 44 * k, 18, st.accent, 'center');
        text(title.toUpperCase(), x, y + 30 * k, 64, st.titleColour, 'center', true, true);
        text(end ? bestLine : facts.join('  ·  '), x, y + 80 * k, 24, st.subColour, 'center', false);
        if (!end && extra) text(extra, x, y + 150 * k, 22, st.subColour, 'center', false);
      }
      ctx.restore();
    };
    card(o.title, false);
    card(o.end, true);

    // While chasing: speed, the run's clock, the sector just done, the next corner.
    if (o.hud > 0.01 && o.ghost !== null && cfg.show.run) {
      ctx.save(); ctx.globalAlpha = o.hud;
      const v = interp(best.d, best.v, o.ghost);
      const sx = W - 70 * k, sy = H - 70 * k;
      ctx.fillStyle = st.panel; ctx.fillRect(sx - 330 * k, sy - 130 * k, 360 * k, 160 * k);
      text(unit, sx, sy, 24, st.hudDim, 'right', true);
      text(v.toFixed(0), sx - 90 * k, sy, 110, st.hudFg, 'right', true, !!st.glow);
      const cx = 70 * k, cy = H - 70 * k;
      ctx.fillStyle = st.panel; ctx.fillRect(cx - 30 * k, cy - 76 * k, 330 * k, 106 * k);
      text(fmt(o.runTime), cx, cy, 54, st.hudFg, 'left', true, !!st.glow);
      text(tl.rate > 1.05 ? `▶▶ ×${tl.rate.toFixed(1)}` : '▶ ×1', cx, cy - 56 * k, 16, st.hudDim, 'left', true);
      // The sector just finished: its time, for 2.5 s of the run.
      if (cfg.show.marks && course.nSectors && data.sectors && data.sectors.times) {
        const times = data.sectors.times[best.id];
        const kk = Math.floor(o.ghost / (course.L / course.nSectors) + 1e-6);
        if (times && kk >= 1) {
          const bound = course.L * kk / course.nSectors;
          const since = o.runTime - interp(best.d, best.t, bound);
          const a = 1 - smooth((since / Math.max(1, tl.rate) - 2) / 0.5);
          if (a > 0.01 && kk <= course.nSectors) {
            ctx.globalAlpha = o.hud * a;
            const x = W - 70 * k, y = 110 * k;
            ctx.fillStyle = st.panel; ctx.fillRect(x - 300 * k, y - 50 * k, 330 * k, 80 * k);
            text(`S${kk}`, x - 280 * k, y + 8 * k, 36, st.sector, 'left', true);
            text(fmt(times[kk - 1]), x, y + 8 * k, 40, st.hudFg, 'right', true);
          }
        }
      }
      // The next corner, within 250 m.
      if (cfg.show.marks) {
        const next = course.corners.find((c) => c.apex >= o.ghost - 10);
        if (next && next.apex - o.ghost < 250) {
          const a = smooth((250 - (next.apex - o.ghost)) / 80) * (1 - smooth((o.ghost - next.apex + 10) / 10));
          ctx.globalAlpha = o.hud * a;
          const x = W / 2, y = 100 * k;
          ctx.font = face(40);
          const label = `${next.name}  ${next.label || ''}`.trim();
          const w = ctx.measureText(label).width + 60 * k;
          ctx.fillStyle = st.panel; ctx.fillRect(x - w / 2, y - 52 * k, w, 72 * k);
          text(label, x, y, 40, st.corner, 'center', true, !!st.glow);
        }
      }
      ctx.restore();
    }
    // The maker's mark, small, in a corner.
    ctx.save(); ctx.globalAlpha = 0.45;
    ctx.font = `${Math.round(14 * k)}px system-ui, sans-serif`; ctx.textAlign = 'right'; ctx.fillStyle = '#ffffff';
    ctx.fillText('Overspeed Companion', W - 24 * k, 34 * k);
    ctx.restore();
  }

  // ---- WebM (Matroska) writer ------------------------------------------------

  // Sizes are always written on 8 bytes: simple, and an element's size never
  // changes the others' places.
  function webm(frames, width, height, codecId, fps, durationMs) {
    const enc = new TextEncoder();
    const id = (n) => { const b = []; while (n > 0) { b.unshift(n & 0xff); n = Math.floor(n / 256); } return Uint8Array.from(b); };
    const size = (n) => { const b = new Uint8Array(8); b[0] = 1; for (let i = 7; i >= 1; i--) { b[i] = n % 256; n = Math.floor(n / 256); } return b; };
    const uint = (n, bytes) => {
      const b = [];
      do { b.unshift(n % 256); n = Math.floor(n / 256); } while (n > 0);
      while (bytes && b.length < bytes) b.unshift(0);
      return Uint8Array.from(b);
    };
    const f64 = (v) => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v); return b; };
    const len = (parts) => parts.reduce((a, p) => a + p.length, 0);
    const E = (eid, ...parts) => { const flat = parts.flat(Infinity); return [id(eid), size(len(flat)), ...flat]; };
    const header = E(0x1A45DFA3, E(0x4286, uint(1)), E(0x42F7, uint(1)), E(0x42F2, uint(4)), E(0x42F3, uint(8)),
      E(0x4282, enc.encode('webm')), E(0x4287, uint(4)), E(0x4285, uint(2))).flat(Infinity);
    const info = E(0x1549A966, E(0x2AD7B1, uint(1000000)), E(0x4D80, enc.encode('Overspeed Companion')),
      E(0x5741, enc.encode('Overspeed Companion')), E(0x4489, f64(durationMs))).flat(Infinity);
    const tracks = E(0x1654AE6B, E(0xAE, E(0xD7, uint(1)), E(0x73C5, uint(1)), E(0x83, uint(1)), E(0x9C, uint(0)),
      E(0x86, enc.encode(codecId)), E(0x23E383, uint(Math.round(1e9 / fps))),
      E(0xE0, E(0xB0, uint(width)), E(0xBA, uint(height))))).flat(Infinity);
    // Clusters: a new one at each key frame.
    const clusters = [];
    let cur = null;
    for (const fr of frames) {
      const ms = Math.round(fr.ts / 1000);
      if (!cur || fr.key || ms - cur.time > 30000) { cur = { time: ms, blocks: [] }; clusters.push(cur); }
      const rel = ms - cur.time;
      const head = Uint8Array.from([0x81, (rel >> 8) & 0xff, rel & 0xff, fr.key ? 0x80 : 0x00]);
      cur.blocks.push(E(0xA3, head, fr.data));
    }
    const seekHead = (pos) => E(0x114D9B74, ...[[0x1549A966, pos.info], [0x1654AE6B, pos.tracks], [0x1C53BB6B, pos.cues]]
      .map(([eid, p]) => E(0x4DBB, E(0x53AB, id(eid)), E(0x53AC, uint(p, 8))))).flat(Infinity);
    const shLen = len(seekHead({ info: 0, tracks: 0, cues: 0 }));
    const pos = { info: shLen, tracks: shLen + len(info) };
    let at = pos.tracks + len(tracks);
    const clusterParts = [], cues = [];
    for (const c of clusters) {
      const parts = E(0x1F43B675, E(0xE7, uint(c.time)), ...c.blocks).flat(Infinity);
      cues.push(E(0xBB, E(0xB3, uint(c.time)), E(0xB7, E(0xF7, uint(1)), E(0xF1, uint(at)))));
      clusterParts.push(...parts);
      at += len(parts);
    }
    pos.cues = at;
    const cuesEl = E(0x1C53BB6B, ...cues).flat(Infinity);
    const body = [...seekHead(pos), ...info, ...tracks, ...clusterParts, ...cuesEl];
    return new Blob([...header, id(0x18538067), size(len(body)), ...body], { type: 'video/webm' });
  }

  // ---- making the video ------------------------------------------------------

  const SIZES = [[1280, 720], [1920, 1080], [2560, 1440], [3840, 2160]];

  async function encodeVideo(course, cfg, onProgress, isCancelled) {
    const [W, H] = cfg.size, fps = cfg.fps;
    const tl = timeline(course, cfg);
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d', { alpha: false });
    // Bits per pixel: plenty for 1080p; less above, where memory counts (the
    // whole video is kept in memory until it is saved).
    const bitrate = Math.round(W * H * fps * (H > 1080 ? 0.07 : 0.11));
    const tries = [['vp09.00.51.08', 'V_VP9'], ['vp09.00.50.08', 'V_VP9'], ['vp09.00.41.08', 'V_VP9'], ['vp09.00.40.08', 'V_VP9'], ['vp8', 'V_VP8']];
    let config = null, codecId = null;
    for (const [codec, cid] of tries) {
      const c = { codec, width: W, height: H, bitrate, framerate: fps, latencyMode: 'quality' };
      try {
        const res = await VideoEncoder.isConfigSupported(c);
        if (res.supported) { config = c; codecId = cid; break; }
      } catch (e) { /* next one */ }
    }
    if (!config) throw new Error(t('This browser cannot encode a video of this size; try a smaller one.'));
    const frames = [];
    let failure = null;
    const encoder = new VideoEncoder({
      output: (chunk) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        frames.push({ ts: chunk.timestamp, key: chunk.type === 'key', data });
      },
      error: (e) => { failure = e; },
    });
    encoder.configure(config);
    const total = Math.max(1, Math.round(tl.total * fps));
    for (let i = 0; i < total; i++) {
      if (failure) throw failure;
      if (isCancelled()) { encoder.close(); return null; }
      draw(ctx, W, H, course, cfg, tl, i / fps);
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 1));
      if (i % 5 === 0) { onProgress(i / total); await new Promise((r) => setTimeout(r, 0)); }
    }
    await encoder.flush();
    encoder.close();
    if (failure) throw failure;
    frames.sort((a, b) => a.ts - b.ts);
    onProgress(1);
    return webm(frames, W, H, codecId, fps, tl.total * 1000);
  }

  // Without WebCodecs: the canvas recorded while it plays, in real time.
  function recordLive(course, cfg, onProgress, isCancelled) {
    return new Promise((resolve, reject) => {
      const [W, H] = cfg.size, fps = cfg.fps;
      const tl = timeline(course, cfg);
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext('2d', { alpha: false });
      const stream = canvas.captureStream(fps);
      const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
      if (!type) { reject(new Error(t('This browser cannot record a video.'))); return; }
      const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.round(W * H * fps * 0.11) });
      const parts = [];
      rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      rec.onstop = () => resolve(isCancelled() ? null : new Blob(parts, { type: 'video/webm' }));
      rec.onerror = (e) => reject(e.error || new Error('MediaRecorder'));
      draw(ctx, W, H, course, cfg, tl, 0);
      rec.start(1000);
      const t0 = performance.now();
      const step = () => {
        const s = (performance.now() - t0) / 1000;
        if (isCancelled() || s >= tl.total) { draw(ctx, W, H, course, cfg, tl, tl.total); rec.stop(); return; }
        draw(ctx, W, H, course, cfg, tl, s);
        onProgress(s / tl.total);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  // ---- the workshop --------------------------------------------------------

  const CSS = `
    .ocf-back { position: fixed; inset: 0; background: rgba(0,0,0,.72); z-index: 50; display: flex; align-items: center; justify-content: center; }
    .ocf { background: #17171d; color: #eeeef5; border: 1px solid #2c2c38; border-radius: 10px; padding: 14px 16px;
      width: min(1100px, 96vw); max-height: 96vh; overflow: auto; font: 13px/1.45 system-ui, sans-serif; box-sizing: border-box; }
    .ocf h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .08em; color: #9b7bff; margin: 0 0 10px; }
    .ocf canvas { display: block; width: 100%; aspect-ratio: 16 / 9; border-radius: 6px; background: #000; }
    .ocf .row { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; margin-top: 10px; }
    .ocf label { cursor: pointer; white-space: nowrap; }
    .ocf input[type=text] { background: #0f0f14; color: #eeeef5; border: 1px solid #393946; border-radius: 4px; padding: 3px 8px; font: inherit; width: 240px; }
    .ocf input[type=number] { background: #0f0f14; color: #eeeef5; border: 1px solid #393946; border-radius: 4px; padding: 3px 6px; font: inherit; width: 5em; }
    .ocf input[type=range] { flex: 1; min-width: 160px; }
    .ocf button, .ocf select { background: #2b2b36; color: #eeeef5; border: 1px solid #393946; border-radius: 4px; padding: 3px 10px; font: inherit; cursor: pointer; }
    .ocf button:hover { background: #343444; }
    .ocf button.primary { background: #4b3a8f; border-color: #6b55c9; }
    .ocf button:disabled { opacity: .5; cursor: default; }
    .ocf .note { color: #9a9aae; font-size: 12px; margin-top: 8px; }
    .ocf .clock { font: 13px "DejaVu Sans Mono", Consolas, monospace; min-width: 110px; }
    .ocf progress { width: 220px; }
  `;

  function open(data) {
    if (!data || !data.runs || !data.runs.length) return;
    if (!document.getElementById('ocf-style')) document.head.append(el('style', { id: 'ocf-style' }, CSS));
    const course = prepare(data);
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('ocf.cfg') || '{}'); } catch (e) { saved = {}; }
    const cfg = {
      style: STYLES[saved.style] ? saved.style : 'neon',
      length: ['draw', '15', '30', '60', 'real'].includes(saved.length) ? saved.length : '30',
      size: SIZES.find(([w]) => w === (saved.size || [])[0]) || SIZES[1],
      fps: saved.fps === 30 ? 30 : 60,
      drawSecs: drawSecs(saved.drawSecs),
      show: Object.assign({ orbit: true, run: true, info: true, marks: true }, saved.show || {}),
      title: data.title || '',
      subtitle: data.courseCar || '',
    };
    const keep = () => {
      try { localStorage.setItem('ocf.cfg', JSON.stringify({ style: cfg.style, length: cfg.length, drawSecs: cfg.drawSecs, size: cfg.size, fps: cfg.fps, show: cfg.show })); } catch (e) { /* private window */ }
    };

    const canvas = el('canvas');
    const select = (options, value, onChange) => {
      const s = el('select', {}, ...options.map(([v, label]) => {
        const o = el('option', { value: String(v) }, label);
        if (String(v) === String(value)) o.selected = true;
        return o;
      }));
      s.addEventListener('change', () => { onChange(s.value); keep(); restart(); });
      return s;
    };
    const styleSel = select(Object.entries(STYLES).map(([k2, s]) => [k2, s.name()]), cfg.style, (v) => { cfg.style = v; });
    const lengthSel = select([['draw', t('the drawing only')], ['15', '15 s'], ['30', '30 s'], ['60', '60 s'], ['real', t('the run at its real speed')]], cfg.length, (v) => { cfg.length = v; });
    // The drawing only: its length typed in seconds, the pencil's speed shown.
    const drawIn = el('input', { type: 'number', min: DRAW_MIN, max: DRAW_MAX, step: 0.1, value: String(cfg.drawSecs) });
    const drawRate = el('span', { class: 'note' });
    const showRate = () => {
      const r = course.best.time / (drawSecs(cfg.drawSecs) - DRAW_LEAD - DRAW_HOLD);
      drawRate.textContent = t('pencil ×{r}', { r: r >= 10 ? r.toFixed(0) : r.toFixed(1) });
    };
    drawIn.addEventListener('input', () => {
      const v = Number(drawIn.value);
      if (!(v >= DRAW_MIN && v <= DRAW_MAX)) return;
      cfg.drawSecs = v; showRate(); keep(); restart();
    });
    drawIn.addEventListener('change', () => { cfg.drawSecs = drawSecs(drawIn.value); drawIn.value = String(cfg.drawSecs); showRate(); keep(); restart(); });
    showRate();
    const drawLabel = el('label', {}, drawIn, ' s ', drawRate);
    const sizeSel = select(SIZES.map(([w, h]) => [w, `${w}×${h}`]), cfg.size[0], (v) => { cfg.size = SIZES.find(([w]) => String(w) === v); });
    const fpsSel = select([[30, '30 fps'], [60, '60 fps']], cfg.fps, (v) => { cfg.fps = Number(v); });
    const box = (key, label) => {
      const b = el('input', { type: 'checkbox' });
      b.checked = !!cfg.show[key];
      b.addEventListener('change', () => { cfg.show[key] = b.checked; keep(); restart(); });
      return el('label', {}, b, ' ' + label);
    };
    const titleIn = el('input', { type: 'text', value: cfg.title });
    titleIn.addEventListener('input', () => { cfg.title = titleIn.value; if (!playing) paint(); });
    const subIn = el('input', { type: 'text', value: cfg.subtitle, placeholder: t('car, driver…') });
    subIn.addEventListener('input', () => { cfg.subtitle = subIn.value; if (!playing) paint(); });

    const playBtn = el('button', {}, '⏸');
    const slider = el('input', { type: 'range', min: 0, max: 1000, value: 0 });
    const clock = el('span', { class: 'clock' }, '0:00.0');
    const makeBtn = el('button', { class: 'primary' }, t('Make the video'));
    const cancelBtn = el('button', { style: 'display:none' }, t('Cancel'));
    const progress = el('progress', { max: 1, value: 0, style: 'display:none' });
    const status = el('span', { class: 'note' });
    const closeBtn = el('button', { style: 'float:right' }, '✕');
    const panel = el('div', { class: 'ocf' },
      closeBtn, el('h2', {}, '🎬 ' + t('Fly-over video of the course')),
      canvas,
      el('div', { class: 'row' }, playBtn, slider, clock),
      el('div', { class: 'row' },
        el('label', {}, t('Look') + ' ', styleSel), el('label', {}, t('Length') + ' ', lengthSel), drawLabel,
        el('label', {}, t('Size') + ' ', sizeSel), el('label', {}, fpsSel)),
      el('div', { class: 'row' },
        box('orbit', t('fly-over')), box('run', t('the best run (ghost)')), box('info', t('title and facts')),
        box('marks', t('sectors and corners'))),
      el('div', { class: 'row' }, el('label', {}, t('Title') + ' ', titleIn), el('label', {}, t('Under the title') + ' ', subIn)),
      el('div', { class: 'row' }, makeBtn, cancelBtn, progress, status),
      el('div', { class: 'note' }, t('The video is drawn frame by frame, then saved as a .webm file (VP9): most video editors and players read it; to get an MP4: ffmpeg -i video.webm -c:v libx264 -crf 16 video.mp4. Drawn from the best run of this report; nothing is sent anywhere.')));
    const back = el('div', { class: 'ocf-back' }, panel);
    document.body.append(back);

    let tl = timeline(course, cfg), playing = true, t0 = performance.now(), s = 0, raf = 0, busy = false, cancelled = false;
    drawLabel.style.display = cfg.length === 'draw' ? '' : 'none';
    function paint() {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round((canvas.clientWidth || 960) * ratio), h = Math.round(w * 9 / 16);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      draw(canvas.getContext('2d'), w, h, course, cfg, tl, s);
      slider.value = String(Math.round(s / tl.total * 1000));
      clock.textContent = `${s.toFixed(1)} / ${tl.total.toFixed(1)} s`;
    }
    function loop(now) {
      if (!back.isConnected) return;
      if (playing && !busy) {
        s = (now - t0) / 1000;
        if (s >= tl.total) { s = 0; t0 = now; }
        paint();
      }
      raf = requestAnimationFrame(loop);
    }
    function restart() { drawLabel.style.display = cfg.length === 'draw' ? '' : 'none'; tl = timeline(course, cfg); s = Math.min(s, tl.total); t0 = performance.now() - s * 1000; if (!playing) paint(); }
    playBtn.addEventListener('click', () => {
      playing = !playing;
      playBtn.textContent = playing ? '⏸' : '▶';
      t0 = performance.now() - s * 1000;
    });
    slider.addEventListener('input', () => {
      s = Number(slider.value) / 1000 * tl.total;
      t0 = performance.now() - s * 1000;
      paint();
    });
    const close = () => { cancelled = true; cancelAnimationFrame(raf); back.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape' && !busy) { e.stopPropagation(); close(); } else if (e.target === document.body) { e.stopPropagation(); } };   // not the report's keys behind
    document.addEventListener('keydown', onKey, true);
    closeBtn.addEventListener('click', () => { if (!busy) close(); });
    back.addEventListener('mousedown', (e) => { if (e.target === back && !busy) close(); });
    cancelBtn.addEventListener('click', () => { cancelled = true; });

    makeBtn.addEventListener('click', async () => {
      busy = true; cancelled = false;
      makeBtn.disabled = true; closeBtn.disabled = true;
      cancelBtn.style.display = ''; progress.style.display = ''; progress.value = 0;
      const live = typeof VideoEncoder === 'undefined';
      status.textContent = live ? t('Recording while it plays…') : t('Drawing the frames…');
      const started = performance.now();
      try {
        const make = live ? recordLive : encodeVideo;
        const blob = await make(course, cfg, (u) => {
          progress.value = u;
          const spent = (performance.now() - started) / 1000;
          if (u > 0.03 && !live) status.textContent = t('Drawing the frames… about {s} s left', { s: Math.round(spent / u * (1 - u)) });
        }, () => cancelled);
        if (blob) {
          const name = `overspeed_${fileSlug(cfg.title || data.title) || 'course'}_${cfg.style}_${cfg.size[1]}p${cfg.fps}.webm`;
          const a = el('a', { href: URL.createObjectURL(blob), download: name });
          document.body.append(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 60000);
          status.textContent = t('Saved: {name} ({mb} MB).', { name, mb: (blob.size / 1048576).toFixed(1) });
        } else status.textContent = t('Cancelled.');
      } catch (e) {
        status.textContent = t('The video could not be made: {error}', { error: (e && e.message) || String(e) });
      }
      busy = false; cancelled = false;
      makeBtn.disabled = false; closeBtn.disabled = false;
      cancelBtn.style.display = 'none'; progress.style.display = 'none';
      t0 = performance.now() - s * 1000;
    });

    raf = requestAnimationFrame(loop);
  }

  const api = { open, prepare, timeline, draw, webm, STYLES, SIZES, encodeVideo };
  if (typeof window !== 'undefined') window.OCFlyover = api;
})();
