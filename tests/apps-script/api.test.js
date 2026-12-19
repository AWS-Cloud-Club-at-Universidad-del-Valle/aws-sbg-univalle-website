import test from 'node:test';
import assert from 'node:assert/strict';
import { createScript } from './services.js';

const now = '2026-12-19T20:00:00.000Z';
const sha = 'a'.repeat(40);
const team = 'Los Andes';
const repo = 'https://github.com/el-grupo/Project_1.0';
const registration = {
  team,
  meetup: true,
  consent: true,
  members: [
    { name: ' Ana Paz ', email: 'ANA@example.org' },
    { name: 'Leo Sol', email: 'leo@example.org' },
  ],
};
const submit = { action: 'submit', team: ' LOS andes ', leaderEmail: 'ana@example.org', repo };
const staff = { action: 'staff', key: crypto.randomUUID(), op: 'dashboard' };
const scores = { solucion: 5, usoKiro: 5, pitch: 5, calidad: 5, proceso: 5, creatividad: 5, validacion: 5 };
const score = { ...staff, op: 'score', round: 'final', team, judge: 'J1', scores };
const report = { ...staff, op: 'report', team, commit: sha, report: { engine: 'codex' } };
const ok = { ok: true };

function fixture() {
  let time = now;
  // Las inscripciones de estas pruebas ocurren antes del cierre de las 2:30 p. m.
  const properties = { STAFF_KEY: staff.key, REGISTER_DEADLINE: '2026-12-19T21:00:00Z' };
  const calls = [];
  const responses = [];
  const { tables, doPost, isLocked } = createScript(
    properties,
    (url, options) => {
      calls.push({ url, options });
      const [status, data] = responses.shift() ?? [
        200,
        url.includes('?') ? [{ sha, commit: { committer: { date: now } } }] : { private: false },
      ];
      return { getResponseCode: () => status, getContentText: () => JSON.stringify(data) };
    },
    class extends Date {
      constructor(value = time) {
        super(value);
      }
    },
  );
  function post(value) {
    const result = doPost(JSON.stringify(value));
    assert.equal(isLocked(), false);
    return JSON.parse(result);
  }
  assert.deepEqual(post(registration), ok);
  return {
    post,
    tables,
    properties,
    responses,
    calls,
    advance: (ms) => (time = new Date(Date.parse(time) + ms).toISOString()),
  };
}

test('inscripción original, duplicados y register explícito', () => {
  const { post, tables } = fixture();
  assert.deepEqual(JSON.parse(JSON.stringify(tables.Equipos.rows[1])), [
    now,
    "'Los Andes",
    "'Ana Paz",
    "'ana@example.org",
    "'Leo Sol",
    "'leo@example.org",
    '',
    '',
    true,
    true,
  ]);
  assert.equal(post(registration).error, 'Ya hay un equipo inscrito con ese nombre.');
  assert.deepEqual(
    post({
      ...registration,
      action: 'register',
      team: '=1+2',
      members: [{ name: 'Eva Mar', email: 'eva@example.org' }],
    }),
    ok,
  );
  assert.equal(tables.Equipos.rows[2][1], "'=1+2");
});

test('entrega, normalización, reemplazo, privacidad y token', () => {
  const { post, calls, properties, tables } = fixture();
  properties.GITHUB_TOKEN = 'mock';
  const expected = { ok: true, team, repo, commit: sha, submittedAt: now };
  assert.deepEqual(
    post({ ...submit, repo: repo.replace('github', 'www.github') + '.git/tree/main/src/' }),
    expected,
  );
  assert.equal(calls[1].url, 'https://api.github.com/repos/el-grupo/Project_1.0/commits?per_page=1');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer mock');
  assert.deepEqual(post({ ...submit, description: '=1' }), expected);
  assert.equal(tables.Entregas.rows[1][3], "'=1");
  const data = post(staff);
  assert.deepEqual(data.teams, [{ team, leader: 'Ana Paz', members: 2, registeredAt: now }]);
  assert.deepEqual(data.submissions, [
    { team, repo, commit: sha, submittedAt: now, description: '=1', count: 2, commitDate: now },
  ]);
  assert.doesNotMatch(JSON.stringify(data), /@|Leo Sol|mock|test-only/);
});

test('contactos de líderes solo con la clave maestra', () => {
  const { post, properties } = fixture();
  properties.GITHUB_TOKEN = 'mock';
  post(submit);
  const data = post({ ...staff, op: 'contacts' });
  assert.equal(data.ok, true);
  assert.equal(data.contacts.length, 1);
  assert.equal(data.contacts[0].team, team);
  assert.match(data.contacts[0].leaderEmail, /@/);
  assert.equal(post({ ...staff, key: 'otra-clave', op: 'contacts' }).ok, false);
});

test('avisa al agente evaluador sin datos del equipo y sin romper la entrega', () => {
  const { post, calls, properties, responses } = fixture();
  assert.equal(post(submit).ok, true);
  assert.equal(
    calls.some((c) => c.url.includes('/dispatches')),
    false,
  ); // sin token no avisa
  Object.assign(properties, { GITHUB_DISPATCH_TOKEN: 'dispatch', EVALUATOR_REPO: 'dueno/evaluador' });
  assert.equal(post(submit).ok, true);
  const notice = calls.find((c) => c.url === 'https://api.github.com/repos/dueno/evaluador/dispatches');
  assert.equal(notice.options.headers.Authorization, 'Bearer dispatch');
  assert.deepEqual(JSON.parse(notice.options.payload), { event_type: 'entrega' });
  responses.push([200, { private: false }], [200, [{ sha, commit: { committer: { date: now } } }]], [500, {}]);
  assert.equal(post(submit).ok, true); // GitHub falla al avisar: la entrega igual queda
  properties.EVALUATOR_REPO = 'x/../../user';
  const before = calls.length;
  post(submit);
  assert.equal(
    calls.slice(before).some((c) => c.url.includes('/dispatches')),
    false,
  );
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
  for (const info of [
    [404, {}],
    [200, { private: true }],
  ]) {
    responses.push(info);
    assert.equal(
      post(submit).error,
      'No pudimos abrir ese repositorio. Revisa que el link esté bien y que el repo sea público.',
    );
  }
  for (const commits of [
    [409, {}],
    [200, []],
  ]) {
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
  for (const change of [
    { round: 'feria' },
    { scores: { ...scores, pitch: 0 } },
    { team: 'otro' },
    { round: 'otra' },
  ]) {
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
  assert.deepEqual(post(staff).ranking, { final: [] });
});

function create(post, rol, usuario = rol) {
  const { password } = post({ ...staff, op: 'users.create', rol, usuario, nombre: usuario, modulos: ['ranking'] });
  assert.ok(password.length >= 14);
  const login = { action: 'staff', op: 'login', usuario, password };
  const { token } = post(login);
  assert.ok(token);
  return { login, session: { action: 'staff', op: 'dashboard', token } };
}

test('hash, contraseña, bloqueo y expiración de sesión', () => {
  const { post, tables, advance } = fixture();
  const { login, session } = create(post, 'staff');
  assert.ok(!JSON.stringify(tables.Usuarios.rows).includes(login.password));
  const nueva = crypto.randomUUID();
  assert.deepEqual(post({ ...session, op: 'password.change', actual: login.password, nueva }), ok);
  for (let i = 0; i < 4; i++) assert.equal(post(login).ok, false);
  assert.match(post(login).error, /15 minutos/);
  assert.equal(post({ ...login, password: nueva }).ok, false);
  advance(901000);
  session.token = post({ ...login, password: nueva }).token;
  assert.ok(post(session).ok);
  assert.ok(post({ ...session, token: session.token + 'x' }).expired);
  advance(43200000);
  assert.ok(post(session).expired);
});

test('cambiar o restablecer contraseña revoca las sesiones del usuario y conserva la maestra', () => {
  const { post, advance } = fixture();
  const { login, session } = create(post, 'jurado');
  const master = { ...session, token: post({ ...staff, op: 'login' }).token };
  advance(1000);
  const second = { ...session, token: post(login).token };
  assert.ok(post(second).ok);
  const nueva = crypto.randomUUID();
  assert.deepEqual(post({ ...session, op: 'password.change', actual: login.password, nueva }), ok);
  assert.ok(post(session).expired);
  assert.ok(post(second).expired);

  const current = { ...session, token: post({ ...login, password: nueva }).token };
  assert.ok(post(current).ok);
  const { password } = post({ ...master, op: 'users.reset', usuario: login.usuario });
  assert.ok(post(current).expired);
  assert.ok(post({ ...login, password }).token);
  assert.ok(post(master).ok);
  assert.ok(post(staff).ok);
});

test('último administrador, permisos y revocación', () => {
  const { post } = fixture();
  const { session } = create(post, 'admin');
  const update = { ...session, op: 'users.update', usuario: 'admin' };
  assert.equal(post({ ...update, activo: false }).ok, false);
  assert.equal(post({ ...update, rol: 'staff' }).ok, false);
  const other = create(post, 'staff').session;
  assert.deepEqual(Object.keys(post(other)).sort(), ['now', 'ok', 'ranking', 'user', 'window']);
  assert.equal(post({ ...other, op: 'users.list' }).ok, false);
  assert.doesNotMatch(JSON.stringify(post({ ...session, op: 'users.list' })), /salt|hash|password/);
  assert.ok(post({ ...update, usuario: 'staff', rol: 'jurado' }).ok);
  assert.ok(post(other).expired);
  const { password } = post({ ...session, op: 'users.reset', usuario: 'staff' });
  const token = post({ action: 'staff', op: 'login', usuario: 'staff', password }).token;
  assert.ok(token);
  post({ ...update, usuario: 'staff', activo: false });
  assert.ok(post({ ...other, token }).expired);
});

test('llave maestra, top 5, desempates, correcciones y promedio oficial', () => {
  const { post, advance } = fixture();
  const judge = create(post, 'jurado').session;
  const names = [team, 'BB', 'CC', 'DD', 'EE', 'FF'];
  for (const [i, name] of names.entries()) {
    const email = i ? 'a' + i + '@example.org' : 'ana@example.org';
    if (i) assert.deepEqual(post({ ...registration, team: name, members: [{ name: 'Ana Sol', email }] }), ok);
    advance(1000);
    assert.ok(post({ ...submit, team: name, leaderEmail: email }).ok);
    const values = {
      ...scores,
      ...[{ solucion: 4 }, { usoKiro: 4, validacion: 4 }, { calidad: 4, validacion: 4 }][i],
    };
    delete values.pitch;
    const suggested = Object.fromEntries(Object.entries(values).map(([k, score]) => [k, { score }]));
    assert.deepEqual(post({ ...report, team: name, report: { suggested, agentTotal: 1 } }), ok);
  }
  const d = post(staff);
  assert.ok(d.provisional);
  assert.deepEqual(
    d.agentRanking.map((r) => r.team),
    ['DD', 'EE', 'FF', 'CC', 'BB', team],
  );
  assert.equal(d.finalists[0].total, 85);
  assert.equal(post(judge).reports.length, 5);
  const vote = { ...score, key: undefined, ...judge, op: 'score' };
  assert.equal(post(vote).ok, false);
  const swap = { ...staff, op: 'finalists.swap', sale: 'BB', entra: team };
  assert.equal(post({ ...swap, key: undefined, token: judge.token }).ok, false);
  assert.deepEqual(post(swap), ok);
  assert.equal(post(staff).finalists[4].origin, 'admin');
  assert.deepEqual(post(vote), ok);
  assert.deepEqual(post({ ...vote, scores: { ...scores, usoKiro: 3 } }), ok);
  assert.deepEqual(post(score), ok);
  assert.equal(post(judge).scores[0].judge, 'jurado');
  assert.equal(post(staff).ranking.final[0].total, 97);
  assert.deepEqual(post({ ...staff, op: 'finalists.reset' }), ok);
  assert.equal(post(staff).ranking.final.length, 0);
  post({ ...report, team: 'DD', commit: 'b'.repeat(40), report: d.reports[3].report });
  assert.equal(post(staff).agentRanking.at(-1).total, null);
});

test('las inscripciones cierran a la hora configurada', () => {
  const { post, properties, tables } = fixture();
  const before = tables.Equipos.rows.length;
  properties.REGISTER_DEADLINE = '2026-12-19T19:30:00Z';
  const closed = post({ ...registration, team: 'Tarde', members: [{ name: 'Sol', email: 'sol@example.org' }] });
  assert.equal(closed.ok, false);
  assert.match(closed.error, /cerraron a las 2:30/);
  assert.equal(tables.Equipos.rows.length, before);
});
