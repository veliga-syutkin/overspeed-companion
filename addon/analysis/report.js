// Overspeed Companion — interactive report of several runs of one course.
//
// OCReport.render(element, data) draws: the runs (pick which to show, and
// the one to detail), a map with every line and the ghosts of the runs
// racing each other, the speed and the time gap along the road (hover to
// read, drag to zoom, double-click to zoom out), the corners of the
// chosen run against the best one, and the sector times.
//
// Used by compare_logs.py --html (data from Python) and by the add-on's
// analysis page (data computed in the browser). Plain DOM and canvas, no
// library, no innerHTML.
'use strict';

(function () {
  const STYLE = `
    .ocr { --bg: #111116; --panel: #17171d; --line: #2c2c38; --fg: #eeeef5; --dim: #9a9aae; --accent: #9b7bff;
      --good: #3ddc84; --bad: #ff6b6b; background: var(--bg); color: var(--fg);
      font: 13px/1.45 system-ui, sans-serif; padding: 16px; min-height: 100vh; box-sizing: border-box; }
    .ocr * { box-sizing: border-box; }
    .ocr h1 { font-size: 20px; margin: 0 0 4px; }
    .ocr h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .08em; color: var(--accent); margin: 0 0 8px; }
    .ocr .chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 6px 0 14px; }
    .ocr .chip { background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 3px 10px; }
    .ocr .chip b { color: var(--accent); }
    .ocr .card { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 12px; }
    .ocr h2 .png { float: right; font-size: 10px; padding: 1px 6px; text-transform: none; letter-spacing: 0; }
    .ocr .top { display: grid; grid-template-columns: minmax(250px, 320px) 1fr; gap: 14px; margin-bottom: 14px; }
    @media (max-width: 820px) { .ocr .top { grid-template-columns: 1fr; } }
    .ocr .runs { display: flex; flex-direction: column; gap: 2px; font: 12px/1.5 "DejaVu Sans Mono", Consolas, monospace; }
    .ocr .run { display: grid; grid-template-columns: 18px 12px 1fr auto auto; gap: 6px; align-items: center;
      padding: 3px 6px; border-radius: 4px; cursor: pointer; border: 1px solid transparent; }
    .ocr .run:hover { background: #20202a; }
    .ocr .run .gl { color: var(--dim); font-size: 11px; }
    .ocr .run.focus { border-color: var(--accent); background: #1f1a33; }
    .ocr .sw { width: 12px; height: 12px; border-radius: 3px; }
    .ocr .run .t { text-align: right; }
    .ocr .run .g { text-align: right; color: var(--dim); min-width: 58px; }
    .ocr .note { color: var(--dim); font-size: 12px; margin-top: 8px; }
    .ocr canvas { display: block; width: 100%; border-radius: 6px; background: #0b0b0f; }
    .ocr .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 8px; }
    .ocr button, .ocr select { background: #2b2b36; color: var(--fg); border: 1px solid #393946; border-radius: 4px;
      padding: 3px 10px; font: inherit; cursor: pointer; }
    .ocr button:hover { background: #343444; }
    .ocr input[type=range] { flex: 1; min-width: 120px; }
    .ocr .clock { font: 14px "DejaVu Sans Mono", Consolas, monospace; min-width: 70px; }
    .ocr .stack { display: flex; flex-direction: column; gap: 14px; }
    .ocr table { border-collapse: collapse; width: 100%; font-size: 12px; }
    .ocr th, .ocr td { border: 1px solid var(--line); padding: 3px 6px; text-align: center; white-space: nowrap; }
    .ocr th { color: var(--dim); font-weight: 600; background: #1c1c24; }
    .ocr td.best { background: #1d4d33; }
    .ocr td.lost2 { background: #5c2626; } .ocr td.lost1 { background: #3d2222; } .ocr td.gain { background: #1d4d33; }
    .ocr .scroll { overflow-x: auto; }
    .ocr .tip { position: fixed; pointer-events: none; background: #000d; border: 1px solid var(--line);
      border-radius: 6px; padding: 6px 8px; font: 12px/1.45 "DejaVu Sans Mono", Consolas, monospace; z-index: 10;
      display: none; }
    .ocr .advice li { margin: 2px 0; }
    .ocr details.show { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 6px 12px;
      margin: 0 0 14px; }
    .ocr details.show summary { cursor: pointer; color: var(--accent); font-weight: 600; }
    .ocr .showgroups { display: flex; flex-wrap: wrap; gap: 6px 22px; margin: 8px 0 4px; }
    .ocr .showgroup { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; }
    .ocr .showgroup b { color: var(--dim); font-weight: 600; margin-right: 2px; }
    .ocr .showgroup label { cursor: pointer; white-space: nowrap; }
    .ocr .gear { color: var(--dim); font-size: 11px; }
    .ocr td.dim { color: var(--dim); }
  `;

  // ---- small helpers ------------------------------------------------------

  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') node.className = v;
      else if (k === 'style') node.style.cssText = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v);
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  // Translations (i18n/core.js; English in the Python reports).
  const t = OC.t, tn = OC.tn;
  const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
  const signed = (x, digits = 2) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(digits);

  // Index of the last element <= value in a sorted array.
  function bisect(arr, value) {
    let lo = 0, hi = arr.length - 1;
    if (value <= arr[0]) return 0;
    if (value >= arr[hi]) return hi;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] <= value) lo = mid; else hi = mid;
    }
    return lo;
  }

  // Value of series `ys` at `x` along the sorted `xs` (linear).
  function interp(xs, ys, x) {
    const i = bisect(xs, x);
    if (i >= xs.length - 1) return ys[xs.length - 1];
    const span = xs[i + 1] - xs[i];
    const f = span > 0 ? Math.min(1, Math.max(0, (x - xs[i]) / span)) : 0;
    return ys[i] + f * (ys[i + 1] - ys[i]);
  }

  function setupCanvas(canvas, height) {
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 600;
    canvas.style.height = height + 'px';
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { ctx, width, height };
  }

  // ---- the report ---------------------------------------------------------

  let previous = null;   // listeners of the last report drawn, removed on the next one

  function render(root, data) {
    if (previous) previous.abort();
    previous = new AbortController();
    const signal = previous.signal;
    if (!document.getElementById('ocr-style')) {
      document.head.append(el('style', { id: 'ocr-style' }, STYLE));
    }
    const runs = data.runs;
    const best = runs.find((r) => r.best) || runs[0];
    const L = data.length;
    const state = {
      visible: new Set(runs.map((r) => r.id)),
      focus: data.focus ?? runs.findIndex((r) => !r.best && r.id === runs[runs.length - 1].id) ?? 0,
      hoverD: null,
      zoom: [0, L],
      time: 0,
      playing: false,
      speed: 4,
      map: null,   // map view: centre and scale, set on first draw
    };
    if (state.focus < 0 || runs[state.focus].best) {
      const others = runs.filter((r) => !r.best).sort((a, b) => a.time - b.time);
      state.focus = others.length ? runs.indexOf(others[0]) : 0;
    }
    const maxTime = Math.max(...runs.map((r) => r.time));
    signal.addEventListener('abort', () => { state.playing = false; });

    const tip = el('div', { class: 'tip' });
    const page = el('div', { class: 'ocr' });
    root.replaceChildren(page);

    // Header.
    const ideal = data.sectors ? data.sectors.best.reduce((a, b) => a + b, 0) : null;
    // A run alone on its road: shown by itself, nothing compared.
    const solo = runs.length < 2;
    // The sectors' limits along the road (equal parts of it).
    const nSectors = data.sectors ? data.sectors.best.length : 0;
    const sectorAt = (k) => L * k / nSectors;
    // The best of each corner and stretch, whoever did it, end to end.
    const fastestOf = (data.corners || []).map((_, k) => {
      let who = null;
      for (const r of runs) {
        const w = ((data.cornerRuns || {})[r.id] || [])[k];
        if (w && (!who || w.time < who.time)) who = { run: r, time: w.time };
      }
      return who;
    });
    const fineIdeal = !solo && fastestOf.length && fastestOf.every(Boolean) ? fastestOf.reduce((a, w) => a + w.time, 0) : null;
    page.append(
      el('h1', {}, data.title || t('Runs of one course')),
      el('div', { class: 'chips' },
        el('span', { class: 'chip' }, t('course') + ' ', el('b', {}, `${(L / 1000).toFixed(2)} km`)),
        el('span', { class: 'chip' }, t('runs') + ' ', el('b', {}, runs.length)),
        el('span', { class: 'chip' }, t('best') + ' ', el('b', {}, fmt(best.time)), ` (${best.label})`),
        ideal !== null && !solo && el('span', { class: 'chip' }, t('best sectors together') + ' ', el('b', {}, fmt(ideal))),
        fineIdeal !== null && el('span', { class: 'chip', title: t('the best time of each corner and stretch, whoever did it, put end to end') },
          t('ideal lap (corners and stretches)') + ' ', el('b', {}, fmt(fineIdeal))),
        data.record !== undefined && data.record !== null &&
          el('span', { class: 'chip' }, t('record') + ' ', el('b', {}, fmt(data.record))),
      ),
    );

    // What is shown: map layers, charts and tables, remembered between visits.
    const SHOW = {
      map: [t('Map'), true], lossColour: [t('time lost or gained, in colour'), true], sectors: [t('sectors'), true],
      stretches: [t('stretches'), true], brakes: [t('braking points'), false], events: [t('contacts, spills, off the road'), true],
      jumps: [t('jumps (speed gained on landing)'), true],
      speed: [t('speed'), true], gap: [t('gap'), true], gear: [t('gears'), false], cup: [t('water cup'), true],
      pedals: [t('pedals'), true], steer: [t('steering'), true], slip: [t('slip'), true],
      corners: [t('corners'), true], consistency: [t('regularity per corner'), false], fastest: [t('fastest through each'), false],
      sectorTable: [t('sector times'), true], launches: [t('standing starts'), true], jumpTable: [t('jumps'), true],
    };
    const show = {};
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('ocr.show') || '{}'); } catch (e) { /* none yet */ }
    for (const [k, [, on]] of Object.entries(SHOW)) show[k] = typeof saved[k] === 'boolean' ? saved[k] : on;
    const hasGear = runs.some((r) => r.gear);
    const hasLaunch = runs.some((r) => r.launch);
    const hasJumps = runs.some((r) => r.jumps && r.jumps.length);
    const groups = [
      [t('Map'), ['map', 'lossColour', 'sectors', 'stretches', 'brakes', 'events', 'jumps']],
      [t('Charts'), ['speed', 'gap', 'gear', 'cup', 'pedals', 'steer', 'slip']],
      [t('Tables'), ['corners', 'consistency', 'fastest', 'sectorTable', 'launches', 'jumpTable']],
    ];
    const pointless = new Set([
      ...(solo ? ['lossColour', 'gap', 'consistency', 'fastest'] : []), ...(runs.length < 3 ? ['consistency'] : []),
      ...(hasGear ? [] : ['gear']), ...(hasLaunch ? [] : ['launches']), ...(hasJumps ? [] : ['jumps', 'jumpTable']),
    ]);
    page.append(el('details', { class: 'show' }, el('summary', {}, t('Show…')),
      el('div', { class: 'showgroups' }, ...groups.map(([name, keys]) => el('div', { class: 'showgroup' }, el('b', {}, name),
        ...keys.filter((k) => !pointless.has(k)).map((k) => {
          const box = el('input', { type: 'checkbox' });
          box.checked = show[k];
          box.addEventListener('change', () => {
            show[k] = box.checked;
            try { localStorage.setItem('ocr.show', JSON.stringify(show)); } catch (e) { /* private window */ }
            applyShow();
          });
          return el('label', {}, box, ' ' + SHOW[k][0]);
        })))),
      el('div', { class: 'note' }, t('Tick what to show; the choice is kept for the next reports.'))));
    const cards = {};
    const card = (key, ...children) => (cards[key] = el('div', { class: 'card' }, ...children));

    // Runs list.
    const runRows = [];
    const runsBox = el('div', { class: 'runs' });
    runs.forEach((run, i) => {
      const check = el('input', { type: 'checkbox' });
      check.checked = true;
      check.addEventListener('click', (e) => e.stopPropagation());
      check.addEventListener('change', () => {
        if (check.checked) state.visible.add(run.id); else state.visible.delete(run.id);
        drawAll();
      });
      const gap = el('span', { class: 'g' }, run.best ? t('best') : signed(run.time - best.time));
      const row = el('div', { class: 'run', title: t('click: detail this run against the best one') },
        check, el('span', { class: 'sw', style: `background:${run.colour}` }),
        el('span', {}, run.label + (run.best ? ' ★' : ''),
          run.gameLap ? el('span', { class: 'gl', title: t("the game's own time of this lap, line to line") },
            ' ' + t('game {time}', { time: fmt(run.gameLap) })) : null,
          run.cupLeft !== null && run.cupLeft !== undefined
            ? el('span', { class: 'gl', title: t('water left in the cup at the end of the stretch') }, ` 💧${run.cupLeft}%`) : null),
        el('span', { class: 't' }, fmt(run.time)), gap);
      row.addEventListener('click', () => {
        if (run.best) return;
        state.focus = i;
        refreshFocus();
      });
      runRows.push({ row, gap });
      runsBox.append(row);
    });

    const mapCanvas = el('canvas');
    const playButton = el('button', {}, '▶ ' + t('play'));
    const clock = el('span', { class: 'clock' }, '0:00.00');
    const slider = el('input', { type: 'range', min: 0, max: Math.ceil(maxTime * 100), value: 0 });
    const speedSelect = el('select', {}, ...[1, 2, 4, 8, 16].map((s) => {
      const o = el('option', { value: s }, `×${s}`);
      if (s === state.speed) o.selected = true;
      return o;
    }));
    // The map in 3D: tilted and in perspective, the heights of the logs.
    const view = { on: false, yaw: -0.6, pitch: 0.95 };
    try { view.on = localStorage.getItem('ocr.map3d') === '1'; } catch (e) { /* private window */ }
    const view3d = el('input', { type: 'checkbox' });
    view3d.checked = view.on;
    const view3dBox = el('label', { class: 'opt', title: t('Right-drag (or Shift-drag): turn and tilt the map') }, view3d, ' 3D');
    // A fly-over video of the course (flyover.js, on the add-on's page only).
    const videoButton = typeof window !== 'undefined' && window.OCFlyover
      ? el('button', { title: t('A fly-over of the course in 3D, with the best run, as a video (for an intro)') }, '🎬 ' + t('Video'))
      : null;
    if (videoButton) videoButton.addEventListener('click', () => { if (state.playing) setPlaying(false); window.OCFlyover.open(data); });
    view3d.addEventListener('change', () => {
      view.on = view3d.checked;
      try { localStorage.setItem('ocr.map3d', view.on ? '1' : '0'); } catch (e) { /* private window */ }
      fitMap(); drawMap();
    });
    page.append(el('div', { class: 'top' },
      el('div', { class: 'card' }, el('h2', {}, t('Runs')), runsBox,
        el('div', { class: 'note' }, t('Tick to show or hide a run; click a run to detail it against the best one. '
          + 'While the ghosts race, the gaps are live.'))),
      card('map', el('h2', {}, t('Map and ghosts')), mapCanvas,
        el('div', { class: 'controls' }, playButton, speedSelect, slider, clock, view3dBox, videoButton),
        el('div', { class: 'note' }, t('Wheel: zoom, drag: move, double-click: whole course. '
          + 'Hover a chart below to see the place on the map.') + ' ' + t('Keys: Space play or pause, ← → one second (with Shift a tenth), Home back to the start, F the whole course.') + ' ' + t('3D: right-drag (or Shift-drag) turns and tilts the map about the point under the mouse; the wheel zooms on it.') + ' ' + t('Zoomed on a stretch (a drag on a chart, a corner clicked), '
          + 'the ghosts start it together: who gets through it best.') + (solo ? '' : ' ' + t('The detailed run\'s line is coloured by '
          + 'the time it loses (red) or gains (green) on the best run, metre by metre.')))),
    ));

    const speedCanvas = el('canvas');
    const gapCanvas = el('canvas');
    const pedalCanvas = el('canvas');
    const steerCanvas = el('canvas');
    const slipCanvas = el('canvas');
    const cupCanvas = el('canvas');
    const gearCanvas = el('canvas');
    const launchBox = el('div', { class: 'scroll' });
    const jumpBox = el('div', { class: 'scroll' });
    const hasCup = runs.some((r) => r.cup);
    const hasHits = runs.some((r) => r.hits && r.hits.length);
    const hasSteer = runs.some((r) => r.steer);
    const hasSlip = runs.some((r) => r.slip);
    const cornersBox = el('div');
    const sectorsBox = el('div', { class: 'scroll' });
    page.append(el('div', { class: 'stack' },
      card('speed', el('h2', {}, t('Speed along the road')), speedCanvas,
        el('div', { class: 'note' }, t('Drag to zoom on a stretch, double-click to see it all.')
          + (runs.some((r) => r.marks && r.marks.length) ? ' ' + t('Flags (and diamonds on the map): the moments you marked '
          + 'with the mark hotkey.') : ''))),
      !solo && card('gap', el('h2', {}, t('Time gap to the best run (going up: losing time)')), gapCanvas),
      hasGear && card('gear', el('h2', {}, t('Gear')), gearCanvas,
        el('div', { class: 'note' }, solo ? t('The gear engaged along the road.') : t('The gear engaged along the road: best run (white halo) and the detailed run.'))),
      hasCup && card('cup', el('h2', {}, t('Water cup (% left)')), cupCanvas,
        el('div', { class: 'note' }, t('Dots: the spills, bigger for more water; the ml of the detailed run\'s.')
          + (hasHits ? ' ' + t('On the map, red rings: contacts (walls, cars), bigger when harder; blue drops: spills.') : ''))),
      card('pedals', el('h2', {}, solo ? (runs.some((r) => r.hb) ? t('Pedals, handbrake and nitrous') : t('Pedals'))
        : runs.some((r) => r.hb) ? t('Pedals, handbrake and nitrous: best run (top) and the detailed run (bottom)')
        : t('Pedals: best run (top) and the detailed run (bottom)')), pedalCanvas,
        runs.some((r) => r.nos && r.nos.some((v) => v >= 1.2)) && el('div', { class: 'note' },
          t('Nitrous: turquoise ×1.0, amber ×1.4 (more than 1.4 bottles left), red ×1.7 (more than 1.7).'))),
      hasSteer && card('steer', el('h2', {}, t('Steering (up: right)')), steerCanvas,
        el('div', { class: 'note' }, solo ? t('The steering asked for, full left to full right. Several waves in one corner: corrections.')
          : t('The steering asked for, full left to full right: best run (white halo) and the '
          + 'detailed run. Several waves in one corner: corrections.'))),
      hasSlip && card('slip', el('h2', {}, t('Slip angle (°, up: sliding to the left)')), slipCanvas,
        el('div', { class: 'note' }, t('How far the car travels sideways from where it points: near 0, it grips; a few '
          + 'degrees, it works its tyres; much more, it drifts.'))),
      card('corners', cornersBox),
      data.sectors && card('sectorTable', el('h2', {}, t('Sector times')), sectorsBox),
      hasLaunch && card('launches', el('h2', {}, t('Standing starts')), launchBox),
      hasJumps && card('jumpTable', el('h2', {}, t('Jumps')), jumpBox),
    ), tip);

    // ---- map --------------------------------------------------------------

    // The map's view (centre, zoom, 3D angles), kept per course on this page.
    const viewKey = `ocr.view:${data.title || ''}:${Math.round(L)}`;
    function saveView() {
      try { localStorage.setItem(viewKey, JSON.stringify({ map: state.map, yaw: view.yaw, pitch: view.pitch, on: view.on })); } catch (e) { /* private window */ }
    }
    let savedView = null;
    try { savedView = JSON.parse(localStorage.getItem(viewKey) || 'null'); } catch (e) { savedView = null; }
    function fitMap() {
      if (savedView && savedView.map && savedView.on === view.on) {
        state.map = Object.assign({}, savedView.map);
        view.yaw = Number(savedView.yaw) || view.yaw;
        view.pitch = Number.isFinite(savedView.pitch) ? savedView.pitch : view.pitch;
        savedView = null;
        return;
      }
      savedView = null;
      const xs = best.x, ys = best.y;
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const { width } = mapSize();
      const height = mapHeight();
      const scale = (view.on ? 0.8 : 0.92) * Math.min(width / (maxX - minX || 1), height / (maxY - minY || 1));
      state.map = { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, scale };
    }
    function mapSize() { return { width: mapCanvas.clientWidth || 600 }; }
    function mapHeight() {
      const xs = best.x, ys = best.y;
      const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
      const width = mapCanvas.clientWidth || 600;
      return Math.max(260, Math.min(620, width * (h / (w || 1)) * 1.05));
    }
    // Heights (3D): the runs' own where known, else from a grid of 8 m
    // cells filled with every run's points; ×1.5 so the hills show.
    const ZX = 1.5, CELL = 8, heights = new Map();
    let zLo = Infinity, zHi = -Infinity;
    for (const r of runs) {
      if (!r.z) continue;
      r.z.forEach((z, k) => {
        zLo = Math.min(zLo, z); zHi = Math.max(zHi, z);
        const key = `${Math.round(r.x[k] / CELL)},${Math.round(r.y[k] / CELL)}`;
        const c = heights.get(key) || [0, 0];
        c[0] += z; c[1]++;
        heights.set(key, c);
      });
    }
    const zMid = Number.isFinite(zLo) ? (zLo + zHi) / 2 : 0;
    if (!Number.isFinite(zLo)) zLo = 0;
    function zAt(x, y) {
      const i = Math.round(x / CELL), j = Math.round(y / CELL);
      for (let ring = 0; ring <= 2; ring++) {
        let sum = 0, n = 0;
        for (let a = -ring; a <= ring; a++) {
          for (let b = -ring; b <= ring; b++) {
            const c = heights.get(`${i + a},${j + b}`);
            if (c) { sum += c[0] / c[1]; n++; }
          }
        }
        if (n) return sum / n;
      }
      return zMid;
    }
    // World to screen: from above, or in 3D turned (yaw), tilted (pitch)
    // and in perspective.
    const toScreen = (x, y, width, height, z) => {
      const s = state.map.scale;
      if (!view.on) return [width / 2 + (x - state.map.cx) * s, height / 2 - (y - state.map.cy) * s];   // the game's y points up
      const h = ((z === undefined || z === null ? zAt(x, y) : z) - zMid) * ZX;
      const dx = x - state.map.cx, dy = y - state.map.cy;
      const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
      const X = dx * cy - dy * sy, Y = dx * sy + dy * cy;
      const P = 1.8 * height, depth = (Y * sp - h * cp) * s;
      const f = P / Math.max(0.2 * P, P + depth);
      return [width / 2 + X * s * f, height / 2 - (Y * cp + h * sp) * s * f];
    };
    // 3D, the other way: the ground point (at height h, scaled as above)
    // seen at a screen point; null above the horizon.
    const fromScreen = (sx, sy, width, height, h) => {
      const s = state.map.scale, P = 1.8 * height;
      const cy = Math.cos(view.yaw), sy0 = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
      const a = (sx - width / 2) / s, b = (height / 2 - sy) / s;
      const den = b * s * sp - P * cp;
      if (Math.abs(den) < 1e-9) return null;
      const Y = (P * h * sp + b * s * h * cp - b * P) / den;
      const near = P + (Y * sp - h * cp) * s;
      if (!(near > 0.2 * P) || !Number.isFinite(Y)) return null;
      const X = a * near / P;
      return { x: state.map.cx + X * cy + Y * sy0, y: state.map.cy - X * sy0 + Y * cy };
    };
    // The road (or the ground) under a screen point, its height found by
    // going back and forth with the height grid.
    function pick(sx, sy, width, height) {
      let h = 0, w = null;
      for (let i = 0; i < 4; i++) {
        const p = fromScreen(sx, sy, width, height, h);
        if (!p) break;
        w = p;
        h = (zAt(p.x, p.y) - zMid) * ZX;
      }
      return w && { x: w.x, y: w.y, h };
    }
    // Moves the view so the world point w shows at the screen point (sx, sy).
    function pin(w, sx, sy, width, height) {
      const at = fromScreen(sx, sy, width, height, w.h);
      if (!at) return;
      state.map.cx += w.x - at.x;
      state.map.cy += w.y - at.y;
    }

    // Where a run is at a given time, and how far along.
    function placeAt(run, t) {
      const d = interp(run.t, run.d, Math.min(t, run.time));
      return { d, x: interp(run.d, run.x, d), y: interp(run.d, run.y, d), z: run.z ? interp(run.d, run.z, d) : null };
    }

    // The ghosts race the stretch the charts are zoomed on (a corner clicked,
    // a drag on a chart; the whole course otherwise): all start it together,
    // each from the time it reached its start, and each stops at its end.
    let segKey = null, seg = null;
    function segment() {
      const key = state.zoom.join();
      if (key !== segKey) {
        segKey = key;
        const [d0, d1] = state.zoom;
        const at = (run, d) => interp(run.d, run.t, Math.max(0, Math.min(d, run.d[run.d.length - 1])));
        const off = {}, len = {};
        for (const run of runs) { off[run.id] = at(run, d0); len[run.id] = at(run, d1) - off[run.id]; }
        seg = { d0, d1, off, len, max: Math.max(...runs.map((r) => len[r.id])) };
        state.time = 0;
        if (state.playing) setPlaying(false);
        slider.max = Math.ceil(seg.max * 100);
      }
      return seg;
    }
    // Where a ghost is at the replay's clock.
    function ghostAt(run) {
      const s = segment();
      return placeAt(run, s.off[run.id] + Math.min(state.time, s.len[run.id]));
    }

    // The detailed run's line coloured by the time it loses (red) or gains
    // (green) on the best run per metre, smoothed over about 40 m.
    function lossLine(ctx, run, width, height) {
      const n = Math.min(run.gap.length, run.d.length), H = 4;
      const pts = run.x.map((x, k) => toScreen(x, run.y[k], width, height, run.z ? run.z[k] : null));
      ctx.beginPath();
      pts.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.strokeStyle = '#000000'; ctx.lineWidth = 7; ctx.stroke();
      ctx.lineWidth = 4; ctx.lineCap = 'round';
      for (let k = 1; k < n; k++) {
        const a = Math.max(0, k - H), b = Math.min(n - 1, k + H);
        const rate = (run.gap[b] - run.gap[a]) / ((run.d[b] - run.d[a]) || 1) * 100;    // s per 100 m
        const f = Math.max(-1, Math.min(1, rate / 0.15));
        const mix = (c0, c1, u) => Math.round(c0 + (c1 - c0) * u);
        const [r0, g0, b0] = [138, 138, 150];
        const [r1, g1, b1] = f > 0 ? [255, 74, 61] : [61, 220, 132];
        const u = Math.abs(f);
        ctx.strokeStyle = `rgb(${mix(r0, r1, u)},${mix(g0, g1, u)},${mix(b0, b1, u)})`;
        ctx.beginPath(); ctx.moveTo(pts[k - 1][0], pts[k - 1][1]); ctx.lineTo(pts[k][0], pts[k][1]); ctx.stroke();
      }
      ctx.lineCap = 'butt';
    }

    // 3D: a 100 m grid on the ground (under the lowest point), the best
    // run's shadow on it, and posts from the shadow up to the road.
    function ground(ctx, width, height) {
      const xs = best.x, ys = best.y;
      const step = 100, pad = 200;
      const x0 = Math.floor((Math.min(...xs) - pad) / step) * step, x1 = Math.ceil((Math.max(...xs) + pad) / step) * step;
      const y0 = Math.floor((Math.min(...ys) - pad) / step) * step, y1 = Math.ceil((Math.max(...ys) + pad) / step) * step;
      const z = zLo;
      ctx.strokeStyle = '#1c1c26'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = x0; x <= x1; x += step) {
        for (let y = y0; y < y1; y += step) {
          const a = toScreen(x, y, width, height, z), b = toScreen(x, y + step, width, height, z);
          ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
        }
      }
      for (let y = y0; y <= y1; y += step) {
        for (let x = x0; x < x1; x += step) {
          const a = toScreen(x, y, width, height, z), b = toScreen(x + step, y, width, height, z);
          ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
        }
      }
      ctx.stroke();
      ctx.beginPath();
      best.x.forEach((x, k) => {
        const [px, py] = toScreen(x, best.y[k], width, height, z);
        if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      });
      ctx.strokeStyle = '#000000aa'; ctx.lineWidth = 4; ctx.stroke();
      if (best.z && zHi - zLo > 1) {
        ctx.strokeStyle = '#ffffff14'; ctx.lineWidth = 1;
        ctx.beginPath();
        for (let k = 0; k < best.x.length; k += 4) {
          const a = toScreen(best.x[k], best.y[k], width, height, z);
          const b = toScreen(best.x[k], best.y[k], width, height, best.z[k]);
          ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
        }
        ctx.stroke();
      }
    }

    // While the ghosts race: each one's speed, gear and engine speed, in a
    // box in the map's corner (the best run, the detailed one, then the others).
    function readout(ctx) {
      const focusRun = runs[state.focus];
      const shown = [best, focusRun, ...runs.filter((r) => r !== best && r !== focusRun)]
        .filter((r, i, all) => state.visible.has(r.id) && all.indexOf(r) === i).slice(0, 8);
      if (!shown.length) return;
      const unit = data.speedUnit || 'km/h';
      const gearText = (g) => (g === null || g === undefined ? '-' : g < 0 ? 'R' : g === 0 ? 'N' : String(g));
      ctx.save();
      ctx.font = '12px "DejaVu Sans Mono", Consolas, monospace';
      ctx.textBaseline = 'middle';
      const lines = shown.map((run) => {
        const p = ghostAt(run);
        const i = Math.min(run.d.length - 1, bisect(run.d, p.d));
        const v = interp(run.d, run.v, p.d);
        const rpm = run.rpm ? Math.round(interp(run.d, run.rpm, p.d) / 10) * 10 : null;
        const name = run.label.length > 14 ? run.label.slice(0, 13) + '…' : run.label;
        return { run, text: `${name.padEnd(14)} ${v.toFixed(0).padStart(3)} ${unit}  ${gearText(run.gear ? run.gear[i] : null).padStart(1)}  ${rpm === null ? '' : String(rpm).padStart(5) + ' rpm'}` };
      });
      const w = Math.max(...lines.map((l) => ctx.measureText(l.text).width)) + 30, h = 18 * lines.length + 8;
      ctx.fillStyle = '#0b0b0fd9'; ctx.fillRect(8, 8, w, h);
      lines.forEach(({ run, text }, k) => {
        const y = 8 + 13 + k * 18;
        ctx.fillStyle = run.colour;
        ctx.beginPath(); ctx.arc(20, y, run.best ? 5 : 4, 0, 7); ctx.fill();
        ctx.fillStyle = '#e8e8f0'; ctx.fillText(text, 30, y);
      });
      ctx.restore();
    }

    function drawMap() {
      if (!state.map) fitMap();
      const before = segKey;
      segment();
      if (segKey !== before && before !== null) updateClock();   // a new stretch: the clock back to 0
      const { ctx, width, height } = setupCanvas(mapCanvas, mapHeight());
      ctx.clearRect(0, 0, width, height);
      const order = runs.filter((r) => state.visible.has(r.id) && !r.best && r !== runs[state.focus]);
      const drawLine = (run, lw, alpha, halo) => {
        ctx.beginPath();
        run.x.forEach((x, k) => {
          const [px, py] = toScreen(x, run.y[k], width, height, run.z ? run.z[k] : null);
          if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        });
        if (halo) {
          ctx.strokeStyle = halo; ctx.lineWidth = lw + 3; ctx.stroke();
        }
        ctx.strokeStyle = run.colour;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = lw;
        ctx.stroke();
        ctx.globalAlpha = 1;
      };
      if (view.on) ground(ctx, width, height);
      order.forEach((r) => drawLine(r, 1.2, 0.45));
      if (state.visible.has(best.id)) drawLine(best, 3, 1, '#ffffffaa');
      const focusRun = runs[state.focus];
      if (state.visible.has(focusRun.id)) {
        if (show.lossColour && !solo && !focusRun.best) lossLine(ctx, focusRun, width, height);
        else drawLine(focusRun, 2, 1, '#000000');
      }

      // Start, finish, corners.
      ctx.font = 'bold 11px system-ui, sans-serif';
      const mark = (d, text, colour) => {
        const [px, py] = toScreen(interp(best.d, best.x, d), interp(best.d, best.y, d), width, height);
        ctx.fillStyle = colour;
        ctx.beginPath(); ctx.arc(px, py, 4, 0, 7); ctx.fill();
        ctx.fillStyle = '#ddd';
        ctx.fillText(text, px + 6, py - 6);
      };
      // Sectors: a bar across the road at each limit, the name beside the
      // middle of each sector (on the left of the road).
      const across = (d) => {
        const p0 = toScreen(interp(best.d, best.x, Math.max(0, d - 5)), interp(best.d, best.y, Math.max(0, d - 5)), width, height);
        const p1 = toScreen(interp(best.d, best.x, Math.min(L, d + 5)), interp(best.d, best.y, Math.min(L, d + 5)), width, height);
        const [px, py] = toScreen(interp(best.d, best.x, d), interp(best.d, best.y, d), width, height);
        const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
        return { px, py, nx: -(p1[1] - p0[1]) / len, ny: (p1[0] - p0[0]) / len };
      };
      for (let k = 1; k < nSectors && show.sectors; k++) {
        const { px, py, nx, ny } = across(sectorAt(k));
        ctx.strokeStyle = '#3ee6d0'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(px - nx * 9, py - ny * 9); ctx.lineTo(px + nx * 9, py + ny * 9); ctx.stroke();
      }
      ctx.save();
      ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let k = 0; k < nSectors && show.sectors; k++) {
        const { px, py, nx, ny } = across((sectorAt(k) + sectorAt(k + 1)) / 2);
        const x = px - nx * 18, y = py - ny * 18;
        ctx.fillStyle = '#0b0b0fcc'; ctx.fillRect(x - 12, y - 8, 24, 16);
        ctx.fillStyle = '#3ee6d0'; ctx.fillText(`S${k + 1}`, x, y);
      }
      // Stretches: named once the map is zoomed in close enough to read them.
      if (show.stretches && state.map.scale >= 0.9) {
        ctx.font = '10px system-ui, sans-serif'; ctx.fillStyle = '#8a8aa0';
        for (const c of data.corners || []) {
          if (!c.stretch) continue;
          const { px, py, nx, ny } = across(c.apex);
          ctx.fillText(c.name, px + nx * 14, py + ny * 14);
        }
      }
      ctx.restore();
      // Braking points: where each run starts braking or lifting for each corner.
      if (show.brakes) {
        for (const r of runs) {
          if (!state.visible.has(r.id)) continue;
          (data.corners || []).forEach((c, k) => {
            const w = ((data.cornerRuns || {})[r.id] || [])[k];
            if (!c.number || !w || w.kind === 'flat') return;
            const [px, py] = toScreen(interp(r.d, r.x, w.brake), interp(r.d, r.y, w.brake), width, height);
            ctx.fillStyle = r.colour; ctx.strokeStyle = w.kind === 'brake' ? '#ff4a3d' : '#ffb020'; ctx.lineWidth = 2;
            ctx.fillRect(px - 3.5, py - 3.5, 7, 7); ctx.strokeRect(px - 3.5, py - 3.5, 7, 7);
          });
        }
      }
      mark(0, t('start'), '#3ddc84');
      mark(L, t('finish'), '#ff6b6b');
      (data.corners || []).forEach((c) => { if (c.number) mark(c.apex, c.name, '#9b7bff'); });
      // Off the road (two wheels or more): orange dots.
      for (const r of show.events ? runs : []) {
        if (!state.visible.has(r.id) || !r.off) continue;
        ctx.fillStyle = '#ff9f1c';
        for (let i = 0; i < r.off.length; i += 2) {
          if (r.off[i] < 0.5) continue;
          const [px, py] = toScreen(r.x[i], r.y[i], width, height);
          ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
        }
      }
      // Contacts: red rings, bigger when harder; spills: blue drops.
      for (const r of show.events ? runs : []) {
        if (!state.visible.has(r.id)) continue;
        for (const [d, dv] of r.hits || []) {
          const [px, py] = toScreen(interp(r.d, r.x, d), interp(r.d, r.y, d), width, height);
          ctx.fillStyle = '#ff4a3d33'; ctx.strokeStyle = '#ff4a3d'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(px, py, Math.min(16, 3 + dv / 2), 0, 7); ctx.fill(); ctx.stroke();
        }
        for (const [d, ml] of r.spills || []) {
          const [px, py] = toScreen(interp(r.d, r.x, d), interp(r.d, r.y, d), width, height);
          const size = 2.5 + Math.sqrt(ml);
          ctx.fillStyle = '#50aaff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(px, py - size * 2.2);
          ctx.quadraticCurveTo(px + size * 1.2, py - size * 0.4, px, py + size * 0.6);
          ctx.quadraticCurveTo(px - size * 1.2, py - size * 0.4, px, py - size * 2.2);
          ctx.fill(); ctx.stroke();
        }
      }
      // Jumps: a triangle where the car landed, green when the landing gave
      // 10 km/h or more, grey for little, red when it cost; the detailed
      // run's gain written beside it.
      for (const r of show.jumps ? runs : []) {
        if (!state.visible.has(r.id)) continue;
        const detailed = r === runs[state.focus];
        for (const [d, gain] of r.jumps || []) {
          const [px, py] = toScreen(interp(r.d, r.x, d), interp(r.d, r.y, d), width, height);
          ctx.fillStyle = gain >= 10 ? '#3ddc84' : gain <= -2 ? '#ff4a3d' : '#9a9aac';
          ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(px, py - 7); ctx.lineTo(px + 6, py + 4); ctx.lineTo(px - 6, py + 4); ctx.closePath();
          ctx.fill(); ctx.stroke();
          if (detailed) {
            ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            ctx.lineWidth = 3; ctx.strokeStyle = '#000';
            const label = `${gain >= 0 ? '+' : '−'}${Math.abs(gain).toFixed(0)}`;
            ctx.strokeText(label, px + 8, py); ctx.fillText(label, px + 8, py);
          }
        }
      }
      for (const r of runs) {
        if (!state.visible.has(r.id)) continue;
        for (const m of r.marks || []) {
          const [px, py] = toScreen(interp(r.d, r.x, m), interp(r.d, r.y, m), width, height);
          ctx.fillStyle = r.colour; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(px, py - 9); ctx.lineTo(px + 6, py); ctx.lineTo(px, py + 9); ctx.lineTo(px - 6, py);
          ctx.closePath(); ctx.fill(); ctx.stroke();
        }
      }

      // Hovered place.
      if (state.hoverD !== null) {
        for (const run of [best, runs[state.focus]]) {
          const [px, py] = toScreen(interp(run.d, run.x, state.hoverD), interp(run.d, run.y, state.hoverD),
            width, height);
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(px, py, 6, 0, 7); ctx.stroke();
        }
      }

      // Ghosts.
      if (state.time > 0) {
        for (const run of runs) {
          if (!state.visible.has(run.id)) continue;
          const p = ghostAt(run);
          const [px, py] = toScreen(p.x, p.y, width, height, p.z);
          ctx.fillStyle = run.colour;
          ctx.strokeStyle = '#000';
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(px, py, run.best ? 7 : 5.5, 0, 7); ctx.fill(); ctx.stroke();
        }
        readout(ctx);
      }
    }

    // Wheel zoom and drag on the map.
    let viewTimer = null;
    mapCanvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      clearTimeout(viewTimer);
      viewTimer = setTimeout(saveView, 400);
      const rect = mapCanvas.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      const k = e.deltaY < 0 ? 1.25 : 0.8;
      if (view.on) {                                   // 3D: about the point under the mouse
        const w = pick(mx, my, rect.width, rect.height);
        state.map.scale *= k;
        if (w) pin(w, mx, my, rect.width, rect.height);
        drawMap();
        return;
      }
      const wx = state.map.cx + (mx - rect.width / 2) / state.map.scale;
      const wy = state.map.cy - (my - rect.height / 2) / state.map.scale;
      state.map.scale *= k;
      state.map.cx = wx - (mx - rect.width / 2) / state.map.scale;
      state.map.cy = wy + (my - rect.height / 2) / state.map.scale;
      drawMap();
    }, { passive: false });
    let dragging = null;
    mapCanvas.addEventListener('mousedown', (e) => {
      dragging = { x: e.clientX, y: e.clientY, turn: view.on && (e.button === 2 || e.shiftKey) };
      if (view.on) {
        // 3D: the point grabbed, to turn about it or to keep it under the mouse.
        const rect = mapCanvas.getBoundingClientRect();
        dragging.sx = e.clientX - rect.left; dragging.sy = e.clientY - rect.top;
        dragging.w = pick(dragging.sx, dragging.sy, rect.width, rect.height);
      }
    });
    mapCanvas.addEventListener('contextmenu', (e) => { if (view.on) e.preventDefault(); });
    window.addEventListener('mouseup', () => { if (dragging) saveView(); dragging = null; }, { signal });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const mx = e.clientX - dragging.x, my = e.clientY - dragging.y;
      const rect = mapCanvas.getBoundingClientRect();
      if (dragging.turn) {
        view.yaw += mx * 0.008;
        view.pitch = Math.max(0, Math.min(1.3, view.pitch - my * 0.005));
        if (dragging.w) pin(dragging.w, dragging.sx, dragging.sy, rect.width, rect.height);   // about the point grabbed
      } else if (view.on && dragging.w) {
        pin(dragging.w, e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);  // the point grabbed follows the mouse
      } else if (view.on) {
        // Along the turned and tilted ground.
        const X = -mx / state.map.scale, Y = my / state.map.scale / Math.max(0.3, Math.cos(view.pitch));
        const c = Math.cos(view.yaw), sn = Math.sin(view.yaw);
        state.map.cx += X * c + Y * sn;
        state.map.cy += -X * sn + Y * c;
      } else {
        state.map.cx -= mx / state.map.scale;
        state.map.cy += my / state.map.scale;
      }
      dragging.x = e.clientX; dragging.y = e.clientY;
      drawMap();
    }, { signal });
    mapCanvas.addEventListener('dblclick', () => {
      try { localStorage.removeItem(viewKey); } catch (e) { /* private window */ }
      fitMap(); drawMap();
    });

    // ---- charts along the road ----------------------------------------------

    const PAD = { l: 62, r: 12, t: 10, b: 24 };

    function axes(ctx, width, height, y0, y1, yUnit, yFormat = (v) => v.toFixed(0), cornerNames = true) {
      const [d0, d1] = state.zoom;
      const X = (d) => PAD.l + (d - d0) / (d1 - d0) * (width - PAD.l - PAD.r);
      const Y = (v) => height - PAD.b - (v - y0) / (y1 - y0) * (height - PAD.t - PAD.b);
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = '#2c2c38'; ctx.fillStyle = '#9a9aae'; ctx.lineWidth = 1;
      ctx.font = '11px system-ui, sans-serif';
      const yStep = niceStep((y1 - y0) / 5);
      for (let v = Math.ceil(y0 / yStep) * yStep; v <= y1; v += yStep) {
        ctx.beginPath(); ctx.moveTo(PAD.l, Y(v)); ctx.lineTo(width - PAD.r, Y(v)); ctx.stroke();
        ctx.fillText(yFormat(v) + (yUnit ? ' ' + yUnit : ''), 4, Y(v) + 4);
      }
      const xStep = niceStep((d1 - d0) / 8);
      for (let d = Math.ceil(d0 / xStep) * xStep; d <= d1; d += xStep) {
        ctx.beginPath(); ctx.moveTo(X(d), PAD.t); ctx.lineTo(X(d), height - PAD.b); ctx.stroke();
        ctx.fillText(xStep < 1000 ? `${(d / 1000).toFixed(1)} km` : `${(d / 1000).toFixed(0)} km`,
          X(d) + 3, height - 8);
      }
      // Sector limits and names (under the corners').
      ctx.save();
      ctx.font = '10px system-ui, sans-serif';
      for (let k = 0; k < nSectors && show.sectors; k++) {
        const a = sectorAt(k), b = sectorAt(k + 1);
        if (k && a >= d0 && a <= d1) {
          ctx.strokeStyle = '#1f4a46'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(X(a), PAD.t); ctx.lineTo(X(a), height - PAD.b); ctx.stroke();
        }
        const mid = (Math.max(a, d0) + Math.min(b, d1)) / 2;
        if (cornerNames && b > d0 && a < d1) { ctx.fillStyle = '#2f8f86'; ctx.fillText(`S${k + 1}`, X(mid) - 7, PAD.t + 22); }
      }
      ctx.restore();
      // Corner limits and names.
      ctx.save();
      for (const c of data.corners || []) {
        if (c.stretch && !show.stretches) continue;
        if (c.stretch && c.start >= d0 && c.start <= d1) {        // stretches: a fainter limit, named when zoomed in
          ctx.strokeStyle = '#26232f'; ctx.setLineDash([2, 4]);
          ctx.beginPath(); ctx.moveTo(X(c.start), PAD.t); ctx.lineTo(X(c.start), height - PAD.b); ctx.stroke();
          ctx.setLineDash([]);
          if (cornerNames && d1 - d0 < 2500) { ctx.fillStyle = '#6a6a80'; ctx.fillText(c.name, X(c.apex) - 6, PAD.t + 10); }
          continue;
        }
        if (!c.number || c.apex < d0 || c.apex > d1) continue;
        ctx.strokeStyle = '#3a3150'; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(X(c.start), PAD.t); ctx.lineTo(X(c.start), height - PAD.b); ctx.stroke();
        ctx.setLineDash([]);
        if (cornerNames) { ctx.fillStyle = '#9b7bff'; ctx.fillText(c.name, X(c.apex) - 8, PAD.t + 10); }
      }
      ctx.restore();
      return { X, Y };
    }

    function niceStep(raw) {
      const p = Math.pow(10, Math.floor(Math.log10(raw)));
      const n = raw / p;
      return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p;
    }

    function inZoom(run, fn) {
      const [d0, d1] = state.zoom;
      const i0 = Math.max(0, bisect(run.d, d0) - 1), i1 = Math.min(run.d.length - 1, bisect(run.d, d1) + 1);
      for (let i = i0; i <= i1; i++) fn(i);
    }

    function lineOf(ctx, run, X, Y, ys, lw, alpha, halo) {
      ctx.beginPath();
      let first = true;
      inZoom(run, (i) => {
        const px = X(run.d[i]), py = Y(ys[i]);
        if (first) { ctx.moveTo(px, py); first = false; } else ctx.lineTo(px, py);
      });
      if (halo) { ctx.strokeStyle = halo; ctx.lineWidth = lw + 3; ctx.stroke(); }
      ctx.strokeStyle = run.colour; ctx.lineWidth = lw; ctx.globalAlpha = alpha; ctx.stroke(); ctx.globalAlpha = 1;
    }

    function shown() {
      const focus = runs[state.focus];
      const others = runs.filter((r) => state.visible.has(r.id) && r !== focus && !r.best);
      return { others, focus, showFocus: state.visible.has(focus.id), showBest: state.visible.has(best.id) };
    }

    function hoverLine(ctx, X, height) {
      if (state.hoverD === null || state.hoverD < state.zoom[0] || state.hoverD > state.zoom[1]) return;
      ctx.strokeStyle = '#ffffff88'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X(state.hoverD), PAD.t); ctx.lineTo(X(state.hoverD), height - PAD.b); ctx.stroke();
    }

    function drawSpeed() {
      const { ctx, width, height } = setupCanvas(speedCanvas, 300);
      const top = Math.max(...runs.map((r) => Math.max(...r.v))) * 1.08;
      const { X, Y } = axes(ctx, width, height, 0, top, data.speedUnit || 'km/h');
      if (data.threshold) {
        ctx.strokeStyle = '#ff6b6b88'; ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.moveTo(PAD.l, Y(data.threshold)); ctx.lineTo(width - PAD.r, Y(data.threshold));
        ctx.stroke(); ctx.setLineDash([]);
      }
      const { others, focus, showFocus, showBest } = shown();
      others.forEach((r) => lineOf(ctx, r, X, Y, r.v, 1, 0.45));
      if (showBest) lineOf(ctx, best, X, Y, best.v, 2.4, 1, '#ffffff88');
      if (showFocus && !focus.best) lineOf(ctx, focus, X, Y, focus.v, 1.8, 1, '#000000');
      // Moments marked with the hotkey: a flag in the run's colour.
      for (const r of runs) {
        if (!state.visible.has(r.id)) continue;
        for (const m of r.marks || []) {
          if (m < state.zoom[0] || m > state.zoom[1]) continue;
          const px = X(m), py = Y(interp(r.d, r.v, m));
          ctx.strokeStyle = r.colour; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - 22); ctx.stroke();
          ctx.fillStyle = r.colour;
          ctx.beginPath(); ctx.moveTo(px, py - 22); ctx.lineTo(px + 10, py - 18); ctx.lineTo(px, py - 14); ctx.fill();
        }
      }
      hoverLine(ctx, X, height);
      if (selecting) {
        ctx.fillStyle = '#9b7bff33';
        ctx.fillRect(Math.min(selecting.a, selecting.b), PAD.t, Math.abs(selecting.b - selecting.a),
          height - PAD.t - PAD.b);
      }
    }

    function drawGap() {
      if (solo) return;
      const { ctx, width, height } = setupCanvas(gapCanvas, 200);
      const vis = runs.filter((r) => state.visible.has(r.id) && !r.best);
      let lo = 0, hi = 0.5;
      vis.forEach((r) => inZoom(r, (i) => { lo = Math.min(lo, r.gap[i]); hi = Math.max(hi, r.gap[i]); }));
      const span = hi - lo;
      const { X, Y } = axes(ctx, width, height, lo - span * 0.05, hi + span * 0.08, 's', (v) => v.toFixed(1));
      ctx.strokeStyle = best.colour; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(PAD.l, Y(0)); ctx.lineTo(width - PAD.r, Y(0)); ctx.stroke();
      vis.forEach((r) => lineOf(ctx, r, X, Y, r.gap, r === runs[state.focus] ? 2 : 1, r === runs[state.focus] ? 1 : .5));
      hoverLine(ctx, X, height);
    }

    // The water cup: % left along the road (gaps where no cup ran), spills.
    function drawCup() {
      if (!hasCup) return;
      const { ctx, width, height } = setupCanvas(cupCanvas, 180);
      const vis = runs.filter((r) => state.visible.has(r.id) && r.cup);
      let lo = 100;
      vis.forEach((r) => inZoom(r, (i) => { if (r.cup[i] !== null) lo = Math.min(lo, r.cup[i]); }));
      lo = Math.max(0, Math.floor((lo - 5) / 10) * 10);
      const { X, Y } = axes(ctx, width, height, lo, 101, '%', (v) => v.toFixed(0), false);
      const focus = runs[state.focus];
      const line = (r, lw, alpha, halo) => {
        ctx.beginPath();
        let open = false;
        inZoom(r, (i) => {
          const v = r.cup[i];
          if (v === null || v === undefined) { open = false; return; }
          // Steps: the level holds until the next spill.
          if (!open) { ctx.moveTo(X(r.d[i]), Y(v)); open = true; } else { ctx.lineTo(X(r.d[i]), Y(r.cup[i - 1])); ctx.lineTo(X(r.d[i]), Y(v)); }
        });
        if (halo) { ctx.strokeStyle = halo; ctx.lineWidth = lw + 3; ctx.stroke(); }
        ctx.strokeStyle = r.colour; ctx.lineWidth = lw; ctx.globalAlpha = alpha; ctx.stroke(); ctx.globalAlpha = 1;
      };
      vis.filter((r) => r !== focus && !r.best).forEach((r) => line(r, 1.4, 0.9));
      if (best.cup && state.visible.has(best.id)) line(best, 2.4, 1, '#ffffff88');
      if (focus.cup && !focus.best && state.visible.has(focus.id)) line(focus, 1.8, 1, '#000000');
      ctx.font = '10px system-ui, sans-serif';
      for (const r of vis) {
        for (const [d, ml] of r.spills || []) {
          if (d < state.zoom[0] || d > state.zoom[1]) continue;
          const v = r.cup[Math.min(r.cup.length - 1, bisect(r.d, d) + 1)];
          if (v === null || v === undefined) continue;
          const px = X(d), py = Y(v);
          ctx.fillStyle = r.colour; ctx.strokeStyle = '#ff4a3d'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(px, py, 2 + Math.sqrt(ml), 0, 7); ctx.fill(); ctx.stroke();
          if (r === focus && ml >= 2) { ctx.fillStyle = '#e8e8f0'; ctx.fillText(`-${ml.toFixed(ml < 10 ? 1 : 0)}`, px + 5, py + 12); }
        }
      }
      hoverLine(ctx, X, height);
    }

    // Nitrous by the game's power level, in the dashboard's default colours.
    const NOS_LEVELS = ['#3ee6d0', '#ffb000', '#ff4a3d'];
    function drawPedals() {
      const rows = [['thr', '#2ca02c', t('throttle')], ['brk', '#d62728', t('brake')]];
      if (runs.some((r) => r.hb)) rows.push(['hb', '#ff9f1c', t('handbrake')], ['nos', '#3ee6d0', t('nitrous')]);
      if (runs.some((r) => r.spin)) rows.push(['spin', '#f5e663', t('wheelspin')]);
      const rowH = rows.length > 2 ? 11 : 18, block = rows.length * (rowH + 3);
      const { ctx, width, height } = setupCanvas(pedalCanvas, (solo ? 1 : 2) * block + 50);
      const { X } = axes(ctx, width, height, 0, 1, '', () => '', false);
      const focus = runs[state.focus];
      const lanes = solo ? [[best, 10]] : [[best, 10], [focus, 10 + block + 12]];
      // Labels in the left margin: smaller type when a language's words are long.
      let size = 10;
      ctx.font = `${size}px system-ui, sans-serif`;
      const widest = Math.max(...rows.map(([, , name]) => ctx.measureText(name).width));
      if (widest > PAD.l - 16) size = Math.max(7, Math.floor(size * (PAD.l - 16) / widest));
      ctx.font = `${size}px system-ui, sans-serif`;
      for (const [run, y] of lanes) {
        if (!run.thr) continue;
        rows.forEach(([key, colour, name], k) => {
          const vals = run[key], yy = y + k * (rowH + 3);
          ctx.fillStyle = '#9a9aae';
          ctx.fillText(name, 4, yy + rowH - 2);
          if (!vals) return;
          ctx.fillStyle = colour;
          inZoom(run, (i) => {
            if (i + 1 >= run.d.length || vals[i] < 0.5) return;
            if (key === 'nos') ctx.fillStyle = NOS_LEVELS[vals[i] >= 1.6 ? 2 : vals[i] >= 1.2 ? 1 : 0];
            const x0 = X(run.d[i]);
            ctx.fillRect(x0, yy, Math.max(1, X(run.d[i + 1]) - x0), rowH);
          });
        });
        ctx.fillStyle = run.colour;
        ctx.fillRect(PAD.l - 10, y, 6, block - 3);
      }
      if (!best.thr) {
        ctx.fillStyle = '#9a9aae'; ctx.fillText(t('no pedal data in these logs'), width / 2 - 60, height / 2);
      }
      hoverLine(ctx, X, height);
    }

    // A signed value along the road, best run and detailed run.
    function drawSigned(canvas, key, lo, hi, unit, format) {
      const { ctx, width, height } = setupCanvas(canvas, 160);
      const { X, Y } = axes(ctx, width, height, lo, hi, unit, format, false);
      ctx.strokeStyle = '#4a4a58'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(PAD.l, Y(0)); ctx.lineTo(width - PAD.r, Y(0)); ctx.stroke();
      const { focus, showFocus, showBest } = shown();
      if (showBest && best[key]) lineOf(ctx, best, X, Y, best[key], 2, 1, '#ffffff88');
      if (showFocus && !focus.best && focus[key]) lineOf(ctx, focus, X, Y, focus[key], 1.6, 1, '#000000');
      hoverLine(ctx, X, height);
    }
    function drawGear() {
      if (!hasGear || !show.gear) return;
      const { ctx, width, height } = setupCanvas(gearCanvas, 130);
      const top = Math.max(...runs.filter((r) => r.gear).map((r) => Math.max(...r.gear)));
      const { X, Y } = axes(ctx, width, height, 0.5, top + 0.5, '', (v) => v.toFixed(0), false);
      const steps = (r, lw, halo) => {
        if (!r.gear) return;
        ctx.beginPath();
        let first = true;
        inZoom(r, (i) => {
          if (first) { ctx.moveTo(X(r.d[i]), Y(r.gear[i])); first = false; return; }
          ctx.lineTo(X(r.d[i]), Y(r.gear[i - 1])); ctx.lineTo(X(r.d[i]), Y(r.gear[i]));
        });
        if (halo) { ctx.strokeStyle = halo; ctx.lineWidth = lw + 3; ctx.stroke(); }
        ctx.strokeStyle = r.colour; ctx.lineWidth = lw; ctx.stroke();
      };
      const { focus, showFocus, showBest } = shown();
      if (showBest) steps(best, 2, '#ffffff88');
      if (showFocus && !focus.best) steps(focus, 1.6, '#000000');
      hoverLine(ctx, X, height);
    }
    function drawSteer() {
      if (hasSteer) drawSigned(steerCanvas, 'steer', -1.05, 1.05, '',
        (v) => (Math.abs(v) < 1e-9 ? '0' : `${v > 0 ? t('R') : t('L')} ${Math.abs(v).toFixed(1)}`));
    }
    function drawSlip() {
      if (!hasSlip) return;
      let top = 5;
      for (const r of [best, runs[state.focus]]) {
        if (r.slip) inZoom(r, (i) => { top = Math.max(top, Math.abs(r.slip[i])); });
      }
      top = Math.min(90, top * 1.1);
      drawSigned(slipCanvas, 'slip', -top, top, '°', (v) => v.toFixed(0));
    }

    // Hover, tooltip, drag to zoom.
    let selecting = null;
    function chartD(canvas, clientX) {
      const rect = canvas.getBoundingClientRect();
      const [d0, d1] = state.zoom;
      const f = (clientX - rect.left - PAD.l) / (rect.width - PAD.l - PAD.r);
      return Math.min(d1, Math.max(d0, d0 + f * (d1 - d0)));
    }
    for (const canvas of [speedCanvas, gapCanvas, gearCanvas, cupCanvas, pedalCanvas, steerCanvas, slipCanvas]) {
      canvas.addEventListener('mousemove', (e) => {
        state.hoverD = chartD(canvas, e.clientX);
        if (selecting && canvas === speedCanvas) {
          selecting.b = e.clientX - canvas.getBoundingClientRect().left;
        }
        showTip(e);
        drawAlong();
        drawMap();
      });
      canvas.addEventListener('mouseleave', () => {
        state.hoverD = null; tip.style.display = 'none'; drawAlong(); drawMap();
      });
      canvas.addEventListener('dblclick', () => { state.zoom = [0, L]; drawAlong(); });
    }
    speedCanvas.addEventListener('mousedown', (e) => {
      const x = e.clientX - speedCanvas.getBoundingClientRect().left;
      selecting = { a: x, b: x, d: chartD(speedCanvas, e.clientX) };
    });
    window.addEventListener('mouseup', (e) => {
      if (!selecting) return;
      const d2 = chartD(speedCanvas, e.clientX);
      if (Math.abs(selecting.b - selecting.a) > 8) {
        state.zoom = [Math.min(selecting.d, d2), Math.max(selecting.d, d2)];
      }
      selecting = null;
      drawAlong();
    }, { signal });

    function showTip(e) {
      const d = state.hoverD;
      const lines = [`${(d / 1000).toFixed(3)} km`];
      const list = runs.filter((r) => state.visible.has(r.id));
      for (const r of list) {
        const v = interp(r.d, r.v, d), g = interp(r.d, r.gap, d);
        const w = r.cup ? r.cup[Math.min(r.cup.length - 1, bisect(r.d, d))] : null;
        lines.push({ r, text: `${r.label.padEnd(16)} ${v.toFixed(0).padStart(3)} ${data.speedUnit || 'km/h'}  ${r.best ? ' ' + t('best') : signed(g)}`
          + (w !== null && w !== undefined ? `  💧${w}%` : '') });
      }
      tip.replaceChildren(...lines.map((l) => typeof l === 'string' ? el('div', {}, l)
        : el('div', { style: `color:${l.r.colour}` }, l.text)));
      tip.style.display = 'block';
      const x = e.clientX + 16, y = e.clientY + 12;
      tip.style.left = Math.min(x, window.innerWidth - tip.offsetWidth - 8) + 'px';
      tip.style.top = Math.min(y, window.innerHeight - tip.offsetHeight - 8) + 'px';
    }

    // Charts hidden by the Show menu are not drawn (a hidden canvas has no width).
    function drawAlong() {
      if (show.speed) drawSpeed();
      if (show.gap) drawGap();
      drawGear();
      if (show.cup) drawCup();
      if (show.pedals) drawPedals();
      if (show.steer) drawSteer();
      if (show.slip) drawSlip();
    }

    // ---- ghosts -------------------------------------------------------------

    let last = null;
    function tick(now) {
      if (!state.playing) return;
      const end = segment().max;
      if (last !== null) state.time = Math.min(end, state.time + (now - last) / 1000 * state.speed);
      last = now;
      updateClock();
      drawMap();
      if (state.time >= end) { setPlaying(false); return; }
      requestAnimationFrame(tick);
    }
    function setPlaying(on) {
      state.playing = on;
      playButton.textContent = on ? '❚❚ ' + t('pause') : '▶ ' + t('play');
      if (on) {
        if (state.time >= segment().max) state.time = 0;
        last = null;
        requestAnimationFrame(tick);
      } else updateClock();
    }
    function updateClock() {
      const s = segment();
      clock.textContent = fmt(state.time);
      slider.value = Math.round(state.time * 100);
      // Live gaps: where each ghost is, against the best run at that place
      // (both counted from the start of the stretch).
      runs.forEach((run, i) => {
        const { gap } = runRows[i];
        if (state.time <= 0) { gap.textContent = run.best ? t('best') : signed(run.time - best.time); return; }
        const done = state.time >= s.len[run.id];
        if (run.best) { gap.textContent = done ? t('finished') : '—'; return; }
        const p = ghostAt(run);
        gap.textContent = done ? signed(s.len[run.id] - s.len[best.id])
          : signed(state.time - (interp(best.d, best.t, p.d) - s.off[best.id]));
      });
    }
    playButton.addEventListener('click', () => setPlaying(!state.playing));
    speedSelect.addEventListener('change', () => { state.speed = Number(speedSelect.value); });
    slider.addEventListener('input', () => { state.time = slider.value / 100; updateClock(); drawMap(); });

    // ---- corners and sectors ------------------------------------------------

    function drawCorners() {
      const focus = runs[state.focus];
      const rows = (data.cornerRuns || {})[focus.id];
      if (!rows || !data.corners) {
        cornersBox.replaceChildren(el('h2', {}, t('Corners')), el('div', { class: 'note' }, t('No corner data.')));
        return;
      }
      const bestRows = data.cornerRuns[best.id];
      if (solo) { soloCorners(rows); return; }
      const extra = rows.some((w) => w.slipMax !== null && w.slipMax !== undefined);
      const reg = show.consistency && runs.length >= 3, fast = show.fastest;
      const spreadOf = (k) => {
        const ts = runs.map((r) => data.cornerRuns[r.id][k].time);
        const mean = ts.reduce((a, b) => a + b, 0) / ts.length;
        return Math.sqrt(ts.reduce((a, b) => a + (b - mean) ** 2, 0) / ts.length);
      };
      const spreads = reg ? data.corners.map((_, k) => spreadOf(k)) : [];
      const worst = Math.max(0.01, ...spreads);
      const tail = (k) => [
        ...(reg ? [el('td', { style: `background: rgba(255,107,107,${(0.1 + 0.6 * spreads[k] / worst).toFixed(2)})` }, '±' + spreads[k].toFixed(2))] : []),
        ...(fast ? [el('td', { title: fastestOf[k].run.label },
          el('span', { class: 'sw', style: `display:inline-block;vertical-align:middle;background:${fastestOf[k].run.colour}` }))] : []),
      ];
      const head = el('tr', {}, ...[t('corner'), 'km', t('best: braking'), t('entry'), t('apex'), t('exit'),
        t('{run}: braking', { run: focus.label }), t('entry'), t('apex'), t('exit'), t('apex line')]
        .concat(extra ? [t('slip, best → this'), t('handbrake')] : [], [t('time lost')], reg ? [t('regularity')] : [],
          fast ? [t('fastest')] : [])
        .map((h) => el('th', {}, h)));
      const gearOf = (w) => (show.gear && w.gear ? el('span', { class: 'gear', title: t('gear at the apex') }, ` ⚙${w.gear}`) : null);
      const extraCells = (b, r) => {
        if (!extra) return [];
        const yn = (v) => (v === null || v === undefined ? '—' : v ? t('yes') : t('no'));
        const deg = (v) => (v === null || v === undefined ? '—' : `${v.toFixed(0)}°`);
        return [el('td', {}, `${deg(b.slipMax)} → ${deg(r.slipMax)}`), el('td', {}, `${yn(b.handbrake)} → ${yn(r.handbrake)}`)];
      };
      const body = data.corners.map((c, k) => {
        if (c.stretch && !show.stretches) return null;
        const b = bestRows[k], r = rows[k];
        const lost = r.time - b.time;
        const tone = lost >= 0.2 ? 'lost2' : lost >= 0.05 ? 'lost1' : lost <= -0.05 ? 'gain' : '';
        if (!c.number) {
          // The start, or a stretch (its lowest speed in the apex column).
          const low = c.stretch;
          return el('tr', zoomOn(c), el('td', { class: low ? 'dim' : '' }, `${c.name} ${low ? c.label : ''}`.trim()),
            el('td', {}, `${(c.start / 1000).toFixed(2)}–${(c.end / 1000).toFixed(2)}`), el('td'),
            el('td', {}, b.entry.toFixed(0)), el('td', {}, low ? b.apex.toFixed(0) : ''), el('td', {}, b.exit.toFixed(0)), el('td'),
            el('td', {}, signed(r.entry - b.entry, 0)), el('td', {}, low ? signed(r.apex - b.apex, 0) : ''),
            el('td', {}, signed(r.exit - b.exit, 0)), el('td'),
            ...(extra ? [el('td'), el('td')] : []), el('td', { class: tone }, signed(lost)), ...tail(k));
        }
        const brakeText = (w, ref) => {
          // w.kind: 'brake' or 'lift' (lifting off), 'flat' (flat out).
          const kind = { brake: t('brake'), lift: t('lift') }[w.kind] || w.kind;
          if (w.kind === 'flat') return t('flat out');
          if (!ref) return t('{kind} at km {km}', { kind, km: (w.brake / 1000).toFixed(2) });
          if (ref.kind === 'flat') return kind;
          const dm = ref.brake - w.brake, m = Math.abs(dm).toFixed(0);
          return Math.abs(dm) < 3 ? t('same') : dm > 0 ? t('{m} m earlier', { m }) : t('{m} m later', { m });
        };
        const m = Math.abs(r.inside).toFixed(1);
        const line = Math.abs(r.inside) < 0.5 ? t('same') : r.inside > 0 ? t('{m} m tighter', { m }) : t('{m} m wider', { m });
        return el('tr', zoomOn(c),
        el('td', {}, `${c.name} ${c.label}`), el('td', {}, (c.apex / 1000).toFixed(2)), el('td', {}, brakeText(b)),
        el('td', {}, b.entry.toFixed(0)), el('td', {}, b.apex.toFixed(0), gearOf(b)), el('td', {}, b.exit.toFixed(0)),
        el('td', {}, brakeText(r, b)), el('td', {}, signed(r.entry - b.entry, 0)),
        el('td', {}, signed(r.apex - b.apex, 0), gearOf(r)), el('td', {}, signed(r.exit - b.exit, 0)), el('td', {}, line),
        ...extraCells(b, r), el('td', { class: tone }, signed(lost)), ...tail(k));
      });
      const total = rows.reduce((s, r, k) => s + r.time - bestRows[k].time, 0);
      const costly = data.corners.map((c, k) => ({ c, lost: rows[k].time - bestRows[k].time }))
        .filter((x) => x.lost >= 0.05).sort((a, b) => b.lost - a.lost).slice(0, 5);
      cornersBox.replaceChildren(
        el('h2', {}, t('Corners: {run} against the best run ({best})', { run: focus.label, best: best.label })),
        ...(costly.length ? [el('ul', { class: 'advice' }, ...costly.map((x) =>
          el('li', {}, `${x.c.name}${x.c.number ? ' (' + x.c.label + ')' : ''}: ${signed(x.lost)} s`)))] : []),
        el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, head), el('tbody', {}, ...body.filter(Boolean),
          el('tr', {}, el('td', { colspan: extra ? 13 : 11 }, t('all corners')), el('td', {}, signed(total)),
            ...(reg ? [el('td')] : []), ...(fast ? [el('td')] : []))))),
        el('div', { class: 'note' }, t('Click a corner to zoom on it, in the charts and on the map.')
          + (reg ? ' ' + t('Regularity: how much the time of each corner varies between the runs (redder: less regular).') : '')
          + (fast ? ' ' + t('Fastest: the run with the best time through each corner or stretch.') : '')),
      );
    }

    // A row of the corners table: a click zooms on its stretch of road.
    function zoomOn(c) {
      return { style: 'cursor:pointer', title: t('click: zoom on this corner'),
        onclick: () => { state.zoom = [Math.max(0, c.start), Math.min(L, c.end)]; drawAlong(); zoomMapOn(c); } };
    }

    // One run: how it took each corner, nothing to compare it with.
    function soloCorners(rows) {
      const extra = rows.some((w) => w.slipMax !== null && w.slipMax !== undefined);
      const yn = (v) => (v === null || v === undefined ? '—' : v ? t('yes') : t('no'));
      const deg = (v) => (v === null || v === undefined ? '—' : `${v.toFixed(0)}°`);
      const head = el('tr', {}, ...[t('corner'), 'km', t('braking'), t('entry'), t('apex'), t('exit')]
        .concat(extra ? [t('slip'), t('handbrake')] : []).map((h) => el('th', {}, h)));
      const body = data.corners.map((c, k) => {
        if (c.stretch && !show.stretches) return null;
        const w = rows[k];
        if (!c.number) {
          return el('tr', zoomOn(c), el('td', { class: c.stretch ? 'dim' : '' }, `${c.name} ${c.stretch ? c.label : ''}`.trim()),
            el('td', {}, `${(c.start / 1000).toFixed(2)}–${(c.end / 1000).toFixed(2)}`), el('td'),
            el('td', {}, w.entry.toFixed(0)), el('td', {}, c.stretch ? w.apex.toFixed(0) : ''), el('td', {}, w.exit.toFixed(0)),
            ...(extra ? [el('td'), el('td')] : []));
        }
        const kind = { brake: t('brake'), lift: t('lift') }[w.kind] || w.kind;
        const brake = w.kind === 'flat' ? t('flat out') : t('{kind} at km {km}', { kind, km: (w.brake / 1000).toFixed(2) });
        return el('tr', zoomOn(c), el('td', {}, `${c.name} ${c.label}`), el('td', {}, (c.apex / 1000).toFixed(2)), el('td', {}, brake),
        el('td', {}, w.entry.toFixed(0)), el('td', {}, w.apex.toFixed(0), show.gear && w.gear ? el('span', { class: 'gear' }, ` ⚙${w.gear}`) : null),
        el('td', {}, w.exit.toFixed(0)),
        ...(extra ? [el('td', {}, deg(w.slipMax)), el('td', {}, yn(w.handbrake))] : []));
      }).filter(Boolean);
      cornersBox.replaceChildren(el('h2', {}, t('Corners: {run}', { run: runs[0].label })),
        el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, head), el('tbody', {}, ...body))),
        el('div', { class: 'note' }, t('Speeds at the entry, apex and exit of each corner. Click a corner to zoom on it, in the charts and on the map.')));
    }

    function zoomMapOn(c) {
      const d0 = c.number ? Math.max(0, c.apex - 250) : Math.max(0, c.start - 50), d1 = c.number ? Math.min(L, c.apex + 200) : Math.min(L, c.end + 50);
      zoomMapTo(d0, d1);
    }
    function zoomMapTo(d0, d1) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < best.d.length; i++) {
        if (best.d[i] < d0 || best.d[i] > d1) continue;
        minX = Math.min(minX, best.x[i]); maxX = Math.max(maxX, best.x[i]);
        minY = Math.min(minY, best.y[i]); maxY = Math.max(maxY, best.y[i]);
      }
      const width = mapCanvas.clientWidth, height = mapHeight();
      state.map = { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2,
        scale: 0.8 * Math.min(width / (maxX - minX || 1), height / (maxY - minY || 1)) };
      drawMap();
    }

    function drawSectors() {
      if (!data.sectors) return;
      const s = data.sectors;
      const head = el('tr', {}, el('th', {}, t('run')), ...s.best.map((_, k) => el('th', {
        style: 'cursor:pointer', title: t('click: zoom on this sector'),
        onclick: () => { state.zoom = [sectorAt(k), sectorAt(k + 1)]; drawAlong(); zoomMapTo(Math.max(0, sectorAt(k) - 30), Math.min(L, sectorAt(k + 1) + 30)); },
      }, `S${k + 1}`)),
        el('th', {}, t('total')));
      const rows = runs.map((run) => el('tr', {}, el('td', { style: `color:${run.colour}` }, run.label),
        ...s.times[run.id].map((t, k) => el('td', { class: !solo && Math.abs(t - s.best[k]) < 1e-6 ? 'best' : '' },
          t.toFixed(2))),
        el('td', { class: run.best && !solo ? 'best' : '' }, fmt(run.time))));
      const spread = s.best.map((_, k) => {
        const col = runs.map((r) => s.times[r.id][k]);
        const mean = col.reduce((a, b) => a + b, 0) / col.length;
        return Math.sqrt(col.reduce((a, b) => a + (b - mean) ** 2, 0) / col.length);
      });
      const worst = Math.max(...spread) || 1;
      sectorsBox.replaceChildren(el('table', {}, el('thead', {}, head), el('tbody', {}, ...rows,
        !solo && el('tr', {}, el('td', {}, t('best sectors')), ...s.best.map((t) => el('td', { class: 'best' }, t.toFixed(2))),
          el('td', { class: 'best' }, fmt(ideal))),
        !solo && el('tr', {}, el('td', {}, t('regularity')), ...spread.map((v) => el('td', {
          style: `background: rgba(255,107,107,${(0.1 + 0.6 * v / worst).toFixed(2)})` }, '±' + v.toFixed(2))),
        el('td')))),
        el('div', { class: 'note' }, (solo ? t('Course cut in {n} equal parts.', { n: s.best.length })
          : t('Course cut in {n} equal parts. Green: best of each sector. ', { n: s.best.length }))
          + ' ' + t('The sectors are marked on the map (turquoise) and in the charts; click S1, S2… to zoom on one.') + ' '
          + (solo ? '' : t('Regularity: how much the sector time varies between the runs (redder: less regular).'))));
    }

    function refreshFocus() {
      runRows.forEach(({ row }, i) => row.classList.toggle('focus', i === state.focus));
      drawCorners();
      drawAlong();
      drawMap();
    }

    function drawAll() { drawAlong(); drawMap(); }

    function applyShow() {
      for (const [k, box] of Object.entries(cards)) if (box) box.style.display = show[k] ? '' : 'none';
      drawCorners();
      if (show.map) drawMap();
      drawAlong();
    }

    // Standing starts: from moving off to 100 and 200 km/h and to 400 m.
    function drawLaunches() {
      if (!hasLaunch) return;
      const list = runs.filter((r) => r.launch);
      const keys = ['t100', 't200', 't400'];
      const bestOf = Object.fromEntries(keys.map((k) => [k, Math.min(...list.map((r) => r.launch[k] ?? Infinity))]));
      launchBox.replaceChildren(el('table', {},
        el('thead', {}, el('tr', {}, ...[t('run'), '0–100 km/h', '0–200 km/h', '0–400 m'].map((h) => el('th', {}, h)))),
        el('tbody', {}, ...list.map((r) => el('tr', {}, el('td', { style: `color:${r.colour}` }, r.label),
          ...keys.map((k) => el('td', { class: list.length > 1 && r.launch[k] === bestOf[k] ? 'best' : '' },
            r.launch[k] === null || r.launch[k] === undefined ? '—' : r.launch[k].toFixed(2) + ' s')))))),
        el('div', { class: 'note' }, t('From the last moment standing still. The game\'s world is not at real scale: '
          + 'these times compare runs with each other, not with a real car.')));
    }

    // The jumps, run by run: the same jump of each run (landings within 40 m
    // of each other along the road), the speed it gained; best in green.
    function drawJumps() {
      if (!hasJumps) return;
      const list = runs.filter((r) => r.jumps && r.jumps.length);
      const all = list.flatMap((r) => r.jumps.map(([d]) => d)).sort((a, b) => a - b);
      const spots = [];
      for (const d of all) {
        const last = spots[spots.length - 1];
        if (last && d - last.end <= 40) { last.end = d; last.n++; } else spots.push({ start: d, end: d, n: 1 });
      }
      const cell = (r, sp) => {
        const j = r.jumps.filter(([d]) => d >= sp.start - 1 && d <= sp.end + 1);
        return j.length ? j.reduce((a, b) => (b[1] > a[1] ? b : a)) : null;
      };
      jumpBox.replaceChildren(el('table', {},
        el('thead', {}, el('tr', {}, el('th', {}, t('at')), ...list.map((r) => el('th', { style: `color:${r.colour}` }, r.label)))),
        el('tbody', {}, ...spots.map((sp) => {
          const cells = list.map((r) => cell(r, sp));
          const best = Math.max(...cells.filter(Boolean).map((c) => c[1]));
          return el('tr', {}, el('td', {}, `${Math.round((sp.start + sp.end) / 2)} m`),
            ...cells.map((c) => el('td', { class: c && cells.filter(Boolean).length > 1 && c[1] === best ? 'best' : '',
              title: c ? t('{s} s in the air', { s: c[2].toFixed(2) }) : '' },
            c ? `${c[1] >= 0 ? '+' : '−'}${Math.abs(c[1]).toFixed(1)} km/h` : '—')));
        }))),
        el('div', { class: 'note' }, t('The speed gained on landing (from just before the wheels touch down to just after), '
          + 'for each landing after 0.15 s or more in the air; hover for the time in the air. On the map, triangles: green '
          + 'for 10 km/h or more, red when the landing cost speed.')));
    }

    // Each chart's card (and the map's): its picture as a PNG file, with the
    // course and the card's title over it, for sharing.
    const fileSlug = (text) => String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50);
    function saveImage(box, heading) {
      const canvases = [...box.querySelectorAll('canvas')].filter((c) => c.width && c.offsetParent !== null);
      if (!canvases.length) return;
      const ratio = window.devicePixelRatio || 1, pad = Math.round(12 * ratio), head = Math.round(34 * ratio);
      const width = Math.max(...canvases.map((c) => c.width)) + 2 * pad;
      const height = head + canvases.reduce((sum, c) => sum + c.height + pad, 0) + pad;
      const out = document.createElement('canvas');
      out.width = width; out.height = height;
      const g = out.getContext('2d');
      g.fillStyle = '#121218'; g.fillRect(0, 0, width, height);
      g.fillStyle = '#e8e8f0'; g.font = `bold ${Math.round(14 * ratio)}px system-ui, sans-serif`;
      g.textBaseline = 'middle';
      g.fillText(`${data.title || ''} — ${heading}`, pad, head / 2 + pad / 2);
      g.fillStyle = '#8a8aa0'; g.textAlign = 'right'; g.font = `${Math.round(11 * ratio)}px system-ui, sans-serif`;
      g.fillText('Overspeed Companion', width - pad, head / 2 + pad / 2);
      let y = head + pad / 2;
      for (const c of canvases) {
        g.fillStyle = '#0b0b0f'; g.fillRect(pad, y, c.width, c.height);
        g.drawImage(c, pad, y);
        y += c.height + pad;
      }
      out.toBlob((blob) => {
        if (!blob) return;
        const a = el('a', { href: URL.createObjectURL(blob), download: `overspeed_${fileSlug(data.title)}_${fileSlug(heading)}.png` });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }, 'image/png');
    }
    for (const box of Object.values(cards)) {
      const h2 = box && box.querySelector('h2');
      if (!h2 || !box.querySelector('canvas')) continue;
      const heading = h2.textContent;
      const b = el('button', { class: 'png', title: t('Save this picture as a PNG file') }, 'PNG');
      b.addEventListener('click', (e) => { e.stopPropagation(); saveImage(box, heading); });
      h2.append(b);
    }

    // Keys: Space plays or pauses the ghosts, the arrows step 1 s (Shift:
    // 0.1 s), Home goes back to the start, F shows the whole course.
    window.addEventListener('keydown', (e) => {
      const target = e.target;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (target && (target.isContentEditable || /^(TEXTAREA|SELECT)$/.test(target.tagName)
        || (target.tagName === 'INPUT' && !['checkbox', 'range', 'radio'].includes(target.type)))) return;
      if (!cards.map || cards.map.style.display === 'none') return;
      const step = (dt) => {
        state.time = Math.max(0, Math.min(segment().max, state.time + dt));
        updateClock(); drawMap();
      };
      if (e.code === 'Space') {
        if (target && target.tagName === 'BUTTON') return;   // the button itself
        e.preventDefault();
        setPlaying(!state.playing);
      } else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
        if (target && target.type === 'range') return;          // the slider moves itself
        e.preventDefault();
        step((e.code === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 0.1 : 1));
      } else if (e.code === 'Home') {
        e.preventDefault();
        if (state.playing) setPlaying(false);
        state.time = 0; updateClock(); drawMap();
      } else if (e.code === 'KeyF') {
        try { localStorage.removeItem(viewKey); } catch (err) { /* private window */ }
        state.zoom = [0, L];
        fitMap(); drawAll();
      }
    }, { signal });

    window.addEventListener('resize', () => { state.map = null; drawAll(); }, { signal });
    drawSectors();
    drawLaunches();
    drawJumps();
    refreshFocus();
    applyShow();
    updateClock();
  }

  const api = { render };
  if (typeof window !== 'undefined') window.OCReport = api;
})();
