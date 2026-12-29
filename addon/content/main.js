// Ties everything together: the game's feeds, the chime, the dashboard's
// lamps, automatic logging, hotkeys, and the overlay over the page.
'use strict';

(() => {
  // ---------------------------------------------------------------- state
  const st = {
    car: null, carSeen: -1e9,          // last car message, performance.now() it arrived
    view: null, viewSeen: -1e9,        // time of day (view feed)
    lastImpacts: null, lastLandings: null, lastResets: null, lastNitrousStarts: null,
    nosPrev: null, nosGain: 0, nosGainAt: 0, nosOk: null, nosOff: null,
    nosSeen: false, nosCarKey: null, // any nitrous yet with this car / in this race
    airUntil: 0, heights: [],          // to recognise landings
    impactUntil: 0, spinUntil: 0,
    inRace: false, autoLogging: false, markUntil: 0,
    ready: false, dead: false, timer: 0,
    place: null, canyon: false, canyonRole: null,        // map and track, canyon mode on (logged when they change)
    odo: {}, odoKey: null, lastDist: null, odoSaved: 0,   // metres per car, see updateOdo
    trip: 0, tripTime: 0, tripMax: 0, tripSession: null,
    lap: null,                         // the lap being driven, for the live delta (see updateDelta)
  };
  const NOS_FULL = 2.0;                // nitrous gauge full scale, in bottles

  const feedOk = () => performance.now() - st.carSeen < 1000;

  // ------------------------------------------------------- the game's feeds
  // The page posts them with window.postMessage; only its own messages count.
  window.addEventListener('message', (e) => {
    if (st.dead) return;
    if (e.source !== window || !e.data || typeof e.data !== 'object') return;
    const m = e.data;
    if (m.nfsu2 === 'feed-ready') st.ready = true;
    else if (m.nfsu2 === 'car') onCar(m);
    else if (m.nfsu2 === 'car-info') {
      OC.rearShare = typeof m.rearShare === 'number' ? m.rearShare : 1;
      OC.nitrousMax = typeof m.nitrousMax === 'number' ? m.nitrousMax : null;
      // The car's sheet (mass, curves, ratios, dyno sliders, upgrades): kept
      // for the speed log, once per recording and again if it changes.
      const { nfsu2, ...info } = m;
      OC.carInfo = info;
      OC.engine = OC.engineOf(info);
      if (OC.panel.showEngine) OC.panel.showEngine();
    }
    else if (m.nfsu2 === 'view') { st.view = m; st.viewSeen = performance.now(); }
  });

  const ORIGIN = location.origin === 'null' ? '*' : location.origin;
  (function turnOn() {                 // safe to repeat until the page answers
    if (st.ready) return;
    window.postMessage({ nfsu2: 'car-on' }, ORIGIN);
    window.postMessage({ nfsu2: 'view-on' }, ORIGIN);
    setTimeout(turnOn, 2000);
  })();

  // Seen 2026-12-14 (COROLLA): while the nitrous burns, the feed's `nitrous`
  // sometimes reads about 752 bottles too many (753.204 for 1.017), then
  // falls back when the burn stops. The excess holds still through a burn, so
  // it is taken from the first wrong reading against the last right one.
  function fixNitrous(m) {
    const v = Number(m.nitrous);
    if (!Number.isFinite(v)) return;
    if (v <= NOS_FULL + 0.01) { st.nosOk = v; st.nosOff = null; return; }
    if (st.nosOff === null) st.nosOff = st.nosOk === null ? v - NOS_FULL : v - st.nosOk;
    m.nitrous = OC.clamp(v - st.nosOff, 0, NOS_FULL);
  }

  function onCar(m) {
    const now = performance.now();
    fixNitrous(m);
    // No nitrous gauge for a car without nitrous, or in a race that gives
    // none (the stock stays at 0 from the start): see dashData's nosNone.
    if (m.carKey !== st.nosCarKey) { st.nosCarKey = m.carKey; st.nosSeen = false; }
    if (Number(m.nitrous) > 0) st.nosSeen = true;
    st.car = m;
    st.carSeen = now;
    OC.logger.sample(m, Date.now());
    const kmh = 3.6 * (m.speed || 0);
    updateImpacts(m, now);
    updatePlace(m);
    updateOdo(m, now);
    updateDelta(m);
    updateProfile(m);
    OC.extras.update(m, now);
    OC.launch.update(m);
    OC.cup.update(m, now);
    if (m.car && OC.spinning(OC.wheelSlip(m, OC.rearShare).spin, m.speed)) st.spinUntil = now + 250;
    autoLog(m);
    OC.cup.animate();
    // Only while the player drives: no chime in menus, pause, replays...
    const driving = m.car && (m.state || {}).driving;
    OC.chime.update(driving ? kmh : 0);
  }

  OC.chime.onEvent = (event) => {
    OC.logger.event(event, st.car ? 3.6 * (st.car.speed || 0) : null);
  };

  // ------------------------------------------------------------ IMPACT lamp
  // A contact counts unless it is the ground: a landing (in the air less than
  // 0.5 s ago, or coming down faster than 4 m/s) or a bump (a push 30 degrees
  // or more off the horizontal, car axes x forward, y left, z up).
  function notAHit(dir, landed, now) {
    if (landed || now < st.airUntil) return 'landing';
    const h = st.heights;
    if (h.length >= 2) {
      const [t0, z0] = h[0], [t1, z1] = h[h.length - 1];
      if (t1 - t0 > 100 && (z1 - z0) / ((t1 - t0) / 1000) < -4) return 'landing';
    }
    if (Array.isArray(dir) && Math.abs(Number(dir[2]) || 0) >= 0.5) return 'bump';
    return null;
  }

  // ------------------------------------------------------- ODO and TRIP
  // ODO: the metres each car has driven, kept in the extension's storage
  // ('odo'): the player's own cars by their number (carKey), the others (a
  // Quick Race's stock car) by their model. Taken from the feed's `distance`,
  // a counter that only goes up while a game runs (a reset to the road adds
  // nothing). TRIP: since this drive began: a new world, free roam after a
  // race, or a race's start (or a click on it).
  OC.api.storage.local.get('odo').then((r) => { st.odo = Object.assign(r.odo || {}, st.odo); }).catch(() => {});
  // A speed trap where the car is (Extras tab, trap hotkey).
  OC.placeTrap = () => {
    const note = (text) => { if (OC.panel.f.trapNote) OC.panel.f.trapNote.textContent = text; };
    if (!OC.settings.speedTraps) { note(OC.t('Tick Speed traps first.')); return; }
    const name = OC.extras.placeTrap();
    note(name ? OC.t('{name} placed here.', { name }) : OC.t('No car on the road: drive to the place first.'));
    if (OC.panel.showExtras) OC.panel.showExtras();
  };

  // A backup put back (panel): the stores kept in memory read again.
  OC.reloadStores = async () => {
    const r = await OC.api.storage.local.get(['odo', 'laps', 'miniSectors']);
    st.odo = r.odo || {};
    bestLaps = r.laps || {};
    miniBest = r.miniSectors || {};
    await OC.extras.reloadStores();
    if (OC.panel.showGhosts) OC.panel.showGhosts();
    if (OC.panel.showExtras) OC.panel.showExtras();
  };

  // Settings per car (perCar): the chime's speeds, the layout and the car's
  // name. Another car: the last one's are kept, this one's put back (if it
  // has some; else the settings stay as they are, and become its own).
  let profileKey = null;
  function updateProfile(m) {
    if (!OC.settings.perCar || !m.car) return;
    const key = Number(m.carKey) ? `k${m.carKey}` : `m${m.carModel || '?'}`;
    if (key === profileKey) return;
    const profiles = Object.assign({}, OC.settings.carProfiles);
    const pick = () => Object.fromEntries(OC.PER_CAR.map((k) => [k, OC.settings[k]]));
    if (profileKey) profiles[profileKey] = pick();
    profileKey = key;
    const own = profiles[key];
    if (!own) profiles[key] = pick();
    OC.set(Object.assign({ carProfiles: profiles }, own || {}));
  }
  OC.onChange((changes) => {
    if (!OC.settings.perCar || !profileKey || 'carProfiles' in changes) return;
    if (!OC.PER_CAR.some((k) => k in changes)) return;
    const profiles = Object.assign({}, OC.settings.carProfiles);
    profiles[profileKey] = Object.fromEntries(OC.PER_CAR.map((k) => [k, OC.settings[k]]));
    OC.set({ carProfiles: profiles });
  });
  OC.onChange((changes) => { if ('perCar' in changes) profileKey = null; });

  OC.resetTrip = () => { st.trip = 0; st.tripTime = 0; st.tripMax = 0; OC.refresh(); };
  function updateOdo(m, now) {
    const s = m.state || {};
    const canyon = !!(m.mode && m.mode.canyon && m.mode.canyon.on);
    const kind = String((m.race || {}).kind || 'none');
    const session = !s.world || !m.car ? null : canyon ? 'canyon' : s.race && kind !== 'none' ? kind : 'roam';
    if (session && session !== st.tripSession) { st.trip = 0; st.tripTime = 0; st.tripMax = 0; }
    if (session || !s.world) st.tripSession = session;
    const dist = Number(m.distance);
    if (!m.car || !Number.isFinite(dist)) { st.lastDist = null; return; }
    const key = Number(m.carKey) ? `k${m.carKey}` : `m${m.carModel || '?'}`;
    if (key !== st.odoKey) { st.odoKey = key; st.lastDist = null; }
    const step = st.lastDist === null ? 0 : dist - st.lastDist;
    st.lastDist = dist;
    if (step > 0 && step < 200) {      // anything else: a new game, a jump
      st.odo[key] = (st.odo[key] || 0) + step;
      st.trip += step;
    }
    if (s.driving && Number(m.dt) > 0 && Number(m.dt) < 1) {
      st.tripTime += Number(m.dt);
      st.tripMax = Math.max(st.tripMax, 3.6 * (Number(m.speed) || 0));
    }
    if (now - st.odoSaved > 5000 && OC.alive()) {
      st.odoSaved = now;
      OC.api.storage.local.set({ odo: st.odo }).catch(() => {});
    }
  }

  // ------------------------------------------------------- live delta
  // The Track layout's delta: the current lap against the best one on this
  // route with this car, at the same point of the lap. A lap is kept as the
  // lap time at each 0.5 % of it (race.progress), and the best clean lap (no
  // reset, no autopilot: race.lapValid) is kept in the extension's storage
  // ('laps', by route and car), so that it holds from one race to the next.
  const BINS = 200;
  let bestLaps = {};
  OC.api.storage.local.get('laps').then((r) => { bestLaps = Object.assign(r.laps || {}, bestLaps); }).catch(() => {});
  // Mini-sectors: the lap cut in MINI equal parts; the best time ever of
  // each (valid laps only), per track and car like the best laps.
  const MINI = 20, PER = BINS / MINI;
  let miniBest = {};
  OC.api.storage.local.get('miniSectors').then((r) => { miniBest = Object.assign(r.miniSectors || {}, miniBest); }).catch(() => {});
  function lapRef(m) {
    const race = m.race || {};
    const car = Number(m.carKey) ? `k${m.carKey}` : `m${m.carModel || '?'}`;
    return race.routeKey ? `${race.routeKey}|${car}` : null;
  }
  function closeLap(cur, time) {
    if (!cur.key || !cur.valid || !(time > 0)) return;
    // The last mini-sector ends on the line; then the records of this lap.
    const lastStart = cur.bins[BINS - PER];
    if (lastStart != null && cur.miniT[MINI - 1] == null) cur.miniT[MINI - 1] = time - lastStart;
    const rec = miniBest[cur.key] || new Array(MINI).fill(null);
    let better = false;
    cur.miniT.forEach((v, k) => { if (v > 0 && (rec[k] == null || v < rec[k])) { rec[k] = Math.round(v * 1000) / 1000; better = true; } });
    if (better) {
      miniBest[cur.key] = rec;
      if (OC.alive()) OC.api.storage.local.set({ miniSectors: miniBest }).catch(() => {});
    }
    const filled = cur.bins.filter((t) => t != null).length;
    const best = bestLaps[cur.key];
    if (filled < BINS * 0.9) return;
    // The track's shape for the minimap (where the car is at each mark): a
    // best lap kept before 3.3.1 takes it from this lap, slower or not.
    const p = cur.pos.filter(Boolean).length >= BINS * 0.9 ? cur.pos : null;
    if (best && best.t <= time) {
      if ((!best.p && p) || (!best.car && cur.car)) {
        if (p && !best.p) best.p = p;
        best.car = best.car || cur.car;
        if (OC.alive()) OC.api.storage.local.set({ laps: bestLaps }).catch(() => {});
      }
      return;
    }
    if (best) OC.extras.record(time);   // a new best lap (not the first one kept)
    bestLaps[cur.key] = { t: Math.round(time * 1000) / 1000, car: cur.car, at: Date.now(),
      bins: cur.bins.map((t) => (t == null ? null : Math.round(t * 1000) / 1000)) };
    if (p || (best && best.p)) bestLaps[cur.key].p = p || best.p;
    if (OC.alive()) OC.api.storage.local.set({ laps: bestLaps }).catch(() => {});
    if (OC.panel.el && OC.settings.panelOpen) OC.panel.showGhosts();
  }
  // The saved ghosts (best laps), for the panel's list: one forgotten takes
  // its mini-sector records with it.
  OC.ghosts = {
    list: () => Object.entries(bestLaps).map(([key, b]) => ({ key, route: key.split('|')[0],
      car: b.car || key.split('|')[1] || '?', t: b.t, path: !!b.p })),
    forget(key) {
      delete bestLaps[key];
      delete miniBest[key];
      if (OC.alive()) OC.api.storage.local.set({ laps: bestLaps, miniSectors: miniBest }).catch(() => {});
    },
  }
  function updateDelta(m) {
    const race = m.race || {}, s = m.state || {};
    const key = s.race && m.car ? lapRef(m) : null;
    const lap = Number(race.lap) || 0, progress = Number(race.progress);
    const cur = st.lap;
    if (!key || !lap || !Number.isFinite(progress) || progress < 0) {
      if (cur && cur.key && !key) st.lap = null;
      return;
    }
    const finishes = Number((m.events || {}).raceFinishes) || 0;
    if (!cur || cur.key !== key || lap !== cur.lap || finishes !== cur.finishes) {
      // The lap just driven ends: one lap more, or the finish line (a sprint).
      if (cur && cur.key === key) {
        if (finishes !== cur.finishes) closeLap(cur, race.laps > 1 ? Number(race.lastLap) : Number((m.events || {}).finishTime) || Number(race.lastLap));
        else if (lap === cur.lap + 1) closeLap(cur, Number(race.lastLap));
      }
      st.lap = { key, lap, finishes, valid: !s.finished, bins: new Array(BINS).fill(null), pos: new Array(BINS).fill(null), delta: null,
        miniT: new Array(MINI).fill(null), mini: new Array(MINI).fill(null), car: OC.settings.carName || String(m.carModel || '') };
    }
    const l = st.lap;
    const t = Number(race.lapTime) || 0;
    // Only once the clock runs: the intro before the start is autopilot too.
    if (t > 0 && (race.lapValid === false || (s.autopilot && race.kind !== 'drag'))) l.valid = false;
    const frac = race.laps > 1 ? progress - Math.floor(progress) : Math.min(progress, 0.9999);
    // Each 0.5 % mark keeps the time the car crossed it, interpolated between
    // two samples of the feed (not the first sample past it).
    const x = frac * BINS;
    const pos = Array.isArray(m.pos) && m.pos.length >= 2 ? [Number(m.pos[0]) || 0, Number(m.pos[1]) || 0] : null;
    const dm = (v) => Math.round(v * 10) / 10;
    if (t > 0) {
      if (l.px != null && x > l.px && x - l.px < 20) {
        for (let b = Math.ceil(l.px); b <= x && b < BINS; b++) {
          const k = (b - l.px) / (x - l.px);
          if (l.bins[b] == null) l.bins[b] = l.pt + (t - l.pt) * k;
          if (l.pos[b] == null && pos && l.pp) l.pos[b] = [dm(l.pp[0] + (pos[0] - l.pp[0]) * k), dm(l.pp[1] + (pos[1] - l.pp[1]) * k)];
        }
      } else {
        if (l.bins[Math.floor(x)] == null) l.bins[Math.floor(x)] = t;
        if (l.pos[Math.floor(x)] == null && pos) l.pos[Math.floor(x)] = [dm(pos[0]), dm(pos[1])];
      }
      l.px = x; l.pt = t; l.pp = pos;
    }
    const best = bestLaps[key];
    // Mini-sectors done: purple for a record, green when faster than the
    // best lap there, amber when slower.
    for (let k = 0; k < MINI - 1 && (k + 1) * PER <= x; k++) {
      if (l.mini[k] !== null) continue;
      const a = k === 0 ? 0 : l.bins[k * PER], b = l.bins[(k + 1) * PER];
      if (a == null || b == null) { l.mini[k] = 'none'; continue; }
      const v = b - a, rec = (miniBest[key] || [])[k];
      const ra = best && (k === 0 ? 0 : best.bins[k * PER]), rb = best && best.bins[(k + 1) * PER];
      const ref = ra != null && rb != null ? rb - ra : null;
      l.miniT[k] = v;
      l.mini[k] = rec == null || v < rec ? 'record' : ref != null && v < ref ? 'better' : 'slower';
    }
    // The best lap's time at this very point, between its two marks; then
    // smoothed over about half a second, so the hundredths stay readable.
    const b0 = Math.floor(x), r0 = best && best.bins[b0], r1 = best && best.bins[b0 + 1];
    const ref = r0 == null ? null : r1 == null ? r0 : r0 + (r1 - r0) * (x - b0);
    const raw = ref != null && t > 0 ? t - ref : null;
    const now = performance.now();
    if (raw == null) l.delta = null;
    else if (l.delta == null || !(l.dt > 0)) l.delta = raw;
    else l.delta += (raw - l.delta) * Math.min(1, (now - l.dt) / 500);
    l.dt = now;
    l.best = best ? best.t : null;
  }

  // The minimap (content/minimap.js): the track (the best lap's path, else
  // this lap's so far), the car, and the best lap's ghost where it was at
  // this lap time; the gap to it in metres along the track (+ ghost ahead).
  OC.ghostData = () => {
    const l = st.lap, m = st.car;
    if (!l || !feedOk() || !m || !Array.isArray(m.pos)) return null;
    const best = bestLaps[l.key];
    const path = best && best.p ? best.p : l.pos;
    const car = [Number(m.pos[0]) || 0, Number(m.pos[1]) || 0, Number(m.yaw) || 0];
    const out = { path, car, ghost: null, gapM: null, gapS: l.delta, lap: !!(best && best.p) };
    const t = l.pt;
    if (!best || !best.p || !(t > 0) || l.px == null) return out;
    // The ghost: the mark the best lap crossed at this time, between two.
    let g = BINS;
    if (t < best.t) {
      for (let b = 0; b < BINS; b++) {
        const tb = b === 0 ? 0 : best.bins[b];
        const tn = b + 1 < BINS ? best.bins[b + 1] : best.t;
        if (tb == null || tn == null || t >= tn) continue;
        g = b + (tn > tb ? (t - tb) / (tn - tb) : 0);
        break;
      }
    }
    const at = (f) => {
      const i = Math.floor(f), j = i + 1, k = f - i;
      const a = path[i], b = path[j] || a;
      return a ? [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k] : null;
    };
    out.ghost = at(Math.min(g, BINS - 0.001));
    if (!best.len) {
      let len = 0;
      for (let b = 1; b < BINS; b++) if (path[b] && path[b - 1]) len += Math.hypot(path[b][0] - path[b - 1][0], path[b][1] - path[b - 1][1]);
      Object.defineProperty(best, 'len', { value: len, enumerable: false, configurable: true });
    }
    out.gapM = Math.round((g - l.px) / BINS * best.len);
    return out;
  };

  // Where the car is (map, track) and the canyon mode, in the log when they
  // change: to learn what the feed says around a canyon run.
  function updatePlace(m) {
    if (!m.car) return;
    const place = `map=${m.map || '-'} track=${Number(m.track) || 0}`;
    if (place !== st.place) {
      if (st.place !== null) OC.logger.event(`PLACE ${place}${m.area ? ` area=${String(m.area).replace(/\s+/g, '_')}` : ''}`, 3.6 * (m.speed || 0));
      st.place = place;
    }
    const c = (m.mode && m.mode.canyon) || {};
    if (!!c.on !== st.canyon) {
      st.canyon = !!c.on;
      OC.logger.event(c.on ? `CANYON ON name=${String(c.name || '-').replace(/\s+/g, '_')} role=${c.role || '-'}`
        : `CANYON OFF progress=${(Number(c.progress) || 0).toFixed(2)}`, 3.6 * (m.speed || 0));
      st.canyonRole = c.on ? c.role || null : null;
    } else if (c.on && (c.role || null) !== st.canyonRole) {
      // A duel's two runs swap the lead and the chase.
      st.canyonRole = c.role || null;
      OC.logger.event(`CANYON ROLE ${c.role || '-'} score=${Number(c.score) || 0} gap=${(Number(c.gapM) || 0).toFixed(0)}m`, 3.6 * (m.speed || 0));
    }
  }

  function updateImpacts(m, now) {
    if (m.airborne) st.airUntil = now + 500;
    if (Array.isArray(m.pos)) {
      st.heights.push([now, Number(m.pos[2]) || 0]);
      while (st.heights.length && now - st.heights[0][0] > 400) st.heights.shift();
    }
    const ev = m.events || {};
    if (typeof ev.impacts === 'number') {
      if (st.lastImpacts !== null && ev.impacts > st.lastImpacts) {
        const dv = Number(ev.impactDv) || 0;
        const landed = st.lastLandings !== null && (ev.landings || 0) > st.lastLandings;
        // What was hit, by the game (feed of 16 Dec 2026 on): a wall or a car is a
        // real hit, even coming off a crest; 'other' is a post or the ground.
        const what = typeof ev.impactWith === 'string' && ev.impactWith !== 'none' ? ev.impactWith : '';
        const reason = what === 'wall' || what === 'car' ? null : notAHit(ev.impactDir, landed, now);
        const dir = Array.isArray(ev.impactDir) ? ev.impactDir.slice(0, 3).map((v) => Number(v).toFixed(2)).join(',') : '?';
        OC.logger.event(`IMPACT dv=${dv.toFixed(1)} dir=${dir}${what ? ` with=${what}` : ''}${reason ? ` (${reason})` : ''}`,
          3.6 * (m.speed || 0));
        const s = OC.settings;
        const ignored = reason && s.ignoreBumps;
        const lamp = s.impactLamp || 'game';
        // 'game' on a feed older than impactWith (16 Dec 2026): our own guess.
        const lit = lamp === 'off' ? false
          : lamp === 'any' ? true
          : lamp === 'game' && typeof ev.impactWith === 'string' ? what === 'wall' || what === 'car'
          : !ignored && dv >= s.impactThreshold;
        if (lit) st.impactUntil = now + 1500;
        if (reason !== 'bump') OC.cup.hit(dv, ev.impactDir, reason === 'landing', what);
        OC.extras.hit(what);
      }
      st.lastImpacts = ev.impacts;
    }
    if (typeof ev.landings === 'number') {
      if (st.lastLandings !== null && ev.landings > st.lastLandings) {
        OC.logger.event(`LANDING air=${(Number(ev.landingAir) || 0).toFixed(2)} down=${(Number(ev.landingSpeed) || 0).toFixed(1)}`,
          3.6 * (m.speed || 0));
        OC.cup.land(Number(ev.landingSpeed) || 0);
      }
      st.lastLandings = ev.landings;
    }
    // Resets to the road (key or game) and nitrous shots, for the analysis.
    const left = Number(m.nitrous) || 0;
    const nos = `nitrous=${left.toFixed(3)} x${left > 1.7 ? '1.7' : left > 1.4 ? '1.4' : '1.0'}`;
    let reset = false;
    if (typeof ev.resets === 'number') {
      reset = st.lastResets !== null && ev.resets > st.lastResets;
      if (reset) OC.logger.event(`RESET ${nos}`, 3.6 * (m.speed || 0));
      st.lastResets = ev.resets;
    }
    // Nitrous earned: the game pays it in points, one award at a time (+234
    // for a drift, +500 for a run of near misses...). Each award is logged on
    // its own once the stock has stood still for 0.25 s (in case the game
    // fills it over a few frames). 1 bottle = 1500 points. A reset's refill
    // is the RESET line's, not counted here.
    if (!m.car) st.nosPrev = null;
    else {
      const up = st.nosPrev === null ? 0 : left - st.nosPrev;
      if (up > 0.0005 && !m.nitrousOn && !reset) { st.nosGain += up; st.nosGainAt = now; }
      if (st.nosGain > 0 && now - st.nosGainAt > 250) {
        OC.logger.event(`NITROUS GAIN +${st.nosGain.toFixed(3)} (${Math.round(st.nosGain * 1500)} pts) ${nos}`, 3.6 * (m.speed || 0));
        st.nosGain = 0;
      }
      st.nosPrev = left;
    }
    if (typeof ev.nitrousStarts === 'number') {
      if (st.lastNitrousStarts !== null && ev.nitrousStarts > st.lastNitrousStarts) OC.logger.event(`NITROUS ${nos}`, 3.6 * (m.speed || 0));
      st.lastNitrousStarts = ev.nitrousStarts;
    }
  }

  // ------------------------------------------------------- automatic logging
  // Each race from its start to its finish, unless logging was already on.
  // The Dyno Shop's run counts as an event, but the car does not move.
  function autoLog(m) {
    const state = m.state || {};
    // The canyon race runs in free roam (race.kind stays 'none'): the game's
    // canyon mode tells it, from the grid to the finish.
    const canyon = !!(m.mode && m.mode.canyon && m.mode.canyon.on);
    const kind = canyon ? 'canyon' : String((m.race || {}).kind || 'none');
    const inRace = canyon || (!!state.race && kind !== 'none' && kind !== 'dyno' && !state.finished);
    if (inRace && !st.inRace) st.nosSeen = Number(m.nitrous) > 0;
    // The water cup: filled at the start of the races ticked in the panel,
    // kept until that race's end however long it lasts.
    // Its start goes in the race's log: filled once that log is open.
    const fill = inRace && !st.inRace && (OC.settings.cupRaces || {})[kind]
      ? () => { OC.cup.stop(st.car); OC.cup.start('race', kind, st.car); } : null;
    if (!inRace && st.inRace && OC.cup.source === 'race') OC.cup.stop(m);
    if (inRace && !st.inRace && !OC.logger.active && OC.settings.autoLog) {
      OC.logger.start(kind).then(() => { st.autoLogging = OC.logger.active; if (fill) fill(); });
    } else if (fill) fill();
    if (!inRace && st.inRace && st.autoLogging) {
      st.autoLogging = false;
      OC.logger.stop();
    }
    st.inRace = inRace;
  }

  // The cup hotkey (and the panel's button): a cup at any time, stopped by
  // the same key. A race's cup is kept until its finish.
  OC.toggleCup = () => {
    const note = (text) => { if (OC.panel.f.cupNote) OC.panel.f.cupNote.textContent = text; };
    if (OC.cup.active() && OC.cup.source === 'race') { note(OC.t("The race's cup is kept until its finish.")); return; }
    if (OC.cup.active()) OC.cup.stop(st.car);
    else OC.cup.start('free', '', st.car);
    note('');
  };

  OC.toggleLogging = () => {
    st.autoLogging = false;
    return OC.logger.active ? OC.logger.stop() : OC.logger.start(null);
  };

  // -------------------------------------------------------------- dashboard
  // Shown or not: the player's choice (dashVisible), then, with dashAuto,
  // only while driving (the countdown too, like the game's own speedometer)
  // in a mode ticked in the panel. Always shown while the panel is open, to
  // place it. It goes 0.3 s after driving stops, so that it does not flicker
  // between two screens.
  let hideFrom = 0;
  function modeOf(m) {
    if (m.mode && m.mode.canyon && m.mode.canyon.on) return 'canyon';
    const kind = String((m.race || {}).kind || 'none');
    return (m.state || {}).race && kind !== 'none' ? kind : 'roam';
  }
  function driveView(m) {
    if (!m || !m.car) return false;
    const s = m.state || {};
    // The game steers in a drag race and the feed says autopilot (not
    // driving) all along: the player still drives it, up to the finish.
    const drag = String((m.race || {}).kind) === 'drag' && !!s.race && !s.finished;
    if (!(s.driving || s.countdown || (drag && s.autopilot))) return false;
    if (s.paused || s.photo || s.drone || s.replay || s.cutscene || s.skate) return false;
    if (s.autopilot && !drag) return false;
    // In place of the game's own speedometer: only while the player hides it.
    if (OC.settings.dashGauges === 'replace' && m.hud && m.hud.gaugesHidden === false) return false;
    const modes = OC.settings.dashModes || {};
    return modes[modeOf(m)] !== false;
  }
  OC.dashShown = () => {
    const s = OC.settings;
    if (!s.dashVisible) return false;
    if (!s.dashAuto || s.panelOpen) return true;
    const now = performance.now();
    if (feedOk() && driveView(st.car)) { hideFrom = 0; return true; }
    if (!hideFrom) hideFrom = now + 300;
    return now < hideFrom;
  };

  // Night: the lit segments dim like a real dashboard with the headlights on.
  function brightness() {
    const dim = OC.clamp(OC.settings.nightDim, 0, 80) / 100;
    const v = st.view;
    if (!dim || !v || performance.now() - st.viewSeen > 5000) return 1;
    const night = !v.daytime ? 1 : OC.clamp((0.05 - (Number(v.sunElev) || 0)) / 0.1, 0, 1);
    return Math.round((1 - dim * night) * 100) / 100;
  }

  OC.dashData = function () {
    const m = feedOk() ? st.car : null;
    const feed = !!(m && m.car);
    const n = (v) => Number(v) || 0;
    const now = performance.now();
    const signals = (m && m.signals) || {};
    // In step with the car's own lamps (signals.lit); older games: our own blink.
    const blink = typeof signals.lit === 'boolean' ? signals.lit : Math.floor(now / 333) % 2 === 0;
    const race = (feed && m.race) || {};
    return {
      feed, message: !m ? 'NO GAME FEED' : (!feed ? 'NO CAR' : ''),
      speed: feed ? Math.round(OC.toUnit(3.6 * n(m.speed))) : 0, unit: OC.mph() ? 'MPH' : 'km/h',
      mark: now < st.markUntil,
      colors: OC.settings.colors,
      rpm: feed ? Math.round(n(m.rpm) / 10) * 10 : 0,
      rpmMax: feed ? n(m.rpmMax) : 0, redline: feed ? n(m.rpmRedline) : 0,
      gear: feed ? n(m.gear) : 0,
      // From the torque curve (revBands): under it the rev bars are rpmLow.
      torquePeak: feed && OC.settings.revBands && OC.engine ? OC.engine.peak : 0,
      throttle: feed ? Math.round(n(m.throttle) * 10) / 10 : 0,
      brake: feed ? Math.round(n(m.brake) * 10) / 10 : 0,
      clutch: feed ? Math.round(n(m.clutch) * 10) / 10 : 0,
      handbrake: feed && n(m.handbrake) > 0.5,
      nitrous: feed ? Math.round(n(m.nitrous) * 1000) / 1000 : 0, nosCap: NOS_FULL,
      nosDecimals: OC.clamp(Math.round(Number(OC.settings.nosDecimals) || 1), 1, 3),
      nosPoints: !!OC.settings.nosPoints,
      nosNone: feed && (OC.nitrousMax === 0 || !st.nosSeen),
      nitrousOn: feed && !!m.nitrousOn,
      impact: now < st.impactUntil, spin: now < st.spinUntil,
      ringing: OC.chime.ringing, armed: OC.settings.armed, rec: OC.logger.active,
      brightness: brightness(),
      signalLeft: !!(signals.left || signals.hazards) && blink,
      signalRight: !!(signals.right || signals.hazards) && blink,
      lights: feed ? n(m.lights) : 0,
      boost: feed && m.turbo && typeof m.boost === 'number' ? Math.round(m.boost * 100) / 100 : -1,
      mode: OC.settings.dashMode,
      flash: OC.settings.dashMode === 'track' && Math.floor(now / 90) % 2 === 0,     // the Track layout's shift lights at the limit
      // ODO and TRIP in km or miles, the trip's average speed and time.
      odo: OC.toUnit((st.odo[st.odoKey] || 0) / 1000), trip: Math.floor(OC.toUnit(st.trip / 1000) * 10) / 10,
      unitDist: OC.mph() ? 'mi' : 'km',
      avg: st.tripTime > 1 ? OC.toUnit(st.trip / st.tripTime * 3.6) : 0, tripTime: st.tripTime, tripMax: OC.toUnit(st.tripMax),
      // The game's clock (Daytime only) and the heading, degrees from north
      // (taken as the world's +y, east +x).
      hour: st.view && st.view.daytime && performance.now() - st.viewSeen < 5000 ? Number(st.view.hour) || 0 : null,
      heading: feed ? ((90 - (Number(m.yaw) || 0) * 180 / Math.PI) % 360 + 360) % 360 : 0,
      // The GPS route (free roam, with a waypoint set): degrees from the
      // nose to the route ~40 m ahead (+ right), and metres to the waypoint.
      gpsBearing: feed && m.gps && m.gps.on && typeof m.gps.bearing === 'number' ? Math.round(m.gps.bearing) : null,
      gpsDist: feed && m.gps && m.gps.on ? Math.round(n(m.gps.distance) / 10) * 10 : null,
      // Cruise control (free roam): its speed while it holds one.
      cruise: feed && m.cruise && m.cruise.on ? Math.round(OC.toUnit(3.6 * n(m.cruise.target))) : 0,
      // Track: the race, the lap times (s) and the live delta (s, + slower).
      race: feed && m.state && m.state.race && race.kind && race.kind !== 'none',
      lap: n(race.lap), laps: n(race.laps), position: n(race.position), racers: n(race.racers),
      lapTime: Math.floor(n(race.lapTime) * 10) / 10, lastLap: n(race.lastLap),
      bestLap: n(race.bestLap) || (st.lap && st.lap.best) || 0,
      delta: st.lap && st.lap.delta != null ? Math.round(st.lap.delta * 100) / 100 : null,
      // The lap time it is heading for (best lap + delta), and the mini-sectors.
      predicted: st.lap && st.lap.delta != null && st.lap.best > 0 ? Math.round((st.lap.best + st.lap.delta) * 100) / 100 : null,
      mini: st.lap ? st.lap.mini : null,
      miniAt: st.lap && st.lap.px != null ? Math.min(MINI - 1, Math.floor(st.lap.px / PER)) : -1,
      gapAhead: typeof race.gapAheadMs === 'number' ? Math.round(race.gapAheadMs / 100) / 10 : null,
      gapBehind: typeof race.gapBehindMs === 'number' ? Math.round(race.gapBehindMs / 100) / 10 : null,
      // The launch bug (content/launch.js): going on, or the time it won.
      launchOn: !!OC.launch.live, launchRatio: OC.launch.live ? Math.round(OC.launch.live.ratio * 100) / 100 : 0,
      launchGain: OC.launch.last ? Math.round(OC.launch.last.gain * 10) / 10 : null,
    };
  };

  function feedText() {
    if (!st.ready) return OC.t('Game feed: waiting for the game page');
    if (!feedOk()) return OC.t('Game feed: waiting for the game (press Play)');
    const m = st.car, state = m.state || {}, race = m.race || {};
    if (!m.car) return OC.t('Game feed: live, no car in the world');
    // The event's kind keeps the game's own name (circuit, sprint, drift…).
    let where = state.race && race.kind && race.kind !== 'none'
      ? race.kind + (race.laps ? ', ' + OC.t('lap {lap}/{laps}', { lap: race.lap, laps: race.laps }) : '')
      : (state.roam ? OC.t('free roam') : '—');
    const FLAGS = { paused: OC.t('paused'), replay: OC.t('replay'), photo: OC.t('photo'), cutscene: OC.t('cutscene'),
      countdown: OC.t('countdown'), autopilot: OC.t('autopilot'), finished: OC.t('finished') };
    const flag = Object.keys(FLAGS).find((k) => state[k]);
    if (flag) where += ` (${FLAGS[flag]})`;
    return OC.t('Game feed: live • {car} • {where}', { car: m.carModel || '?', where });
  }

  function speedText() {
    if (!feedOk() || !st.car.car) return OC.t('Speed: — {unit}', { unit: OC.unitLabel() });
    const m = st.car;
    const gear = { '-1': 'R', 0: 'N' }[m.gear] ?? m.gear;
    return OC.t('Speed: {speed} {unit}   gear {gear}, {rpm} rpm',
      { speed: Math.round(OC.toUnit(3.6 * (m.speed || 0))), unit: OC.unitLabel(), gear, rpm: Math.round(m.rpm || 0) });
  }

  // The add-on reloaded or updated: this old copy leaves the page to the new one.
  function shutdown() {
    st.dead = true;
    clearInterval(st.timer);
    OC.chime.update(0);
    if (host) host.remove();
  }

  OC.refresh = () => {
    if (st.dead) return;
    if (!OC.alive()) { shutdown(); return; }
    OC.dash.render(OC.dashData());
    if (!OC.cup.active()) OC.cup.render();
    OC.minimap.render(OC.ghostData());
    OC.extras.render();
    OC.panel.status(feedText(), speedText(), OC.logger.active);
    if (OC.panel.el && OC.settings.panelOpen) OC.panel.showCar(feedOk() && st.car && st.car.car ? st.car.carModel : null);
  };

  // ------------------------------------------------------------ marking
  // The mark hotkey: a MARK line in the log, shown as a flag in the analysis.
  function markMoment() {
    const panelNote = (text) => { if (OC.panel.f.logNote) OC.panel.f.logNote.textContent = text; };
    if (!OC.logger.active) { panelNote(OC.t('Nothing marked: no log is being recorded.')); return; }
    OC.logger.marks = (OC.logger.marks || 0) + 1;
    OC.logger.event(`MARK ${OC.logger.marks}`, st.car ? 3.6 * (st.car.speed || 0) : null);
    st.markUntil = performance.now() + 900;
    panelNote(OC.t('Moment marked ({n} in this log).', { n: OC.logger.marks }));
  }

  // --------------------------------------------------------------- hotkeys
  const VIEWS = [[true, false], [false, true], [true, true], [false, false]];  // [dashboard, panel]
  function nextView() {
    const now = [OC.settings.dashVisible, OC.settings.panelOpen];
    const i = VIEWS.findIndex((v) => v[0] === now[0] && v[1] === now[1]);
    const [dashVisible, panelOpen] = VIEWS[(i + 1) % VIEWS.length];
    OC.set({ dashVisible, panelOpen });
  }

  window.addEventListener('keydown', (e) => {
    if (st.dead) return;
    OC.chime.unlock();                                   // sound needs a key press or a click first
    if (e.repeat) return;
    if (OC.panel.el && OC.panel.takeKey(e)) { e.stopPropagation(); e.preventDefault(); return; }
    const target = e.composedPath()[0];
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    const keys = OC.settings.keys;
    if (e.code === keys.chime) OC.set({ armed: !OC.settings.armed });
    else if (e.code === keys.logging) OC.toggleLogging();
    else if (e.code === keys.test) OC.chime.test();
    else if (e.code === keys.view) nextView();
    else if (e.code === keys.mark) markMoment();
    else if (e.code === keys.cup) OC.toggleCup();
    else if (e.code === keys.trap) OC.placeTrap();
  }, true);
  window.addEventListener('pointerdown', () => OC.chime.unlock(), true);

  OC.api.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'toggle-panel') OC.set({ panelOpen: !OC.settings.panelOpen });
  });

  // ---------------------------------------------- overlay over the page
  let host = null;

  // Keep the overlay visible in full screen: the site puts #stage in full
  // screen, so the overlay moves inside it.
  function placeHost() {
    const full = document.fullscreenElement;
    const parent = full && !/^(CANVAS|VIDEO|IMG)$/.test(full.tagName) ? full : document.documentElement;
    if (host.parentNode !== parent) parent.appendChild(host);
  }

  OC.placeAt = (el, pos, fallback) => {
    let [x, y] = pos || fallback;
    x = OC.clamp(x, 0, Math.max(0, window.innerWidth - 60));
    y = OC.clamp(y, 0, Math.max(0, window.innerHeight - 30));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  };

  // Drag an element (by `handle`); the position is saved under `key`. A
  // click without moving calls onClick(x, y).
  OC.makeDraggable = (el, key, locked, onClick, handle = el) => {
    let start = null;
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || /^(INPUT|BUTTON|SELECT|TEXTAREA|LABEL)$/.test(e.target.tagName)) return;
      const r = el.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, moved: false };
      handle.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    handle.addEventListener('pointermove', (e) => {
      if (!start || locked()) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) start.moved = true;
      if (start.moved) {
        el.style.left = `${start.left + dx}px`;
        el.style.top = `${start.top + dy}px`;
      }
    });
    handle.addEventListener('pointerup', (e) => {
      if (!start) return;
      if (start.moved && !locked()) {
        const r = el.getBoundingClientRect();
        OC.set({ [key]: [Math.round(r.left), Math.round(r.top)] });
      } else if (!start.moved && onClick) {
        onClick(e.clientX, e.clientY);
      }
      start = null;
    });
  };

  const STYLE = `
    :host { all: initial; }
    .oc-cup, .oc-minimap, .oc-drift { position: fixed; z-index: 2147483647; pointer-events: auto; border: 3px solid #26262e; background: #07090b;
      cursor: move; line-height: 0; user-select: none; }
    .oc-dash, .oc-panel { position: fixed; z-index: 2147483647; pointer-events: auto; }
    .oc-dash { border: 3px solid #26262e; background: #07090b; cursor: move; line-height: 0; user-select: none; }
    .oc-panel { width: 440px; max-height: calc(100vh - 20px); overflow: auto; background: #17171d; color: #eeeef5;
      border: 1px solid #393946; border-radius: 6px; font: 13px/1.45 system-ui, sans-serif; box-shadow: 0 6px 24px #0008; }
    .oc-title { display: flex; align-items: baseline; gap: 8px; padding: 8px 10px; background: #22222b; cursor: move;
      user-select: none; border-radius: 6px 6px 0 0; }
    .oc-title b { font-size: 14px; letter-spacing: .04em; }
    .oc-title span { color: #aaaabd; flex: 1; }
    .oc-x { background: none; border: none; color: #aaaabd; font-size: 18px; cursor: pointer; }
    .oc-body { padding: 4px 12px 12px; }
    .oc-tabs { display: flex; flex-wrap: wrap; gap: 2px; margin: 8px 0 6px; border-bottom: 1px solid #393946; }
    .oc-tabs button { border: none; border-radius: 4px 4px 0 0; background: none; color: #aaaabd; padding: 4px 6px;
      font-size: 12px; text-transform: uppercase; letter-spacing: .03em; }
    .oc-tabs button:hover { background: #22222b; color: #eeeef5; }
    .oc-tabs button.oc-on { background: #2b2b36; color: #9b7bff; }
    h4 { margin: 10px 0 2px; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: #8a8aa0;
      cursor: pointer; user-select: none; }
    h4::before { content: '▾ '; }
    h4.oc-folded::before { content: '▸ '; }

    .oc-row { display: block; margin: 4px 0; }
    .oc-status { color: #aaaabd; }
    input[type=number] { width: 52px; }
    input[type=text] { width: 110px; }
    input[type=text].oc-wide { width: 190px; }
    input[type=number], input[type=text], select { background: #2b2b36; color: #eeeef5; border: 1px solid #393946;
      border-radius: 3px; padding: 1px 4px; font: inherit; }
    input[type=range] { width: 220px; vertical-align: middle; }
    button { background: #2b2b36; color: #eeeef5; border: 1px solid #393946; border-radius: 3px; padding: 2px 8px;
      font: inherit; cursor: pointer; }
    button:hover { background: #343444; }
    button:disabled { opacity: .5; cursor: default; }
    .oc-logs { max-height: 150px; overflow: auto; font: 12px/1.6 "DejaVu Sans Mono", Consolas, monospace; }
    .oc-log { display: flex; gap: 6px; align-items: center; white-space: pre; }
    .oc-log span { flex: 1; overflow: hidden; text-overflow: ellipsis; }
    .oc-log button { padding: 0 6px; font-size: 11px; }
    .oc-log input[type=checkbox] { margin: 0; }
    .oc-logbar { border-bottom: 1px solid #444; padding-bottom: 3px; margin-bottom: 3px; white-space: normal; }
    .oc-logbar span { opacity: .8; }
    .oc-note { color: #aaaabd; font-size: 12px; }
    .oc-launch { position: fixed; top: 12%; left: 50%; transform: translateX(-50%); padding: 6px 16px;
      background: rgba(20, 20, 32, .88); color: #ffb020; border: 1px solid #ffb020; border-radius: 6px;
      font: bold 18px/1.4 "DejaVu Sans", Arial, sans-serif; pointer-events: none; }
    .oc-keys button { min-width: 90px; }
    .oc-banner { position: fixed; top: 20%; left: 50%; transform: translateX(-50%); padding: 6px 16px;
      background: rgba(20, 20, 32, .88); color: #4ee8d8; border: 1px solid #4ee8d8; border-radius: 6px;
      font: bold 18px/1.4 "DejaVu Sans Mono", Consolas, monospace; pointer-events: none; white-space: pre; }
    .oc-news { border: 1px solid #9b7bff; border-radius: 4px; padding: 6px 8px; margin: 6px 0; background: #1f1b2e; }
    .oc-news ul { margin: 4px 0; padding-left: 18px; }
    .oc-news a { color: #9b7bff; }
    .oc-foot { border-top: 1px solid #393946; margin-top: 10px; padding-top: 6px; }
  `;

  async function init() {
    await OC.loadSettings();
    host = document.createElement('overspeed-companion');
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    root.appendChild(style);
    // Typing in the panel must not reach the game.
    for (const type of ['keydown', 'keyup', 'keypress']) {
      host.addEventListener(type, (e) => {
        const t = e.composedPath()[0];
        if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) e.stopPropagation();
      });
    }
    OC.dash.create(root);
    OC.cup.create(root);
    OC.minimap.create(root);
    OC.launch.create(root);
    OC.extras.create(root);
    OC.panel.create(root);
    placeHost();
    document.addEventListener('fullscreenchange', placeHost);
    window.addEventListener('resize', () => { OC.dash.applyLayout(); OC.cup.applyLayout(); OC.minimap.applyLayout(); OC.extras.applyLayout(); OC.panel.applyLayout(); });
    OC.onChange(() => { OC.panel.fill(); OC.refresh(); });
    st.timer = setInterval(OC.refresh, 50);
  }

  if (document.documentElement) init();
  else document.addEventListener('DOMContentLoaded', init);
})();
