// The minimap of a race: the track seen from above (north up), the car, and
// the ghost of the best lap on this track with this car, where it was at
// this lap time; under it, the gap to the ghost in metres along the track
// and in seconds (+ behind it). The track's shape is the path of a lap
// driven before (or of this lap so far, the first time); everything comes
// from the feed's position and race progress (see OC.ghostData in main.js).
'use strict';

OC.minimap = (() => {
  const W = 180, H = 204, MAP = 180, PAD = 12;
  const FONT = '"DejaVu Sans Mono", Consolas, monospace';
  const mini = {};
  let el = null, canvas = null, g = null;
  let fit = { path: null, n: 0 };

  // North up: world x east, y north; the path fitted in the square.
  function fitTo(path) {
    const pts = path.filter(Boolean);
    if (fit.path === path && fit.n === pts.length) return fit;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const k = (MAP - 2 * PAD) / Math.max(x1 - x0, y1 - y0, 50);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    fit = { path, n: pts.length, map: (x, y) => [MAP / 2 + (x - cx) * k, MAP / 2 - (y - cy) * k] };
    return fit;
  }

  function line(path, f) {
    g.beginPath();
    let pen = false;
    for (const p of path) {
      if (!p) { pen = false; continue; }
      const [x, y] = f.map(p[0], p[1]);
      if (pen) g.lineTo(x, y); else g.moveTo(x, y);
      pen = true;
    }
  }

  function label(s, x, colour, size, align) {
    g.fillStyle = colour;
    g.font = `bold ${size}px ${FONT}`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillText(s, x, MAP + 12);
  }

  mini.render = (d) => {
    if (!el) return;
    const s = OC.settings;
    const shown = s.minimapVisible && s.dashVisible && (d ? OC.dashShown() : s.panelOpen);
    el.style.display = shown ? 'block' : 'none';
    if (!shown) return;
    g.clearRect(0, 0, W, H);
    if (!d || d.path.filter(Boolean).length < 2) {
      label('MINIMAP', W / 2, '#9a9aac', 12, 'center');
      g.fillStyle = '#3e3e4a';
      g.font = `10px ${FONT}`;
      g.textAlign = 'center';
      g.fillText(OC.t('races only'), W / 2, MAP / 2);
      return;
    }
    const f = fitTo(d.path);
    // The track: a wide dark band, a thinner line on it; the start line.
    g.lineJoin = 'round'; g.lineCap = 'round';
    line(d.path, f); g.strokeStyle = '#23232c'; g.lineWidth = 7; g.stroke();
    line(d.path, f); g.strokeStyle = '#4a4a58'; g.lineWidth = 2; g.stroke();
    const p0 = d.path.find(Boolean);
    if (d.lap && p0) {
      const [sx, sy] = f.map(p0[0], p0[1]);
      g.fillStyle = '#efefe8'; g.fillRect(sx - 2, sy - 2, 4, 4);
    }
    // The ghost: a purple dot with a halo.
    if (d.ghost) {
      const [gx, gy] = f.map(d.ghost[0], d.ghost[1]);
      g.beginPath(); g.arc(gx, gy, 7, 0, 2 * Math.PI); g.fillStyle = 'rgba(194,123,255,0.25)'; g.fill();
      g.beginPath(); g.arc(gx, gy, 4, 0, 2 * Math.PI); g.fillStyle = '#c27bff'; g.fill();
    }
    // The car: a green arrow along its heading (yaw from +x, anticlockwise).
    const [cx, cy] = f.map(d.car[0], d.car[1]);
    const a = d.car[2], ux = Math.cos(a), uy = -Math.sin(a);
    g.beginPath();
    g.moveTo(cx + ux * 8, cy + uy * 8);
    g.lineTo(cx - ux * 5 - uy * 5, cy - uy * 5 + ux * 5);
    g.lineTo(cx - ux * 2, cy - uy * 2);
    g.lineTo(cx - ux * 5 + uy * 5, cy - uy * 5 - ux * 5);
    g.closePath();
    g.fillStyle = '#6dff8e'; g.fill();
    g.strokeStyle = '#07090b'; g.lineWidth = 1; g.stroke();
    // The gap: + when behind the ghost (amber), - ahead (green).
    if (d.ghost && d.gapM != null) {
      const colour = d.gapM > 0 ? '#ffb000' : '#6dff8e';
      label('GHOST', 8, '#3e6b49', 9, 'left');
      label(`${d.gapM > 0 ? '+' : d.gapM < 0 ? '−' : '±'}${Math.abs(d.gapM)} m`, 112, colour, 13, 'right');
      if (d.gapS != null) label(`${d.gapS > 0 ? '+' : d.gapS < 0 ? '−' : '±'}${Math.abs(d.gapS).toFixed(2)}`, W - 8, colour, 13, 'right');
    } else label(d.lap ? 'GHOST —' : OC.t('no ghost yet'), W / 2, '#9a9aac', 10, 'center');
  };

  mini.create = (root) => {
    el = document.createElement('div');
    el.className = 'oc-minimap';
    canvas = document.createElement('canvas');
    el.appendChild(canvas);
    root.appendChild(el);
    g = canvas.getContext('2d');
    mini.applyLayout();
    OC.makeDraggable(el, 'minimapPos', () => OC.settings.dashLocked, null);
  };

  mini.applyLayout = () => {
    if (!el) return;
    const s = OC.clamp(OC.settings.dashScale, 25, 400) / 100, dpr = window.devicePixelRatio || 1;
    canvas.style.width = `${W * s}px`;
    canvas.style.height = `${H * s}px`;
    canvas.width = Math.round(W * s * dpr);
    canvas.height = Math.round(H * s * dpr);
    g.setTransform(s * dpr, 0, 0, s * dpr, 0, 0);
    el.style.opacity = OC.clamp(OC.settings.dashOpacity, 20, 100) / 100;
    OC.placeAt(el, OC.settings.minimapPos, [40, 480]);
  };

  OC.onChange((changes) => {
    if (['dashScale', 'dashOpacity', 'minimapPos', 'minimapVisible'].some((k) => k in changes)) mini.applyLayout();
  });

  return mini;
})();
