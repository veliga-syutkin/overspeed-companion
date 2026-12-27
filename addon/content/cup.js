// The water cup: a paper cup of water on the dashboard. Drive smoothly enough
// not to spill it.
//
// The slosh model is ported from tndkn1's Water Cup for Assetto Corsa
// (https://github.com/tndkn1/water_in_cup, MIT License, Copyright (c) 2026
// tndkn1): the water surface is the first sloshing mode of a cylindrical cup,
// a damped 2D oscillator whose resting slope is the car's horizontal
// acceleration over g. A sudden input makes the water overshoot, so smoothness
// counts, not only grip.
//
// Adapted to U2Revived (from 13 canyon runs of the 240SX, 2026-12-20):
// - The game's grip is an arcade one: 2 to 5 g in corners at 270 km/h. The
//   cup feels the acceleration divided by GAME_G, not by a real g.
// - The feed's acceleration has one or two-frame spikes (about 130 a run: the
//   physics engine on a bump, a light scrape). Without care they caused up to
//   40 % of the water lost on clean runs. A median over 5 frames removes them.
// - That median also removes real hits, which last a frame or two: they come
//   from the game's own contact events (kick), landings from its landing
//   events (splash).
'use strict';

OC.cup = (() => {
  const G = 9.81;
  const GAME_G = 350;      // m/s², tilts the water like 1 g in a real car (canyon runs: 0-3 % lost
                           // driving clean, 70-95 % left with the run's wall hits)
  const CUP_H = 0.080;     // cup height, m
  const R_TOP = 0.036;     // rim radius, m
  const R_BOT = 0.026;     // bottom radius, m
  const R_PHYS = 0.031;    // mean radius for the slosh frequency, m
  const SLOSH_K = 1.841;   // first root of J1': first slosh mode of a cylinder
  const DAMPING = 0.06;    // damping ratio of the slosh mode
  const SPILL_RATE = 6;    // 1/s, how fast the water above the rim drains away
  const MAX_SLOPE = 1.5;
  const SUBSTEP = 0.002;   // s
  const MEDIAN = 5;        // frames
  // `accel` is the car's own acceleration, gravity left out: on the ground the
  // wheels hold the car up, in the air it reads -9.8 up, minus the game's
  // aerodynamic downforce, which keeps pulling at speed even in the air (a
  // jump measured -10 at 100 km/h, -28 above 210 km/h). Below about -10, the
  // wheels carry nothing: over a crest or in a jump, the grip, so the sideways
  // acceleration, drops to 0 for 50-170 ms and snaps back on landing, while
  // the game's airborne flag is set for a third of those frames only. The cup
  // holds still then (in a real car pulled down faster than it falls, the
  // water would leave the cup: no fun).
  const UNLOADED = -10;    // m/s², accel up below this: the wheels carry nothing
  // When the wheels carry the car again (a landing, the far side of a crest),
  // the feed's horizontal acceleration bursts for 3 to 6 frames (up to 160
  // m/s², the game's suspension finding the ground; 40 logs of 24-25 Dec
  // 2026): too long for the median, it spilled the cup on 22 landings. The cup
  // holds still a moment longer.
  const SETTLE_MS = 200;
  // In a slide (the car sliding 6° or more off where it points for 0.3 s,
  // and 0.5 s after), the water is 1.4 times more sensitive: the way a slide
  // ends shows. On 233 slides of 30 logs (24-25 Dec 2026, replayed): 3 % of
  // the slides caught cleanly spill, 14 % of those sliding again the same
  // way, 23 % of the overcorrections (the car thrown the other way); nothing
  // changes outside slides. From the car's own motion (feed velLocal), never
  // from the player's keys.
  const SLIDE_DEG = 6, SLIDE_OUT_DEG = 3, SLIDE_MS = 300, SLIDE_AFTER_MS = 500, SLIDE_G = GAME_G / 1.4;
  // Landings do not move the water (3.3.3): the ground coming back under the
  // wheels is not the driver's fault. The game tags a contact 'landing' when
  // it comes just after the wheels left the ground, walls included (a 18 m/s
  // side hit coming off a crest): a wall or a car still counts then.
  const SPILL_ML = 0.5;
  // Brushing the rim (within 1.5 mm of it, or going over by less than a
  // spill): the water turns orange a moment, a warning that costs nothing.
  const NEAR = 0.0015, WARN_HOLD = 0.35;    // a spill counts from this much (the slosh model lets a few
                           // hundredths of ml over the rim on hard, clean corners)

  const ml = (h) => h * Math.PI * R_PHYS * R_PHYS * 1e6;
  const fullLevel = () => CUP_H - OC.clamp(Number(OC.settings.cupFreeboard) || 8, 2, 30) / 1000;

  const cup = {
    state: 'idle',         // 'idle', 'running', 'over' (Bunta mode), 'done'
    source: null,          // 'race' (started by a race: kept to its end) or 'free'
    kind: '',
    level: 0, full: 0,
    sx: 0, sy: 0, vx: 0, vy: 0,   // surface slope (forward, left) and its rate
    spills: 0, spilling: false, episode: 0,
    hist: [[], []],
    lastAt: 0, airAt: -1e9,   // ms: the wheels last carried nothing
    over: 0, slideAt: -1e9,   // ms: sliding past SLIDE_DEG since, last in a slide
  };

  const omega = () => {
    const k = SLOSH_K / R_PHYS;
    return Math.sqrt(G * k * Math.tanh(k * Math.max(cup.level, 0.005)));
  };

  const percent = () => (cup.full ? Math.max(0, Math.round(100 * cup.level / cup.full)) : 0);
  const spilledMl = () => Math.max(0, ml(cup.full - cup.level));
  const speedOf = (m) => 3.6 * ((m && m.speed) || 0);

  cup.active = () => cup.state === 'running';

  cup.start = (source, kind, m) => {
    Object.assign(cup, { state: 'running', source, kind: kind || '', sx: 0, sy: 0, vx: 0, vy: 0,
      spills: 0, spilling: false, counted: false, episode: 0, warn: 0, hist: [[], []], lastAt: 0, airAt: -1e9, over: 0, slideAt: -1e9 });
    cup.level = cup.full = fullLevel();
    OC.logger.event(`CUP START ${source === 'race' ? 'race=' + cup.kind : 'free'} rim=${Math.round(1000 * (CUP_H - cup.full))}mm${OC.settings.cupBunta ? ' bunta' : ''}`, speedOf(m));
    cup.render(true);
  };

  cup.stop = (m) => {
    if (cup.state !== 'running' && cup.state !== 'over') return;
    OC.logger.event(`CUP END left=${percent()}% spilled=${spilledMl().toFixed(1)}ml spills=${cup.spills}${cup.state === 'over' ? ' bunta' : ''}`, speedOf(m));
    cup.state = 'done';
    cup.render(true);
  };

  function spill(loss) {
    cup.level -= loss;
    cup.episode += loss;
    cup.spilling = true;
    if (!cup.counted && ml(cup.episode) >= SPILL_ML) {
      cup.counted = true;
      cup.spills++;
      if (OC.settings.cupBunta) cup.state = 'over';
    }
  }

  function endEpisode(m) {
    if (!cup.spilling) return;
    if (cup.counted) OC.logger.event(`CUP SPILL ml=${ml(cup.episode).toFixed(1)} left=${percent()}%`, speedOf(m));
    cup.spilling = cup.counted = false;
    cup.episode = 0;
    if (cup.state === 'over') cup.stop(m);
  }

  function step(dt, tx, ty, m) {
    const w = omega();
    const ax = w * w * (tx - cup.sx) - 2 * DAMPING * w * cup.vx;
    const ay = w * w * (ty - cup.sy) - 2 * DAMPING * w * cup.vy;
    cup.vx += ax * dt; cup.vy += ay * dt;
    cup.sx += cup.vx * dt; cup.sy += cup.vy * dt;
    let mag = Math.hypot(cup.sx, cup.sy);
    if (mag > MAX_SLOPE) { cup.sx *= MAX_SLOPE / mag; cup.sy *= MAX_SLOPE / mag; mag = MAX_SLOPE; }
    const excess = mag * R_TOP - (CUP_H - cup.level);
    cup.warn = excess > -NEAR ? WARN_HOLD : Math.max(0, cup.warn - dt);
    if (excess > 0) {
      spill(excess * SPILL_RATE * dt);
      const f = 1 - Math.min(1, 3 * dt);       // the water going over carries energy away
      cup.vx *= f; cup.vy *= f;
    } else if (excess < -0.0005) endEpisode(m);
  }

  const median = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];

  // Each car message. Only while driving: not on the grid's countdown, in a
  // pause, a menu or a replay; not in the air, nor with the wheels unloaded.
  cup.update = (m, now) => {
    if (cup.state !== 'running') return;
    const state = m.state || {};
    const dt = cup.lastAt ? Math.min(0.05, (now - cup.lastAt) / 1000) : 0;
    cup.lastAt = now;
    const acc = m.accel || [0, 0, 0];
    if (!m.car || !state.driving || state.paused || state.replay || dt <= 0) return;
    if (m.airborne || (Number(acc[2]) || 0) < UNLOADED) { cup.airAt = now; cup.hist = [[], []]; return; }
    if (now - cup.airAt < SETTLE_MS) return;
    for (let k = 0; k < 2; k++) {
      cup.hist[k].push(Number(acc[k]) || 0);
      if (cup.hist[k].length > MEDIAN) cup.hist[k].shift();
    }
    if (cup.hist[0].length < MEDIAN) return;       // after a landing: the median filled again first
    // The water climbs away from the acceleration.
    const vl = m.velLocal || [0, 0, 0];
    const slip = (m.speed || 0) > 3 ? Math.abs(Math.atan2(Number(vl[1]) || 0, Math.abs(Number(vl[0]) || 0))) * 180 / Math.PI : 0;
    if (slip > SLIDE_DEG) { if (!cup.over) cup.over = now; } else if (slip < SLIDE_OUT_DEG) cup.over = 0;
    if (cup.over && now - cup.over >= SLIDE_MS) cup.slideAt = now;
    const scale = now - cup.slideAt < SLIDE_AFTER_MS ? SLIDE_G : GAME_G;
    const tx = -median(cup.hist[0]) / scale, ty = -median(cup.hist[1]) / scale;
    const n = Math.max(1, Math.ceil(dt / SUBSTEP));
    for (let i = 0; i < n && cup.state === 'running'; i++) step(dt / n, tx, ty, m);
    if (cup.state === 'over') endEpisode(m);
  };

  // A contact (the game's impact event): the car's speed changes by dv along
  // dir (car axes x forward, y left, z up) at once; the water keeps going.
  // On landing, the wheels' contact with the ground: nothing.
  // `what`: what was hit, by the game ('wall', 'car', 'other' for a post or
  // the ground; '' from an older feed): a wall or a car counts, even landing.
  cup.hit = (dv, dir, landing, what = '') => {
    if (cup.state !== 'running' || !Array.isArray(dir)) return;
    if (landing && what !== 'wall' && what !== 'car') return;
    const w = omega();
    cup.vx -= w * w * dv * (Number(dir[0]) || 0) / GAME_G;
    cup.vy -= w * w * dv * (Number(dir[1]) || 0) / GAME_G;
  };

  // A landing coming down at `down` m/s: no splash (3.3.3), kept for main.js.
  cup.land = () => {};

  // ------------------------------------------------------------- drawing
  const W = 150, H = 190, VIEW_ELEV = 35 * Math.PI / 180, RING = 48;
  let el = null, canvas = null, g = null, raf = 0;

  const wallRadius = (h) => R_BOT + (R_TOP - R_BOT) * h / CUP_H;

  function hull(pts) {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [], upper = [];
    for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
    lower.pop(); upper.pop();
    return lower.concat(upper);
  }

  function path(pts, close = true) {
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    if (close) g.closePath();
  }

  // Seen from the driver's seat, looking forward and down: x = right, z = forward.
  function drawCup(cx, cy, scale) {
    const cosE = Math.cos(VIEW_ELEV), sinE = Math.sin(VIEW_ELEV);
    const P = (x, h, z) => [cx + x * scale, cy - (h * cosE + z * sinE) * scale];
    const taper = (R_TOP - R_BOT) / CUP_H;
    const level = cup.state === 'idle' ? fullLevel() : cup.level;
    // The slope in screen axes: right = -left, forward.
    const mx = -cup.sy, mz = cup.sx;
    const bottom = [], rim = [], contact = [], front = [];
    for (let i = 0; i < RING; i++) {
      const t = i / RING * 2 * Math.PI, ct = Math.cos(t), st = Math.sin(t);
      const m = mx * ct + mz * st;
      const h = OC.clamp((level + m * R_BOT) / Math.max(1 - m * taper, 0.05), 0, CUP_H);
      const r = wallRadius(h);
      bottom.push(P(R_BOT * ct, 0, R_BOT * st));
      rim.push(P(R_TOP * ct, CUP_H, R_TOP * st));
      contact.push(P(r * ct, h, r * st));
      front.push(Math.sin(t + Math.PI / RING) < 0);
    }
    const outline = hull(bottom.concat(rim));
    path(outline); g.fillStyle = 'rgba(255,255,255,0.08)'; g.fill();
    g.fillStyle = g.strokeStyle = 'rgb(40,110,200)';
    g.lineWidth = 1;
    for (let i = 0; i < RING; i++) {
      if (!front[i]) continue;
      const j = (i + 1) % RING;
      path([bottom[i], bottom[j], contact[j], contact[i]]); g.fill(); g.stroke();
    }
    path(contact); g.fillStyle = cup.counted ? 'rgba(255,90,70,0.85)'
      : cup.warn > 0 ? 'rgba(255,170,60,0.85)' : 'rgba(80,170,255,0.8)'; g.fill();
    g.strokeStyle = 'rgba(205,235,255,1)'; g.lineWidth = 1.5; g.stroke();
    path(outline); g.strokeStyle = '#efefe8'; g.lineWidth = 2; g.stroke();
    path(rim); g.lineWidth = 3; g.stroke();
  }

  cup.render = (force) => {
    if (!el) return;
    const shown = OC.settings.cupVisible && (OC.dashShown() || OC.settings.panelOpen);
    el.style.display = shown ? 'block' : 'none';
    if (!shown) return;
    g.clearRect(0, 0, W, H);
    drawCup(W / 2, 118, 1300);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const big = (s, colour) => { g.fillStyle = colour; g.font = 'bold 15px "DejaVu Sans Mono", Consolas, monospace'; g.fillText(s, W / 2, 158); };
    const small = (s) => { g.fillStyle = '#9a9aac'; g.font = '10px "DejaVu Sans Mono", Consolas, monospace'; g.fillText(s, W / 2, 177); };
    const key = OC.keyLabel(OC.settings.keys.cup);
    if (cup.state === 'idle') { big('WATER CUP', '#9a9aac'); small(OC.settings.keys.cup ? key : '—'); return; }
    const pct = `${percent()} %`;
    const colour = cup.spills === 0 ? '#5fe08a' : percent() >= 90 ? '#ffb000' : '#ff4a3d';
    big(cup.state === 'over' || (cup.state === 'done' && OC.settings.cupBunta && cup.spills) ? 'BUNTA!' : pct, cup.spills && OC.settings.cupBunta ? '#ff4a3d' : colour);
    small(`${cup.spills ? `${cup.spills}× -${spilledMl().toFixed(1)} ml` : 'CLEAN'} · ${cup.state === 'running' ? (cup.source === 'race' ? cup.kind : OC.t('free roam')) : OC.t('finished')}`);
  };

  // Smooth animation while the water moves; the panel's 20 Hz refresh otherwise.
  function frame() {
    raf = 0;
    cup.render();
    if (cup.state === 'running') raf = requestAnimationFrame(frame);
  }
  cup.animate = () => { if (!raf && cup.state === 'running') raf = requestAnimationFrame(frame); };

  cup.create = (root) => {
    el = document.createElement('div');
    el.className = 'oc-cup';
    canvas = document.createElement('canvas');
    el.appendChild(canvas);
    root.appendChild(el);
    g = canvas.getContext('2d');
    cup.applyLayout();
    OC.makeDraggable(el, 'cupPos', () => OC.settings.dashLocked, null);
  };

  cup.applyLayout = () => {
    if (!el) return;
    const s = OC.clamp(OC.settings.cupScale ?? OC.settings.dashScale, 25, 400) / 100, dpr = window.devicePixelRatio || 1;
    canvas.style.width = `${W * s}px`;
    canvas.style.height = `${H * s}px`;
    canvas.width = Math.round(W * s * dpr);
    canvas.height = Math.round(H * s * dpr);
    g.setTransform(s * dpr, 0, 0, s * dpr, 0, 0);
    el.style.opacity = OC.clamp(OC.settings.dashOpacity, 20, 100) / 100;
    OC.placeAt(el, OC.settings.cupPos, [40, 260]);
    cup.render(true);
  };

  OC.onChange((changes) => {
    if (['dashScale', 'cupScale', 'dashOpacity', 'cupPos', 'cupVisible', 'dashVisible', 'panelOpen', 'cupFreeboard'].some((k) => k in changes)) cup.applyLayout();
  });

  return cup;
})();
