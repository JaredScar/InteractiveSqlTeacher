'use strict';

const STORAGE_KEY = 'querylab.v1';
const state = { idx: 0, done: new Set(), xp: 0, streak: 0, attempts: {}, editorCache: {} };
let SQL = null;
let lastMine = null;
let lastExpected = null;
let resetArmed = false;
let resetTimer = 0;

const $ = sel => document.querySelector(sel);

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    const idx = Number(saved.idx);
    if (Number.isInteger(idx) && idx >= 0 && idx < LESSONS.length) state.idx = idx;
    if (Array.isArray(saved.done)) {
      saved.done.forEach(n => {
        if (Number.isInteger(n) && n >= 0 && n < LESSONS.length) state.done.add(n);
      });
    }
    if (typeof saved.xp === 'number' && saved.xp >= 0 && saved.xp < 100000) state.xp = Math.floor(saved.xp);
    if (typeof saved.streak === 'number' && saved.streak >= 0 && saved.streak <= LESSONS.length) state.streak = Math.floor(saved.streak);
    copyMap(saved.attempts, state.attempts, value => Number.isInteger(value) && value >= 0 && value < 1000);
    copyMap(saved.editorCache, state.editorCache, value => typeof value === 'string' && value.length <= 20000);
  } catch (e) { /* private mode or an older save */ }
}

function copyMap(source, target, ok) {
  if (!source || typeof source !== 'object') return;
  Object.keys(source).forEach(key => {
    const n = Number(key);
    if (Number.isInteger(n) && n >= 0 && n < LESSONS.length && ok(source[key])) target[n] = source[key];
  });
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      idx: state.idx,
      done: [...state.done],
      xp: state.xp,
      streak: state.streak,
      attempts: state.attempts,
      editorCache: state.editorCache,
    }));
  } catch (e) { /* storage full or blocked */ }
}

function say(html, mood) {
  const bubble = $('#bubble');
  const buddy = $('#buddy');
  const mouth = $('#mouth');
  bubble.className = 'bubble' + (mood ? ' ' + mood : '');
  bubble.innerHTML = `<span>${html}</span>`;
  if (mouth) mouth.setAttribute('d', mood === 'bad' ? 'M28 46q4-3 8 0' : mood === 'ok' ? 'M26 44q6 6 12 0' : 'M27 45q5 4 10 0');
  if (!buddy) return;
  buddy.classList.remove('bounce', 'oops');
  void buddy.offsetWidth;
  buddy.classList.add(mood === 'bad' ? 'oops' : 'bounce');
}

function freshDb() {
  const db = new SQL.Database();
  try {
    db.run(SEED);
    return db;
  } catch (e) {
    db.close();
    throw e;
  }
}

/* A fresh database every run, so experimenting can't wreck the lesson data. */
function execSql(sql) {
  const db = freshDb();
  try {
    const results = db.exec(sql);
    return results.length ? results[results.length - 1] : { columns: [], values: [] };
  } finally {
    db.close();
  }
}

function safeExec(sql) {
  const started = performance.now();
  try {
    return { result: execSql(sql), ms: performance.now() - started };
  } catch (e) {
    return { error: e && e.message ? e.message : String(e) };
  }
}

const KW = 'SELECT|FROM|WHERE|AND|OR|NOT|IN|IS|NULL|AS|ORDER|BY|GROUP|HAVING|LIMIT|OFFSET|JOIN|LEFT|RIGHT|INNER|OUTER|FULL|CROSS|ON|DISTINCT|ASC|DESC|BETWEEN|LIKE|CASE|WHEN|THEN|ELSE|END|UNION|ALL|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|WITH|EXISTS|OVER|PARTITION';
const FN = 'COUNT|SUM|AVG|MIN|MAX|ROUND|UPPER|LOWER|LENGTH|COALESCE|SUBSTR|DATE|STRFTIME|CAST|IFNULL|ROW_NUMBER|RANK|DENSE_RANK|LAG|LEAD|NTILE';
const TOKEN_RE = new RegExp(`(--[^\\n]*)|('(?:[^']|'')*'?)|\\b(\\d+(?:\\.\\d+)?)\\b|\\b(${FN})(?=\\s*\\()|\\b(${KW})\\b`, 'gi');

function highlight(src) {
  const text = String(src);
  let out = '';
  let last = 0;
  text.replace(TOKEN_RE, (match, comment, str, num, fn, kw, offset) => {
    out += esc(text.slice(last, offset));
    const cls = comment ? 'com' : str ? 'str' : num ? 'num' : fn ? 'fn' : 'kw';
    out += `<span class="tok-${cls}">${esc(match)}</span>`;
    last = offset + match.length;
    return match;
  });
  return out + esc(text.slice(last)) + '\n';
}

const code = $('#code');
const hl = $('#highlight');
const gutter = $('#gutter');

function syncEditor() {
  hl.innerHTML = highlight(code.value);
  const count = code.value.split('\n').length;
  gutter.textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n');
  $('#placeholder').style.display = code.value ? 'none' : 'block';
  state.editorCache[state.idx] = code.value;
  saveState();
}

function insertAtCursor(text, opts) {
  const start = code.selectionStart;
  const end = code.selectionEnd;
  let chunk = text;
  if (!(opts && opts.raw) && start === end) {
    const prev = code.value.charAt(start - 1);
    if (prev && !/[\s(.]/.test(prev)) chunk = ' ' + chunk;
  }
  code.value = code.value.slice(0, start) + chunk + code.value.slice(end);
  code.selectionStart = code.selectionEnd = start + chunk.length;
  code.focus();
  syncEditor();
}

code.addEventListener('input', syncEditor);
code.addEventListener('scroll', () => {
  hl.scrollTop = code.scrollTop;
  hl.scrollLeft = code.scrollLeft;
  gutter.scrollTop = code.scrollTop;
});
code.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    if (e.shiftKey) check();
    else run();
  } else if (e.key === 'Tab') {
    e.preventDefault();
    insertAtCursor('  ', { raw: true });
  }
});

function renderSidebar() {
  let html = '';
  let mod = null;
  LESSONS.forEach((lesson, i) => {
    if (lesson.module !== mod) {
      mod = lesson.module;
      html += `<div class="mod-title">${esc(mod)}</div>`;
    }
    const cls = [i === state.idx ? 'active' : '', state.done.has(i) ? 'done' : ''].filter(Boolean).join(' ');
    const current = i === state.idx ? ' aria-current="true"' : '';
    html += `<button type="button" class="lesson-btn ${cls}" data-i="${i}"${current}><span class="status">${state.done.has(i) ? '✓' : i + 1}</span>${esc(lesson.title)}</button>`;
  });
  const list = $('#lessonList');
  list.innerHTML = html;
  list.querySelectorAll('.lesson-btn').forEach(btn => {
    btn.addEventListener('click', () => loadLesson(+btn.dataset.i));
  });
}

function renderSchema() {
  const root = $('#schemaList');
  root.innerHTML = SCHEMA.map(table => `
    <div class="table-card">
      <header>
        <button type="button" class="table-name" data-insert="${esc(table.name)}" title="Insert ${esc(table.name)}">${table.emoji} ${esc(table.name)}</button>
        <span>${table.rows} rows</span>
      </header>
      ${table.cols.map(([name, type, key]) => `
        <button type="button" class="col-row" data-insert="${esc(name)}" title="Insert ${esc(name)}">
          <span>${esc(name)}${key === 'pk' ? '<span class="tag pk">KEY</span>' : key === 'fk' ? '<span class="tag fk">LINK</span>' : ''}</span>
          <span class="t">${esc(type)}</span>
        </button>`).join('')}
    </div>`).join('');
  root.querySelectorAll('[data-insert]').forEach(el => {
    el.addEventListener('click', () => {
      insertAtCursor(el.dataset.insert);
      toast(`Added <code>${esc(el.dataset.insert)}</code> to your query`);
    });
  });
}

function renderProgress() {
  const n = state.done.size;
  const total = LESSONS.length;
  const width = (n / total * 100) + '%';
  $('#progressBar').style.width = width;
  const mobileBar = $('#progressBarMobile');
  if (mobileBar) mobileBar.style.width = width;
  const progress = $('#progress');
  if (progress) {
    progress.setAttribute('aria-valuenow', String(n));
    progress.setAttribute('aria-valuemax', String(total));
  }
  $('#journeyText').textContent = n === 0
    ? `${total} bite-sized lessons · about 5 min each`
    : n === total
      ? 'All done! You\'re a SQL star 🌟'
      : `${n} of ${total} done. Keep it up!`;
  $('#xp').textContent = String(state.xp);
  $('#streak').textContent = String(state.streak);
}

function renderMobileNav() {
  const lesson = LESSONS[state.idx];
  $('#mobileLabel').textContent = `${state.idx + 1}/${LESSONS.length} · ${lesson.title}`;
  $('#prevLesson').disabled = state.idx === 0;
  $('#nextLesson').disabled = state.idx === LESSONS.length - 1;
}

function loadLesson(i) {
  state.idx = i;
  const lesson = LESSONS[i];
  document.title = `${lesson.title} · Querylab`;
  $('#lessonModule').textContent = `${lesson.module} · Lesson ${i + 1} of ${LESSONS.length}`;
  $('#lessonTitle').textContent = lesson.title;
  $('#lessonConcept').innerHTML = lesson.concept;
  $('#lessonExample').innerHTML = highlight(lesson.example);
  $('#lessonTask').innerHTML = lesson.task;
  $('#hintBox').innerHTML = '💡 ' + esc(lesson.hint);
  $('#hintBox').classList.remove('show');
  $('#solBox').querySelector('pre').innerHTML = highlight(lesson.solution);
  $('#solBox').classList.remove('show');
  code.value = state.editorCache[i] != null ? state.editorCache[i] : lesson.starter;
  syncEditor();
  lastMine = null;
  if (SQL) {
    const expected = safeExec(lesson.solution);
    lastExpected = expected.error ? null : expected.result;
  } else {
    lastExpected = null;
  }
  setResView('mine');
  renderSidebar();
  renderProgress();
  renderMobileNav();
  switchPane('learn');
  const panel = document.querySelector('.lesson');
  if (panel) panel.scrollTop = 0;
  const active = document.querySelector('.lesson-btn.active');
  if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
  say(state.done.has(i)
    ? 'You\'ve already solved this one. Feel free to practise again! 😊'
    : CHEERS[i % CHEERS.length]);
}

function renderTable(res) {
  if (!res || !res.columns.length) {
    return `<div class="empty"><div class="big">🤷</div>Your query ran, but no rows came back.<br>Check your WHERE conditions?</div>`;
  }
  const head = res.columns.map(col => `<th>${esc(col)}</th>`).join('');
  const rows = res.values.slice(0, 200).map(row => '<tr>' + row.map(value => {
    if (value === null) return '<td class="null" title="NULL — no value">empty</td>';
    const isNum = typeof value === 'number';
    return `<td class="${isNum ? 'num' : ''}">${esc(isNum ? value.toLocaleString() : value)}</td>`;
  }).join('') + '</tr>').join('');
  const more = res.values.length > 200 ? `<p class="hint-line">Showing the first 200 rows.</p>` : '';
  return `${more}<table class="grid"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

function setResView(view) {
  document.querySelectorAll('[data-res]').forEach(tab => {
    const on = tab.dataset.res === view;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const body = $('#resBody');
  const meta = $('#resMeta');
  body.scrollTop = 0;
  if (view === 'expected') {
    if (lastExpected) {
      body.innerHTML = renderTable(lastExpected);
      meta.textContent = `${lastExpected.values.length} ${lastExpected.values.length === 1 ? 'row' : 'rows'}`;
    } else if (!SQL) {
      body.innerHTML = `<div class="empty"><div class="big">⏳</div>Still warming up…</div>`;
      meta.textContent = '';
    } else {
      body.innerHTML = `<div class="empty"><div class="big">🛠️</div>The target for this lesson didn't run.</div>`;
      meta.textContent = '';
    }
    return;
  }
  if (!lastMine) {
    body.innerHTML = `<div class="empty"><div class="big">🧪</div>Your results will show up here.<br>Write a query, then press <b>Run</b> to try it out.</div>`;
    meta.textContent = '';
    return;
  }
  if (lastMine.error) {
    const friendly = friendlyError(lastMine.error);
    body.innerHTML = `<div class="err"><h4>${friendly.title}</h4>${friendly.tip}
      <details><summary>Show the technical message</summary><pre>${esc(lastMine.error)}</pre></details></div>`;
    meta.textContent = '';
    return;
  }
  body.innerHTML = renderTable(lastMine.result);
  const n = lastMine.result.values.length;
  const timing = lastMine.ms < 1 ? 'instant' : `${lastMine.ms.toFixed(0)} ms`;
  meta.textContent = `${n} ${n === 1 ? 'row' : 'rows'} · ${timing} ⚡`;
}

function meaningfulSql(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '').trim();
}

function run(opts) {
  const quiet = opts && opts.quiet;
  if (!SQL) {
    if (!quiet) toast('Still warming up the database, one sec…');
    return null;
  }
  if (!meaningfulSql(code.value)) {
    lastMine = null;
    setResView('mine');
    if (!quiet) say('Write a SQL query first, then press <b>Run</b>.', 'hint');
    return null;
  }
  lastMine = safeExec(code.value);
  setResView('mine');
  if (!quiet) {
    if (lastMine.error) say(friendlyError(lastMine.error).short, 'bad');
    else if (!lastMine.result.values.length) say('It ran, but no rows came back. If you used <b>WHERE</b>, try a gentler filter.', 'hint');
    else say('It ran! 🎉 Compare it with “What we\'re aiming for”, then hit <b>Check my answer</b>.');
  }
  return lastMine;
}

function gradeMessage(kind, mine, expected) {
  const cols = expected.columns.map(col => `<code>${esc(col)}</code>`).join(', ');
  const n = expected.values.length;
  const got = mine.values.length;
  switch (kind) {
    case 'ncols':
      return `So close! We're looking for <b>${expected.columns.length}</b> column${expected.columns.length === 1 ? '' : 's'} (${cols}), and you've got ${mine.columns.length}.`;
    case 'colnames':
      return `The values are right. Name the columns ${cols}.`;
    case 'colorder':
      return `Right columns, but the order should be ${cols}.`;
    case 'nrows':
      return `Nearly! We want <b>${n}</b> row${n === 1 ? '' : 's'}, and you've got ${got}. Check your filters.`;
    case 'roworder':
      return 'Right rows, just in a different order. Check your <b>ORDER BY</b>.';
    default:
      return 'The shape is right, but some values differ. Peek at “What we\'re aiming for”.';
  }
}

function check() {
  const result = run({ quiet: true });
  if (!result) return;
  if (result.error) {
    say(friendlyError(result.error).short, 'bad');
    return;
  }
  const lesson = LESSONS[state.idx];
  if (!lastExpected) {
    say('Still preparing the target result. Give it another second.', 'hint');
    return;
  }
  state.attempts[state.idx] = (state.attempts[state.idx] || 0) + 1;
  const verdict = analyzeResult(result.result, lastExpected, { ordered: lesson.ordered, names: lesson.names });
  const missing = verdict.ok ? missingKeyword(code.value, lesson.must) : null;
  if (verdict.ok && missing) {
    const extra = state.attempts[state.idx] >= 2 ? ' Stuck? Try 💡 <b>Give me a hint</b>.' : '';
    say((lesson.mustHint || `The rows match. Now use <b>${esc(missing)}</b> in the query.`) + extra, 'hint');
    saveState();
    return;
  }
  if (verdict.ok) {
    say('Yes! That\'s exactly right! 🥳', 'ok');
    if (!state.done.has(state.idx)) {
      const first = state.attempts[state.idx] === 1;
      const gain = first ? 50 : 30;
      state.done.add(state.idx);
      state.xp += gain;
      state.streak = first ? state.streak + 1 : 0;
      const finished = state.done.size === LESSONS.length;
      $('#modalTitle').textContent = finished ? 'You finished the course! 🌟' : first ? 'First try, amazing!' : 'You did it!';
      const progress = finished
        ? 'That\'s every lesson. Seriously impressive work.'
        : `${state.done.size} of ${LESSONS.length} lessons done. On to the next one?`;
      $('#modalText').innerHTML = `<span class="xp-gain">+${gain} XP</span><br>${progress}`;
      $('#nextBtn').textContent = state.idx === LESSONS.length - 1 ? 'Back to the start' : 'Next lesson →';
      saveState();
      renderProgress();
      renderSidebar();
      setTimeout(() => {
        $('#overlay').classList.add('show');
        $('#nextBtn').focus();
        confetti();
      }, 350);
    } else {
      saveState();
    }
    return;
  }
  const extra = state.attempts[state.idx] >= 2 ? ' Stuck? Try 💡 <b>Give me a hint</b>.' : '';
  say(gradeMessage(verdict.kind, result.result, lastExpected) + extra, 'hint');
  saveState();
}

function confetti() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#6d5ce8', '#22b07d', '#f5a524', '#f0646a', '#0ea5e9', '#ff9fb0'];
  for (let i = 0; i < 70; i++) {
    const piece = document.createElement('div');
    piece.className = 'confetti';
    piece.style.left = (Math.random() * 100) + 'vw';
    piece.style.background = colors[i % colors.length];
    piece.style.animationDuration = (1.6 + Math.random() * 1.6) + 's';
    piece.style.animationDelay = (Math.random() * 0.3) + 's';
    piece.style.transform = `rotate(${Math.random() * 360}deg)`;
    document.body.appendChild(piece);
    setTimeout(() => piece.remove(), 3600);
  }
}

function switchPane(pane) {
  document.querySelectorAll('[data-pane]').forEach(tab => {
    const on = tab.dataset.pane === pane;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.querySelectorAll('.pane').forEach(el => el.classList.toggle('active', el.id === 'pane-' + pane));
}

function disarmReset() {
  resetArmed = false;
  document.querySelectorAll('[data-reset]').forEach(btn => {
    btn.textContent = btn.dataset.resetLabel;
  });
}

function requestReset() {
  if (!resetArmed) {
    resetArmed = true;
    document.querySelectorAll('[data-reset]').forEach(btn => { btn.textContent = 'Sure?'; });
    toast('Click reset again to clear all progress');
    clearTimeout(resetTimer);
    resetTimer = setTimeout(disarmReset, 2800);
    return;
  }
  clearTimeout(resetTimer);
  disarmReset();
  state.done.clear();
  state.xp = 0;
  state.streak = 0;
  state.attempts = {};
  state.editorCache = {};
  try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
  loadLesson(0);
  say('All reset. Lesson 1, a clean slate. ✨');
  toast('Progress cleared');
}

let toastTimer = 0;
function toast(html) {
  const el = $('#toast');
  el.innerHTML = html;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

function siteBase() {
  const url = new URL(document.baseURI);
  const last = url.pathname.split('/').pop();
  if (last && last.includes('.')) url.pathname = url.pathname.replace(/[^/]*$/, '');
  else if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.href;
}

function setEngine(mode, label) {
  const el = $('#engine');
  el.classList.remove('ready', 'bad');
  if (mode) el.classList.add(mode);
  el.querySelector('span').textContent = label;
}

async function bootSql() {
  if (typeof initSqlJs !== 'function') {
    setEngine('bad', 'Database offline');
    say('The database library didn\'t load. Refresh the page and try again.', 'bad');
    return;
  }
  try {
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 20000));
    SQL = await Promise.race([
      initSqlJs({ locateFile: file => new URL('vendor/' + file, siteBase()).href }),
      timeout,
    ]);
    const probe = safeExec('SELECT COUNT(*) AS n FROM employees');
    if (probe.error) throw new Error(probe.error);
    setEngine('ready', 'Ready to go');
    $('#runBtn').disabled = false;
    $('#checkBtn').disabled = false;
    const expected = safeExec(LESSONS[state.idx].solution);
    lastExpected = expected.error ? null : expected.result;
    if (document.querySelector('[data-res].active')?.dataset.res === 'expected') setResView('expected');
    LESSONS.forEach((lesson, i) => {
      const checkSolution = safeExec(lesson.solution);
      if (checkSolution.error) console.warn('Lesson solution failed', i, lesson.title, checkSolution.error);
    });
  } catch (e) {
    setEngine('bad', 'Database offline');
    say('I couldn\'t start the database. Open this site over http (GitHub Pages or a local server), not as a saved file.', 'bad');
  }
}

document.querySelectorAll('[data-pane]').forEach(tab => {
  tab.addEventListener('click', () => switchPane(tab.dataset.pane));
});
document.querySelectorAll('[data-res]').forEach(tab => {
  tab.addEventListener('click', () => setResView(tab.dataset.res));
});
$('#runBtn').addEventListener('click', () => run());
$('#checkBtn').addEventListener('click', check);
$('#hintBtn').addEventListener('click', () => $('#hintBox').classList.toggle('show'));
$('#solBtn').addEventListener('click', () => {
  const box = $('#solBox');
  box.classList.toggle('show');
  if (box.classList.contains('show')) say('No shame in peeking! Try typing it out yourself. That\'s how it sticks. 🧠');
});
$('#resetBtn').addEventListener('click', () => {
  code.value = LESSONS[state.idx].starter;
  syncEditor();
  say('Fresh start! ✨');
});
$('#tryExample').addEventListener('click', () => {
  code.value = LESSONS[state.idx].example;
  syncEditor();
  const result = run({ quiet: true });
  if (result && result.error) say(friendlyError(result.error).short, 'bad');
  else say('That\'s the example running. Now tweak it to solve your challenge!');
});
$('#nextBtn').addEventListener('click', () => {
  $('#overlay').classList.remove('show');
  loadLesson((state.idx + 1) % LESSONS.length);
});
$('#prevLesson').addEventListener('click', () => { if (state.idx > 0) loadLesson(state.idx - 1); });
$('#nextLesson').addEventListener('click', () => { if (state.idx < LESSONS.length - 1) loadLesson(state.idx + 1); });
$('#overlay').addEventListener('click', e => { if (e.target.id === 'overlay') $('#overlay').classList.remove('show'); });
document.querySelectorAll('[data-reset]').forEach(btn => btn.addEventListener('click', requestReset));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') $('#overlay').classList.remove('show');
});

const returning = (() => { loadState(); return state.done.size > 0 || state.xp > 0; })();
renderSchema();
renderProgress();
loadLesson(state.idx);
if (returning) {
  say(`Welcome back! ${state.done.size} of ${LESSONS.length} done. Your queries are still here. 👋`);
} else {
  say('Hi, I\'m Dot! 👋 Read the lesson, write your query, and press <b>Run</b> as often as you like. <b>Check my answer</b> when you\'re ready.');
}
if (window.matchMedia('(min-width: 1081px)').matches) code.focus();
bootSql();
