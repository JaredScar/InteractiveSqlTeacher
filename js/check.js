'use strict';

function esc(s) {
  return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function editDistance(a, b) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 4) return 5;
  const prev = new Array(b.length + 1);
  const cur = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    let rowMin = cur[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > 4) return 5;
    for (let j = 0; j <= b.length; j++) prev[j] = cur[j];
  }
  return prev[b.length];
}

function closestName(input, options) {
  const n = String(input).toLowerCase();
  let best = null;
  let bestD = 3;
  options.forEach(opt => {
    const o = opt.toLowerCase();
    let d = editDistance(n, o);
    if ((o.startsWith(n) && n.length >= 3) || (n.startsWith(o) && o.length >= 3 && n.length - o.length <= 3)) {
      d = Math.min(d, 1);
    }
    if (d > 0 && d < bestD) {
      best = opt;
      bestD = d;
    }
  });
  return best;
}

function schemaColumnNames() {
  const names = [];
  SCHEMA.forEach(table => {
    table.cols.forEach(col => {
      if (!names.includes(col[0])) names.push(col[0]);
    });
  });
  return names;
}

function normCell(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value * 100) / 100;
  return value;
}

function normCol(name) {
  return String(name).trim().replace(/^["'`]|["'`]$/g, '').toLowerCase();
}

function rowKeys(result) {
  return result.values.map(row => JSON.stringify(row.map(normCell)));
}

function sameKeys(a, b) {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

/* Compare a learner's result with the lesson solution.
   opts.ordered  row order matters
   opts.names    output column names matter (AS aliases) */
function analyzeResult(mine, expected, opts) {
  const ordered = !!(opts && opts.ordered);
  const checkNames = !!(opts && opts.names);
  if (!mine || !expected || !mine.columns || !expected.columns) return { ok: false, kind: 'values' };
  if (mine.columns.length !== expected.columns.length) return { ok: false, kind: 'ncols' };

  const got = rowKeys(mine);
  const want = rowKeys(expected);
  const sameOrder = sameKeys(got, want);
  const sameSet = sameKeys(got.slice().sort(), want.slice().sort());
  const valuesOk = ordered ? sameOrder : sameSet;

  const gotNames = mine.columns.map(normCol);
  const wantNames = expected.columns.map(normCol);
  const namesExact = gotNames.join('\0') === wantNames.join('\0');
  const namesPerm = gotNames.slice().sort().join('\0') === wantNames.slice().sort().join('\0');

  if (!namesExact && namesPerm) return { ok: false, kind: 'colorder', valuesOk };
  if (checkNames && !namesExact && valuesOk) return { ok: false, kind: 'colnames', valuesOk: true };
  if (valuesOk) return { ok: true, kind: 'ok' };
  if (got.length !== want.length) return { ok: false, kind: 'nrows' };
  if (ordered && sameSet) return { ok: false, kind: 'roworder' };
  return { ok: false, kind: 'values' };
}

function identFrom(msg, pattern) {
  const match = msg.match(pattern);
  if (!match) return null;
  return match[1].split('.').pop().replace(/["'`]/g, '');
}

function didYouMean(name, options) {
  const hint = closestName(name, options);
  return hint ? ` Did you mean <code>${esc(hint)}</code>?` : '';
}

/* Turn SQLite's message into something a beginner can act on. */
function friendlyError(msg) {
  const text = String(msg || '');
  let name = identFrom(text, /no such column:\s*["'`]?([\w.]+)["'`]?/i);
  if (name) {
    const suggestion = didYouMean(name, schemaColumnNames());
    return {
      title: `Hmm, I can't find a column called "${esc(name)}"`,
      tip: `${suggestion ? suggestion.trim() + ' ' : ''}Double-check the spelling in the 🗂️ Tables tab. It might also live in a different table.`,
      short: `Can't find <code>${esc(name)}</code>.${suggestion || ' Check the Tables tab for the spelling.'}`,
    };
  }

  name = identFrom(text, /no such table:\s*["'`]?([\w.]+)["'`]?/i);
  if (name) {
    const suggestion = didYouMean(name, SCHEMA.map(table => table.name));
    const known = SCHEMA.map(table => `<b>${esc(table.name)}</b>`).join(', ');
    return {
      title: `There's no table called "${esc(name)}"`,
      tip: `${suggestion ? suggestion.trim() + ' ' : ''}The tables are ${known}.`,
      short: suggestion
        ? `No table called <code>${esc(name)}</code>.${suggestion}`
        : 'Check the table name. There are 4 to pick from in the Tables tab.',
    };
  }

  name = identFrom(text, /no such function:\s*["'`]?(\w+)/i);
  if (name) {
    const suggestion = didYouMean(name, ['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'ROUND', 'UPPER', 'LOWER', 'LENGTH', 'COALESCE', 'ROW_NUMBER', 'RANK', 'LAG', 'LEAD']);
    return {
      title: `SQL doesn't have a function called "${esc(name)}"`,
      tip: `${suggestion ? suggestion.trim() + ' ' : ''}The usual ones are <b>COUNT</b>, <b>SUM</b>, <b>AVG</b>, <b>MIN</b>, <b>MAX</b> and <b>ROUND</b>.`,
      short: `No function called <code>${esc(name)}</code>.${suggestion || ' Check the spelling.'}`,
    };
  }

  if (/incomplete input/i.test(text)) {
    return {
      title: 'Looks like the query stops a bit early',
      tip: 'Something might be missing at the end, like a table name after FROM or a closing bracket.',
      short: 'Your query seems unfinished. Is something missing at the end?',
    };
  }
  if (/syntax error/i.test(text)) {
    return {
      title: 'SQL got a little confused by the wording',
      tip: 'Common culprits: a missing comma between columns, or clauses in the wrong order. The 📝 Cheat sheet shows the right order.',
      short: 'Check for a missing comma or clauses in the wrong order.',
    };
  }
  if (/ambiguous/i.test(text)) {
    return {
      title: 'Two tables have a column with that name',
      tip: 'Add the table nickname in front so SQL knows which one you mean, like <code>e.id</code> or <code>d.id</code>.',
      short: 'Add a nickname in front, like <code>e.id</code>.',
    };
  }
  if (/misuse of aggregate/i.test(text)) {
    return {
      title: 'Counts and averages can\'t go in WHERE',
      tip: 'To filter groups after counting, use <b>HAVING</b> instead.',
      short: 'Try HAVING instead of WHERE for counts.',
    };
  }
  return {
    title: 'Something didn\'t quite work',
    tip: 'Take a look at your query line by line. You\'re close!',
    short: 'Something\'s off. Have another look, you\'re close!',
  };
}

/* Lessons about CASE, windows, and CTEs can require the keyword,
   so a matching result that skipped the new tool doesn't pass. */
function missingKeyword(sql, keywords) {
  if (!keywords || !keywords.length) return null;
  const body = String(sql).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
  for (let i = 0; i < keywords.length; i++) {
    const word = String(keywords[i]);
    const re = new RegExp('\\b' + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
    if (!re.test(body)) return word;
  }
  return null;
}
