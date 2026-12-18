'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const file of ['css/styles.css', 'js/course.js', 'js/check.js', 'js/app.js', 'vendor/sql-wasm.js', 'vendor/sql-wasm.wasm', 'favicon.svg']) {
  assert.ok(fs.existsSync(path.join(root, file)), 'missing ' + file);
  assert.ok(html.includes(file) || file.endsWith('.wasm') || file === 'favicon.svg', 'index.html should reference ' + file);
}
assert.ok(html.includes('favicon.svg'));
assert.ok(html.includes('vendor/sql-wasm.js'));

const wasm = fs.readFileSync(path.join(root, 'vendor/sql-wasm.wasm'));
assert.strictEqual(wasm[0], 0);
assert.strictEqual(wasm.slice(1, 4).toString(), 'asm');

const sandbox = { console };
vm.createContext(sandbox);
const source = [
  fs.readFileSync(path.join(root, 'js/course.js'), 'utf8'),
  fs.readFileSync(path.join(root, 'js/check.js'), 'utf8'),
  'globalThis.__api = { LESSONS, SCHEMA, SEED, analyzeResult, friendlyError, missingKeyword };',
].join('\n');
vm.runInContext(source, sandbox);
const rawApi = sandbox.__api;
const { analyzeResult, friendlyError, missingKeyword } = rawApi;
const { LESSONS, SCHEMA, SEED } = JSON.parse(JSON.stringify({
  LESSONS: rawApi.LESSONS,
  SCHEMA: rawApi.SCHEMA,
  SEED: rawApi.SEED,
}));

assert.strictEqual(LESSONS.length, 13);
assert.strictEqual(LESSONS.filter(lesson => lesson.module === 'Real-world projects').length, 2);

function siteBase(baseURI) {
  const url = new URL(baseURI);
  const last = url.pathname.split('/').pop();
  if (last && last.includes('.')) url.pathname = url.pathname.replace(/[^/]*$/, '');
  else if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.href;
}

assert.strictEqual(siteBase('http://localhost:8080/'), 'http://localhost:8080/');
assert.strictEqual(siteBase('http://localhost:8080/index.html'), 'http://localhost:8080/');
assert.strictEqual(siteBase('https://example.github.io/InteractiveSqlTeacher/'), 'https://example.github.io/InteractiveSqlTeacher/');
assert.strictEqual(siteBase('https://example.github.io/InteractiveSqlTeacher/index.html'), 'https://example.github.io/InteractiveSqlTeacher/');
assert.strictEqual(siteBase('https://example.github.io/InteractiveSqlTeacher'), 'https://example.github.io/InteractiveSqlTeacher/');
assert.strictEqual(
  new URL('vendor/sql-wasm.wasm', siteBase('https://example.github.io/InteractiveSqlTeacher')).href,
  'https://example.github.io/InteractiveSqlTeacher/vendor/sql-wasm.wasm'
);

(async () => {
  const initSqlJs = require(path.join(root, 'vendor/sql-wasm.js'));
  const SQL = await initSqlJs({ wasmBinary: wasm });

  function query(sql) {
    const db = new SQL.Database();
    try {
      db.run(SEED);
      const results = db.exec(sql);
      return results.length ? results[results.length - 1] : { columns: [], values: [] };
    } finally {
      db.close();
    }
  }

  function queryError(sql) {
    try {
      query(sql);
      return null;
    } catch (e) {
      return e && e.message ? e.message : String(e);
    }
  }

  for (const table of SCHEMA) {
    const count = query(`SELECT COUNT(*) AS n FROM ${table.name}`).values[0][0];
    assert.strictEqual(count, table.rows, table.name + ' row count');
    const info = query(`PRAGMA table_info(${table.name})`);
    const names = info.values.map(row => row[1]);
    assert.deepStrictEqual(names, table.cols.map(col => col[0]), table.name + ' columns');
    const pk = new Set(info.values.filter(row => row[5] === 1).map(row => row[1]));
    table.cols.forEach(col => {
      if (col[2] === 'pk') assert.ok(pk.has(col[0]), table.name + '.' + col[0] + ' should be a primary key');
    });
    const fkRows = query(`PRAGMA foreign_key_list(${table.name})`);
    const fks = new Set((fkRows.values || []).map(row => row[3]));
    table.cols.forEach(col => {
      if (col[2] === 'fk') assert.ok(fks.has(col[0]), table.name + '.' + col[0] + ' should be a foreign key');
    });
  }

  const expectations = [
    result => {
      assert.deepStrictEqual(result.columns, ['first_name', 'last_name', 'title']);
      assert.strictEqual(result.values.length, 13);
      assert.deepStrictEqual(result.values[0], ['Ava', 'Chen', 'VP Engineering']);
    },
    result => {
      assert.deepStrictEqual(result.values.map(row => row[0]).sort(), ['Ava', 'Marcus', 'Priya']);
    },
    result => {
      assert.deepStrictEqual(result.values, [['Elena', 195000], ['Ava', 185000], ['Marcus', 142000]]);
    },
    result => {
      assert.deepStrictEqual(result.columns.map(c => c.toLowerCase()), ['headcount', 'avg_salary']);
      assert.strictEqual(result.values[0][0], 13);
      assert.strictEqual(Number(result.values[0][1]), 109692);
    },
    result => {
      const rows = result.values.map(row => row.join(':')).sort();
      assert.deepStrictEqual(rows, ['1:4', '2:3', '3:3']);
    },
    result => {
      assert.deepStrictEqual(result.columns.map(c => c.toLowerCase()), ['first_name', 'department']);
      assert.strictEqual(result.values.length, 12);
      const names = result.values.map(row => row[0]);
      assert.ok(names.includes('Ava'));
      assert.ok(!names.includes('Zoe'));
      const ava = result.values.find(row => row[0] === 'Ava');
      assert.strictEqual(ava[1], 'Engineering');
    },
    result => {
      assert.deepStrictEqual(result.values, [['Legal']]);
    },
    result => {
      const names = result.values.map(row => row[0]).sort();
      assert.deepStrictEqual(names, ['Ava', 'Elena', 'Marcus', 'Mia', 'Priya', 'Tom']);
    },
    result => {
      const bands = {};
      result.values.forEach(row => {
        bands[row[2]] = bands[row[2]] || [];
        bands[row[2]].push(row[0]);
      });
      Object.keys(bands).forEach(band => bands[band].sort());
      assert.deepStrictEqual(bands, {
        high: ['Ava', 'Elena'],
        mid: ['Luis', 'Marcus', 'Mia', 'Priya', 'Tom'],
        building: ['Daniel', 'Grace', 'Hannah', 'Jack', 'Noah', 'Zoe'],
      });
    },
    result => {
      const byName = Object.fromEntries(result.values.map(row => [row[0], row]));
      assert.strictEqual(result.values.length, 13);
      assert.deepStrictEqual(byName.Elena, ['Elena', 195000, 1]);
      assert.deepStrictEqual(byName.Ava, ['Ava', 185000, 2]);
      assert.deepStrictEqual(byName.Noah, ['Noah', 61000, 13]);
      const ranks = result.values.map(row => row[2]).sort((a, b) => a - b);
      assert.deepStrictEqual(ranks, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    },
    result => {
      const rows = result.values.map(row => row.join(':')).sort();
      assert.deepStrictEqual(rows, ['1:4', '2:3', '3:3']);
    },
    result => {
      const rows = result.values.map(row => row.join(':')).sort();
      assert.deepStrictEqual(rows, ['Daniel:2', 'Priya:2']);
    },
    result => {
      const rows = result.values.map(row => row.join(':')).sort();
      assert.deepStrictEqual(rows, [
        'Platform Migration:Engineering:600',
        'Q4 Audit:Finance:440',
        'Warehouse Automation:Operations:600',
      ]);
    },
  ];

  LESSONS.forEach((lesson, i) => {
    assert.match(lesson.solution, /^\s*(SELECT|WITH)\b/i, 'lesson ' + i + ' solution');
    if (lesson.must) assert.strictEqual(missingKeyword(lesson.solution, lesson.must), null, lesson.title);
    assert.doesNotMatch(lesson.solution, /\b(INSERT|UPDATE|DELETE|DROP|ALTER)\b/i);
    const example = query(lesson.example);
    assert.ok(example.columns.length > 0, 'example ' + i);
    const solution = query(lesson.solution);
    expectations[i](solution);
    const self = analyzeResult(solution, solution, { ordered: lesson.ordered, names: lesson.names });
    assert.strictEqual(self.ok, true, 'solution should pass lesson ' + i + ' (' + self.kind + ')');
    let starterResult = null;
    let starterError = null;
    try { starterResult = query(lesson.starter); } catch (e) { starterError = e.message; }
    if (!starterError) {
      const starterVerdict = analyzeResult(starterResult, solution, { ordered: lesson.ordered, names: lesson.names });
      assert.strictEqual(starterVerdict.ok, false, 'starter should not pass lesson ' + i);
    }
  });

  const lesson1 = query(LESSONS[0].solution);
  const swapped = query('SELECT last_name, first_name, title FROM employees');
  assert.strictEqual(analyzeResult(swapped, lesson1, {}).kind, 'colorder');

  const aliased = query('SELECT first_name AS a, last_name AS b, title AS c FROM employees');
  assert.strictEqual(analyzeResult(aliased, lesson1, {}).ok, true);

  const top = query(LESSONS[2].solution);
  const reversed = { columns: top.columns.slice(), values: top.values.slice().reverse() };
  assert.strictEqual(analyzeResult(reversed, top, { ordered: true }).kind, 'roworder');
  assert.strictEqual(analyzeResult(reversed, top, { ordered: false }).ok, true);
  const lowest = query('SELECT first_name, salary FROM employees ORDER BY salary ASC LIMIT 3');
  assert.notStrictEqual(analyzeResult(lowest, top, { ordered: true }).kind, 'roworder');
  assert.strictEqual(analyzeResult(lowest, top, { ordered: true }).ok, false);

  const joined = query(LESSONS[5].solution);
  const noAlias = query('SELECT e.first_name, d.name FROM employees e JOIN departments d ON e.dept_id = d.id');
  const missingName = analyzeResult(noAlias, joined, { names: true });
  assert.strictEqual(missingName.ok, false);
  assert.strictEqual(missingName.kind, 'colnames');
  assert.strictEqual(missingName.valuesOk, true);
  const withAlias = query("SELECT e.first_name, d.name AS Department FROM employees e JOIN departments d ON e.dept_id = d.id");
  assert.strictEqual(analyzeResult(withAlias, joined, { names: true }).ok, true);

  const tooWide = query('SELECT first_name FROM employees WHERE dept_id = 1 AND salary > 115000');
  assert.strictEqual(analyzeResult(tooWide, query(LESSONS[1].solution), {}).kind, 'ncols');
  const tooMany = query('SELECT first_name, salary FROM employees');
  assert.strictEqual(analyzeResult(tooMany, query(LESSONS[1].solution), {}).kind, 'nrows');

  const columnMsg = queryError('SELECT first_nme FROM employees');
  assert.ok(columnMsg, 'expected a column error');
  const columnFriendly = friendlyError(columnMsg);
  assert.match(columnFriendly.title, /first_nme/);
  assert.match(columnFriendly.short, /first_name/);
  assert.match(columnFriendly.tip, /first_name/);

  const tableMsg = queryError('SELECT * FROM employee');
  const tableFriendly = friendlyError(tableMsg);
  assert.match(tableFriendly.title, /employee/);
  assert.match(tableFriendly.short, /employees/);

  const fnMsg = queryError('SELECT ROUNG(salary) FROM employees');
  const fnFriendly = friendlyError(fnMsg);
  assert.match(fnFriendly.short, /ROUND/);

  const syntaxMsg = queryError('SELECT FROM employees');
  assert.match(friendlyError(syntaxMsg).title, /confused/);

  const ambiguousMsg = queryError('SELECT id FROM employees e JOIN departments d ON e.dept_id = d.id');
  assert.match(friendlyError(ambiguousMsg).short, /e\.id/);

  assert.strictEqual(missingKeyword('SELECT 1', ['CASE']), 'CASE');
  assert.strictEqual(missingKeyword('SELECT CASE WHEN 1 THEN 1 END', ['CASE']), null);
  assert.strictEqual(missingKeyword('-- CASE is not real code\nSELECT 1', ['CASE']), 'CASE');
  assert.strictEqual(missingKeyword('/* OVER */ SELECT 1', ['OVER']), 'OVER');

  const ranked = query(LESSONS.find(lesson => lesson.title === 'Ranking every row').solution);
  const rankedWithRank = query('SELECT first_name, salary, RANK() OVER (ORDER BY salary DESC) AS pay_rank FROM employees');
  assert.strictEqual(analyzeResult(rankedWithRank, ranked, { names: true }).ok, true);
  const rankedWithoutWindow = query('SELECT first_name, salary, 1 AS pay_rank FROM employees');
  assert.strictEqual(analyzeResult(rankedWithoutWindow, ranked, { names: true }).ok, false);

  console.log('Verified ' + LESSONS.length + ' lessons, schema, grading, and error hints.');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
