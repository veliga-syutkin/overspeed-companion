// The compact dashboard: a 1980s Japanese digital (vacuum fluorescent)
// dashboard drawn over the game, to put over the car's own dashboard in the
// first-person view. Green segments (turquoise for the nitrous), the unlit
// ones faintly visible like on a real VFD.
'use strict';

OC.DASH = (() => {
  const W = 460, H = 184;    // the last 28 px: the odometer line
  const C = {
    bg: '#07090b', border: '#26262e',
    green: '#6dff8e', ghost: '#0b170e', label: '#3e6b49',
    nos: '#6ff5cf', nosGhost: '#0b1715',
    red: '#ff4a3d', redGhost: '#2a1414',
    amber: '#ffb000', amberGhost: '#1c1505', highBeam: '#3d7bff', purple: '#c27bff',
    lampArmed: ['#3d2c0c', '#8a6a1a'], lampOff: ['#15151a', '#34343e'],
  };
  const SEGMENTS = {
    0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc',
    7: 'abc', 8: 'abcdefg', 9: 'abcdfg', n: 'ceg', r: 'eg', '-': 'g', ' ': '',
  };
  const FONT = '"DejaVu Sans Mono", "Consolas", monospace';

  function segmentPolys(x, y, w, h, t) {
    const m = y + h / 2;
    const hz = (y0) => [x + t, y0, x + w - t, y0, x + w - t / 2, y0 + t / 2,
      x + w - t, y0 + t, x + t, y0 + t, x + t / 2, y0 + t / 2];
    const vt = (x0, y0, y1) => [x0 + t / 2, y0 + t / 2, x0 + t, y0 + t, x0 + t, y1 - t,
      x0 + t / 2, y1 - t / 2, x0, y1 - t, x0, y0 + t];
    return {
      a: hz(y), g: hz(m - t / 2), d: hz(y + h - t),
      f: vt(x, y, m), b: vt(x + w - t, y, m), e: vt(x, m, y + h), c: vt(x + w - t, m, y + h),
    };
  }

  // A lit colour, dimmed at night.
  function dim(colour, k) {
    if (k >= 0.999) return colour;
    const v = [1, 3, 5].map((i) => Math.round(parseInt(colour.slice(i, i + 2), 16) * k));
    return '#' + v.map((n) => n.toString(16).padStart(2, '0')).join('');
  }

  function poly(g, pts, fill) {
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  }

  function text(g, s, x, y, colour, size, align = 'center', bold = true) {
    g.fillStyle = colour;
    g.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillText(s, x, y);
  }

  function digit(g, ch, x, y, w, h, t, colour, ghost = C.ghost) {
    const lit = SEGMENTS[ch] || '';
    for (const [name, pts] of Object.entries(segmentPolys(x, y, w, h, t))) {
      poly(g, pts, lit.includes(name) ? colour : ghost);
    }
  }

  // The colours the player can pick for the speed, the overspeed and the gear:
  // [lit, unlit segment].
  const PALETTE = {
    red: [C.red, C.redGhost], amber: [C.amber, C.amberGhost],
    green: [C.green, C.ghost], turquoise: [C.nos, C.nosGhost], blue: [C.highBeam, '#0a1430'],
  };
  const pick = (name, fallback) => PALETTE[name] || PALETTE[fallback];

  function lamp(g, x, w, label, colour, armed) {
    let bg, fg;
    if (colour) [bg, fg] = [colour, '#000000'];
    else if (armed) [bg, fg] = typeof armed === 'string' ? [dim(armed, 0.24), dim(armed, 0.54)] : C.lampArmed;
    else [bg, fg] = C.lampOff;
    g.fillStyle = bg;
    g.fillRect(x, 134, w, 16);
    text(g, label, x + w / 2, 142.5, fg, 7);
  }

  // A warning lamp with a pictogram instead of a label: icon(g, cx, cy, fg).
  function iconLamp(g, x, w, icon, colour) {
    const [bg, fg] = colour ? [colour, '#000000'] : C.lampOff;
    g.fillStyle = bg;
    g.fillRect(x, 134, w, 16);
    icon(g, x + w / 2, 142, fg);
  }

  // The usual headlamp tell-tales: a lamp (flat side left, light coming out
  // of it) with its beams, slanted down for the dipped beam, straight for the
  // main beam.
  function headlamp(high) {
    return (g, cx, cy, fg) => {
      g.strokeStyle = fg;
      g.fillStyle = fg;
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(cx, cy - 5);
      g.bezierCurveTo(cx + 8, cy - 5, cx + 8, cy + 5, cx, cy + 5);
      g.closePath();
      g.fill();
      g.beginPath();
      for (let i = -1; i <= 1; i++) {
        const y = cy + i * 3.8;
        g.moveTo(cx - 2, y);
        g.lineTo(cx - 9, high ? y : y + 2.5);
      }
      g.stroke();
    };
  }

  // The parking brake tell-tale: a P in a circle, between two arcs.
  function parkingBrake(g, cx, cy, fg) {
    g.strokeStyle = fg;
    g.fillStyle = fg;
    g.lineWidth = 1.3;
    g.beginPath();
    g.arc(cx, cy, 5, 0, 2 * Math.PI);
    g.stroke();
    g.beginPath();
    g.arc(cx, cy, 8, Math.PI * 0.72, Math.PI * 1.28);
    g.stroke();
    g.beginPath();
    g.arc(cx, cy, 8, -Math.PI * 0.28, Math.PI * 0.28);
    g.stroke();
    g.font = `bold 7px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('P', cx, cy + 0.5);
  }

  // The traction control tell-tale: a car seen from behind over two skid
  // marks.
  function skidding(g, cx, cy, fg) {
    g.fillStyle = fg;
    g.strokeStyle = fg;
    g.lineWidth = 1.2;
    g.beginPath();                                  // roof and body
    g.moveTo(cx - 4, cy - 6); g.lineTo(cx + 4, cy - 6); g.lineTo(cx + 6, cy - 3);
    g.lineTo(cx + 7, cy - 3); g.lineTo(cx + 7, cy + 1); g.lineTo(cx - 7, cy + 1);
    g.lineTo(cx - 7, cy - 3); g.lineTo(cx - 6, cy - 3); g.closePath();
    g.fill();
    g.beginPath();                                  // skid marks
    for (const x of [cx - 4, cx + 4]) {
      g.moveTo(x, cy + 2.5);
      g.bezierCurveTo(x - 2.5, cy + 4, x + 2.5, cy + 5.5, x, cy + 7);
    }
    g.stroke();
  }

  // The launch bug tell-tale: a stopwatch running ahead, speed lines behind it.
  function fastClock(g, cx, cy, fg) {
    g.strokeStyle = fg;
    g.fillStyle = fg;
    g.lineWidth = 1.3;
    const x = cx + 3;
    g.beginPath(); g.arc(x, cy + 1, 5, 0, 2 * Math.PI); g.stroke();
    g.fillRect(x - 1.5, cy - 6.5, 3, 2);            // the crown
    g.beginPath();                                  // the hand, well ahead
    g.moveTo(x, cy + 1); g.lineTo(x + 3, cy - 1.5);
    for (const [y, w] of [[-2, 5], [1, 7], [4, 5]]) { g.moveTo(x - 7, cy + y); g.lineTo(x - 7 - w, cy + y); }
    g.stroke();
  }

  // d: see OC.dashData() in main.js
  // Luxe adds a column on the left for the compass.
  const LUXE_COL = 72;
  const width = (mode) => W + (mode === 'luxe' ? LUXE_COL : 0);

  // The compass, like the digital ones of the 1980s: a card that turns so
  // the heading is at the top, under a fixed mark, and the heading in
  // figures below it.
  function compass(g, d, L) {
    const cx = 37, cy = 84, r = 27;
    const lit = d.feed ? L(C.green) : C.ghost;
    text(g, 'COMPASS', cx, 14, C.label, 6);
    g.strokeStyle = C.ghost;
    g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy, r + 4, 0, 2 * Math.PI); g.stroke();
    const turn = -d.heading * Math.PI / 180;        // the card turns against the heading
    for (let i = 0; i < 16; i++) {
      const a = turn + i * Math.PI / 8 - Math.PI / 2;
      const long = i % 4 === 0, mid = i % 2 === 0;
      const r0 = long ? r - 7 : mid ? r - 5 : r - 3;
      g.strokeStyle = long ? lit : C.label;
      g.lineWidth = long ? 2 : 1;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      g.stroke();
    }
    ['N', 'E', 'S', 'W'].forEach((k, i) => {
      const a = turn + i * Math.PI / 2 - Math.PI / 2;
      text(g, k, cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14) + 0.5, k === 'N' ? (d.feed ? L(C.red) : C.redGhost) : lit, 8);
    });
    // The fixed mark: the car's nose.
    poly(g, [cx, cy - r - 2, cx - 4, cy - r - 9, cx + 4, cy - r - 9], d.feed ? L(C.amber) : C.amberGhost);
    // With a GPS waypoint: a needle to the route ahead (from the nose, at
    // the top), and the distance left under the compass instead of the
    // heading.
    if (d.feed && d.gpsBearing !== null) {
      const a = d.gpsBearing * Math.PI / 180 - Math.PI / 2;
      const ux = Math.cos(a), uy = Math.sin(a), tip = r - 9;
      g.strokeStyle = L(C.amber);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(cx - ux * 6, cy - uy * 6);
      g.lineTo(cx + ux * (tip - 5), cy + uy * (tip - 5));
      g.stroke();
      poly(g, [cx + ux * tip, cy + uy * tip,
        cx + ux * (tip - 7) - uy * 4, cy + uy * (tip - 7) + ux * 4,
        cx + ux * (tip - 7) + uy * 4, cy + uy * (tip - 7) - ux * 4], L(C.amber));
    }
    if (d.feed && d.gpsDist !== null) {
      const v = OC.toUnit(d.gpsDist / 1000);
      text(g, 'GPS', cx, 130, L(C.amber), 9);
      text(g, v < 10 ? `${v.toFixed(1)} ${d.unitDist}` : `${Math.round(v)} ${d.unitDist}`, cx, 145, L(C.amber), 9);
      return;
    }
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    text(g, d.feed ? dirs[Math.round(d.heading / 45) % 8] : '--', cx, 130, lit, 11);
    text(g, d.feed ? `${String(Math.round(d.heading) % 360).padStart(3, '0')}°` : '---°', cx, 145, lit, 9);
  }

  // The warning lamps, the odometer line and the panel button: the same in
  // every layout.
  function lampsAndOdo(g, d, L, colors) {
    const feed = d.feed;
    const overLit = pick(colors.overspeed, 'turquoise')[0];
    const tiers = [pick(colors.nos, 'turquoise'), pick(colors.nos14, 'amber'), pick(colors.nos17, 'red')];
    const nosLit = tiers[d.nitrous > 1.7 ? 2 : d.nitrous > 1.4 ? 1 : 0][0];
    // Warning lamps.
    lamp(g, 16, 92, 'OVERSPEED', d.ringing ? L(overLit) : null, d.armed && overLit);
    lamp(g, 114, 52, 'N₂O', feed && d.nitrousOn ? L(nosLit) : null);
    iconLamp(g, 172, 34, parkingBrake, feed && d.handbrake ? L(C.red) : null);
    lamp(g, 210, 62, 'IMPACT', feed && d.impact ? L(C.red) : null);
    // Wheelspin, like a traction control lamp (amber).
    iconLamp(g, 276, 32, skidding, feed && d.spin ? L(C.amber) : null);
    // The launch bug (online races): amber while the car runs ahead of its speed.
    iconLamp(g, 312, 32, fastClock, feed && d.launchOn ? L(C.amber) : null);
    // Headlights: dipped beam (green) and main beam (blue).
    iconLamp(g, 348, 30, headlamp(false), feed && d.lights >= 1 ? L(C.green) : null);
    iconLamp(g, 380, 30, headlamp(true), feed && d.lights === 2 ? L(C.highBeam) : null);
    if (d.mark) text(g, '▲ MARK', 412, 142.5, L(C.amber), 8, 'left');
    else if (d.rec) text(g, '● REC', 412, 142.5, C.red, 8, 'left');
    if (d.message) text(g, d.message, 170, 88, C.red, 14);

    // The odometer line: ODO (this car's total) and TRIP (since this drive
    // began; a click on it sets it back to 0). Luxe adds the trip computer:
    // average speed and time of the trip, the game's clock and a compass.
    g.fillStyle = '#26262e';
    g.fillRect(8, 157, W - 16, 1);
    const lit = L(C.green);
    const field = (label, value, x, w) => {
      g.fillStyle = C.ghost;
      g.fillRect(x, 162, w, 17);
      text(g, label, x + 3, 170.5, C.label, 6, 'left');
      text(g, value, x + w - 3, 170.5, feed ? lit : C.ghost, 10, 'right');
    };
    // The launch bug: its ratio while it goes on, then the time it put the
    // car ahead, with a minus like the Track delta's (until the next race).
    const launchField = (x, w) => {
      field('LAUNCH', '', x, w);
      const on = feed && (d.launchOn || d.launchGain !== null);
      text(g, !on ? '--' : d.launchOn ? `×${d.launchRatio.toFixed(2)}` : `−${d.launchGain.toFixed(1)}s`,
        x + w - 3, 170.5, on ? L(C.amber) : feed ? lit : C.ghost, 10, 'right');
    };
    const odo = String(Math.floor(d.odo)).padStart(6, '0');
    const trip = d.trip.toFixed(1).padStart(5, ' ');
    if (d.mode === 'luxe') {
      field('ODO', odo, 10, 64);
      field('TRIP', trip, 78, 56);
      field('AVG', String(Math.round(d.avg)).padStart(3, ' '), 138, 44);
      const t = Math.floor(d.tripTime);
      field('TIME', `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`, 186, 66);
      const clock = d.hour === null ? '--:--' : `${String(Math.floor(d.hour)).padStart(2, '0')}:${String(Math.floor(d.hour % 1 * 60)).padStart(2, '0')}`;
      field('CLOCK', clock, 256, 58);
      field('MAX', String(Math.round(d.tripMax)).padStart(3, ' '), 318, 48);
      launchField(370, 80);
    } else {
      text(g, d.unitDist, W - 12, 170.5, C.label, 7, 'right');
      field('ODO', odo, 10, 120);
      field('TRIP', trip, 140, 100);
      if (d.mode === 'track') launchField(250, 110);
    }

    // Panel button, top right.
    g.strokeStyle = '#77778a';
    g.lineWidth = 1.2;
    g.strokeRect(420.5, 6.5, 14, 11);
    g.fillStyle = '#77778a';
    for (let i = 0; i < 3; i++) g.fillRect(423, 9.5 + i * 3, 9, 1);
  }

  // The Track layout, like a race car's data display: a row of shift lights,
  // the gear in the middle, the lap times on the left, the live delta to the
  // best lap and the gaps on the right.
  const lapClock = (t, cs = 2) => {
    if (!(t > 0)) return cs ? '-:--.--' : '-:--.-';
    const m = Math.floor(t / 60), sec = t - m * 60;
    return `${m}:${sec.toFixed(cs).padStart(3 + cs, '0')}`;
  };
  function track(g, d, L, colors) {
    const feed = d.feed;
    // Shift lights: 15, 200 rpm apart, the last one 200 rpm under the
    // engine's limit; green, amber, red, then all of them flash blue at the
    // limit: time to shift.
    // With the torque curve (shiftAt), the last light is the best shift
    // out of this gear, and they flash from there.
    const M = feed && d.rpmMax > 0 ? d.rpmMax : 9500;
    const top = feed && d.shiftAt > 0 ? Math.min(d.shiftAt, M) : M - 200;
    const atLimit = feed && d.rpm >= (d.shiftAt > 0 ? top : M - 150);
    const lights = [C.green, C.amber, C.red];
    const ghosts = [C.ghost, C.amberGhost, C.redGhost];
    for (let i = 0; i < 15; i++) {
      const band = Math.floor(i / 5);
      const on = feed && d.rpm >= top - (14 - i) * 200;
      g.fillStyle = atLimit ? (d.flash ? L(C.highBeam) : '#0a1430') : on ? L(lights[band]) : ghosts[band];
      g.fillRect(16 + i * 26, 6, 22, 9);
    }
    const label = (s, x, y) => text(g, s, x, y, C.label, 6, 'left');
    const value = (s, x, y, size, colour) => text(g, s, x, y, feed ? colour : C.ghost, size, 'right');
    const lit = L(C.green), inRace = feed && d.race;
    const pair = (a, b) => (inRace && b ? `${a}/${b}` : '-/-');

    // Left: lap, place, last and best laps, the lap being driven.
    label('LAP', 12, 32); value(pair(d.lap, d.laps), 148, 32, 13, lit);
    label('POS', 12, 50); value(pair(d.position, d.racers), 148, 50, 13, lit);
    label('LAST', 12, 70); value(lapClock(inRace && d.lastLap), 148, 70, 12, lit);
    label('BEST', 12, 88); value(lapClock(inRace && d.bestLap), 148, 88, 12, L(C.amber));
    value(lapClock(inRace && d.lapTime, 1), 148, 113, 20, lit);

    // Middle: the gear, the speed under it.
    const [gearLit, gearGhost] = pick(colors.gear, 'amber');
    const gear = feed ? ({ '-1': 'r', 0: 'n' }[d.gear] ?? String(d.gear).slice(-1)) : ' ';
    digit(g, gear, 202, 26, 50, 72, 10, L(gearLit), gearGhost);
    const [speedLit] = pick(colors.speed, 'green');
    text(g, feed ? String(d.speed) : '---', 227, 112, feed ? L(d.ringing ? pick(colors.overspeed, 'turquoise')[0] : speedLit) : C.ghost, 17);
    text(g, d.unit || 'km/h', 227, 126, C.label, 6);
    if (d.cruise) text(g, `SET ${d.cruise}`, 170, 126, L(C.green), 6, 'left');

    // Right: the delta to the best lap (green ahead, red behind) and its
    // bar (2 s each way), the gaps to the cars around, the engine speed.
    const has = feed && d.delta !== null;
    label('DELTA', 314, 32);
    const dc = !has ? C.ghost : d.delta > 0 ? L(C.red) : L(C.green);
    text(g, has ? `${d.delta > 0 ? '+' : d.delta < 0 ? '−' : '±'}${Math.abs(d.delta).toFixed(2)}` : '-.--', 452, 44, dc, 20, 'right');
    g.fillStyle = C.ghost;
    g.fillRect(314, 60, 138, 6);
    if (has) {
      const w = Math.min(Math.abs(d.delta) / 2, 1) * 68;
      g.fillStyle = dc;
      g.fillRect(d.delta > 0 ? 383 : 383 - w, 60, w, 6);
    }
    g.fillStyle = C.label;
    g.fillRect(382.5, 57, 1, 12);
    // The lap time it is heading for: the best lap plus the delta.
    label('PRED', 314, 50);
    text(g, inRace && d.predicted > 0 ? lapClock(d.predicted) : '-:--.--', 376, 50, inRace && d.predicted > 0 ? L(C.amber) : C.ghost, 8, 'right');
    const gap = (v, sign) => (v === null || !inRace ? '--.-' : `${sign}${v.toFixed(1)}`);
    label('AHEAD', 314, 82); value(gap(d.gapAhead, '−'), 452, 82, 12, lit);
    label('BEHIND', 314, 99); value(gap(d.gapBehind, '+'), 452, 99, 12, lit);
    label('RPM', 314, 116); value(feed ? String(d.rpm) : '----', 452, 116, 12, atLimit ? L(C.red) : lit);

    // Mini-sectors across the dash: purple a record, green faster than the
    // best lap, amber slower; the one being driven outlined.
    const mini = inRace && d.mini ? d.mini : [];
    const n = 20, x0 = 16, cell = (452 - x0) / n;
    const tone = { record: L(C.purple), better: L(C.green), slower: L(C.amber) };
    for (let k = 0; k < n; k++) {
      g.fillStyle = tone[mini[k]] || C.ghost;
      g.fillRect(x0 + k * cell, 128, cell - 2, 3);
      if (inRace && k === d.miniAt) { g.fillStyle = C.label; g.fillRect(x0 + k * cell, 132, cell - 2, 1); }
    }
  }

  function draw(g, d) {
    const L = (c) => dim(c, d.brightness);
    const feed = d.feed;
    g.fillStyle = C.bg;
    g.fillRect(0, 0, width(d.mode), H);
    g.save();
    if (d.mode === 'luxe') {
      compass(g, d, L);
      g.fillStyle = '#26262e';
      g.fillRect(LUXE_COL - 1, 8, 1, 141);
      g.translate(LUXE_COL, 0);
    }

    const colors = d.colors || {};
    if (d.mode === 'track') { track(g, d, L, colors); lampsAndOdo(g, d, L, colors); g.restore(); return; }

    // Bar-graph tachometer: 250 rpm a bar for every car, and the engine's
    // limit (rpmMax) always on the same bar, so the end of the scale looks
    // and fills the same way with every car: the last two bars before the
    // limit in the rpmLimit colour, the two before them (or more, from the
    // car's red line when it is lower) in the rpmRed colour, then two unlit
    // bars past the limit, like the end of a dial. The feed's red line is
    // often only 500 rpm under the limit, where the game's own dial turns red
    // about 1000 under it. The scale slides instead (it ends 500 rpm past the
    // limit); bars under 0 rpm (cars with a low limit) are not drawn.
    // Unknown car (no feed): drawn as a 9500 rpm limit.
    const M = feed && d.rpmMax > 0 ? d.rpmMax : 9500;
    const R = Math.min(feed && d.redline > 0 ? d.redline : M, M - 4 * 250);
    const x0 = 16, x1 = 400, base = 40, n = 42, per = 250, step = (x1 - x0) / n;
    const start = M - (n - 2) * per;
    const [revLit, revGhost] = pick(colors.rpm, 'green');
    const [warnLit, warnGhost] = pick(colors.rpmRed, 'amber');
    const [limLit, limGhost] = pick(colors.rpmLimit, 'red');
    const [lowLit, lowGhost] = pick(colors.rpmLow, 'blue');
    // From the torque curve: under the peak torque in rpmLow, the rpmRed
    // colour from the best shift out of this gear (the red line in the top
    // gear); a bar takes the colour of the rpm it starts at.
    const W = feed && d.shiftAt > 0 ? Math.min(d.shiftAt, M - 2 * per) : R;
    const low = feed && d.torquePeak > 0 ? d.torquePeak : 0;
    for (let i = 0; i < n; i++) {
      const rpm = start + i * per;
      if (rpm < 0) continue;
      const h = 8 + 16 * i / n;
      const [lit, ghost] = rpm >= M - 2 * per ? [limLit, limGhost] : rpm >= W - 1 ? [warnLit, warnGhost]
        : rpm + per <= low ? [lowLit, lowGhost] : [revLit, revGhost];
      g.fillStyle = feed && d.rpm > rpm && rpm < M ? L(lit) : ghost;
      g.fillRect(x0 + i * step, base - h, step - 2, h);
    }
    for (let k = Math.max(0, Math.ceil(start / 1000)); k * 1000 <= start + n * per; k++) {
      text(g, String(k), x0 + step * (k * 1000 - start) / per, base + 7, C.label, 6);
    }
    text(g, 'x1000 r/min', x0, 10, C.label, 6, 'left', false);

    // Pedals: throttle, brake and the clutch (the gearbox's own: out during
    // shifts and standing).
    [['throttle', 10, 'THR', C.green], ['brake', 23, 'BRK', C.red], ['clutch', 36, 'CLU', C.amber]].forEach(([key, x, label, colour]) => {
      const seg = 58 / 10, value = feed ? d[key] : 0;
      for (let i = 0; i < 10; i++) {
        g.fillStyle = value * 10 > i + 0.25 ? L(colour) : C.ghost;
        g.fillRect(x, 116 - (i + 1) * seg + 1.5, 9, seg - 1.5);
      }
      text(g, label, x + 4.5, 123, C.label, 5);
    });

    // Speed (its overspeed colour while the chime rings) and gear, in the
    // player's colours.
    const [speedLit, speedGhost] = pick(colors.speed, 'green');
    const [overLit, overGhost] = pick(colors.overspeed, 'turquoise');
    const [gearLit, gearGhost] = pick(colors.gear, 'amber');
    const speed = feed ? String(Math.min(999, d.speed)).padStart(3, ' ') : '   ';
    const speedColour = L(d.ringing ? overLit : speedLit);
    for (let i = 0; i < 3; i++) digit(g, speed[i], 74 + i * 49, 56, 40, 66, 8, speedColour, d.ringing ? overGhost : speedGhost);
    text(g, d.unit || 'km/h', 226, 125, C.label, 7, 'right');
    // Cruise control: SET and its speed while it holds one.
    // Like a small lamp: lit green with its speed while it holds one.
    const cruiseOn = feed && d.cruise;
    g.fillStyle = cruiseOn ? L(C.green) : C.lampOff[0];
    g.fillRect(74, 123.5, 82, 10);
    text(g, cruiseOn ? `SET ${d.cruise}` : 'SET', 115, 129, cruiseOn ? '#000000' : C.lampOff[1], 9);
    g.strokeStyle = dim(gearLit, 0.23);
    g.lineWidth = 1;
    g.strokeRect(248.5, 54.5, 44, 72);
    const gear = feed ? ({ '-1': 'r', 0: 'n' }[d.gear] ?? String(d.gear).slice(-1)) : ' ';
    digit(g, gear, 256, 62, 28, 46, 6, L(gearLit), gearGhost);
    text(g, 'GEAR', 270, 118, dim(gearLit, 0.48), 6);

    // Turn signals either side of the speed (both: hazards).
    poly(g, [52, 68, 60, 60, 60, 64, 68, 64, 68, 72, 60, 72, 60, 76], feed && d.signalLeft ? L(C.green) : C.ghost);
    poly(g, [242, 68, 234, 60, 234, 64, 226, 64, 226, 72, 234, 72, 234, 76], feed && d.signalRight ? L(C.green) : C.ghost);

    // Nitrous: 2 rows of 10 (top row first), bottles left, 0.1 bottle a
    // square, over the whole right side. The game's nitrous pushes harder
    // with more than 1.4 bottles left (×1.4) and more than 1.7 (×1.7):
    // squares 15-17 and 18-20 take those levels' colours, lit or not, so the
    // steps always show, and are marked under the gauge.
    // No gauge at all without nitrous (car or race): d.nosNone.
    const cap = Math.max(d.nosCap, 0.1);
    const tiers = [pick(colors.nos, 'turquoise'), pick(colors.nos14, 'amber'), pick(colors.nos17, 'red')];
    const tierAt = (bottles) => (bottles > 1.7 ? 2 : bottles > 1.4 ? 1 : 0);
    const nx = 304, nw = 148, cell = nw / 10;
    const nosLit = tiers[tierAt(d.nitrous)][0];
    if (!d.nosNone) {
      text(g, 'N₂O', nx, 59, C.label, 7, 'left');
      for (let i = 0; i < 20; i++) {
        const on = feed && d.nitrous / cap * 20 > i + 0.25;
        const [lit, ghost] = tiers[tierAt((i + 0.5) * cap / 20)];
        g.fillStyle = on ? L(lit) : ghost;
        // Taller with each level, standing on the row's base line.
        const tier = tierAt((i + 0.5) * cap / 20), h = [8, 13, 18][tier];
        g.fillRect(nx + (i % 10) * cell, (i < 10 ? 80 : 104) - h, cell - 3, h);
      }
      // The steps, under the second row's 15th and 18th squares.
      text(g, '×1.4', nx + 4.5 * cell, 115, dim(tiers[1][0], 0.6), 6);
      text(g, '×1.7', nx + 7.5 * cell, 115, dim(tiers[2][0], 0.6), 6);
      const stock = d.nosPoints ? String(Math.round(d.nitrous * 1500)) : d.nitrous.toFixed(d.nosDecimals || 1);
      // Right after its label, away from the BOOST bar.
      if (feed) text(g, stock, nx + 26, 59, L(nosLit), 11, 'left');
    }

    // Turbo boost (dark without a turbo): a short bar right of the
    // tachometer.
    text(g, 'BOOST', 430, 28, C.label, 5);
    for (let i = 0; i < 10; i++) {
      g.fillStyle = feed && d.boost >= 0 && d.boost * 10 > i + 0.25 ? L(C.green) : C.ghost;
      g.fillRect(408 + i * 4.5, 34, 3.5, 8);
    }

    lampsAndOdo(g, d, L, colors);
    g.restore();
  }

  return { W, H, C, draw, width, LUXE_COL };
})();

OC.dash = {
  el: null, canvas: null, g: null, last: '',

  create(root) {
    const el = document.createElement('div');
    el.className = 'oc-dash';
    const canvas = document.createElement('canvas');
    el.appendChild(canvas);
    root.appendChild(el);
    Object.assign(this, { el, canvas, g: canvas.getContext('2d') });
    this.applyLayout();
    OC.makeDraggable(el, 'dashPos', () => OC.settings.dashLocked, (x, y) => {
      // A click on the panel button (top-right corner) shows or hides the panel.
      const r = el.getBoundingClientRect();
      const s = OC.settings.dashScale / 100;
      x -= OC.settings.dashMode === 'luxe' ? OC.DASH.LUXE_COL * s : 0;
      if (x - r.left > 412 * s && y - r.top < 24 * s) OC.set({ panelOpen: !OC.settings.panelOpen });
      // A click on TRIP sets it back to 0.
      const tx = OC.settings.dashMode === 'luxe' ? [78, 134] : [140, 240];
      if (y - r.top > 160 * s && x - r.left > tx[0] * s && x - r.left < tx[1] * s && OC.resetTrip) OC.resetTrip();
    });
  },

  applyLayout() {
    if (!this.el) return;
    const s = OC.clamp(OC.settings.dashScale, 25, 400) / 100;
    const dpr = window.devicePixelRatio || 1;
    const w = OC.DASH.width(OC.settings.dashMode);
    this.canvas.style.width = `${w * s}px`;
    this.canvas.style.height = `${OC.DASH.H * s}px`;
    this.canvas.width = Math.round(w * s * dpr);
    this.canvas.height = Math.round(OC.DASH.H * s * dpr);
    this.g.setTransform(s * dpr, 0, 0, s * dpr, 0, 0);
    this.el.style.opacity = OC.clamp(OC.settings.dashOpacity, 20, 100) / 100;
    this.el.style.display = OC.dashShown() ? 'block' : 'none';
    OC.placeAt(this.el, OC.settings.dashPos, [40, 40]);
    this.last = '';
  },

  render(d) {
    if (!this.el) return;
    const shown = OC.dashShown();
    const display = shown ? 'block' : 'none';
    if (this.el.style.display !== display) this.el.style.display = display;
    if (!shown) return;
    const key = JSON.stringify(d);
    if (key === this.last) return;              // redraw only when something changed
    this.last = key;
    this.el.style.borderColor = d.feed && d.impact ? OC.DASH.C.red : OC.DASH.C.border;
    OC.DASH.draw(this.g, d);
  },
};

OC.onChange((changes) => {
  if (['dashScale', 'dashOpacity', 'dashVisible', 'dashPos', 'dashAuto', 'dashModes', 'panelOpen', 'dashMode', 'dashGauges'].some((k) => k in changes)) OC.dash.applyLayout();
});
