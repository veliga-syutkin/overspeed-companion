// The add-on's analysis page: the stored runs (and log files opened from
// the disk), compared by engine.js and drawn by report.js.
'use strict';

(function () {
  const api = globalThis.browser ?? globalThis.chrome;
  const $ = (id) => document.getElementById(id);
  const t = OC.t, tn = OC.tn;
  const who = (player) => (player === 'Me' ? t('Me') : player);   // 'Me' (your own runs) is stored in English
  const entries = [];   // { key, label, when, kind, player, own, file, car, lines, load() }
  let library = [];     // your courses (engine.js), stored under 'courses', each with its car
  let shown = null;     // the course whose history is shown
  let carShown = null;  // the car whose courses are listed (null: every car)

  // Remembered on this page only (per viewer conveniences).
  const remember = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private window */ } };
  const recall = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') node.className = v; else node.setAttribute(k, v);
    }
    for (const c of children) if (c !== null && c !== undefined) node.append(c);
    return node;
  }

  const two = (n) => String(n).padStart(2, '0');
  function shortDate(date) {
    return `${two(date.getDate())}/${two(date.getMonth() + 1)} ${two(date.getHours())}:${two(date.getMinutes())}`;
  }
  function longDate(date) {
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} `
      + `${two(date.getHours())}:${two(date.getMinutes())}`;
  }

  async function storedText(entry) {
    const keys = [];
    for (let n = 0; n < (entry.chunks || 1) + 1; n++) keys.push(`log:${entry.id}:${n}`);
    const got = await api.storage.local.get(keys);
    return keys.map((k) => got[k] || '').join('');
  }

  // Where a log was driven, from its "# place: map=… track=…" line: the
  // map and the game's track number (several courses on one map).
  function placeOf(text) {
    const m = /^# place: map=(\S+) track=(\d+)( canyon)?/m.exec(text || '');
    return m ? [m[1] === '-' ? '' : m[1], m[2] === '0' ? '' : m[2], m[3] ? 'canyon' : ''].filter(Boolean).join(' ') : '';
  }

  async function loadStored() {
    const index = (await api.storage.local.get('logs:index'))['logs:index'] || [];
    // Logs from before the place was kept in the index: read in their first chunk.
    const missing = index.filter((e) => !e.place).map((e) => `log:${e.id}:0`);
    const heads = missing.length ? await api.storage.local.get(missing) : {};
    for (const e of [...index].sort((a, b) => b.start - a.start)) {
      const when = new Date(e.start);
      entries.push({
        key: `s${e.id}`, label: `${who(e.player || 'Me')} ${shortDate(when)}`, when, kind: e.kind || '',
        player: e.player || 'Me', own: e.own !== false && (e.player || 'Me') === 'Me', file: e.name,
        car: e.car || '', place: placeOf(e.place ? `# place: ${e.place}` : heads[`log:${e.id}:0`]),
        lines: e.lines || 0, start: e.start, load: () => storedText(e),
      });
    }
  }

  async function addFiles(files) {
    for (const file of files) {
      const name = file.name.replace(/\.log$/, '');
      const player = name.includes('__') ? name.split('__')[0] : 'Me';
      const m = /(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)/.exec(name);
      const when = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : new Date(file.lastModified);
      entries.unshift({
        key: `f${file.name}${file.size}`, label: `${who(player)} ${shortDate(when)}`, when, kind: t('file: {name}', { name: file.name }),
        player, own: !name.includes('__'), file: file.name, car: '', place: '', lines: null, load: () => file.text(), checked: true,
      });
      // The car and the place from the file's head.
      try {
        const head = await file.slice(0, 4096).text();
        entries[0].car = ((/^# car: (.+)$/m.exec(head) || [])[1] || '').trim();
        entries[0].place = placeOf(head);
      } catch (e) { /* unreadable: left blank */ }
    }
    showList();
  }

  function showList() {
    const list = $('list');
    const checked = new Set([...list.querySelectorAll('label input:checked')].map((i) => i.value));
    list.replaceChildren();
    if (!entries.length) {
      list.append(el('div', { class: 'empty' }, t('No run stored yet: log a few runs in the game (the Logs part of the '
        + 'panel), or open log files exported earlier.')));
      return;
    }
    const row = (e) => {
      const box = el('input', { type: 'checkbox', value: e.key });
      box.checked = checked.has(e.key) || e.checked === true;
      e.checked = undefined;
      return el('label', {}, box, el('span', {}, longDate(e.when)), el('span', {}, who(e.player)),
        el('span', {}, e.car || ''), el('span', { class: 'dim', title: t('map and track number') }, e.place || ''),
        el('span', { class: 'dim' }, e.kind === 'free run' ? t('free run') : e.kind), el('span', { class: 'dim' },
          e.lines === null ? '' : t('{n} min', { n: Math.round(e.lines / 20 / 60 * 10) / 10 })));
    };
    if ($('view').value === 'flat') { for (const e of entries) list.append(row(e)); return; }
    // The tree: car, then place (map and track), then the runs; a group's box
    // ticks or unticks all the runs under it. Groups in the order of their
    // latest run (the entries come newest first).
    const groupBy = (items, keyOf) => {
      const groups = new Map();
      for (const e of items) {
        const k = keyOf(e);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(e);
      }
      return groups;
    };
    const branch = (title, items, inner, depth) => {
      const box = el('input', { type: 'checkbox' });
      const body = el('div', { class: 'branch' }, ...inner);
      const node = el('details', { class: `tree d${depth}` }, el('summary', {}, box, el('b', {}, title),
        el('span', { class: 'dim' }, ` ${t(items.length === 1 ? '{n} run' : '{n} runs', { n: items.length })}`)), body);
      node.open = open.has(`${depth}:${title}`) || (open.size === 0 && depth === 0);
      node.addEventListener('toggle', () => { if (node.open) open.add(`${depth}:${title}`); else open.delete(`${depth}:${title}`); });
      box.addEventListener('click', (ev) => ev.stopPropagation());
      box.addEventListener('change', () => {
        body.querySelectorAll('input').forEach((i) => { i.checked = box.checked; i.indeterminate = false; });
        syncTree();
      });
      return node;
    };
    for (const [car, byCar] of groupBy(entries, (e) => e.car || t('unknown car'))) {
      const places = [...groupBy(byCar, (e) => e.place || t('unknown place'))].map(([place, runs]) =>
        branch(place, runs, runs.map(row), 1));
      list.append(branch(car, byCar, places, 0));
    }
    syncTree();
  }
  // Tree view: the folders' boxes ticked, unticked or half, from their runs.
  const open = new Set();
  function syncTree() {
    const nodes = [...$('list').querySelectorAll('details.tree')].reverse();     // the deepest first
    for (const node of nodes) {
      const runs = [...node.querySelectorAll('.branch label input')];
      const on = runs.filter((i) => i.checked).length;
      const box = node.querySelector(':scope > summary input');
      box.checked = on > 0 && on === runs.length;
      box.indeterminate = on > 0 && on < runs.length;
    }
  }

  // The ticked logs, downloaded: one as its .log file, several in one zip
  // (the panel's Export all format), named as the panel names them.
  async function exportPicked() {
    const picked = [...$('list').querySelectorAll('label input:checked')].map((i) => entries.find((e) => e.key === i.value));
    if (!picked.length) { $('status').textContent = t('Pick a log or more to export.'); return; }
    const enc = new TextEncoder(), files = [], names = new Set();
    for (const e of [...picked].sort((a, b) => a.when - b.when)) {
      let name = e.key[0] === 's' && e.player !== 'Me' ? `${e.player}__${e.file}` : e.file;
      for (let k = 2; names.has(name); k++) name = e.file.replace(/(\.log)?$/, ` (${k})$1`);
      names.add(name);
      files.push({ name, data: enc.encode(await e.load()), date: e.when });
    }
    const one = files.length === 1;
    const blob = one ? new Blob([files[0].data], { type: 'text/plain' }) : OC.zip(files);
    const a = el('a', { href: URL.createObjectURL(blob),
      download: one ? files[0].name : `overspeed-logs_${longDate(new Date()).slice(0, 10)}.zip` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    $('status').textContent = one ? t('{name} exported.', { name: files[0].name })
      : tn('{n} log exported in one zip file.', '{n} logs exported in one zip file.', files.length);
  }

  async function compare() {
    const picked = [...$('list').querySelectorAll('label input:checked')].map((i) => entries.find((e) => e.key === i.value));
    // One race is enough: its laps are compared with each other.
    if (!picked.length) { $('status').textContent = t('Pick a run or more (the laps of a circuit race are compared with each other).'); return; }
    $('compare').disabled = true;
    remember('picked', JSON.stringify(picked.map((e) => e.key)));
    $('status').textContent = t('Comparing {n} runs…', { n: picked.length });
    await new Promise((r) => setTimeout(r, 30));   // let the status show
    try {
      const sources = [];
      for (const e of picked) sources.push({ label: e.label, text: await e.load(), own: e.own, file: e.file });
      const before = JSON.stringify(library);
      const { courses, notes } = OCEngine.analyse(sources, { library, laps: $('laps').value, stretch: Number($('stretch').value) });
      if (await inMph()) courses.forEach(toMph);
      if (JSON.stringify(library) !== before) await saveLibrary();
      showLibrary();
      $('notes').replaceChildren(...notes.map((n) => el('li', {}, n)));
      showCourses(courses);
      $('status').textContent = courses.length
        ? tn('{n} course.', '{n} courses.', courses.length) : t('Nothing to compare (see the notes).');
    } catch (err) {
      $('status').textContent = t('Analysis failed: {error}', { error: err.message });
      console.error(err);
    } finally {
      $('compare').disabled = false;
    }
  }

  function showCourses(courses) {
    const tabs = $('tabs');
    tabs.replaceChildren();
    const open = (k) => {
      remember('course', courses[k].title || '');
      [...tabs.children].forEach((b, i) => b.classList.toggle('on', i === k));
      OCReport.render($('report'), courses[k]);
      showHistory(library.find((c) => c.name === courses[k].courseName
        && OCEngine.carOf(c) === courses[k].courseCar) || null, false);
    };
    if (courses.length > 1) {
      courses.forEach((c, k) => {
        const b = el('button', {}, `${c.title}: ${(c.length / 1000).toFixed(2)} km, ${tn('{n} run', '{n} runs', c.runs.length)}`);
        b.addEventListener('click', () => open(k));
        tabs.append(b);
      });
    }
    // The course looked at last time, if it is among them.
    const was = courses.findIndex((c) => (c.title || '') === recall('course'));
    if (courses.length) open(Math.max(0, was)); else { $('report').replaceChildren(); showHistory(null); }
  }

  // Speeds in mph when the player picked mph in the panel (distances stay in metres).
  async function inMph() {
    const settings = (await api.storage.local.get('settings')).settings || {};
    return settings.units === 'mph';
  }
  function toMph(data) {
    const k = 1 / 1.609344, r = (v) => Math.round(v * k * 10) / 10;
    data.speedUnit = 'mph';
    if (data.threshold) data.threshold = r(data.threshold);
    data.runs.forEach((run) => { run.v = run.v.map(r); });
    for (const rows of Object.values(data.cornerRuns || {})) {
      rows.forEach((w) => { for (const f of ['entry', 'apex', 'exit']) if (typeof w[f] === 'number') w[f] = r(w[f]); });
    }
  }

  // ---- your courses ---------------------------------------------------------

  async function loadLibrary() {
    const got = (await api.storage.local.get('courses')).courses;
    library = got && Array.isArray(got.courses) ? got.courses : [];
  }

  async function saveLibrary() {
    await api.storage.local.set({ courses: { version: 1, courses: library } });
  }

  function showHistory(course, scroll = true) {
    shown = course;
    if (!course) $('history').replaceChildren(); else OCHistory.render($('history'), course);
    showLibrary();
    if (course && scroll) $('history').scrollIntoView({ behavior: 'smooth' });
  }

  const carLabel = (car) => car || t('no car');

  function showCars() {
    const cars = [...new Set(library.map(OCEngine.carOf))].sort();
    if (carShown !== null && !cars.includes(carShown)) carShown = null;
    const pick = $('carFilter');
    pick.replaceChildren(el('option', { value: '\u0000' }, t('every car')),
      ...cars.map((c) => el('option', { value: c }, carLabel(c))));
    pick.value = carShown === null ? '\u0000' : carShown;
  }

  function showLibrary() {
    showCars();
    const box = $('courses');
    box.replaceChildren();
    const listed = library.filter((c) => carShown === null || OCEngine.carOf(c) === carShown);
    if (!listed.length) {
      box.append(el('div', { class: 'dim' }, t('No course yet: compare a few of your runs, the course they share is '
        + 'saved here.')));
      return;
    }
    if (library.some((c) => !OCEngine.carOf(c)) && library.some((c) => OCEngine.carOf(c))) {
      box.append(el('div', { class: 'dim' }, t('Courses with no car are from before the cars: type their car in their '
        + 'car field (merged with that car\'s course of the same road, if it has one).')));
    }
    const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
    for (const course of listed) {
      const sameCar = (c) => c !== course && OCEngine.carOf(c) === OCEngine.carOf(course);
      const name = el('input', { type: 'text', maxlength: '60', title: t('Click to rename') });
      name.value = course.name;
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
      name.addEventListener('change', async () => {
        const wanted = name.value.trim();
        if (!wanted || library.some((c) => sameCar(c) && c.name.toLowerCase() === wanted.toLowerCase())) {
          $('libStatus').textContent = wanted ? t('This car already has a course named "{name}".', { name: wanted }) : t('A course needs a name.');
          name.value = course.name;
          return;
        }
        course.name = wanted;
        await saveLibrary();
        $('libStatus').textContent = t('Renamed "{name}".', { name: wanted });
        if (shown === course) OCHistory.render($('history'), course);
      });
      // Its car: change it to move the course (and its history) to another car.
      const car = el('input', { type: 'text', maxlength: '40', placeholder: t('no car'),
        title: t('The car of this course: change it to move the course and its history to another car') });
      car.value = OCEngine.carOf(course);
      car.addEventListener('keydown', (e) => { if (e.key === 'Enter') car.blur(); });
      car.addEventListener('change', async () => {
        const wanted = car.value.replace(/[\t\n\r]/g, ' ').trim();
        if (wanted === OCEngine.carOf(course)) return;
        // Moved as an import: merged into that car's course of the same road, if any.
        library.splice(library.indexOf(course), 1);
        const moved = Object.assign({}, course, { car: wanted });
        if (!wanted) delete moved.car;
        const result = OCEngine.mergeCourse(library, moved, wanted);
        await saveLibrary();
        $('libStatus').textContent = t('"{name}" moved to {car}: {result}.', { name: course.name, car: carLabel(wanted), result });
        if (shown === course) showHistory(null); else showLibrary();
      });
      const days = OCEngine.sessions(course).length;
      const record = course.runs.length ? fmt(Math.min(...course.runs.map((r) => r.time))) : '—';
      const history = el('button', {}, t('History'));
      history.addEventListener('click', () => showHistory(course));
      const del = el('button', { class: 'danger' }, t('Delete'));
      del.addEventListener('click', async () => {
        if (!del.dataset.sure) {
          del.dataset.sure = '1';
          del.textContent = t('Sure?');
          setTimeout(() => { delete del.dataset.sure; del.textContent = t('Delete'); }, 3000);
          return;
        }
        library.splice(library.indexOf(course), 1);
        await saveLibrary();
        $('libStatus').textContent = t('Deleted "{name}" and its history.', { name: course.name });
        if (shown === course) showHistory(null); else showLibrary();
      });
      const row = el('div', { class: `course${shown === course ? ' on' : ''}` }, name, car,
        el('span', {}, `${(course.length_m / 1000).toFixed(2)} km`),
        el('span', {}, tn('{n} run', '{n} runs', course.runs.length)), el('span', {}, tn('{n} session', '{n} sessions', days)),
        el('span', {}, t('record {time}', { time: record })), el('span', { class: 'acts' }, history, del));
      box.append(row);
    }
  }

  // The courses of the car picked (or all of them): one car per file is what
  // the Python tools expect (--courses courses-<car>.json).
  function exportLibrary() {
    const listed = library.filter((c) => carShown === null || OCEngine.carOf(c) === carShown);
    const blob = new Blob([JSON.stringify({ version: 1, courses: listed }, null, 1)], { type: 'application/json' });
    const slug = carShown ? '-' + carShown.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '';
    const a = el('a', { href: URL.createObjectURL(blob), download: `courses${slug}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  async function importLibrary(file) {
    try {
      const data = JSON.parse(await file.text());
      const incoming = Array.isArray(data.courses) ? data.courses : [];
      const valid = incoming.filter((c) => c && typeof c.name === 'string' && Array.isArray(c.path)
        && c.path.length > 1 && Array.isArray(c.runs) && typeof c.length_m === 'number');
      if (!valid.length) throw new Error(t('no course in this file'));
      const results = valid.map((c) => `${c.name}: ${OCEngine.mergeCourse(library, c, carShown || '')}`);
      await saveLibrary();
      showLibrary();
      $('libStatus').textContent = t('Imported. {results}.', { results: results.join('; ') });
    } catch (e) {
      $('libStatus').textContent = t('Not imported: {error}.', { error: e.message });
    }
  }

  $('all').addEventListener('click', () => { $('list').querySelectorAll('input').forEach((i) => { i.checked = true; }); syncTree(); });
  $('none').addEventListener('click', () => { $('list').querySelectorAll('input').forEach((i) => { i.checked = false; }); syncTree(); });
  $('list').addEventListener('change', (ev) => { if (ev.target.value) syncTree(); });
  $('view').value = recall('view') === 'flat' ? 'flat' : 'tree';
  if (entries.length) showList();
  $('view').addEventListener('change', () => { remember('view', $('view').value); showList(); });
  $('files').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', () => { addFiles([...$('fileInput').files]); $('fileInput').value = ''; });
  $('compare').addEventListener('click', compare);
  $('exportSel').addEventListener('click', exportPicked);
  $('laps').value = recall('laps') === 'all' ? 'all' : 'flying';
  $('laps').addEventListener('change', () => remember('laps', $('laps').value));
  if (['0', '100', '200', '300'].includes(recall('stretch'))) $('stretch').value = recall('stretch');
  $('stretch').addEventListener('change', () => remember('stretch', $('stretch').value));
  $('carFilter').addEventListener('change', () => {
    const v = $('carFilter').value;
    carShown = v === '\u0000' ? null : v;
    showLibrary();
  });
  $('exportLib').addEventListener('click', exportLibrary);
  $('importLib').addEventListener('click', () => $('libInput').click());
  $('libInput').addEventListener('change', () => {
    const file = $('libInput').files[0];
    $('libInput').value = '';
    if (file) importLibrary(file);
  });

  // "Analyse last run" (panel): your latest run against your best one on the
  // same course (or, on a course not stored yet, your run before it there).
  async function lastRun() {
    const own = entries.filter((e) => e.own);
    if (!own.length) { $('status').textContent = t('No run of yours stored yet.'); return; }
    const latest = own[0];
    const text = await latest.load();
    const source = { label: latest.label, text, own: true, file: latest.file };
    const course = OCEngine.courseOf(library, source, $('laps').value);
    let other = null;
    if (course) {
      const ranked = [...course.runs].sort((a, b) => a.time - b.time);
      for (const r of ranked) {
        other = own.find((e) => e !== latest && e.file === r.file);
        if (other) break;
      }
    }
    // Not stored yet: your latest run before it on the same road.
    for (const e of own.slice(1, 40)) {
      if (other) break;
      if (e.car !== latest.car) continue;
      $('status').textContent = t('Looking for your runs on this course… ({run})', { run: e.label });
      await new Promise((r) => setTimeout(r, 0));
      if (OCEngine.sameRoad(source, { label: e.label, text: await e.load(), own: true, file: e.file }, $('laps').value)) other = e;
    }
    const pick = new Set([latest.key].concat(other ? [other.key] : []));
    $('list').querySelectorAll('label input').forEach((i) => { i.checked = pick.has(i.value); });
    syncTree();
    if (!other) {
      $('status').textContent = t('Your latest run is alone on its course: nothing to compare it with yet.');
      return;
    }
    if (course) carShown = OCEngine.carOf(course);
    await compare();
  }

  // The panel's language first (settings.lang), then the page.
  async function setLanguage() {
    try { OC.pageLang = ((await api.storage.local.get('settings')).settings || {}).lang || 'auto'; } catch (e) { /* default */ }
    document.documentElement.lang = OC.lang();
    OC.translatePage(document);
  }

  setLanguage().then(() => Promise.all([
    loadStored().then(showList).catch((e) => { $('status').textContent = t('Could not read the runs: {error}', { error: e.message }); }),
    loadLibrary().then(showLibrary).catch((e) => { $('libStatus').textContent = t('Could not read your courses: {error}', { error: e.message }); }),
  ])).then(() => {
    if (location.hash === '#last') {
      history.replaceState(null, '', location.pathname);
      lastRun().catch((e) => { $('status').textContent = t('Could not open your last run: {error}', { error: e.message }); });
      return;
    }
    // The runs compared last time, ticked and compared again (those still stored).
    let keys = [];
    try { keys = JSON.parse(recall('picked') || '[]'); } catch (e) { keys = []; }
    const pick = new Set(keys.filter((k) => entries.some((e) => e.key === k)));
    if (!pick.size) return;
    $('list').querySelectorAll('label input').forEach((i) => { i.checked = pick.has(i.value); });
    syncTree();
    compare();
  });
})();
