// The settings panel, drawn in the game's page: drag it by its title bar,
// close it with x, the toolbar button or the view hotkey.
'use strict';

OC.panel = {
  el: null, f: {}, waitingKey: null,

  create(root) {
    const el = document.createElement('div');
    el.className = 'oc-panel';
    const h = (text, vars) => OC.t(text, vars).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const colourOptions = OC.COLOURS.map((c) => `<option value="${c}">${h(c)}</option>`).join('');
    const langs = [['auto', OC.t('browser language')]].concat(OC.LANGS)
      .map(([c, name]) => `<option value="${c}">${h(name)}</option>`).join('');
    // Built from static text (translations escaped by h()), parsed apart and
    // moved in: no innerHTML.
    const html = `
      <div class="oc-title"><b>OVERSPEED COMPANION</b><span>for U2Revived</span>
        <button class="oc-x" title="${h('Close (the toolbar button opens it again)')}">×</button></div>
      <div class="oc-body">
        <div class="oc-status" data-f="feed"></div>
        <div class="oc-status" data-f="speed"></div>
        <div class="oc-row">🌐 <select data-f="lang">${langs}</select></div>
        <div class="oc-news" data-f="news" style="display:none"></div>
        <nav class="oc-tabs">${[['chime', 'Chime'], ['dash', 'Dashboard'], ['cup', 'Water cup'], ['logs', 'Logs'], ['keys', 'Hotkeys'], ['extras', 'Extras']]
          .map(([k, t]) => `<button data-tab="${k}">${h(t)}</button>`).join('')}</nav>

        <div class="oc-pane" data-pane="chime">
        <label class="oc-row"><input type="checkbox" data-f="armed"> ${h('Chime armed')}</label>
        <div class="oc-row">${h('Starts at')} <input type="number" min="1" max="500" data-f="activateKmh"> <span data-f="unitA"></span>,
          ${h('stops at')} <input type="number" min="0" max="499" data-f="deactivateKmh"> <span data-f="unitB"></span></div>
        <div class="oc-row">${h('Volume')} <input type="range" min="0" max="1" step="0.01" data-f="volume"></div>
        <div class="oc-row"><button data-f="test">${h('Test sound')}</button>
          <span data-f="soundName"></span>
          <button data-f="chooseSound">${h('Choose…')}</button><button data-f="defaultSound">${h('Default')}</button>
          <input type="file" accept="audio/*" data-f="soundFile" hidden></div>
        </div>

        <div class="oc-pane" data-pane="dash">
        <h4 data-s="dashView">${h('Display')}</h4><div data-sec="dashView">
        <label class="oc-row"><input type="checkbox" data-f="dashVisible"> ${h('Show the dashboard')}</label>
        <div class="oc-row">${h('Layout')} <select data-f="dashMode"><option value="normal">${h('normal')}</option>
          <option value="luxe">${h('luxe (trip computer)')}</option>
          <option value="track">${h('track (lap times, delta)')}</option></select></div>
        <label class="oc-row" title="${h("Menus, pause, replays, Photo Mode, and the site's page before Play. Always shown while this panel is open.")}"><input type="checkbox" data-f="dashAuto"> ${h('Hide it outside driving')}</label>
        <label class="oc-row" title="${h("The game's own speedometer is hidden in its HUD settings")}"><input type="checkbox" data-f="dashGauges"> ${h("Only when the game's speedometer is hidden")}</label>
        <div class="oc-row">${h('Show it in:')}
          ${OC.DASH_MODES.map((k) => `<label><input type="checkbox" data-mode="${k}"> ${k === 'roam' ? h('free roam') : k}</label>`).join(' ')}</div>
        <div class="oc-row">${h('Size')} <input type="number" min="25" max="400" data-f="dashScale"> %
          ${h('Opacity')} <input type="number" min="20" max="100" data-f="dashOpacity"> %
          ${h('Night dim')} <input type="number" min="0" max="80" data-f="nightDim"> %</div>
        <div class="oc-row">${h('Speed in')} <select data-f="units"><option value="kmh">km/h</option>
          <option value="mph">mph</option></select></div>
        <label class="oc-row" title="${h("The track from above, your car and the ghost of your best lap with this car, with the gap to it. The ghost appears from the second lap (or race) on a track.")}"><input type="checkbox" data-f="minimapVisible"> ${h('Minimap with the ghost (races)')}</label>
        <label class="oc-row" title="${h("From the car's torque curve (the game gives it): the rev counter and the Track layout's shift lights in blue under the peak torque, out of the power band. Your gear ratios do not come into it")}"><input type="checkbox" data-f="revBands"> ${h('Rev counter from the torque curve')}</label>
        <div class="oc-note" data-f="engineNote"></div>
        <label class="oc-row"><input type="checkbox" data-f="dashLocked"> ${h('Lock its position')}</label>
        <div class="oc-row"><button data-f="resetPlaces" title="${h('Put the dashboard and this panel back in their first place (when one is off the screen)')}">${h('Reset positions')}</button></div>
        </div>
        <h4 data-s="dashColours">${h('Colours')}</h4><div data-sec="dashColours">
        <div class="oc-row">${h('Colours:')} ${h('speed')} <select data-f="colSpeed">${colourOptions}</select>
          ${h('overspeed')} <select data-f="colOverspeed" title="${h('The speed while the chime rings, and the OVERSPEED lamp')}">${colourOptions}</select>
          ${h('gear')} <select data-f="colGear">${colourOptions}</select></div>
        <div class="oc-row">${h('rev counter')} <select data-f="colRpm">${colourOptions}</select>
          ${h('under the peak torque')} <select data-f="colRpmLow">${colourOptions}</select>
          ${h('past the red line')} <select data-f="colRpmRed">${colourOptions}</select>
          ${h('limit')} <select data-f="colRpmLimit" title="${h("The last two bars before the engine's limit")}">${colourOptions}</select></div>
        <div class="oc-row" title="${h('The nitrous pushes harder with more than 1.4 bottles left (×1.4) and more than 1.7 (×1.7)')}">${h('nitrous')} ×1.0 <select data-f="colNos">${colourOptions}</select>
          ×1.4 <select data-f="colNos14">${colourOptions}</select>
          ×1.7 <select data-f="colNos17">${colourOptions}</select></div>
        </div>
        <h4 data-s="dashGauges">${h('Gauges and lamps')}</h4><div data-sec="dashGauges">
        <div class="oc-row">${h('Nitrous stock')} <select data-f="nosDecimals">
          <option value="1">1.0</option><option value="2">1.00</option><option value="3">1.000</option><option value="pts">1500 ${h('points')}</option></select></div>
        <div class="oc-row">${h('IMPACT lamp')}
          <label title="${h('The hits the game itself puts on a wall or a car')}"><input type="radio" name="oc-impact" value="game" data-f="impactGame"> ${h('walls and cars')}</label>
          <label title="${h('Our own guess: hits of 6 m/s or more, not landings or bumps')}"><input type="radio" name="oc-impact" value="hits" data-f="impactHits"> ${h('hits')}</label>
          <label><input type="radio" name="oc-impact" value="any" data-f="impactAny"> ${h('any contact')}</label>
          <label><input type="radio" name="oc-impact" value="off" data-f="impactOff"> ${h('off')}</label></div>
        </div>
        <h4 data-s="dashGhosts">${h('Saved ghosts')}</h4><div data-sec="dashGhosts">
        <div class="oc-note">${h('Your best lap on each track with each car: the DELTA, the mini-sectors and the minimap ghost race against it. Forget one (a lap with a shortcut the game did not catch) and the next clean lap there takes its place.')}</div>
        <div class="oc-logs" data-f="ghosts"></div>
        </div>
        </div>

        <div class="oc-pane" data-pane="cup">
        <label class="oc-row"><input type="checkbox" data-f="cupVisible"> ${h('Show the water cup')}</label>
        <div class="oc-row">${h('Fill it at the start of:')}
          ${['circuit', 'sprint', 'drag', 'drift', 'streetx', 'url', 'outrun', 'canyon'].map((k) => `<label><input type="checkbox" data-cup="${k}"> ${k}</label>`).join(' ')}</div>
        <div class="oc-row">${h('Size')} <input type="number" min="25" max="400" data-f="cupScale"> %
          <label><input type="checkbox" data-f="cupScaleDash"> ${h("same as the dashboard's")}</label></div>
        <div class="oc-row" title="${h('Less is harder')}">${h('Gap to the rim')} <input type="number" min="2" max="30" data-f="cupFreeboard"> mm</div>
        <label class="oc-row"><input type="checkbox" data-f="cupBunta"> ${h('Bunta mode (one spill ends the run)')}</label>
        <div class="oc-row"><button data-f="cupButton" title="${h("A cup at any time (cup hotkey); a race's cup is kept until its finish")}">${h('Cup on/off')}</button></div>
        <div class="oc-note" data-f="cupNote"></div>
        </div>

        <div class="oc-pane" data-pane="logs">
        <h4 data-s="logRec">${h('Recording')}</h4><div data-sec="logRec">
        <label class="oc-row"><input type="checkbox" data-f="autoLog"> ${h('Log each race (start to finish)')}</label>
        <div class="oc-row">${h('Car')} <input type="text" maxlength="40" data-f="carName" class="oc-wide"
          title="${h("The car's name in your logs; your courses and their history are kept per car. Empty: the game's name for it.")}"></div>
        <div class="oc-row">${h('Keep my last')} <input type="number" min="5" max="500" data-f="logKeep"> ${h('logs,')}
          <select data-f="logHz" title="${h('More lines place the braking points closer (a line every 3.5 m at 250 km/h at 20 per second), for bigger logs')}">
          <option value="20">20</option><option value="30">30</option><option value="60">60</option></select> ${h('lines per second')}</div>
        <label class="oc-row" title="${h("Mass, gear ratios, dyno settings and parts, as the game gives them: anyone you share the log with sees your tuning")}"><input type="checkbox" data-f="logCarInfo"> ${h("Write the car's tuning in my logs")}</label>
        <label class="oc-row" title="${h('Online races: the car covering more ground than its speed gives (about 1.2 times, the first 25 s or so). Always noted in the log')}"><input type="checkbox" data-f="launchAlert"> ${h('Warn me of the launch bug')}</label>
        </div>
        <div class="oc-row"><button data-f="logButton">${h('Start logging')}</button>
          <button data-f="lastButton" title="${h('Your latest run against your best one on the same course')}">${h('Analyse last run')}</button>
          <button data-f="analyseButton">${h('Analyse runs…')}</button>
          <button data-f="exportAllButton">${h('Export all')}</button></div>
        <h4 data-s="logShare">${h("Another player's logs")}</h4><div data-sec="logShare">
        <div class="oc-row"><input type="text" placeholder="${h('their name')}" maxlength="20"
          data-f="importName"> <button data-f="importButton"
          title="${h('Log files, or their Export all zip file; several at once')}">${h('Import…')}</button>
          <input type="file" accept=".log,.zip,text/plain,application/zip" multiple data-f="importFile" hidden></div>
        </div>
        <div class="oc-note" data-f="logNote"></div>
        <div class="oc-logs" data-f="logs"></div>
        </div>

        <div class="oc-pane" data-pane="keys">
        <div class="oc-keys" data-f="keys"></div>
        <div class="oc-note" data-f="keyNote"></div>
        </div>

        <div class="oc-pane" data-pane="extras">
        <div class="oc-note">${h('Optional extras, each off until you tick it.')}</div>
        <h4 data-s="exDrift">${h('Drift gauge')}</h4><div data-sec="exDrift">
        <label class="oc-row"><input type="checkbox" data-f="driftGauge"> ${h('Show the drift gauge (slip angle and drift chain)')}</label>
        <div class="oc-note">${h('Sliding 12° or more at 40 km/h or more scores the angle times the speed, each second; the chain holds through 1.2 s of grip, and a hit on a wall or a car loses it. In the log: DRIFT score=… The gauge follows the dashboard (size, opacity, lock).')}</div>
        <div class="oc-note" data-f="driftNote"></div>
        </div>
        <h4 data-s="exTraps">${h('Speed traps')}</h4><div data-sec="exTraps">
        <label class="oc-row"><input type="checkbox" data-f="speedTraps"> ${h('Speed traps')}</label>
        <div class="oc-row"><button data-f="trapButton">${h('Place a trap here')}</button> <span class="oc-note">${h('(or its hotkey)')}</span></div>
        <div class="oc-note">${h('Drive to a place, put a trap there: each pass within 20 m is timed at the closest point, and the 5 best are kept. In the log: TRAP n kmh=…')}</div>
        <div class="oc-note" data-f="trapNote"></div>
        <div class="oc-logs" data-f="traps"></div>
        </div>
        <h4 data-s="exRecord">${h('Best lap jingle')}</h4><div data-sec="exRecord">
        <label class="oc-row"><input type="checkbox" data-f="recordSound"> ${h('A jingle on a new best lap (or best sprint time) with this car')}</label>
        <div class="oc-row"><button data-f="recordTest">${h('Test sound')}</button></div>
        </div>
        <h4 data-s="exShift">${h('Shift beep')}</h4><div data-sec="exShift">
        <label class="oc-row"><input type="checkbox" data-f="shiftBeep"> ${h('A beep at the shift point, once per gear')}</label>
        <div class="oc-row">${h('At')} <select data-f="shiftMode"><option value="power">${h('the peak power (torque curve)')}</option>
          <option value="redline">${h('the red line')}</option><option value="rpm">${h('this rev:')}</option></select>
          <input type="number" min="1000" max="20000" step="100" data-f="shiftRpm"> rpm
          <button data-f="shiftTest">${h('Test sound')}</button></div>
        <div class="oc-note" data-f="shiftNote"></div>
        </div>
        </div>

        <div class="oc-foot">
        <label class="oc-row" title="${h('The chime on or off, its speeds, the layout and the car name: each car keeps its own, put back when you drive it again')}"><input type="checkbox" data-f="perCar"> ${h('Settings per car')}</label>
        <div class="oc-row"><button data-f="backupButton" title="${h('Settings, ODO, saved ghosts, speed traps and drift records in one file (not the logs: Export all)')}">${h('Back up…')}</button>
          <button data-f="restoreButton">${h('Restore…')}</button>
          <button data-f="defaultsButton" title="${h('Every setting back to its default (not the logs, ghosts, ODO or traps)')}">${h('Default settings')}</button>
          <input type="file" accept=".json,application/json" data-f="restoreFile" hidden></div>
        <div class="oc-note" data-f="footNote"></div>
        </div>
      </div>`;
    el.append(...new DOMParser().parseFromString(html, 'text/html').body.childNodes);
    root.appendChild(el);
    this.el = el;
    el.querySelectorAll('[data-f]').forEach((n) => { this.f[n.dataset.f] = n; });
    el.querySelectorAll('[data-tab]').forEach((b) => {
      // A tab shows its settings; the open tab, clicked again, folds them away.
      b.onclick = () => OC.set({ panelTab: OC.settings.panelTab === b.dataset.tab ? '' : b.dataset.tab });
    });
    el.querySelectorAll('h4[data-s]').forEach((h) => {
      h.onclick = () => {
        OC.set({ folded: Object.assign({}, OC.settings.folded, { [h.dataset.s]: !OC.settings.folded[h.dataset.s] }) });
        if (h.dataset.s === 'dashGhosts') this.showGhosts();
      };
    });
    this.f.keyNote.textContent = OC.t('The game sees these keys too: use keys it does not use ({keys}).', { keys: OC.FREE_KEYS });
    this.wire();
    this.fill();
    this.applyLayout();
    OC.makeDraggable(el, 'panelPos', () => false, null, el.querySelector('.oc-title'));
  },

  wire() {
    const f = this.f, s = () => OC.settings;
    this.el.querySelector('.oc-x').onclick = () => OC.set({ panelOpen: false });
    f.armed.onchange = () => OC.set({ armed: f.armed.checked });
    f.lang.onchange = () => OC.set({ lang: f.lang.value });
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
    // The cup's own size; until set, the dashboard's.
    f.cupScale.onchange = () => {
      const v = OC.clamp(Math.round(Number(f.cupScale.value) || (s().cupScale ?? s().dashScale)), 25, 400);
      f.cupScale.value = v;
      OC.set({ cupScale: v });
    };
    // Ticked: the cup follows the dashboard's size; unticked, its own, from
    // the size it has now.
    f.cupScaleDash.onchange = () => OC.set({ cupScale: f.cupScaleDash.checked ? null : s().dashScale });
    number('dashOpacity', 20, 100);
    number('nightDim', 0, 80);
    number('logKeep', 5, 500);
    f.logKeep.addEventListener('change', async () => { await OC.logger.prune(); this.showLogs(); });
    f.carName.onchange = () => {
      f.carName.value = f.carName.value.replace(/[\t\n\r]/g, ' ').trim();
      OC.set({ carName: f.carName.value });
    };
    f.resetPlaces.onclick = () => OC.set({ dashPos: null, panelPos: null, cupPos: null, minimapPos: null });
    number('cupFreeboard', 2, 30);
    f.cupVisible.onchange = () => OC.set({ cupVisible: f.cupVisible.checked });
    f.cupBunta.onchange = () => OC.set({ cupBunta: f.cupBunta.checked });
    f.cupButton.onclick = () => OC.toggleCup();
    this.el.querySelectorAll('[data-cup]').forEach((box) => {
      box.onchange = () => OC.set({ cupRaces: Object.assign({}, s().cupRaces, { [box.dataset.cup]: box.checked }) });
    });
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
    for (const [field, part] of [['colSpeed', 'speed'], ['colOverspeed', 'overspeed'], ['colGear', 'gear'], ['colNos', 'nos'], ['colNos14', 'nos14'], ['colNos17', 'nos17'], ['colRpm', 'rpm'], ['colRpmRed', 'rpmRed'], ['colRpmLimit', 'rpmLimit'], ['colRpmLow', 'rpmLow']]) {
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
    f.dashAuto.onchange = () => OC.set({ dashAuto: f.dashAuto.checked });
    f.dashMode.onchange = () => OC.set({ dashMode: ['luxe', 'track'].includes(f.dashMode.value) ? f.dashMode.value : 'normal' });
    f.dashGauges.onchange = () => OC.set({ dashGauges: f.dashGauges.checked ? 'replace' : 'always' });
    this.el.querySelectorAll('[data-mode]').forEach((box) => {
      box.onchange = () => OC.set({ dashModes: Object.assign({}, s().dashModes, { [box.dataset.mode]: box.checked }) });
    });
    f.dashLocked.onchange = () => OC.set({ dashLocked: f.dashLocked.checked });
    f.minimapVisible.onchange = () => OC.set({ minimapVisible: f.minimapVisible.checked });
    f.revBands.onchange = () => { OC.set({ revBands: f.revBands.checked }); this.showEngine(); };
    f.nosDecimals.onchange = () => OC.set(f.nosDecimals.value === 'pts' ? { nosPoints: true }
      : { nosPoints: false, nosDecimals: Number(f.nosDecimals.value) });
    for (const [field, mode] of [['impactGame', 'game'], ['impactHits', 'hits'], ['impactAny', 'any'], ['impactOff', 'off']]) {
      f[field].onchange = () => OC.set({ impactLamp: mode });
    }
    f.autoLog.onchange = () => OC.set({ autoLog: f.autoLog.checked });
    f.logCarInfo.onchange = () => OC.set({ logCarInfo: f.logCarInfo.checked });
    f.launchAlert.onchange = () => OC.set({ launchAlert: f.launchAlert.checked });
    f.logButton.onclick = () => OC.toggleLogging();
    const openAnalysis = async (last) => {
      if (OC.logger.active) await OC.logger.flush();
      OC.api.runtime.sendMessage({ type: 'open-analysis', last }).catch(() => {});
    };
    f.analyseButton.onclick = () => openAnalysis(false);
    f.lastButton.onclick = () => openAnalysis(true);
    f.exportAllButton.onclick = async () => {
      const n = await OC.logger.exportAll();
      f.logNote.textContent = n ? OC.tn('{n} log exported in one zip file.', '{n} logs exported in one zip file.', n) : OC.t('No log to export yet.');
    };
    f.importButton.onclick = () => f.importFile.click();
    f.importFile.onchange = async () => {
      const files = [...f.importFile.files];
      f.importFile.value = '';
      if (!files.length) return;
      f.logNote.textContent = OC.t('Importing…');
      const name = this.playerName();
      const r = await OC.logger.importFiles(files, name);
      const parts = [];
      if (r.imported) {
        parts.push(OC.tn('{n} log imported', '{n} logs imported', r.imported)
          + (name ? ' ' + OC.t('(as {name} unless named in the file)', { name }) : ''));
      }
      if (r.skipped) parts.push(OC.tn('{n} log already here', '{n} logs already here', r.skipped));
      if (r.unnamed) parts.push(OC.tn("{n} log needs the player's name: type it, then import again", "{n} logs need the player's name: type it, then import again", r.unnamed));
      if (r.bad) parts.push(OC.tn('{n} file not read (not a speed log or a zip of logs)', '{n} files not read (not a speed log or a zip of logs)', r.bad));
      f.logNote.textContent = parts.length ? parts.join('; ') + '.' : OC.t('No log in these files.');
      if (r.unnamed) f.importName.focus();
      else if (r.imported) f.importName.value = '';
      this.showLogs();
    };
    // Extras.
    for (const k of ['driftGauge', 'speedTraps', 'recordSound', 'shiftBeep', 'perCar']) {
      f[k].onchange = () => { OC.set({ [k]: f[k].checked }); this.showExtras(); };
    }
    f.trapButton.onclick = () => OC.placeTrap();
    f.recordTest.onclick = () => OC.extras.jingle();
    f.shiftTest.onclick = () => OC.extras.beep();
    f.shiftMode.onchange = () => { OC.set({ shiftMode: ['redline', 'rpm'].includes(f.shiftMode.value) ? f.shiftMode.value : 'power' }); this.showExtras(); };
    number('shiftRpm', 1000, 20000);
    // Backup, restore, defaults.
    const day = () => new Date().toISOString().slice(0, 10);
    f.backupButton.onclick = async () => {
      const blob = new Blob([JSON.stringify(await OC.backup(), null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `overspeed-settings_${day()}.json`;
      this.el.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      f.footNote.textContent = OC.t('Backup saved: {name}.', { name: a.download });
    };
    f.restoreButton.onclick = () => f.restoreFile.click();
    f.restoreFile.onchange = async () => {
      const file = f.restoreFile.files[0];
      f.restoreFile.value = '';
      if (!file) return;
      let ok = false;
      try { ok = await OC.restore(JSON.parse(await file.text())); } catch (e) { ok = false; }
      // The panel may have been built again (another language): its note.
      const note = OC.panel.f.footNote;
      if (note) note.textContent = ok ? OC.t('Settings restored from {name}.', { name: file.name }) : OC.t('{name} is not a backup of these settings.', { name: file.name });
    };
    f.defaultsButton.onclick = () => {
      const b = f.defaultsButton;
      if (!b.dataset.sure) {
        b.dataset.sure = '1';
        b.textContent = OC.t('Sure? (Back up first)');
        setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = OC.t('Default settings'); } }, 4000);
        return;
      }
      delete b.dataset.sure;
      b.textContent = OC.t('Default settings');
      OC.resetSettings();
      f.footNote.textContent = OC.t('Every setting is back to its default.');
    };
  },

  // The news of this version, once after an update (not on a first install).
  showNews() {
    const box = this.f.news;
    const ver = OC.api.runtime.getManifest().version.split('.').slice(0, 2).join('.');
    if (OC.settings.newsSeen === ver) { box.style.display = 'none'; return; }
    if (!OC.hadSettings) { OC.set({ newsSeen: ver }); box.style.display = 'none'; return; }
    const items = OC.NEWS || [];
    if (!items.length) { box.style.display = 'none'; return; }
    box.replaceChildren();
    const title = document.createElement('b');
    title.textContent = OC.t('New in {version}', { version: ver });
    const list = document.createElement('ul');
    for (const text of items) {
      const li = document.createElement('li');
      li.textContent = OC.t(text);
      list.appendChild(li);
    }
    const more = document.createElement('a');
    more.href = 'https://github.com/veliga-syutkin/overspeed-companion#readme';
    more.target = '_blank';
    more.rel = 'noopener';
    more.textContent = OC.t('All the details (README)');
    const ok = document.createElement('button');
    ok.textContent = OC.t('OK');
    ok.style.marginLeft = '8px';
    ok.onclick = () => OC.set({ newsSeen: ver });
    box.append(title, list, more, ok);
    box.style.display = '';
    if (OC.api.runtime.sendMessage) OC.api.runtime.sendMessage({ type: 'news-seen' }).catch(() => {});
  },

  // The Extras tab's live parts: the traps' list, the drift record, the
  // shift point.
  showExtras() {
    const f = this.f, s = OC.settings;
    if (!f.traps) return;
    const unit = (k) => `${Math.round(OC.toUnit(k))} ${OC.unitLabel()}`;
    const best = OC.extras.driftBestOf();
    f.driftNote.textContent = best ? OC.t('Best chain with this car: {score}.', { score: best.score }) : '';
    f.shiftRpm.disabled = s.shiftMode !== 'rpm';
    f.shiftNote.textContent = s.shiftMode === 'power'
      ? (OC.engine ? OC.t('Peak power of this car: {r} rpm.', { r: Math.round(OC.engine.powerRpm / 10) * 10 }) : OC.t('Waiting for the car (its torque curve comes with the game feed).'))
      : s.shiftMode === 'redline' ? OC.t("The car's red line, from the game feed.") : '';
    f.trapButton.disabled = !s.speedTraps;
    const box = f.traps;
    box.replaceChildren();
    const list = OC.extras.traps();
    if (!list.length) { box.textContent = OC.t('No trap yet.'); return; }
    for (const t of list) {
      const row = document.createElement('div');
      row.className = 'oc-log';
      const name = document.createElement('input');
      name.type = 'text';
      name.maxLength = 30;
      name.value = t.name;
      name.title = OC.t('Click to rename');
      name.style.width = '80px';
      name.onchange = () => OC.extras.renameTrap(t.id, name.value);
      const info = document.createElement('span');
      const top = t.top[0];
      info.textContent = `${t.map || '?'} · ${top ? `${unit(top.kmh)} ${top.car || ''}` : '—'} · ${OC.tn('{n} pass', '{n} passes', t.n || 0)}`;
      info.title = t.top.map((p, k) => `${k + 1}. ${unit(p.kmh)} ${p.car || ''} ${new Date(p.at).toLocaleDateString(OC.lang())}`).join('\n');
      const del = document.createElement('button');
      del.textContent = '×';
      del.title = OC.t('Delete');
      del.onclick = () => {
        if (del.dataset.sure) { OC.extras.forgetTrap(t.id); this.showExtras(); return; }
        del.dataset.sure = '1';
        del.textContent = OC.t('Delete?');
        setTimeout(() => { if (del.isConnected) { delete del.dataset.sure; del.textContent = '×'; } }, 3000);
      };
      row.append(name, info, del);
      box.appendChild(row);
    }
  },

  // A deletion done: the note says so, with Undo for 10 s.
  undoNote(text, snap) {
    const note = this.f.logNote;
    note.replaceChildren(text + ' ');
    if (!snap || !snap.length) return;
    const undo = document.createElement('button');
    undo.textContent = OC.t('Undo');
    undo.onclick = async () => {
      const n = await OC.logger.putBack(snap);
      note.textContent = OC.tn('{n} log put back.', '{n} logs put back.', n);
      this.showLogs();
    };
    note.appendChild(undo);
    clearTimeout(this.undoTimer);
    this.undoTimer = setTimeout(() => { if (undo.isConnected) undo.remove(); }, 10000);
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
    f.lang.value = s.lang || 'auto';
    f.colSpeed.value = s.colors.speed;
    f.colOverspeed.value = s.colors.overspeed;
    f.colGear.value = s.colors.gear;
    f.colNos.value = s.colors.nos;
    f.colNos14.value = s.colors.nos14;
    f.colNos17.value = s.colors.nos17;
    f.colRpm.value = s.colors.rpm;
    f.colRpmRed.value = s.colors.rpmRed;
    f.colRpmLimit.value = s.colors.rpmLimit;
    f.colRpmLow.value = s.colors.rpmLow;
    f.revBands.checked = s.revBands !== false;
    this.showEngine();
    f.logHz.value = String([20, 30, 60].includes(Number(s.logHz)) ? Number(s.logHz) : 20);
    for (const k of ['dashScale', 'dashOpacity', 'nightDim', 'logKeep', 'carName']) {
      if (this.el.getRootNode().activeElement !== f[k]) f[k].value = s[k];
    }
    if (this.el.getRootNode().activeElement !== f.cupScale) f.cupScale.value = s.cupScale ?? s.dashScale;
    f.cupScaleDash.checked = s.cupScale === null || s.cupScale === undefined;
    f.cupScale.disabled = f.cupScaleDash.checked;
    f.volume.value = s.volume;
    f.soundName.textContent = s.customSound ? s.customSound.name : OC.t('kin-kon (default)');
    f.dashVisible.checked = s.dashVisible;
    f.dashAuto.checked = s.dashAuto;
    f.dashMode.value = ['luxe', 'track'].includes(s.dashMode) ? s.dashMode : 'normal';
    f.dashGauges.checked = s.dashGauges === 'replace';
    f.dashGauges.disabled = !s.dashAuto;
    this.el.querySelectorAll('[data-mode]').forEach((box) => {
      box.checked = (s.dashModes || {})[box.dataset.mode] !== false;
      box.disabled = !s.dashAuto;
    });
    f.dashLocked.checked = s.dashLocked;
    f.minimapVisible.checked = s.minimapVisible !== false;
    f.nosDecimals.value = s.nosPoints ? 'pts' : String(s.nosDecimals);
    const lamp = ['game', 'hits', 'any', 'off'].includes(s.impactLamp) ? s.impactLamp : 'game';
    f.impactGame.checked = lamp === 'game';
    f.impactHits.checked = lamp === 'hits';
    f.impactAny.checked = lamp === 'any';
    f.impactOff.checked = lamp === 'off';
    f.autoLog.checked = s.autoLog;
    f.logCarInfo.checked = !!s.logCarInfo;
    f.launchAlert.checked = s.launchAlert !== false;
    f.cupVisible.checked = s.cupVisible;
    f.cupBunta.checked = s.cupBunta;
    if (this.el.getRootNode().activeElement !== f.cupFreeboard) f.cupFreeboard.value = s.cupFreeboard;
    this.el.querySelectorAll('[data-cup]').forEach((box) => { box.checked = !!(s.cupRaces || {})[box.dataset.cup]; });
    for (const k of ['driftGauge', 'speedTraps', 'recordSound', 'shiftBeep', 'perCar']) f[k].checked = !!s[k];
    f.shiftMode.value = ['redline', 'rpm'].includes(s.shiftMode) ? s.shiftMode : 'power';
    if (this.el.getRootNode().activeElement !== f.shiftRpm) f.shiftRpm.value = s.shiftRpm;
    this.showExtras();
    this.showNews();
    this.showKeys();
    this.showFolds();
  },

  showFolds() {
    const folded = OC.settings.folded || {};
    const tab = OC.settings.panelTab;
    this.el.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('oc-on', b.dataset.tab === tab));
    this.el.querySelectorAll('[data-pane]').forEach((d) => { d.style.display = d.dataset.pane === tab ? '' : 'none'; });
    this.el.querySelectorAll('h4[data-s]').forEach((h) => h.classList.toggle('oc-folded', !!folded[h.dataset.s]));
    this.el.querySelectorAll('[data-sec]').forEach((d) => { d.style.display = folded[d.dataset.sec] ? 'none' : ''; });
  },

  // The car's name field shows the game's name for the car when empty.
  showCar(model) {
    const hint = model ? OC.t("{model} (the game's name)", { model }) : OC.t("the game's name for it");
    if (this.f.carName && this.f.carName.placeholder !== hint) this.f.carName.placeholder = hint;
  },

  keyNames() {
    return { chime: OC.t('Chime on/off'), logging: OC.t('Logging on/off'), test: OC.t('Test sound'),
      mark: OC.t('Mark this moment in the log (a flag in the analysis)'),
      view: OC.t('Next view (dashboard / panel / both / none)'),
      cup: OC.t('Water cup on/off (any time; a race keeps its own)'),
      trap: OC.t('Place a speed trap here (Extras)') };
  },

  showKeys() {
    const names = this.keyNames();
    const box = this.f.keys;
    box.replaceChildren();
    for (const [action, title] of Object.entries(names)) {
      const row = document.createElement('div');
      row.className = 'oc-row';
      const button = document.createElement('button');
      button.textContent = this.waitingKey === action ? OC.t('press a key…') : OC.keyLabel(OC.settings.keys[action]);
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
      this.f.keyNote.textContent = OC.t('{key} is used by the game or the browser. Free keys: {keys}.', { key: OC.keyLabel(code), keys: OC.FREE_KEYS });
      return true;
    } else {
      // A key taken by another action moves here; that action is left without one.
      const keys = Object.assign({}, OC.settings.keys);
      const other = Object.keys(keys).find((a) => a !== this.waitingKey && keys[a] === code);
      if (other) keys[other] = '';
      keys[this.waitingKey] = code;
      this.waitingKey = null;
      OC.set({ keys });
      this.f.keyNote.textContent = other
        ? OC.t('{key} moved here; "{action}" has no key now.', { key: OC.keyLabel(code), action: this.keyNames()[other] })
        : OC.t('The game sees these keys too: use keys it does not use ({keys}).', { keys: OC.FREE_KEYS });
    }
    this.showKeys();
    return true;
  },

  showGhosts() {
    const box = this.f.ghosts;
    if (!box || !OC.ghosts) return;
    const list = OC.ghosts.list().sort((a, b) => a.route.localeCompare(b.route) || a.car.localeCompare(b.car));
    box.replaceChildren();
    if (!list.length) {
      box.textContent = OC.t('No ghost yet: drive a clean lap in a race.');
      return;
    }
    const clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(3).padStart(6, '0')}`;
    for (const g of list) {
      const row = document.createElement('div');
      row.className = 'oc-log';
      const label = document.createElement('span');
      label.textContent = `${clock(g.t)} ${g.route.replace(/:/g, ' ')} · ${g.car}`;
      label.title = g.path ? `${g.route} · ${g.car}` : `${g.route} · ${g.car} — ${OC.t('no track shape yet (next clean lap)')}`;
      const del = document.createElement('button');
      del.textContent = '×';
      del.title = OC.t('Forget');
      del.onclick = () => {
        // Two clicks, like the logs.
        if (del.dataset.sure) { OC.ghosts.forget(g.key); this.showGhosts(); return; }
        del.dataset.sure = '1';
        del.textContent = OC.t('Forget?');
        setTimeout(() => { if (del.isConnected) { delete del.dataset.sure; del.textContent = '×'; } }, 3000);
      };
      row.append(label, del);
      box.appendChild(row);
    }
  },

  // The car's engine as the rev counter reads it (OC.engine): shown here
  // only, never written in the logs.
  showEngine() {
    const box = this.f && this.f.engineNote;
    if (!box) return;
    const e = OC.engine;
    if (!OC.settings.revBands) { box.textContent = ''; return; }
    if (!e) { box.textContent = OC.t('Waiting for the car (its torque curve comes with the game feed).'); return; }
    const rpm = (r) => (Math.round(r / 10) * 10).toLocaleString(OC.lang());
    const parts = [OC.t('peak torque {t} N·m at {r} rpm', { t: Math.round(e.peakTorque), r: rpm(e.peak) }),
      OC.t('peak power {p} kW at {r} rpm', { p: Math.round(e.power / 1000), r: rpm(e.powerRpm) })];
    box.textContent = parts.join(' · ');
  },

  async showLogs() {
    const box = this.f.logs;
    const index = (await OC.logger.index()).sort((a, b) => b.start - a.start);
    box.replaceChildren();
    if (!index.length) {
      box.textContent = OC.t('No log yet.');
      return;
    }
    // The ticked logs, kept while the list is drawn again.
    const sel = this.logSel = this.logSel || new Set();
    for (const id of [...sel]) if (!index.some((e) => e.id === id)) sel.delete(id);
    const bar = document.createElement('div');
    bar.className = 'oc-log oc-logbar';
    const all = document.createElement('input');
    all.type = 'checkbox';
    all.title = OC.t('Select all');
    const count = document.createElement('span');
    const exp = document.createElement('button');
    exp.textContent = OC.t('Export');
    exp.title = OC.t('The ticked logs in one zip file');
    const delSel = document.createElement('button');
    delSel.textContent = '×';
    delSel.title = OC.t('Delete the ticked logs');
    const boxes = [];
    const update = () => {
      all.checked = sel.size === index.length;
      all.indeterminate = sel.size > 0 && sel.size < index.length;
      count.textContent = sel.size ? OC.tn('{n} log ticked', '{n} logs ticked', sel.size) : OC.t('Tick logs to export or delete them together');
      exp.disabled = delSel.disabled = !sel.size;
      delete delSel.dataset.sure;
      delSel.textContent = '×';
    };
    all.onchange = () => {
      for (const e of index) if (all.checked) sel.add(e.id); else sel.delete(e.id);
      for (const c of boxes) c.checked = all.checked;
      update();
    };
    exp.onclick = async () => {
      const n = await OC.logger.exportAll(sel);
      this.f.logNote.textContent = OC.tn('{n} log exported in one zip file.', '{n} logs exported in one zip file.', n);
    };
    delSel.onclick = async () => {
      // Two clicks, as for one log; the log being written is kept.
      if (delSel.dataset.sure) {
        const keep = OC.logger.current && sel.has(OC.logger.current.id);
        const ids = [...sel].filter((id) => !(OC.logger.current && OC.logger.current.id === id));
        const snap = await OC.logger.take(ids);
        for (const id of ids) { await OC.logger.remove(id); sel.delete(id); }
        this.undoNote(OC.tn('{n} log deleted.', '{n} logs deleted.', ids.length)
          + (keep ? ' ' + OC.t('The log being written is kept.') : ''), snap);
        this.showLogs();
      } else {
        delSel.dataset.sure = '1';
        delSel.textContent = OC.t('Delete {n}?', { n: sel.size });
        setTimeout(() => { if (delSel.isConnected && delSel.dataset.sure) update(); }, 3000);
      }
    };
    bar.append(all, count, exp, delSel);
    box.appendChild(bar);
    for (const entry of index) {
      const row = document.createElement('div');
      row.className = 'oc-log';
      const tick = document.createElement('input');
      tick.type = 'checkbox';
      tick.checked = sel.has(entry.id);
      tick.onchange = () => { if (tick.checked) sel.add(entry.id); else sel.delete(entry.id); update(); };
      boxes.push(tick);
      const date = new Date(entry.start);
      const when = `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')} `
        + `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
      const live = OC.logger.current && OC.logger.current.id === entry.id;
      const label = document.createElement('span');
      label.textContent = `${entry.player.padEnd(8).slice(0, 8)} ${when} ${entry.kind === 'free run' ? OC.t('free run') : entry.kind}${entry.car ? ' · ' + entry.car : ''}${live ? ' ● REC' : ''}`;
      if (entry.car) label.title = entry.car;
      const save = document.createElement('button');
      save.textContent = OC.t('Export');
      save.title = OC.t('Download the log (readable by the Python tools)');
      save.onclick = () => OC.logger.exportLog(entry);
      const del = document.createElement('button');
      del.textContent = '×';
      del.title = OC.t('Delete');
      del.disabled = live;
      del.onclick = async () => {
        // Two clicks: the first one asks, the second one deletes.
        if (del.dataset.sure) {
          const snap = await OC.logger.take([entry.id]);
          await OC.logger.remove(entry.id);
          this.undoNote(OC.tn('{n} log deleted.', '{n} logs deleted.', 1), snap);
          this.showLogs();
        } else {
          del.dataset.sure = '1';
          del.textContent = OC.t('Delete?');
          setTimeout(() => { if (del.isConnected) { delete del.dataset.sure; del.textContent = '×'; } }, 3000);
        }
      };
      row.append(tick, label, save, del);
      box.appendChild(row);
    }
    update();
  },

  applyLayout() {
    if (!this.el) return;
    const open = OC.settings.panelOpen;
    if (open && this.el.style.display === 'none') { this.showLogs(); this.showGhosts(); }
    this.el.style.display = open ? 'block' : 'none';
    OC.placeAt(this.el, OC.settings.panelPos, [520, 40]);
  },

  // Live lines (called a few times per second).
  status(feedText, speedText, logging) {
    if (!this.el || !OC.settings.panelOpen) return;
    this.f.feed.textContent = feedText;
    this.f.speed.textContent = speedText;
    const label = logging ? OC.t('Stop logging') : OC.t('Start logging');
    if (this.f.logButton.textContent !== label) {
      this.f.logButton.textContent = label;
      this.showLogs();
    }
  },
};

OC.onChange((changes) => {
  // Another language: the panel is built again in it.
  if ('lang' in changes && OC.panel.el) {
    const root = OC.panel.el.parentNode;
    OC.panel.el.remove();
    Object.assign(OC.panel, { el: null, f: {}, waitingKey: null });
    OC.panel.create(root);
    OC.panel.showLogs();
  }
  if ('panelOpen' in changes || 'panelPos' in changes) OC.panel.applyLayout();
  if ('keys' in changes) OC.panel.showKeys();
});
