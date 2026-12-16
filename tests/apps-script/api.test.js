import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync('docs/kirothon-registro/Code.gs', 'utf8');
const now = '2026-12-19T20:00:00.000Z';
const sha = 'a'.repeat(40);
const team = 'Los Andes';
const repo = 'https://github.com/el-grupo/Project_1.0';
const registration = {
  team, meetup: true, consent: true,
  members: [{ name: ' Ana Paz ', email: 'ANA@example.org' }, { name: 'Leo Sol', email: 'leo@example.org' }],
};
const submit = { action: 'submit', team: ' LOS andes ', leaderEmail: 'ana@example.org', repo };
const staff = { action: 'staff', key: 'test-only', op: 'dashboard' };
const scores = { solucion: 5, calidad: 5, proceso: 5, creatividad: 5, validacion: 5 };
const score = { ...staff, op: 'score', round: 'feria', team, judge: 'J1', scores };
const report = { ...staff, op: 'report', team, commit: sha, report: { engine: 'codex' } };
const ok = { ok: true };

function fixture() {
  const properties = { STAFF_KEY: staff.key };
  const tables = {};
  const calls = [];
  const responses = [];
  let locked = false;
  const lock = {
    tryLock() { return locked = true; },
    hasLock: () => locked,
    releaseLock() { locked = false; },
  };
  const db = {
    getSheetByName: name => tables[name],
    insertSheet(name) {
      const rows = [];
      return tables[name] = {
        rows,
        getLastRow: () => rows.length,
        appendRow: row => rows.push(Array.from(row)),
        getRange(start, col, count, width) {
          return {
            // Sheets interpreta el primer apóstrofo como escape al escribir.
            getValues: () => rows.slice(start - 1, start - 1 + count).map(row =>
              row.slice(col - 1, col - 1 + width).map(v => typeof v === 'string' ? v.replace(/^'/, '') : v)),
            setValues: ([row]) => rows[start - 1] = Array.from(row),
          };
        },
      };
    },
  };
  const context = vm.createContext({
    Date: class extends Date { constructor(value = now) { super(value); } },
    SpreadsheetApp: { getActiveSpreadsheet: () => db, openById: () => db, flush() { assert.ok(locked); } },
    LockService: { getScriptLock: () => lock },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => properties[k], getProperties: () => properties,
    }) },
    UrlFetchApp: { fetch(url, options) {
      calls.push({ url, options });
      const [status, data] = responses.shift() ?? [200, url.includes('?')
        ? [{ sha, commit: { committer: { date: now } } }] : { private: false }];
      return { getResponseCode: () => status, getContentText: () => JSON.stringify(data) };
    } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ setMimeType: () => text }) },
  });
  vm.runInContext(source, context);
  function post(value) {
    const result = context.doPost({ postData: { contents: JSON.stringify(value) } });
    assert.equal(locked, false);
    return JSON.parse(result);
  }
  assert.deepEqual(post(registration), ok);
  return { post, tables, properties, responses, calls };
}

test('inscripción original, duplicados y register explícito', () => {
  const { post, tables } = fixture();
  assert.deepEqual(JSON.parse(JSON.stringify(tables.Equipos.rows[1])), [
    now, "'Los Andes", "'Ana Paz", "'ana@example.org", "'Leo Sol", "'leo@example.org", '', '', true, true,
  ]);
  assert.equal(post(registration).error, 'Ya hay un equipo inscrito con ese nombre.');
  assert.deepEqual(post({ ...registration, action: 'register', team: '=1+2',
    members: [{ name: 'Eva Mar', email: 'eva@example.org' }] }), ok);
  assert.equal(tables.Equipos.rows[2][1], "'=1+2");
});

test('entrega, normalización, reemplazo, privacidad y token', () => {
  const { post, calls, properties, tables } = fixture();
  properties.GITHUB_TOKEN = 'mock';
  const expected = { ok: true, team, repo, commit: sha, submittedAt: now };
  assert.deepEqual(post({ ...submit, repo: repo.replace('github', 'www.github') + '.git/tree/main/src/' }), expected);
  assert.equal(calls[1].url, 'https://api.github.com/repos/el-grupo/Project_1.0/commits?per_page=1');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer mock');
  assert.deepEqual(post({ ...submit, description: '=1' }), expected);
  assert.equal(tables.Entregas.rows[1][3], "'=1");
  const data = post(staff);
  assert.deepEqual(data.teams, [{ team, leader: 'Ana Paz', members: 2, registeredAt: now }]);
  assert.deepEqual(data.submissions, [{ team, repo, commit: sha, submittedAt: now, description: '=1', count: 2, commitDate: now }]);
  assert.doesNotMatch(JSON.stringify(data), /@|Leo Sol|mock|test-only/);
});

test('ventana configurable, honeypot, identidad y campos públicos', () => {
  const { post, properties, tables, calls } = fixture();
  properties.SUBMIT_OPENS_AT = '2026-12-19T20:01:00Z';
  assert.equal(post(submit).error, 'Las entregas abren el sábado a las 2:35 p. m.');
  assert.deepEqual(post({ ...submit, website: 'spam' }), ok);
  delete properties.SUBMIT_OPENS_AT;
  properties.SUBMIT_DEADLINE = '2026-12-19T19:59:00Z';
  assert.equal(post(submit).error, 'Las entregas cerraron a las 5:30 p. m.');
  delete properties.SUBMIT_DEADLINE;
  for (const change of [{ team: 'otro' }, { leaderEmail: 'leo@example.org' }]) {
    assert.equal(post({ ...submit, ...change }).error, 'No encontramos ese equipo con ese correo de líder.');
  }
  for (const change of [{ repo: 'https://github.com.evil.org/a/b' }, { description: 'a'.repeat(281) }]) {
    assert.equal(post({ ...submit, ...change }).ok, false);
  }
  assert.equal(calls.length, 0);
  assert.equal(tables.Entregas, undefined);
  properties.SUBMIT_OPENS_AT = properties.SUBMIT_DEADLINE = now;
  assert.ok(post(submit).ok);
});

test('repositorio privado, inexistente y vacío', () => {
  const { post, responses, tables } = fixture();
  for (const info of [[404, {}], [200, { private: true }]]) {
    responses.push(info);
    assert.equal(post(submit).error, 'No pudimos abrir ese repositorio. Revisa que el link esté bien y que el repo sea público.');
  }
  for (const commits of [[409, {}], [200, []]]) {
    responses.push([200, { private: false }], commits);
    assert.equal(post(submit).error, 'El repositorio está vacío.');
  }
  assert.equal(tables.Entregas, undefined);
});

test('staff falla sin revelar datos', () => {
  const { post, properties } = fixture();
  for (const key of [undefined, '', 'mal']) {
    for (const payload of [staff, report, score]) {
      assert.deepEqual(post({ ...payload, website: 'x', key }), { ok: false, error: 'Clave incorrecta.' });
    }
  }
  delete properties.STAFF_KEY;
  assert.deepEqual(post(staff), { ok: false, error: 'Clave incorrecta.' });
});

test('rechaza notas y rondas inválidas', () => {
  const { post } = fixture();
  for (const solucion of [0, 6, 1.5, '4']) {
    assert.equal(post({ ...score, scores: { ...scores, solucion } }).ok, false);
  }
  for (const change of [{ round: 'final' }, { scores: { ...scores, pitch: 1 } }, { team: 'otro' }, { round: 'otra' }]) {
    assert.equal(post({ ...score, ...change }).ok, false);
  }
  assert.deepEqual(post(staff).scores, []);
});

test('informe reemplazable de hasta 45.000 caracteres sin puntaje', () => {
  const { post } = fixture();
  assert.deepEqual(post(report), ok);
  const data = { summary: 'x'.repeat(45000 - JSON.stringify({ summary: '' }).length) };
  assert.deepEqual(post({ ...report, report: data }), ok);
  assert.equal(post({ ...report, report: { summary: data.summary + 'x' } }).ok, false);
  assert.deepEqual(post(staff).reports, [{ team, commit: sha, createdAt: now, report: data }]);
  assert.deepEqual(post(staff).ranking, { feria: [], final: [] });
});

for (const round of ['feria', 'final']) {
  test(round + ' promedia por jurado, actualiza y desempata por solución y calidad', () => {
    const { post } = fixture();
    const full = round === 'final' ? { ...scores, pitch: 5 } : scores;
    const max = round === 'final' ? 100 : 85;
    function vote(team, changes, judge = 'J1') {
      assert.deepEqual(post({ ...score, round, team, judge, scores: { ...full, ...changes } }), ok);
    }
    vote(team, { solucion: 1 });
    vote(team, {});
    for (const [name, changes] of [
      ['AA', { solucion: 4, creatividad: 4 }],
      ['BB', { calidad: 3, validacion: 4 }],
      ['CC', { proceso: 2 }],
      ['DD', { proceso: 3 }],
      ['EE', { solucion: 1 }],
    ]) {
      assert.deepEqual(post({ ...registration, team: name,
        members: [{ name: 'Ana Mar', email: name + '@example.org' }] }), ok);
      vote(name, changes);
    }
    vote('CC', { proceso: 4 }, 'J2');
    const data = post(staff);
    assert.equal(data.scores.length, 7);
    const rows = data.ranking[round];
    assert.deepEqual(rows.map(r => [r.team, r.total, r.position]), [
      [team, max, 1], ['CC', max - 8, 2], ['DD', max - 8, 2],
      ['BB', max - 8, 4], ['AA', max - 8, 5], ['EE', max - 20, 6],
    ]);
    assert.equal(rows[1].judges, 2);
    assert.deepEqual(rows[1].perCriterion, { ...full, proceso: 3 });
  });
}
