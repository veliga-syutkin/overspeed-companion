// The add-on's analysis page: the stored runs (and log files opened from
// the disk), compared by engine.js and drawn by report.js.
'use strict';

(function () {
  const api = globalThis.browser ?? globalThis.chrome;
  const $ = (id) => document.getElementById(id);
  const entries = [];   // { key, label, when, kind, player, own, file, lines, load() }
  let library = [];     // your courses (engine.js), stored under 'courses'
  let shown = null;     // the course whose history is shown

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

  async function loadStored() {
    const index = (await api.storage.local.get('logs:index'))['logs:index'] || [];
    for (const e of [...index].sort((a, b) => b.start - a.start)) {
      const when = new Date(e.start);
      entries.push({
        key: `s${e.id}`, label: `${e.player || 'Me'} ${shortDate(when)}`, when, kind: e.kind || '',
        player: e.player || 'Me', own: e.own !== false && (e.player || 'Me') === 'Me', file: e.name,
        lines: e.lines || 0, load: () => storedText(e),
      });
    }
  }

  function addFiles(files) {
    for (const file of files) {
      const name = file.name.replace(/\.log$/, '');
      const player = name.includes('__') ? name.split('__')[0] : 'Me';
      const m = /(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)/.exec(name);
      const when = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : new Date(file.lastModified);
      entries.unshift({
        key: `f${file.name}${file.size}`, label: `${player} ${shortDate(when)}`, when, kind: 'file: ' + file.name,
        player, own: !name.includes('__'), file: file.name, lines: null, load: () => file.text(), checked: true,
      });
    }
    showList();
  }

  function showList() {
    const list = $('list');
    const checked = new Set([...list.querySelectorAll('input:checked')].map((i) => i.value));
    list.replaceChildren();
    if (!entries.length) {
      list.append(el('div', { class: 'empty' }, 'No run stored yet: log a few runs in the game (the Logs part of the '
        + 'panel), or open log files exported earlier.'));
      return;
    }
    for (const e of entries) {
      const box = el('input', { type: 'checkbox', value: e.key });
      box.checked = checked.has(e.key) || e.checked === true;
      e.checked = undefined;
      list.append(el('label', {}, box, el('span', {}, longDate(e.when)), el('span', {}, e.player),
        el('span', { class: 'dim' }, e.kind), el('span', { class: 'dim' },
          e.lines === null ? '' : `${Math.round(e.lines / 20 / 60 * 10) / 10} min`)));
    }
  }

  async function compare() {
    const picked = [...$('list').querySelectorAll('input:checked')].map((i) => entries.find((e) => e.key === i.value));
    if (picked.length < 2) { $('status').textContent = 'Pick two runs or more.'; return; }
    $('compare').disabled = true;
    $('status').textContent = `Comparing ${picked.length} runs…`;
    await new Promise((r) => setTimeout(r, 30));   // let the status show
    try {
      const sources = [];
      for (const e of picked) sources.push({ label: e.label, text: await e.load(), own: e.own, file: e.file });
      const before = JSON.stringify(library);
      const { courses, notes } = OCEngine.analyse(sources, { library });
      if (JSON.stringify(library) !== before) await saveLibrary();
      showLibrary();
      $('notes').replaceChildren(...notes.map((n) => el('li', {}, n)));
      showCourses(courses);
      $('status').textContent = courses.length
        ? `${courses.length} course${courses.length > 1 ? 's' : ''}.` : 'Nothing to compare (see the notes).';
    } catch (err) {
      $('status').textContent = `Analysis failed: ${err.message}`;
      console.error(err);
    } finally {
      $('compare').disabled = false;
    }
  }

  function showCourses(courses) {
    const tabs = $('tabs');
    tabs.replaceChildren();
    const open = (k) => {
      [...tabs.children].forEach((b, i) => b.classList.toggle('on', i === k));
      OCReport.render($('report'), courses[k]);
      showHistory(library.find((c) => c.name === courses[k].courseName) || null, false);
    };
    if (courses.length > 1) {
      courses.forEach((c, k) => {
        const b = el('button', {}, `${c.title}: ${(c.length / 1000).toFixed(2)} km, ${c.runs.length} runs`);
        b.addEventListener('click', () => open(k));
        tabs.append(b);
      });
    }
    if (courses.length) open(0); else { $('report').replaceChildren(); showHistory(null); }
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

  function showLibrary() {
    const box = $('courses');
    box.replaceChildren();
    if (!library.length) {
      box.append(el('div', { class: 'dim' }, 'No course yet: compare a few of your runs, the course they share is '
        + 'saved here.'));
      return;
    }
    const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
    for (const course of library) {
      const name = el('input', { type: 'text', maxlength: '60', title: 'Click to rename' });
      name.value = course.name;
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
      name.addEventListener('change', async () => {
        const wanted = name.value.trim();
        if (!wanted || library.some((c) => c !== course && c.name.toLowerCase() === wanted.toLowerCase())) {
          $('libStatus').textContent = wanted ? `There is already a course named "${wanted}".` : 'A course needs a name.';
          name.value = course.name;
          return;
        }
        course.name = wanted;
        await saveLibrary();
        $('libStatus').textContent = `Renamed "${wanted}".`;
        if (shown === course) OCHistory.render($('history'), course);
      });
      const days = OCEngine.sessions(course).length;
      const record = course.runs.length ? fmt(Math.min(...course.runs.map((r) => r.time))) : '—';
      const history = el('button', {}, 'History');
      history.addEventListener('click', () => showHistory(course));
      const del = el('button', { class: 'danger' }, 'Delete');
      del.addEventListener('click', async () => {
        if (del.textContent !== 'Sure?') {
          del.textContent = 'Sure?';
          setTimeout(() => { del.textContent = 'Delete'; }, 3000);
          return;
        }
        library.splice(library.indexOf(course), 1);
        await saveLibrary();
        $('libStatus').textContent = `Deleted "${course.name}" and its history.`;
        if (shown === course) showHistory(null); else showLibrary();
      });
      const row = el('div', { class: `course${shown === course ? ' on' : ''}` }, name,
        el('span', {}, `${(course.length_m / 1000).toFixed(2)} km`),
        el('span', {}, `${course.runs.length} runs`), el('span', {}, `${days} session${days === 1 ? '' : 's'}`),
        el('span', {}, `record ${record}`), el('span', { class: 'acts' }, history, del));
      box.append(row);
    }
  }

  function exportLibrary() {
    const blob = new Blob([JSON.stringify({ version: 1, courses: library }, null, 1)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'courses.json' });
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
      if (!valid.length) throw new Error('no course in this file');
      const results = valid.map((c) => `${c.name}: ${OCEngine.mergeCourse(library, c)}`);
      await saveLibrary();
      showLibrary();
      $('libStatus').textContent = `Imported. ${results.join('; ')}.`;
    } catch (e) {
      $('libStatus').textContent = `Not imported: ${e.message}.`;
    }
  }

  $('all').addEventListener('click', () => $('list').querySelectorAll('input').forEach((i) => { i.checked = true; }));
  $('none').addEventListener('click', () => $('list').querySelectorAll('input').forEach((i) => { i.checked = false; }));
  $('files').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', () => { addFiles([...$('fileInput').files]); $('fileInput').value = ''; });
  $('compare').addEventListener('click', compare);
  $('exportLib').addEventListener('click', exportLibrary);
  $('importLib').addEventListener('click', () => $('libInput').click());
  $('libInput').addEventListener('change', () => {
    const file = $('libInput').files[0];
    $('libInput').value = '';
    if (file) importLibrary(file);
  });

  loadStored().then(showList).catch((e) => { $('status').textContent = `Could not read the runs: ${e.message}`; });
  loadLibrary().then(showLibrary).catch((e) => { $('libStatus').textContent = `Could not read your courses: ${e.message}`; });
})();
