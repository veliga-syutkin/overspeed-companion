// The extras (the panel's Extras tab), each off until ticked:
//  - a drift gauge: the slip angle and a drift chain's score;
//  - speed traps: points the player puts on the road, each pass timed at
//    the closest point to it, with the best passes kept;
//  - a jingle on a new best lap (or a sprint's best time);
//  - a shift beep: at a rev the player picks, or the peak power from the
//    car's torque curve, or the red line.
// All of them read the car's movement from the feed only (speed, slip,
// position, revs), never the player's keys or pedals.
'use strict';

OC.extras = (() => {
  const x = {};
  const FONT = '"DejaVu Sans Mono", Consolas, monospace';
  let lastCar = null;

  // ---------------------------------------------------------------- sounds
  // Short tones made on the spot (Web Audio), at the chime's volume.
  function tones(notes, type = 'triangle', each = 0.09, level = 0.5) {
    const chime = OC.chime;
    chime.unlock();
    const ctx = chime.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    const v = OC.clamp(Number(OC.settings.volume) || 0, 0, 1) * level;
    let t = ctx.currentTime + 0.01;
    for (const f of notes) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(v, t + 0.008);
      g.gain.setValueAtTime(v, t + each * 0.7);
      g.gain.linearRampToValueAtTime(0, t + each);
      o.connect(g); g.connect(gain);
      o.start(t); o.stop(t + each + 0.02);
      t += each;
    }
  }
  x.jingle = () => tones([1047, 1319, 1568, 2093, 1568, 2093], 'triangle', 0.085);
  x.beep = () => tones([1760], 'square', 0.07, 0.35);

  // ---------------------------------------------------------------- banner
  let banner = null, bannerUntil = 0;
  function say(text) {
    if (!banner) return;
    banner.textContent = text;
    banner.style.display = 'block';
    bannerUntil = performance.now() + 3500;
  }

  // ------------------------------------------------------------ drift gauge
  // Sliding: 12 degrees or more off the car's nose, at 40 km/h or more,
  // wheels on the ground and going forwards. Each second of it scores the
  // angle (degrees) times the speed (km/h) over 50: 30 degrees at 100 km/h,
  // 60 points a second. The chain holds through 1.2 s of grip (a switch of
  // sides); a hit on a wall or a car loses it. Best chain kept per car.
  const DW = 200, DH = 74;
  const SLIDE_DEG = 12, SLIDE_KMH = 40, GAP_S = 1.2, MIN_CHAIN_S = 0.8;
  const drift = { el: null, canvas: null, g: null, angle: 0, chain: null, gap: 0, last: null, lastAt: 0, lost: 0, prevT: 0 };
  let driftBest = {};
  OC.api.storage.local.get('driftBest').then((r) => { driftBest = Object.assign(r.driftBest || {}, driftBest); }).catch(() => {});
  const carKey = (m) => (Number(m.carKey) ? `k${m.carKey}` : `m${m.carModel || '?'}`);
  x.driftBestOf = () => (lastCar ? driftBest[carKey(lastCar)] || null : null);

  function bank(m) {
    const c = drift.chain;
    drift.chain = null;
    drift.gap = 0;
    if (!c || c.t < MIN_CHAIN_S) return;
    const score = Math.round(c.score);
    drift.last = { score, peak: Math.round(c.peak), t: c.t };
    drift.lastAt = performance.now();
    const key = carKey(m);
    if (!driftBest[key] || score > driftBest[key].score) {
      drift.last.record = !!driftBest[key];
      driftBest[key] = { score, car: OC.carName(m.carModel), at: Date.now() };
      if (OC.alive()) OC.api.storage.local.set({ driftBest }).catch(() => {});
      if (OC.panel.showExtras) OC.panel.showExtras();
    }
    OC.logger.event(`DRIFT score=${score} peak=${Math.round(c.peak)}deg time=${c.t.toFixed(1)}s`, 3.6 * (m.speed || 0));
  }

  function updateDrift(m, now) {
    const dt = drift.prevT ? OC.clamp((now - drift.prevT) / 1000, 0, 0.1) : 0;
    drift.prevT = now;
    const s = m.state || {};
    const kmh = 3.6 * (Number(m.speed) || 0);
    const vl = m.velLocal || [0, 0, 0];
    const fwd = Number(vl[0]) || 0;
    const angle = kmh > 10 ? Math.abs(Math.atan2(Number(vl[1]) || 0, Math.abs(fwd))) * 180 / Math.PI : 0;
    drift.angle = angle;
    const driving = m.car && s.driving && !s.paused && !s.replay;
    if (!driving) { if (drift.chain) bank(m); return; }
    const sliding = angle >= SLIDE_DEG && kmh >= SLIDE_KMH && !m.airborne && fwd > 0;
    if (sliding) {
      if (!drift.chain) drift.chain = { score: 0, t: 0, peak: 0 };
      drift.chain.score += angle * kmh / 50 * dt;
      drift.chain.t += dt;
      drift.chain.peak = Math.max(drift.chain.peak, angle);
      drift.gap = 0;
    } else if (drift.chain) {
      drift.gap += dt;
      if (drift.gap > GAP_S) bank(m);
    }
  }

  // A hit (main.js, from the game's impacts): a wall or a car loses the chain.
  x.hit = (what) => {
    if (!OC.settings.driftGauge || !drift.chain || (what !== 'wall' && what !== 'car')) return;
    drift.chain = null;
    drift.gap = 0;
    drift.lost = performance.now();
  };

  function drawDrift() {
    const g = drift.g;
    if (!g) return;
    const s = OC.settings;
    const shown = s.driftGauge && s.dashVisible && OC.dashShown();
    drift.el.style.display = shown ? 'block' : 'none';
    if (!shown) return;
    const now = performance.now();
    g.clearRect(0, 0, DW, DH);
    const amber = '#ffb000', dim = '#3e3e4a', green = '#6dff8e', red = '#ff4040', purple = '#c27bff';
    // The angle, and its bar up to 60 degrees (lit from 12).
    const a = Math.round(drift.angle);
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#9a9aac'; g.font = `bold 10px ${FONT}`; g.textAlign = 'left';
    g.fillText('DRIFT', 8, 14);
    g.fillStyle = a >= SLIDE_DEG ? amber : dim; g.font = `bold 26px ${FONT}`;
    g.fillText(`${String(a).padStart(2, ' ')}°`, 6, 42);
    for (let k = 0; k < 12; k++) {
      const lit = drift.angle >= (k + 1) * 5;
      g.fillStyle = lit ? (k >= 9 ? red : k >= 2 ? amber : green) : '#1c1c24';
      g.fillRect(8 + k * 7.5, 50, 6, 8);
    }
    // The chain: live score, or the last one banked (green, purple when a
    // record), or LOST after a hit.
    g.textAlign = 'right';
    let big = '', colour = amber, small = '';
    if (drift.chain) { big = String(Math.round(drift.chain.score)); small = `${drift.chain.t.toFixed(1)} s`; }
    else if (now - drift.lost < 2000) { big = 'LOST'; colour = red; }
    else if (drift.last && now - drift.lastAt < 3000) {
      big = `+${drift.last.score}`; colour = drift.last.record ? purple : green;
      small = drift.last.record ? 'RECORD' : `${drift.last.peak}° max`;
    }
    g.fillStyle = big ? colour : dim; g.font = `bold 22px ${FONT}`;
    g.fillText(big || '0', DW - 8, 34);
    g.fillStyle = '#9a9aac'; g.font = `10px ${FONT}`;
    g.fillText(small, DW - 8, 48);
    const best = x.driftBestOf();
    g.fillText(`BEST ${best ? best.score : '—'}`, DW - 8, 66);
  }

  // ------------------------------------------------------------ speed traps
  // A trap: a point of a map (world x, y, z); a pass counts within 20 m of
  // it (and 8 m in height: not from a bridge over it), its speed taken at
  // the closest point. Kept: the 5 best passes, and how many there were.
  const TRAP_R = 20, TRAP_DZ = 8;
  let traps = [];
  const inside = {}, skip = {};
  OC.api.storage.local.get('traps').then((r) => { if (Array.isArray(r.traps)) traps = r.traps.concat(traps); }).catch(() => {});
  const saveTraps = () => { if (OC.alive()) OC.api.storage.local.set({ traps }).catch(() => {}); };
  x.traps = () => traps;
  x.reloadStores = async () => {
    const r = await OC.api.storage.local.get(['traps', 'driftBest']);
    traps = Array.isArray(r.traps) ? r.traps : [];
    driftBest = r.driftBest || {};
  };

  // Puts a trap where the car is. Returns its name, or null with no car.
  x.placeTrap = () => {
    const m = lastCar;
    if (!m || !m.car || !Array.isArray(m.pos)) return null;
    const id = traps.reduce((n, t) => Math.max(n, t.id), 0) + 1;
    const p = m.pos.map((v) => Math.round((Number(v) || 0) * 10) / 10);
    const trap = { id, name: `TRAP ${id}`, map: String(m.map || ''), x: p[0], y: p[1], z: p[2] || 0, n: 0, top: [] };
    traps.push(trap);
    skip[id] = true;                   // the car is on it: its first pass is the next one
    saveTraps();
    return trap.name;
  };
  x.forgetTrap = (id) => { traps = traps.filter((t) => t.id !== id); delete inside[id]; saveTraps(); };
  x.renameTrap = (id, name) => {
    const t = traps.find((k) => k.id === id);
    if (t) { t.name = String(name).replace(/[\t\n\r]/g, ' ').trim().slice(0, 30) || `TRAP ${id}`; saveTraps(); }
  };

  function updateTraps(m) {
    const s = m.state || {};
    if (!m.car || !Array.isArray(m.pos) || !s.driving || s.replay) return;
    const px = Number(m.pos[0]) || 0, py = Number(m.pos[1]) || 0, pz = Number(m.pos[2]) || 0;
    const kmh = 3.6 * (Number(m.speed) || 0);
    for (const t of traps) {
      if (t.map !== String(m.map || '')) continue;
      const d = Math.hypot(px - t.x, py - t.y);
      if (d < TRAP_R && Math.abs(pz - t.z) < TRAP_DZ) {
        if (skip[t.id]) continue;
        const k = inside[t.id] || (inside[t.id] = { d: Infinity, kmh: 0 });
        if (d < k.d) { k.d = d; k.kmh = kmh; }
      } else if (d > TRAP_R + 10) {
        delete skip[t.id];
        if (inside[t.id]) { pass(t, inside[t.id].kmh, m); delete inside[t.id]; }
      }
    }
  }

  function pass(t, kmh, m) {
    if (kmh < 5) return;
    const v = Math.round(kmh * 10) / 10;
    const before = t.top[0] ? t.top[0].kmh : null;
    t.n = (t.n || 0) + 1;
    t.top.push({ kmh: v, car: OC.carName(m.carModel), at: Date.now() });
    t.top.sort((a, b) => b.kmh - a.kmh);
    t.top = t.top.slice(0, 5);
    saveTraps();
    const shown = (k) => `${Math.round(OC.toUnit(k))} ${OC.unitLabel()}`;
    say(`${t.name}: ${shown(v)}` + (before === null ? '' : v > before ? '  ★ RECORD' : `  (${OC.t('record')} ${shown(before)})`));
    OC.logger.event(`TRAP ${t.id} kmh=${v.toFixed(1)}${before !== null && v > before ? ' record' : ''}`, kmh);
    if (OC.panel.showExtras) OC.panel.showExtras();
  }

  // ------------------------------------------------------------- shift beep
  // Once per gear, when the revs reach the shift point; again after they
  // fall 400 rpm under it (a lift) or in the next gear.
  let beepArmed = true, beepGear = null;
  x.shiftPoint = (m) => {
    const s = OC.settings;
    if (s.shiftMode === 'redline') return Number(m && m.rpmRedline) || 0;
    if (s.shiftMode === 'rpm') return OC.clamp(Number(s.shiftRpm) || 0, 1000, 20000);
    return OC.engine ? OC.engine.powerRpm : 0;
  };
  function updateBeep(m) {
    const s = m.state || {};
    if (!m.car || !s.driving || s.paused) return;
    const gear = Number(m.gear) || 0, rpm = Number(m.rpm) || 0, at = x.shiftPoint(m);
    if (gear !== beepGear) { beepGear = gear; beepArmed = true; }
    if (!at || gear < 1) return;
    if (beepArmed && rpm >= at) { x.beep(); beepArmed = false; }
    else if (rpm < at - 400) beepArmed = true;
  }

  // ------------------------------------------------------- the best lap
  // From main.js, when a lap (or a sprint) beats the best one kept.
  x.record = (time) => {
    if (!OC.settings.recordSound) return;
    x.jingle();
    say(`★ ${OC.t('best lap')} ${Math.floor(time / 60)}:${(time % 60).toFixed(3).padStart(6, '0')}`);
  };

  // ------------------------------------------------------------- each frame
  x.update = (m, now) => {
    lastCar = m;
    const s = OC.settings;
    if (s.driftGauge) updateDrift(m, now); else { drift.chain = null; drift.prevT = 0; }
    if (s.speedTraps) updateTraps(m);
    if (s.shiftBeep) updateBeep(m);
  };

  x.render = () => {
    drawDrift();
    if (banner && banner.style.display !== 'none' && performance.now() > bannerUntil) banner.style.display = 'none';
  };

  x.create = (root) => {
    banner = document.createElement('div');
    banner.className = 'oc-banner';
    banner.style.display = 'none';
    root.appendChild(banner);
    drift.el = document.createElement('div');
    drift.el.className = 'oc-drift';
    drift.canvas = document.createElement('canvas');
    drift.el.appendChild(drift.canvas);
    root.appendChild(drift.el);
    drift.g = drift.canvas.getContext('2d');
    x.applyLayout();
    OC.makeDraggable(drift.el, 'driftPos', () => OC.settings.dashLocked, null);
  };

  x.applyLayout = () => {
    if (!drift.el) return;
    const k = OC.clamp(OC.settings.dashScale, 25, 400) / 100, dpr = window.devicePixelRatio || 1;
    drift.canvas.style.width = `${DW * k}px`;
    drift.canvas.style.height = `${DH * k}px`;
    drift.canvas.width = Math.round(DW * k * dpr);
    drift.canvas.height = Math.round(DH * k * dpr);
    drift.g.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
    drift.el.style.opacity = OC.clamp(OC.settings.dashOpacity, 20, 100) / 100;
    OC.placeAt(drift.el, OC.settings.driftPos, [240, 270]);
  };

  OC.onChange((changes) => {
    if (['dashScale', 'dashOpacity', 'driftPos'].some((k) => k in changes)) x.applyLayout();
  });

  return x;
})();
