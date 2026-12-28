// Shared state of the content scripts: settings (saved in the extension's
// storage) and small helpers. Every content script adds to `OC`.
'use strict';

var OC = globalThis.OC || {};
globalThis.OC = OC;

OC.api = globalThis.browser ?? globalThis.chrome;

// False once the add-on was reloaded or updated: this page's old copy can no
// longer reach the extension ("Extension context invalidated"), and stops.
OC.alive = () => { try { return !!OC.api.runtime.id; } catch (e) { return false; } };

OC.DEFAULTS = {
  // Chime
  armed: true,               // the chime rings above the threshold
  activateKmh: 216,          // starts at or above this speed
  deactivateKmh: 212,        // stops (after the current cycle) at or below this speed
  volume: 0.65,
  customSound: null,         // { name, data: base64 WAV/OGG/MP3 } chosen by the player
  // Views: dashboard and panel shown or not
  dashVisible: true,
  // Shown only while the player drives (no menus, pause, replays, Photo Mode,
  // nor the site's page before Play), and only in the modes ticked here.
  dashAuto: true,
  dashModes: { roam: true, circuit: true, sprint: true, drag: true, drift: true, streetx: true, url: true,
    outrun: true, canyon: true, dyno: true },
  panelOpen: true,
  dashScale: 100,            // percent
  dashMode: 'normal',        // 'normal', 'luxe' (the trip computer's line: clock, compass, average…)
                             // or 'track' (a race car's: shift lights, lap times, live delta)
  dashGauges: 'always',      // 'always', or 'replace': only while the game's own speedometer is hidden (feed hud.gaugesHidden)
  dashOpacity: 95,           // percent
  nightDim: 30,              // percent, 0 = off
  nosDecimals: 1,            // decimals on the nitrous stock, 1 to 3
  nosPoints: false,          // nitrous stock in game points (1 bottle = 1500) instead of bottles
  units: 'kmh',              // speeds shown in 'kmh' or 'mph' (stored in km/h)
  lang: 'auto',              // the panel and analysis language (OC.LANGS), 'auto' = the browser's
  // Dashboard colours: 'red', 'amber', 'green' or 'turquoise'. overspeed = the
  // speed while the chime rings, and the OVERSPEED lamp.
  // rpm = the tachometer's bars, rpmRed = past the red line (or the best
  // shift, revBands), rpmLimit = its last two bars before the engine's
  // limit, rpmLow = under the peak torque (revBands).
  colors: { speed: 'green', overspeed: 'turquoise', gear: 'amber', nos: 'turquoise', nos14: 'amber', nos17: 'red',
    rpm: 'green', rpmRed: 'amber', rpmLimit: 'red', rpmLow: 'blue' },
  revBands: true,            // rev counter from car-info's torque curve: rpmLow under the peak torque, rpmRed from the best shift
  dashLocked: false,
  dashPos: null,             // [x, y] in pixels from the top-left corner
  panelPos: null,
  // IMPACT lamp
  // 'game': the hits the game itself puts on a wall or a car (impactWith),
  // 'hits': our own guess with a threshold (older feeds), 'any': any
  // contact, 'off': never lit.
  impactLamp: 'game',
  impactThreshold: 6.0,      // m/s, 'hits' mode
  ignoreBumps: true,         // landings and bumps do not light it
  // Logging
  autoLog: true,             // each race, start to finish
  logKeep: 20,               // own logs kept (oldest deleted)
  logHz: 20,                 // lines per second at most
  carName: '',               // the car's name in the logs; empty = the game's model name
  logCarInfo: false,         // the car's sheet (car-info: its tuning) in the logs
  launchAlert: true,         // a banner when the launch bug of online races is seen (content/launch.js)
  // Minimap of the races, with the best lap's ghost (content/minimap.js)
  minimapVisible: true,
  minimapPos: null,
  // Water cup (content/cup.js)
  cupVisible: true,
  cupRaces: { circuit: true, sprint: true, drag: false, drift: true, streetx: true, url: true, outrun: true, canyon: true },
  cupBunta: false,           // one spill ends the run
  cupFreeboard: 8,           // mm between the water and the rim, 2 to 30: less is harder
  cupPos: null,
  cupScale: null,            // percent; null: the dashboard's size (as before 3.2.3)
  // Panel: the tab shown ('' = all folded) and the parts folded inside the tabs
  panelTab: 'dash',
  folded: { dashView: false, dashColours: true, dashGauges: false, dashGhosts: true, logRec: false, logShare: true },
  // Hotkeys (KeyboardEvent.code). The game sees them too: keys it does not use.
  keys: { chime: 'PageUp', logging: 'PageDown', test: 'Pause', view: 'Delete', mark: 'ScrollLock', cup: '' },
};

// Where the dashboard can be shown (dashModes): free roam, the game's race
// kinds (race.kind) and the canyon runs.
OC.DASH_MODES = ['roam', 'circuit', 'sprint', 'drag', 'drift', 'streetx', 'url', 'outrun', 'canyon', 'dyno'];

OC.settings = JSON.parse(JSON.stringify(OC.DEFAULTS));
OC.listeners = [];

OC.loadSettings = async function () {
  const stored = (await OC.api.storage.local.get('settings')).settings || {};
  Object.assign(OC.settings, stored);
  OC.settings.keys = Object.assign({}, OC.DEFAULTS.keys, stored.keys || {});
  // A key new in this version, already taken by the player: left unset.
  for (const [action, code] of Object.entries(OC.DEFAULTS.keys)) {
    if (!(stored.keys || {})[action] && Object.entries(stored.keys || {}).some(([a, k]) => a !== action && k === code)) {
      OC.settings.keys[action] = '';
    }
  }
  OC.settings.folded = Object.assign({}, OC.DEFAULTS.folded, stored.folded || {});
  OC.settings.colors = Object.assign({}, OC.DEFAULTS.colors, stored.colors || {});
  OC.settings.cupRaces = Object.assign({}, OC.DEFAULTS.cupRaces, stored.cupRaces || {});
  OC.settings.dashModes = Object.assign({}, OC.DEFAULTS.dashModes, stored.dashModes || {});
};

let saveTimer = null;
OC.set = function (changes) {
  Object.assign(OC.settings, changes);
  OC.listeners.forEach((fn) => fn(changes));
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { if (OC.alive()) OC.api.storage.local.set({ settings: OC.settings }).catch(() => {}); }, 300);
};

OC.onChange = function (fn) { OC.listeners.push(fn); };

// "PageUp" -> "Page Up", "KeyK" -> "K", "Digit5" -> "5"
OC.keyLabel = function (code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code.replace(/([a-z])([A-Z])/g, '$1 $2');
};

// Keys taken by U2Revived (the game's controls, the site's F6-F12) or by the
// browser, or that type something: refused as hotkeys.
OC.isReservedKey = function (code) {
  return /^F([1-9]|1[0-2])$/.test(code) || /^(Key|Digit|Numpad|Arrow)/.test(code)
    || ['Escape', 'Tab', 'Enter', 'Space', 'Backspace', 'Home', 'End', 'Insert',
        'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight',
        'MetaLeft', 'MetaRight', 'CapsLock', 'NumLock', 'PrintScreen', 'ContextMenu',
        'Comma', 'Period', 'Slash', 'Semicolon', 'Quote', 'BracketLeft', 'BracketRight',
        'Backslash', 'Minus', 'Equal', 'Backquote'].includes(code);
};
OC.FREE_KEYS = 'Page Up, Page Down, Pause, Delete, Scroll Lock';

OC.clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Wheelspin and locking, m/s, from the game's slipLong (the tyre's speed over
// the ground's, along the wheel: positive spinning, negative locked). Sliding
// sideways is slipLat's, so a drift or a slide is not wheelspin. Wheelspin:
// the driven wheel spinning most (by car-info's rearShare; rear-wheel drive
// until known); locking: the wheel locked most. Wheels in the air don't count.
OC.wheelSlip = (m, rearShare = 1) => {
  const w = (m && m.wheels) || {}, sl = w.slipLong || [], ground = w.ground || [];
  const driven = [rearShare < 0.8, rearShare < 0.8, rearShare > 0.2, rearShare > 0.2];
  let spin = 0, lock = 0;
  for (let k = 0; k < 4; k++) {
    if (ground[k] === false) continue;
    const v = Number(sl[k]) || 0;
    if (driven[k]) spin = Math.max(spin, v);
    lock = Math.max(lock, -v);
  }
  return { spin, lock };
};
// The SLIP lamp's rule (the analysis's too): a tyre grips best slipping a
// little faster than the road, so wheelspin counts from 15 % of the car's
// speed, and at least 1.5 m/s (a standing start, a burnout).
OC.carInfo = null;                   // the feed's last car-info (for the speed log)
OC.engine = null;                    // OC.engineOf(car-info): peak torque, best shifts
OC.nitrousMax = null;                // from car-info: 2 with nitrous fitted, 0 without
OC.rearShare = 1;                    // from car-info; rear-wheel drive until known
OC.SPIN_MIN = 1.5;
OC.SPIN_RATIO = 0.15;
OC.spinning = (spin, speed) => spin >= Math.max(OC.SPIN_MIN, OC.SPIN_RATIO * (speed || 0));

OC.MPH = 1.609344;           // km per mile
OC.mph = () => OC.settings.units === 'mph';
OC.unitLabel = () => (OC.mph() ? 'mph' : 'km/h');
// A speed in km/h, in the unit shown.
OC.toUnit = (kmh) => (OC.mph() ? kmh / OC.MPH : kmh);

OC.stamp = function (date) {
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} `
    + `${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}.${p(date.getMilliseconds(), 3)}`;
};

// The car's name written in the logs: the player's name for it, or the
// game's model name, or '' while unknown.
// The engine from car-info's torque curve (9 points, idle to the most the
// engine turns, turbo in): { peak, peakTorque, power, powerRpm, shift }.
// The curve is drawn smooth through its points (Catmull-Rom) and read every
// 10 rpm. shift[g - 1]: the rpm to leave gear g for gear g + 1, where the
// wheels get more torque in the next gear (torque × ratio, the final drive
// being the same); the end of the curve when they never do. Nitrous scales
// the whole curve, so it does not move these points. null without a curve.
OC.engineOf = function (info) {
  const c = info && info.curve;
  if (!c || !Array.isArray(c.rpm) || !Array.isArray(c.torque) || c.rpm.length < 3 || c.rpm.length !== c.torque.length) return null;
  const R = c.rpm.map(Number), T = c.torque.map(Number), n = R.length;
  if (![...R, ...T].every(Number.isFinite) || R.some((r, i) => i && r <= R[i - 1]) || Math.max(...T) <= 0) return null;
  const tq = (r) => {
    if (r <= R[0]) return T[0];
    if (r >= R[n - 1]) return T[n - 1];
    let i = 0;
    while (r > R[i + 1]) i++;
    const u = (r - R[i]) / (R[i + 1] - R[i]);
    const p0 = T[Math.max(0, i - 1)], p1 = T[i], p2 = T[i + 1], p3 = T[Math.min(n - 1, i + 2)];
    return Math.max(0, p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0))));
  };
  let peak = R[0], peakTorque = -1, powerRpm = R[0], power = -1;
  for (let r = R[0]; r <= R[n - 1]; r += 10) {
    const t = tq(r), w = t * r * Math.PI / 30;
    if (t > peakTorque) { peakTorque = t; peak = r; }
    if (w > power) { power = w; powerRpm = r; }
  }
  const g = (Array.isArray(info.gearRatios) ? info.gearRatios : []).map(Number).filter((x) => x > 0);
  const shift = [];
  for (let k = 0; k + 1 < g.length; k++) {
    const drop = g[k + 1] / g[k];
    let at = R[n - 1];
    for (let r = peak; r <= R[n - 1]; r += 10) {
      if (tq(r * drop) * g[k + 1] > tq(r) * g[k]) { at = r; break; }
    }
    shift.push(at);
  }
  return { peak, peakTorque, power, powerRpm, shift };
};

OC.carName = function (model) {
  const own = String(OC.settings.carName || '').trim();
  return (own || String(model || '').trim()).replace(/[\t\n\r]/g, ' ').slice(0, 40);
};
