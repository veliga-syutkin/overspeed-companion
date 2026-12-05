// Overspeed Companion — the history of one of your courses: every run
// session after session (a session is a day), your record, each session's
// best sectors put together, and how regular you are, sector by sector.
//
// OCHistory.render(element, course): course as stored by engine.js (the
// same format as courses.json of the Python tools). Plain DOM and canvas.
'use strict';

(function () {
  const COLOURS = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f',
    '#bcbd22', '#17becf'];
  const t = OC.t, tn = OC.tn;
  const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;

  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') node.className = v;
      else if (k === 'style') node.style.cssText = v;
      else node.setAttribute(k, v);
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  const median = (xs) => {
    const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  function chart(days, tip) {
    const canvas = el('canvas', { class: 'och-chart' });
    const points = [];          // { x, y, run, day } in CSS pixels
    const draw = () => {
      const W = canvas.clientWidth || 900, H = 300, dpr = window.devicePixelRatio || 1;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      canvas.style.height = `${H}px`;
      const g = canvas.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const all = days.flatMap(([, runs]) => runs.map((r) => r.time));
      const ideals = days.map(([, runs]) => OCEngine.ideal(runs));
      let lo = Math.min(...all, ...ideals), hi = Math.max(...all);
      const pad = Math.max(0.5, (hi - lo) * 0.08);
      lo -= pad; hi += pad;
      const n = all.length;
      const L = 64, R = 16, T = 14, B = 44;
      const X = (i) => L + (n > 1 ? (i + 0.5) * (W - L - R) / n : (W - L - R) / 2);
      const Y = (t) => T + (hi - t) / (hi - lo) * (H - T - B);
      // Grid and time axis.
      g.font = '11px system-ui, sans-serif';
      g.fillStyle = '#9a9aae';
      g.strokeStyle = '#2c2c38';
      g.lineWidth = 1;
      const step = [0.5, 1, 2, 5, 10, 20, 30, 60].find((s) => (hi - lo) / s <= 6) || 120;
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) {
        g.beginPath(); g.moveTo(L, Y(t)); g.lineTo(W - R, Y(t)); g.stroke();
        g.fillText(fmt(t), L - 6, Y(t));
      }
      // Sessions.
      points.length = 0;
      let i = 0, best = Infinity;
      const recordSteps = [];
      g.textAlign = 'center';
      g.textBaseline = 'top';
      days.forEach(([day, runs], k) => {
        const colour = COLOURS[k % COLOURS.length];
        const x0 = X(i) - 0.4 * (W - L - R) / Math.max(1, n), x1 = X(i + runs.length - 1) + 0.4 * (W - L - R) / Math.max(1, n);
        if (k) {
          g.strokeStyle = '#4a4a58';
          g.beginPath(); g.moveTo(X(i) - 0.5 * (W - L - R) / n, T); g.lineTo(X(i) - 0.5 * (W - L - R) / n, H - B); g.stroke();
        }
        g.strokeStyle = colour;
        g.setLineDash([6, 4]);
        g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x0, Y(ideals[k])); g.lineTo(x1, Y(ideals[k])); g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 0.6;
        g.lineWidth = 1;
        g.beginPath();
        runs.forEach((r, j) => (j ? g.lineTo(X(i + j), Y(r.time)) : g.moveTo(X(i + j), Y(r.time))));
        g.stroke();
        g.globalAlpha = 1;
        runs.forEach((r, j) => {
          const x = X(i + j), y = Y(r.time);
          g.fillStyle = colour;
          g.beginPath(); g.arc(x, y, 4, 0, 2 * Math.PI); g.fill();
          g.strokeStyle = '#000'; g.stroke();
          points.push({ x, y, run: r, day });
          if (r.time < best) { best = r.time; recordSteps.push([x, y]); }
        });
        g.fillStyle = '#9a9aae';
        g.fillText(day, (X(i) + X(i + runs.length - 1)) / 2, H - B + 8);
        g.fillText(tn('{n} run', '{n} runs', runs.length), (X(i) + X(i + runs.length - 1)) / 2, H - B + 23);
        i += runs.length;
      });
      // Record: a step line, the best time so far.
      g.strokeStyle = '#eeeef5';
      g.lineWidth = 2;
      g.beginPath();
      recordSteps.forEach(([x, y], k) => {
        if (!k) g.moveTo(x, y);
        else { g.lineTo(x, recordSteps[k - 1][1]); g.lineTo(x, y); }
      });
      g.lineTo(X(n - 1), recordSteps[recordSteps.length - 1][1]);
      g.stroke();
    };
    canvas.addEventListener('mousemove', (e) => {
      const box = canvas.getBoundingClientRect();
      const mx = e.clientX - box.left, my = e.clientY - box.top;
      let hit = null, bestD = 144;
      for (const p of points) {
        const d = (p.x - mx) ** 2 + (p.y - my) ** 2;
        if (d < bestD) { bestD = d; hit = p; }
      }
      if (!hit) { tip.style.display = 'none'; return; }
      tip.textContent = `${hit.run.date}\n${fmt(hit.run.time)}`;
      tip.style.display = 'block';
      tip.style.left = `${e.clientX + 14}px`;
      tip.style.top = `${e.clientY + 10}px`;
    });
    canvas.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
    return { canvas, draw };
  }

  function render(root, course) {
    root.replaceChildren();
    if (!course || !course.runs.length) {
      root.append(el('p', { class: 'och-dim' }, t('No run of yours on this course yet.')));
      return;
    }
    const days = OCEngine.sessions(course);
    const record = Math.min(...course.runs.map((r) => r.time));
    const tip = el('div', { class: 'och-tip' });
    root.append(
      el('h2', {}, t('History — {name}', { name: course.name })),
      el('div', { class: 'och-chips' },
        el('span', {}, `${(course.length_m / 1000).toFixed(2)} km`),
        el('span', {}, tn('{n} run', '{n} runs', course.runs.length)),
        el('span', {}, tn('{n} session', '{n} sessions', days.length)),
        el('span', {}, t('record'), ' ', el('b', {}, fmt(record)))),
      tip,
    );

    const { canvas, draw } = chart(days, tip);
    root.append(el('div', { class: 'och-card' },
      el('h3', {}, t('Every run, session after session')),
      el('p', { class: 'och-dim' }, t('Dots: your runs. Dashes: that session\'s best sectors put together. '
        + 'White line: your record so far.')),
      canvas));

    // Sessions.
    const table = el('table', {},
      el('tr', {}, ['Session', 'Runs', 'Best', 'Median', 'Best sectors together', 'Regularity']
        .map((h) => el('th', {}, t(h)))));
    for (const [day, runs] of days) {
      const times = runs.map((r) => r.time);
      const reg = OCEngine.regularity(runs);
      table.append(el('tr', {},
        el('td', {}, day), el('td', {}, runs.length), el('td', {}, fmt(Math.min(...times))),
        el('td', {}, fmt(median(times))), el('td', {}, fmt(OCEngine.ideal(runs))),
        el('td', {}, reg === null ? '—' : `±${reg.toFixed(2)} s`)));
    }

    // Regularity of each sector, session after session.
    const spreads = days.map(([, runs]) => OCEngine.sectorSpread(runs));
    const top = Math.max(0.01, ...spreads.flat().filter((v) => v !== null && v !== undefined));
    const heat = el('table', {}, el('tr', {}, el('th', {}, t('Sector')), days.map(([day]) => el('th', {}, day))));
    for (let s = 0; s < OCEngine.SECTORS; s++) {
      heat.append(el('tr', {}, el('th', {}, `S${s + 1}`), spreads.map((sp) => {
        if (!sp) return el('td', { class: 'och-dim' }, '—');
        const a = Math.min(1, sp[s] / top);
        return el('td', { style: `background: rgba(255, 107, 107, ${(0.08 + 0.6 * a).toFixed(2)})` }, sp[s].toFixed(2));
      })));
    }
    root.append(el('div', { class: 'och-two' },
      el('div', { class: 'och-card' }, el('h3', {}, t('Sessions')),
        el('p', { class: 'och-dim' }, t('Regularity: how much the sector times vary between the runs of the session '
          + '(mean spread per sector; lower is more regular).')),
        el('div', { class: 'och-scroll' }, table)),
      el('div', { class: 'och-card' }, el('h3', {}, t('Regularity of each sector (s)')),
        el('p', { class: 'och-dim' }, t('Spread of the sector time between the runs of a session: the darker, the '
          + 'less consistent you are there.')),
        el('div', { class: 'och-scroll' }, heat))));

    requestAnimationFrame(draw);
    if (render.observer) render.observer.disconnect();
    render.observer = new ResizeObserver(() => draw());
    render.observer.observe(canvas);
  }

  window.OCHistory = { render };
})();
