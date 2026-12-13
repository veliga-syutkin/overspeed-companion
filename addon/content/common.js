// Shared state of the content scripts: settings (saved in the extension's
// storage) and small helpers. Every content script adds to `OC`.
'use strict';

var OC = globalThis.OC || {};
globalThis.OC = OC;

OC.api = globalThis.browser ?? globalThis.chrome;

OC.DEFAULTS = {
  // Chime
  armed: true,               // the chime rings above the threshold
  activateKmh: 216,          // starts at or above this speed
  deactivateKmh: 212,        // stops (after the current cycle) at or below this speed
  volume: 0.65,
  customSound: null,         // { name, data: base64 WAV/OGG/MP3 } chosen by the player
  // Views: dashboard and panel shown or not
  dashVisible: true,
  panelOpen: true,
  dashScale: 100,            // percent
  dashOpacity: 95,           // percent
  nightDim: 30,              // percent, 0 = off
  nosDecimals: 1,            // decimals on the nitrous stock, 1 to 3
  units: 'kmh',              // speeds shown in 'kmh' or 'mph' (stored in km/h)
  lang: 'auto',              // the panel and analysis language (OC.LANGS), 'auto' = the browser's
  // Dashboard colours: 'red', 'amber', 'green' or 'turquoise'. overspeed = the
  // speed while the chime rings, and the OVERSPEED lamp.
  colors: { speed: 'green', overspeed: 'turquoise', gear: 'amber', nos: 'turquoise', nos14: 'amber', nos17: 'red' },
  dashLocked: false,
  dashPos: null,             // [x, y] in pixels from the top-left corner
  panelPos: null,
  // IMPACT lamp
  impactMode: 'normal',      // 'normal' (hits) or 'sensitive' (any contact)
  impactThreshold: 6.0,      // m/s, normal mode
  ignoreBumps: true,         // landings and bumps do not light it
  // Logging
  autoLog: true,             // each race, start to finish
  logKeep: 20,               // own logs kept (oldest deleted)
  logHz: 20,                 // lines per second at most
  carName: '',               // the car's name in the logs; empty = the game's model name
  // Panel sections folded
  folded: { chime: false, dash: false, logs: false, keys: true },
  // Hotkeys (KeyboardEvent.code). The game sees them too: keys it does not use.
  keys: { chime: 'PageUp', logging: 'PageDown', test: 'Pause', view: 'Delete', mark: 'ScrollLock' },
};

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
};

let saveTimer = null;
OC.set = function (changes) {
  Object.assign(OC.settings, changes);
  OC.listeners.forEach((fn) => fn(changes));
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => OC.api.storage.local.set({ settings: OC.settings }), 300);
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
OC.carName = function (model) {
  const own = String(OC.settings.carName || '').trim();
  return (own || String(model || '').trim()).replace(/[\t\n\r]/g, ' ').slice(0, 40);
};
