// The settings panel, drawn in the game's page: drag it by its title bar,
// close it with x, the toolbar button or the view hotkey.
'use strict';

OC.panel = {
  el: null, f: {}, waitingKey: null,

  create(root) {
    const el = document.createElement('div');
    el.className = 'oc-panel';
    el.innerHTML = `
      <div class="oc-title"><b>OVERSPEED COMPANION</b><span>for U2Revived</span>
        <button class="oc-x" title="Close (the toolbar button opens it again)">×</button></div>
      <div class="oc-body">
        <div class="oc-status" data-f="feed"></div>
        <div class="oc-status" data-f="speed"></div>

        <h3 data-s="chime">Chime</h3><div class="oc-sec" data-sec="chime">
        <label class="oc-row"><input type="checkbox" data-f="armed"> Chime armed</label>
        <div class="oc-row">Starts at <input type="number" min="1" max="500" data-f="activateKmh"> <span data-f="unitA"></span>,
          stops at <input type="number" min="0" max="499" data-f="deactivateKmh"> <span data-f="unitB"></span></div>
        <div class="oc-row">Volume <input type="range" min="0" max="1" step="0.01" data-f="volume"></div>
        <div class="oc-row"><button data-f="test">Test sound</button>
          <span data-f="soundName"></span>
          <button data-f="chooseSound">Choose…</button><button data-f="defaultSound">Default</button>
          <input type="file" accept="audio/*" data-f="soundFile" hidden></div>
        </div>

        <h3 data-s="dash">Dashboard</h3><div class="oc-sec" data-sec="dash">
        <label class="oc-row"><input type="checkbox" data-f="dashVisible"> Show the dashboard</label>
        <div class="oc-row">Size <input type="number" min="25" max="400" data-f="dashScale"> %
          Opacity <input type="number" min="20" max="100" data-f="dashOpacity"> %
          Night dim <input type="number" min="0" max="80" data-f="nightDim"> %</div>
        <div class="oc-row">Speed in <select data-f="units"><option value="kmh">km/h</option>
          <option value="mph">mph</option></select></div>
        <div class="oc-row">Colours: speed <select data-f="colSpeed"><option value="green">green</option><option value="amber">amber</option><option value="red">red</option><option value="turquoise">turquoise</option></select>
          overspeed <select data-f="colOverspeed" title="The speed while the chime rings, and the OVERSPEED lamp"><option value="green">green</option><option value="amber">amber</option><option value="red">red</option><option value="turquoise">turquoise</option></select>
          gear <select data-f="colGear"><option value="green">green</option><option value="amber">amber</option><option value="red">red</option><option value="turquoise">turquoise</option></select></div>
        <div class="oc-row">Nitrous stock <select data-f="nosDecimals">
          <option value="1">1.0</option><option value="2">1.00</option><option value="3">1.000</option></select></div>
        <label class="oc-row"><input type="checkbox" data-f="dashLocked"> Lock its position</label>
        <div class="oc-row">IMPACT lamp
          <label><input type="radio" name="oc-impact" value="normal" data-f="impactNormal"> hits</label>
          <label><input type="radio" name="oc-impact" value="sensitive" data-f="impactSensitive"> any contact</label></div>
        <div class="oc-row"><button data-f="resetPlaces" title="Put the dashboard and this panel back in their first place (when one is off the screen)">Reset positions</button></div>
        </div>

        <h3 data-s="logs">Logs</h3><div class="oc-sec" data-sec="logs">
        <label class="oc-row"><input type="checkbox" data-f="autoLog"> Log each race (start to finish)</label>
        <div class="oc-row">Car <input type="text" maxlength="40" data-f="carName" class="oc-wide"
          title="The car's name in your logs; your courses and their history are kept per car. Empty: the game's name for it."></div>
        <div class="oc-row">Keep my last <input type="number" min="5" max="500" data-f="logKeep"> logs,
          <select data-f="logHz" title="More lines place the braking points closer (a line every 3.5 m at 250 km/h at 20 per second), for bigger logs">
          <option value="20">20</option><option value="30">30</option><option value="60">60</option></select> lines per second</div>
        <div class="oc-row"><button data-f="logButton">Start logging</button>
          <button data-f="lastButton" title="Your latest run against your best one on the same course">Analyse last run</button>
          <button data-f="analyseButton">Analyse runs…</button>
          <button data-f="exportAllButton">Export all</button></div>
        <div class="oc-row">Another player's logs: <input type="text" placeholder="their name" maxlength="20"
          data-f="importName"> <button data-f="importButton"
          title="Log files, or their Export all zip file; several at once">Import…</button>
          <input type="file" accept=".log,.zip,text/plain,application/zip" multiple data-f="importFile" hidden></div>
        <div class="oc-note" data-f="logNote"></div>
        <div class="oc-logs" data-f="logs"></div>
        </div>

        <h3 data-s="keys">Hotkeys</h3><div class="oc-sec" data-sec="keys">
        <div class="oc-keys" data-f="keys"></div>
        <div class="oc-note" data-f="keyNote"></div>
        </div>
      </div>`;
    root.appendChild(el);
    this.el = el;
    el.querySelectorAll('[data-f]').forEach((n) => { this.f[n.dataset.f] = n; });
    el.querySelectorAll('h3[data-s]').forEach((h) => {
      h.onclick = () => OC.set({ folded: Object.assign({}, OC.settings.folded, { [h.dataset.s]: !OC.settings.folded[h.dataset.s] }) });
    });
    this.f.keyNote.textContent = `The game sees these keys too: use keys it does not use (${OC.FREE_KEYS}).`;
    this.wire();
    this.fill();
    this.applyLayout();
    OC.makeDraggable(el, 'panelPos', () => false, null, el.querySelector('.oc-title'));
  },

  wire() {
    const f = this.f, s = () => OC.settings;
    this.el.querySelector('.oc-x').onclick = () => OC.set({ panelOpen: false });
    f.armed.onchange = () => OC.set({ armed: f.armed.checked });
    const number = (key, lo, hi) => {
      f[key].onchange = () => {
        const v = OC.clamp(Math.round(Number(f[key].value) || s()[key]), lo, hi);
        f[key].value = v;
        OC.set({ [key]: v });
      };
    };
    // Chime speeds: typed in the unit shown, kept in km/h.
    const speed = (key, lo, hi) => {
      f[key].onchange = () => {
        const typed = Number(f[key].value);
        const kmh = Number.isFinite(typed) && f[key].value !== '' ? (OC.mph() ? typed * OC.MPH : typed) : s()[key];
        OC.set({ [key]: OC.clamp(Math.round(kmh * 10) / 10, lo, hi) });
      };
    };
    speed('activateKmh', 1, 800);
    speed('deactivateKmh', 0, 799);
    const step = () => (OC.mph() ? OC.MPH : 1);
    number('dashScale', 25, 400);
    number('dashOpacity', 20, 100);
    number('nightDim', 0, 80);
    number('logKeep', 5, 500);
    f.logKeep.addEventListener('change', async () => { await OC.logger.prune(); this.showLogs(); });
    f.carName.onchange = () => {
      f.carName.value = f.carName.value.replace(/[\t\n\r]/g, ' ').trim();
      OC.set({ carName: f.carName.value });
    };
    f.resetPlaces.onclick = () => OC.set({ dashPos: null, panelPos: null });
    f.activateKmh.addEventListener('change', () => {
      if (s().deactivateKmh >= s().activateKmh) OC.set({ deactivateKmh: Math.max(0, Math.round((s().activateKmh - step()) * 10) / 10) });
      this.fill();
    });
    f.deactivateKmh.addEventListener('change', () => {
      if (s().deactivateKmh >= s().activateKmh) OC.set({ deactivateKmh: Math.max(0, Math.round((s().activateKmh - step()) * 10) / 10) });
      this.fill();
    });
    f.logHz.onchange = () => OC.set({ logHz: [20, 30, 60].includes(Number(f.logHz.value)) ? Number(f.logHz.value) : 20 });
    f.units.onchange = () => OC.set({ units: f.units.value === 'mph' ? 'mph' : 'kmh' });
    for (const [field, part] of [['colSpeed', 'speed'], ['colOverspeed', 'overspeed'], ['colGear', 'gear']]) {
      f[field].onchange = () => OC.set({ colors: Object.assign({}, s().colors, { [part]: f[field].value }) });
    }
    f.volume.oninput = () => OC.set({ volume: Number(f.volume.value) });
    f.test.onclick = () => OC.chime.test();
    f.chooseSound.onclick = () => f.soundFile.click();
    f.soundFile.onchange = async () => {
      const file = f.soundFile.files[0];
      if (!file) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      OC.set({ customSound: { name: file.name, data: btoa(bin) } });
      f.soundFile.value = '';
      this.fill();
    };
    f.defaultSound.onclick = () => { OC.set({ customSound: null }); this.fill(); };
    f.dashVisible.onchange = () => OC.set({ dashVisible: f.dashVisible.checked });
    f.dashLocked.onchange = () => OC.set({ dashLocked: f.dashLocked.checked });
    f.nosDecimals.onchange = () => OC.set({ nosDecimals: Number(f.nosDecimals.value) });
    f.impactNormal.onchange = () => OC.set({ impactMode: 'normal' });
    f.impactSensitive.onchange = () => OC.set({ impactMode: 'sensitive' });
    f.autoLog.onchange = () => OC.set({ autoLog: f.autoLog.checked });
    f.logButton.onclick = () => OC.toggleLogging();
    const openAnalysis = async (last) => {
      if (OC.logger.active) await OC.logger.flush();
      OC.api.runtime.sendMessage({ type: 'open-analysis', last }).catch(() => {});
    };
    f.analyseButton.onclick = () => openAnalysis(false);
    f.lastButton.onclick = () => openAnalysis(true);
    f.exportAllButton.onclick = async () => {
      const n = await OC.logger.exportAll();
      f.logNote.textContent = n ? `${n} log${n > 1 ? 's' : ''} exported in one zip file.` : 'No log to export yet.';
    };
    f.importButton.onclick = () => f.importFile.click();
    f.importFile.onchange = async () => {
      const files = [...f.importFile.files];
      f.importFile.value = '';
      if (!files.length) return;
      f.logNote.textContent = 'Importing…';
      const name = this.playerName();
      const r = await OC.logger.importFiles(files, name);
      const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
      const parts = [];
      if (r.imported) parts.push(`${plural(r.imported, 'log')} imported${name ? ` (as ${name} unless named in the file)` : ''}`);
      if (r.skipped) parts.push(`${plural(r.skipped, 'log')} already here`);
      if (r.unnamed) parts.push(`${plural(r.unnamed, 'log')} need the player's name: type it, then import again`);
      if (r.bad) parts.push(`${plural(r.bad, 'file')} not read (not a speed log or a zip of logs)`);
      f.logNote.textContent = parts.length ? parts.join('; ') + '.' : 'No log in these files.';
      if (r.unnamed) f.importName.focus();
      else if (r.imported) f.importName.value = '';
      this.showLogs();
    };
  },

  playerName() {
    return this.f.importName.value.replace(/[^\w -]/g, '').trim().slice(0, 20);
  },

  // Put the settings into the fields.
  fill() {
    const f = this.f, s = OC.settings;
    f.armed.checked = s.armed;
    for (const k of ['activateKmh', 'deactivateKmh']) {
      if (this.el.getRootNode().activeElement !== f[k]) f[k].value = Math.round(OC.toUnit(s[k]));
    }
    f.unitA.textContent = f.unitB.textContent = OC.unitLabel();
    f.units.value = OC.mph() ? 'mph' : 'kmh';
    f.colSpeed.value = s.colors.speed;
    f.colOverspeed.value = s.colors.overspeed;
    f.colGear.value = s.colors.gear;
    f.logHz.value = String([20, 30, 60].includes(Number(s.logHz)) ? Number(s.logHz) : 20);
    for (const k of ['dashScale', 'dashOpacity', 'nightDim', 'logKeep', 'carName']) {
      if (this.el.getRootNode().activeElement !== f[k]) f[k].value = s[k];
    }
    f.volume.value = s.volume;
    f.soundName.textContent = s.customSound ? s.customSound.name : 'kin-kon (default)';
    f.dashVisible.checked = s.dashVisible;
    f.dashLocked.checked = s.dashLocked;
    f.nosDecimals.value = String(s.nosDecimals);
    f.impactNormal.checked = s.impactMode !== 'sensitive';
    f.impactSensitive.checked = s.impactMode === 'sensitive';
    f.autoLog.checked = s.autoLog;
    this.showKeys();
    this.showFolds();
  },

  showFolds() {
    const folded = OC.settings.folded || {};
    this.el.querySelectorAll('h3[data-s]').forEach((h) => h.classList.toggle('oc-folded', !!folded[h.dataset.s]));
    this.el.querySelectorAll('[data-sec]').forEach((d) => { d.style.display = folded[d.dataset.sec] ? 'none' : ''; });
  },

  // The car's name field shows the game's name for the car when empty.
  showCar(model) {
    const hint = model ? `${model} (the game's name)` : "the game's name for it";
    if (this.f.carName && this.f.carName.placeholder !== hint) this.f.carName.placeholder = hint;
  },

  showKeys() {
    const names = { chime: 'Chime on/off', logging: 'Logging on/off', test: 'Test sound',
      mark: 'Mark this moment in the log (a flag in the analysis)',
      view: 'Next view (dashboard / panel / both)' };
    const box = this.f.keys;
    box.replaceChildren();
    for (const [action, title] of Object.entries(names)) {
      const row = document.createElement('div');
      row.className = 'oc-row';
      const button = document.createElement('button');
      button.textContent = this.waitingKey === action ? 'press a key…' : OC.keyLabel(OC.settings.keys[action]);
      button.onclick = () => { this.waitingKey = action; this.showKeys(); };
      row.append(button, ' ', title);
      box.appendChild(row);
    }
  },

  // A key pressed while waiting for a new hotkey. Returns true if used.
  takeKey(event) {
    if (!this.waitingKey) return false;
    const code = event.code;
    if (code === 'Escape') {
      this.waitingKey = null;
    } else if (OC.isReservedKey(code)) {
      this.f.keyNote.textContent = `${OC.keyLabel(code)} is used by the game or the browser. Free keys: ${OC.FREE_KEYS}.`;
      return true;
    } else if (Object.entries(OC.settings.keys).some(([a, k]) => a !== this.waitingKey && k === code)) {
      this.f.keyNote.textContent = `${OC.keyLabel(code)} is already used here.`;
      return true;
    } else {
      OC.set({ keys: Object.assign({}, OC.settings.keys, { [this.waitingKey]: code }) });
      this.waitingKey = null;
      this.f.keyNote.textContent = `The game sees these keys too: use keys it does not use (${OC.FREE_KEYS}).`;
    }
    this.showKeys();
    return true;
  },

  async showLogs() {
    const box = this.f.logs;
    const index = (await OC.logger.index()).sort((a, b) => b.start - a.start);
    box.replaceChildren();
    if (!index.length) {
      box.textContent = 'No log yet.';
      return;
    }
    for (const entry of index) {
      const row = document.createElement('div');
      row.className = 'oc-log';
      const date = new Date(entry.start);
      const when = `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')} `
        + `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
      const live = OC.logger.current && OC.logger.current.id === entry.id;
      const label = document.createElement('span');
      label.textContent = `${entry.player.padEnd(8).slice(0, 8)} ${when} ${entry.kind}${entry.car ? ' · ' + entry.car : ''}${live ? ' ● REC' : ''}`;
      if (entry.car) label.title = entry.car;
      const save = document.createElement('button');
      save.textContent = 'Export';
      save.title = 'Download the log (readable by the Python tools)';
      save.onclick = () => OC.logger.exportLog(entry);
      const del = document.createElement('button');
      del.textContent = '×';
      del.title = 'Delete';
      del.disabled = live;
      del.onclick = async () => {
        // Two clicks: the first one asks, the second one deletes.
        if (del.dataset.sure) {
          await OC.logger.remove(entry.id);
          this.showLogs();
        } else {
          del.dataset.sure = '1';
          del.textContent = 'Delete?';
          setTimeout(() => { if (del.isConnected) { delete del.dataset.sure; del.textContent = '×'; } }, 3000);
        }
      };
      row.append(label, save, del);
      box.appendChild(row);
    }
  },

  applyLayout() {
    if (!this.el) return;
    const open = OC.settings.panelOpen;
    if (open && this.el.style.display === 'none') this.showLogs();
    this.el.style.display = open ? 'block' : 'none';
    OC.placeAt(this.el, OC.settings.panelPos, [520, 40]);
  },

  // Live lines (called a few times per second).
  status(feedText, speedText, logging) {
    if (!this.el || !OC.settings.panelOpen) return;
    this.f.feed.textContent = feedText;
    this.f.speed.textContent = speedText;
    const label = logging ? 'Stop logging' : 'Start logging';
    if (this.f.logButton.textContent !== label) {
      this.f.logButton.textContent = label;
      this.showLogs();
    }
  },
};

OC.onChange((changes) => {
  if ('panelOpen' in changes || 'panelPos' in changes) OC.panel.applyLayout();
  if ('keys' in changes) OC.panel.showKeys();
});
