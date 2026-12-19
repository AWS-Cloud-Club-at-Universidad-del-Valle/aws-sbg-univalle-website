const HEADERS = [
  'Fecha',
  'Equipo',
  'Líder nombre',
  'Líder correo',
  'Integrante 2 nombre',
  'Integrante 2 correo',
  'Integrante 3 nombre',
  'Integrante 3 correo',
  'Meetup',
  'Consentimiento',
];
const EMAIL_PATTERN =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

function doPost(e) {
  let payload;
  try {
    payload = JSON.parse(e.postData.contents);
  } catch {
    return failure('La solicitud de inscripción no es válida.');
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return failure('La solicitud de inscripción no es válida.');
  }
  if (payload.action !== undefined && payload.action !== 'register') {
    try {
      if (payload.action === 'submit') return submitProject(payload);
      if (payload.action === 'staff') return staff(payload);
      return failure('Acción no válida.');
    } catch {
      return failure('No pudimos procesar la solicitud en este momento.');
    }
  }
  if (payload.website) return json({ ok: true });
  // Cierre de inscripciones: 2:30 p. m. del 19-dic (se puede cambiar con la propiedad REGISTER_DEADLINE).
  const cierre = new Date(PropertiesService.getScriptProperties().getProperty('REGISTER_DEADLINE') || '2026-12-19T14:30:00-05:00');
  if (new Date() > cierre) {
    return failure('Las inscripciones cerraron a las 2:30 p. m. Si llegaste a la Kirothon sin inscribirte, habla con el staff en la sala.');
  }

  const team = clean(payload.team);
  if (team.length < 2 || team.length > 60) {
    return failure('Escribe un nombre de equipo de 2 a 60 caracteres.');
  }
  if (!Array.isArray(payload.members) || payload.members.length < 1 || payload.members.length > 3) {
    return failure('El equipo debe tener de 1 a 3 integrantes.');
  }
  if (payload.meetup !== true || payload.consent !== true) {
    return failure('Confirma tu asistencia en Meetup y autoriza el tratamiento de datos.');
  }

  const members = payload.members.map((member) => ({
    name: clean(member?.name),
    email: clean(member?.email).toLowerCase(),
  }));
  const emails = new Set();
  for (const [index, member] of members.entries()) {
    if (!/^\S+\s+\S/.test(member.name)) {
      return failure(`Escribe al menos dos palabras para el nombre del integrante ${index + 1}.`);
    }
    if (!EMAIL_PATTERN.test(member.email)) {
      return failure(`Escribe un correo válido para el integrante ${index + 1}.`);
    }
    if (emails.has(member.email)) return failure('Los correos de los integrantes deben ser distintos.');
    emails.add(member.email);
  }

  const lock = LockService.getScriptLock();
  try {
    if (!lock.tryLock(10000)) return failure('El registro está ocupado en este momento.');
    // Si el script está ligado a la hoja (Extensiones → Apps Script) usa esa hoja;
    // si no, la propiedad SPREADSHEET_ID.
    const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
    const spreadsheet = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
    const sheet = spreadsheet.getSheetByName('Equipos') || spreadsheet.insertSheet('Equipos');
    const rows = sheet.getLastRow();
    if (rows === 0) sheet.appendRow(HEADERS);
    if (rows > 1) {
      const existing = sheet.getRange(2, 1, rows - 1, HEADERS.length).getValues();
      for (const row of existing) {
        if (clean(String(row[1])).toLowerCase() === team.toLowerCase()) {
          return failure('Ya hay un equipo inscrito con ese nombre.');
        }
        if ([row[3], row[5], row[7]].some((email) => emails.has(clean(email).toLowerCase()))) {
          return failure('Al menos uno de los correos ya está inscrito en otro equipo.');
        }
      }
    }

    sheet.appendRow([
      new Date(),
      sheetText(team),
      // Siempre 3 pares de columnas; los integrantes ausentes quedan vacíos.
      ...[0, 1, 2].flatMap((i) =>
        members[i] ? [sheetText(members[i].name), sheetText(members[i].email)] : ['', ''],
      ),
      true,
      true,
    ]);
    SpreadsheetApp.flush();
    return json({ ok: true });
  } catch {
    return failure('No pudimos guardar la inscripción en este momento.');
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function sheetText(value) {
  // Guarda el texto literalmente, incluso si comienza con un operador de fórmula.
  return "'" + value;
}

function failure(error) {
  return json({ ok: false, error });
}

function json(result) {
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

// Ejecútala una vez desde el editor: autoriza el script y prepara la pestaña Equipos.
function setup() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = spreadsheet.getSheetByName('Equipos') || spreadsheet.insertSheet('Equipos', 0);
  if (sheet.getLastRow() === 0) sheet.appendRow(HEADERS);
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold').setBackground('#9046FF').setFontColor('#FFFFFF');
  const blank = spreadsheet.getSheetByName('Hoja 1');
  if (blank && blank.getLastRow() === 0 && spreadsheet.getSheets().length > 1) spreadsheet.deleteSheet(blank);
}

const TABLES = {
  Equipos: HEADERS,
  Usuarios: ['usuario', 'nombre', 'rol', 'modulos', 'salt', 'hash', 'activo', 'creado', 'actualizado'],
  Finalistas: ['op', 'sale', 'entra', 'usuario', 'fecha'],
  Entregas: ['Equipo', 'Líder correo', 'Repo', 'Descripción', 'Commit', 'Fecha commit', 'Entregado', 'Envíos'],
  Calificaciones: ['Ronda', 'Jurado', 'Equipo', 'Notas', 'Actualizado'],
  Informes: ['Equipo', 'Commit', 'Creado', 'Informe'],
};
const REPO_ERROR = 'No pudimos abrir ese repositorio. Revisa que el link esté bien y que el repo sea público.';
const EMPTY_REPO = 'El repositorio está vacío.';
const SHA = /^[a-f0-9]{40}$/i;

function normalized(value) {
  return clean(value).toLowerCase();
}

function githubUrl(value) {
  const match = /^https:\/\/(?:www\.)?github\.com\/([a-z0-9-]+)\/([a-z0-9._-]+)(?:\/tree\/[^\s?#]+|\/)?$/i.exec(
    clean(value),
  );
  if (!match) return null;
  const repo = match[2].replace(/\.git$/i, '');
  if (!repo || repo === '.' || repo === '..') return null;
  return 'https://github.com/' + match[1] + '/' + repo;
}

function submissionWindow(properties) {
  const opens = new Date(properties.SUBMIT_OPENS_AT || '2026-12-19T14:35:00-05:00');
  const end = new Date(properties.SUBMIT_DEADLINE || '2026-12-19T17:30:00-05:00');
  return { opensAt: opens.toISOString(), deadline: end.toISOString() };
}

function windowError(now, window) {
  if (now < new Date(window.opensAt)) return 'Las entregas abren el sábado a las 2:35 p. m.';
  if (now > new Date(window.deadline)) return 'Las entregas cerraron a las 5:30 p. m.';
  return null;
}

function validKey(key, expected) {
  return !!clean(expected) && equalText(key, expected);
}

function database(properties) {
  return properties.SPREADSHEET_ID
    ? SpreadsheetApp.openById(properties.SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
}

function readRows(db, name) {
  const sheet = db.getSheetByName(name);
  const count = sheet ? sheet.getLastRow() - 1 : 0;
  return count > 0 ? sheet.getRange(2, 1, count, TABLES[name].length).getValues() : [];
}

function findTeam(db, team) {
  const name = normalized(team);
  return name && readRows(db, 'Equipos').find((row) => normalized(row[1]) === name);
}

function upsert(db, name, matches, makeRow, result = {}) {
  return locked(() => saveRow(db, name, matches, makeRow, result));
}

function locked(run) {
  const lock = LockService.getScriptLock();
  try {
    if (!lock.tryLock(10000)) return failure('El registro está ocupado en este momento.');
    return run();
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function saveRow(db, name, matches, makeRow, result = {}) {
  const sheet = db.getSheetByName(name) || db.insertSheet(name);
  if (!sheet.getLastRow()) sheet.appendRow(TABLES[name]);
  const rows = readRows(db, name);
  const index = rows.findIndex(matches);
  const values = makeRow(rows[index]).map((value) => (typeof value === 'string' ? sheetText(value) : value));
  if (index < 0) sheet.appendRow(values);
  else sheet.getRange(index + 2, 1, 1, values.length).setValues([values]);
  SpreadsheetApp.flush();
  return json({ ok: true, ...result });
}

function latestCommit(repo, token) {
  const api = repo.replace('https://github.com/', 'https://api.github.com/repos/');
  const headers = { 'User-Agent': 'Kirothon', Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const options = { headers, muteHttpExceptions: true, followRedirects: false };
  try {
    const info = UrlFetchApp.fetch(api, options);
    if (info.getResponseCode() !== 200 || JSON.parse(info.getContentText()).private !== false) {
      return { error: REPO_ERROR };
    }
    const response = UrlFetchApp.fetch(api + '/commits?per_page=1', options);
    if (response.getResponseCode() === 409) return { error: EMPTY_REPO };
    if (response.getResponseCode() !== 200) return { error: REPO_ERROR };
    const commits = JSON.parse(response.getContentText());
    if (!commits.length) return { error: EMPTY_REPO };
    const { sha, commit } = commits[0];
    if (!SHA.test(sha)) return { error: REPO_ERROR };
    return { sha, date: new Date(commit.committer.date).toISOString() };
  } catch {
    return { error: REPO_ERROR };
  }
}

function submitProject(payload) {
  if (payload.website) return json({ ok: true });
  const properties = PropertiesService.getScriptProperties().getProperties();
  const now = new Date();
  const error = windowError(now, submissionWindow(properties));
  if (error) return failure(error);
  const db = database(properties);
  const row = findTeam(db, payload.team);
  if (!row || !normalized(payload.leaderEmail) || normalized(row[3]) !== normalized(payload.leaderEmail)) {
    return failure('No encontramos ese equipo con ese correo de líder.');
  }
  const repo = githubUrl(payload.repo);
  if (!repo) return failure(REPO_ERROR);
  const description = payload.description === undefined ? '' : payload.description;
  if (typeof description !== 'string' || description.length > 280) {
    return failure('La descripción debe ser texto de máximo 280 caracteres.');
  }
  const commit = latestCommit(repo, properties.GITHUB_TOKEN);
  if (commit.error) return failure(commit.error);
  const team = row[1];
  const result = upsert(
    db,
    'Entregas',
    (old) => old[0] === team,
    (old) => [team, row[3], repo, description, commit.sha, commit.date, now, old ? Number(old[7]) + 1 : 1],
    { team, repo, commit: commit.sha, submittedAt: now.toISOString() },
  );
  notifyEvaluator(properties);
  return result;
}

// Avisa al agente evaluador (GitHub Actions) que hay una entrega nueva. Si falla, la entrega
// igual queda guardada: el agente tiene una revisión programada de respaldo cada 5 minutos.
// No envía datos del equipo: el agente los lee del panel con la clave del staff.
function notifyEvaluator(properties) {
  const token = properties.GITHUB_DISPATCH_TOKEN;
  const repo = properties.EVALUATOR_REPO;
  if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repo || '')) return;
  try {
    UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/dispatches', {
      method: 'post',
      contentType: 'application/json',
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Kirothon',
      },
      payload: JSON.stringify({ event_type: 'entrega' }),
      muteHttpExceptions: true,
      followRedirects: false,
    });
  } catch {
    // Sin aviso: el respaldo programado la recoge.
  }
}

const WEIGHTS = { solucion: 20, usoKiro: 15, proceso: 15, calidad: 15, creatividad: 15, validacion: 5, pitch: 15 };

function criteria(round) {
  return Object.keys(WEIGHTS).filter((key) => key !== 'pitch' || round === 'final');
}

function validScores(round, scores) {
  if (round !== 'final' || !scores || typeof scores !== 'object') return false;
  const keys = criteria(round);
  return (
    Object.keys(scores).length === keys.length &&
    keys.every((key) => Number.isInteger(scores[key]) && scores[key] >= 1 && scores[key] <= 5)
  );
}

function ranking(round, scores, times) {
  const keys = criteria(round);
  const teams = new Map();
  for (const vote of scores) {
    if (vote.round !== round) continue;
    if (!teams.has(vote.team)) {
      teams.set(vote.team, { team: vote.team, total: 0, perCriterion: {}, judges: 0 });
    }
    const row = teams.get(vote.team);
    row.judges++;
    for (const key of keys) {
      row.perCriterion[key] = (row.perCriterion[key] || 0) + vote.scores[key];
      row.total += vote.scores[key] * WEIGHTS[key];
    }
  }
  // Dividir solo al final evita redondeos intermedios en los empates.
  const rows = Array.from(teams.values());
  for (const row of rows) {
    row.total /= 5 * row.judges;
    for (const key of keys) row.perCriterion[key] /= row.judges;
  }
  const compare = (a, b) =>
    b.total - a.total ||
    b.perCriterion.solucion - a.perCriterion.solucion ||
    b.perCriterion.usoKiro - a.perCriterion.usoKiro ||
    times.get(a.team) - times.get(b.team);
  rows.sort(compare);
  rows.forEach((row, i) => {
    row.position = i && !compare(rows[i - 1], row) ? rows[i - 1].position : i + 1;
  });
  return rows;
}

const MODULES = ['inscripciones', 'entregas', 'informes', 'ranking'];
const MASTER = {
  usuario: 'maestro',
  nombre: 'Maestro',
  rol: 'admin',
  activo: true,
  modulos: [...MODULES, 'finalistas', 'jurado', 'usuarios'],
};

function equalText(a, b) {
  if (typeof a !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < b.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function mac(text, key) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, key));
}

function passwordHash(password, salt) {
  let value = salt;
  for (let i = 0; i < 2000; i++) value = mac(value, password);
  return value;
}

function profile([usuario, nombre, rol, csv, , , activo, creado, actualizado]) {
  const modulos =
    rol === 'admin'
      ? MASTER.modulos
      : rol === 'jurado'
        ? ['finalistas', 'jurado']
        : MODULES.filter((m) => csv.split(',').includes(m));
  return { usuario, nombre, rol, modulos, activo, creado, actualizado };
}

function passwordFingerprint(row, secret) {
  return mac(row[5], secret).slice(0, 12);
}

function login(p, users, props) {
  const master = p.key !== undefined;
  const id = master ? MASTER.usuario : normalized(p.usuario);
  if (!master && (id === MASTER.usuario || !/^[a-z0-9_.-]{1,64}$/.test(id)))
    return failure('Credenciales incorrectas.');
  const cache = CacheService.getScriptCache();
  const bucket = 'login:' + id;
  const now = new Date().getTime();
  const attempts = JSON.parse(cache.get(bucket) || '[]').filter((t) => now - t < 900000);
  const blocked = 'Demasiados intentos. Vuelve a intentar en 15 minutos.';
  if (attempts.length >= 5) return failure(blocked);
  const row = users.find((r) => r[0] === id);
  const valid = master
    ? validKey(p.key, props.STAFF_KEY)
    : row && row[6] && typeof p.password === 'string' && equalText(passwordHash(p.password, row[4]), row[5]);
  if (!valid) {
    attempts.push(now);
    cache.put(bucket, JSON.stringify(attempts), 900);
    return failure(attempts.length >= 5 ? blocked : 'Credenciales incorrectas.');
  }
  cache.remove(bucket);
  if (!props.SESSION_SECRET) {
    props.SESSION_SECRET = Utilities.getUuid() + Utilities.getUuid();
    PropertiesService.getScriptProperties().setProperty('SESSION_SECRET', props.SESSION_SECRET);
  }
  const fields = [id, master ? 'admin' : row[2], now + 43200000];
  if (!master) fields.push(passwordFingerprint(row, props.SESSION_SECRET));
  const body = fields.join('|');
  return json({ ok: true, token: body + '.' + mac(body, props.SESSION_SECRET) });
}

function authenticate(p, users, props) {
  const master = MASTER;
  if (validKey(p.key, props.STAFF_KEY)) return master;
  if (!props.SESSION_SECRET || typeof p.token !== 'string') return;
  const index = p.token.lastIndexOf('.');
  const body = p.token.slice(0, index);
  if (!equalText(p.token.slice(index + 1), mac(body, props.SESSION_SECRET))) return;
  const [id, role, exp, fingerprint] = body.split('|');
  if (!(Number(exp) > new Date().getTime())) return;
  if (id === MASTER.usuario && props.STAFF_KEY) return master;
  const row = users.find((r) => r[0] === id && r[2] === role && r[6] === true);
  if (!row || !equalText(fingerprint, passwordFingerprint(row, props.SESSION_SECRET))) return;
  return profile(row);
}

function accounts(db, p, users, user) {
  const change = p.op === 'password.change';
  if (!change && user.rol !== 'admin') return failure('Sin permiso.');
  if (p.op === 'users.list') return json({ ok: true, users: users.map(profile) });
  const id = change ? user.usuario : normalized(p.usuario);
  const old = users.find((r) => r[0] === id);
  const create = p.op === 'users.create';
  if (!/^[a-z0-9_.-]{1,64}$/.test(id) || id === MASTER.usuario || create === !!old)
    return failure('Usuario inválido, inexistente o duplicado.');
  const now = new Date();
  const row = old ? old.slice() : [id, '', '', '', '', '', true, now];
  const result = {};
  if (create || p.op === 'users.update') {
    if (p.nombre !== undefined) row[1] = clean(p.nombre);
    if (p.rol !== undefined) row[2] = p.rol;
    if (!row[1] || !['admin', 'jurado', 'staff'].includes(row[2])) return failure('Nombre o rol inválido.');
    if (p.modulos !== undefined) {
      const list = Array.isArray(p.modulos) ? p.modulos : clean(p.modulos).split(',').filter(Boolean);
      if (!list.every((m) => MODULES.includes(m))) return failure('Módulo inválido.');
      row[3] = list.join(',');
    }
    if (row[2] !== 'staff') row[3] = '';
    if (p.activo !== undefined && !create) row[6] = p.activo;
    if (typeof row[6] !== 'boolean') return failure('Estado inválido.');
    if (
      old &&
      old[2] === 'admin' &&
      old[6] &&
      (!row[6] || row[2] !== 'admin') &&
      !users.some((r) => r !== old && r[2] === 'admin' && r[6])
    )
      return failure('Debe quedar un admin activo.');
  } else if (change) {
    if (typeof p.actual !== 'string' || !equalText(passwordHash(p.actual, row[4]), row[5]))
      return failure('Contraseña incorrecta.');
    if (typeof p.nueva !== 'string' || p.nueva.length < 10) return failure('Mínimo 10 caracteres.');
  } else if (p.op !== 'users.reset') return failure('Operación no válida.');
  if (create || change || p.op === 'users.reset') {
    if (!change) result.password = Utilities.getUuid().replace(/-/g, '');
    row[4] = Utilities.getUuid();
    row[5] = passwordHash(change ? p.nueva : result.password, row[4]);
    CacheService.getScriptCache().remove('login:' + id);
  }
  row[8] = now;
  return saveRow(
    db,
    'Usuarios',
    (r) => r[0] === id,
    () => row,
    result,
  );
}

function staff(payload) {
  if (['dashboard', 'users.list', 'contacts'].includes(payload.op)) return staffOperation(payload);
  return locked(() => staffOperation(payload));
}

function staffOperation(payload) {
  const properties = PropertiesService.getScriptProperties().getProperties();
  const db = database(properties);
  const users = readRows(db, 'Usuarios');
  const { op, sale, entra } = payload;
  if (op === 'login') return login(payload, users, properties);
  const user = authenticate(payload, users, properties);
  if (!user)
    return payload.token !== undefined
      ? json({ ok: false, expired: true, error: 'Sesión expirada. Ingresa de nuevo.' })
      : failure('Clave incorrecta.');
  const admin = user.rol === 'admin';
  if (op === 'password.change' || clean(op).startsWith('users.')) return accounts(db, payload, users, user);
  if (op === 'dashboard') return json(dashboard(db, properties, user));
  // Correo del líder de cada entrega, para la retroalimentación por SES. Solo con la
  // clave maestra (el script del PC del staff): el panel del navegador nunca ve correos.
  if (op === 'contacts') {
    if (!validKey(payload.key, properties.STAFF_KEY)) return failure('Operación no válida.');
    const contacts = readRows(db, 'Entregas')
      .filter((row) => row[0])
      .map((row) => ({ team: row[0], leaderEmail: row[1] }));
    return json({ ok: true, contacts });
  }
  if (admin && ['finalists.swap', 'finalists.reset'].includes(op)) {
    const swap = op === 'finalists.swap';
    if (swap) {
      const { finalists, agentRanking } = dashboard(db, properties, user);
      if (
        !finalists.some((r) => r.team === sale) ||
        finalists.some((r) => r.team === entra) ||
        !agentRanking.some((r) => r.team === entra && r.total !== null)
      )
        return failure('Cambio inválido.');
    }
    return saveRow(
      db,
      'Finalistas',
      () => false,
      () => [op, swap ? sale : '', swap ? entra : '', user.usuario, new Date()],
    );
  }
  const registered = findTeam(db, payload.team);
  if (!registered) return failure('No encontramos ese equipo.');
  const team = registered[1];
  if (op === 'score' && user.modulos.includes('jurado')) {
    const { round, scores } = payload;
    if (!validScores(round, scores)) return failure('La calificación no es válida.');
    if (!dashboard(db, properties, user).finalists.some((r) => r.team === team))
      return failure('Solo se califican finalistas.');
    return saveRow(
      db,
      'Calificaciones',
      (r) => r[0] === round && r[1] === user.usuario && r[2] === team,
      () => [round, user.usuario, team, JSON.stringify(scores), new Date()],
    );
  }
  if (payload.op === 'report' && admin) {
    const { commit, report } = payload;
    if (!SHA.test(clean(commit)) || !report || typeof report !== 'object' || Array.isArray(report)) {
      return failure('El informe no es válido.');
    }
    const data = JSON.stringify(report);
    if (data.length > 45000) return failure('El informe supera los 45.000 caracteres.');
    return saveRow(
      db,
      'Informes',
      (row) => row[0] === team,
      () => [team, clean(commit), new Date(), data],
    );
  }
  return failure('Operación no válida.');
}

function dashboard(db, properties, user) {
  const teams = readRows(db, 'Equipos')
    .filter((row) => row[1])
    .map((row) => ({
      team: row[1],
      leader: row[2],
      members: [row[2], row[4], row[6]].filter(Boolean).length,
      registeredAt: row[0],
    }));
  const submissions = readRows(db, 'Entregas')
    .filter((row) => row[0])
    .map((row) => ({
      team: row[0],
      repo: row[2],
      description: row[3],
      commit: row[4],
      commitDate: row[5],
      submittedAt: row[6],
      count: row[7],
    }));
  const reports = readRows(db, 'Informes')
    .filter((row) => row[0])
    .map((row) => ({
      team: row[0],
      commit: row[1],
      createdAt: row[2],
      report: JSON.parse(row[3]),
    }));
  const scores = readRows(db, 'Calificaciones')
    .filter((row) => row[0])
    .map((row) => ({
      round: row[0],
      judge: row[1],
      team: row[2],
      scores: JSON.parse(row[3]),
      updatedAt: row[4],
    }));
  const window = submissionWindow(properties);
  const now = new Date();
  const result = { ok: true, user, now, window };
  const has = (m) => user.modulos.includes(m);
  if (has('inscripciones')) result.teams = teams;
  else if (has('entregas')) result.teams = teams.map(({ team }) => ({ team }));
  if (has('entregas')) result.submissions = submissions;
  if (has('informes')) result.reports = reports;
  if (!has('ranking') && !has('finalistas')) return result;

  const delivery = new Map(submissions.map((s) => [s.team, s]));
  const latest = new Map(reports.map((r) => [r.team, r]));
  const times = new Map(submissions.map((s) => [s.team, new Date(s.submittedAt).getTime()]));
  const keys = criteria('agent');
  const agentRanking = teams
    .map(({ team }) => {
      const sub = delivery.get(team);
      const entry = latest.get(team);
      const suggested = entry && entry.report.suggested;
      if (
        !sub ||
        !suggested ||
        entry.commit !== sub.commit ||
        !keys.every((k) => suggested[k] && [1, 2, 3, 4, 5].includes(suggested[k].score))
      )
        return { team, total: null };
      const total = keys.reduce((sum, k) => sum + (suggested[k].score * WEIGHTS[k]) / 5, 0);
      return { team, total, solucion: suggested.solucion.score, usoKiro: suggested.usoKiro.score };
    })
    .sort(
      (a, b) =>
        b.total - a.total ||
        b.solucion - a.solucion ||
        b.usoKiro - a.usoKiro ||
        times.get(a.team) - times.get(b.team),
    );
  const eligible = agentRanking.filter((r) => r.total !== null);
  const automatic = () => eligible.slice(0, 5).map((r) => ({ ...r, origin: 'agente' }));
  let finalists = automatic();
  for (const [op, sale, entra] of readRows(db, 'Finalistas')) {
    if (op === 'finalists.reset') {
      finalists = automatic();
      continue;
    }
    const index = finalists.findIndex((r) => r.team === sale);
    const next = eligible.find((r) => r.team === entra);
    if (index >= 0 && next && !finalists.some((r) => r.team === entra))
      finalists[index] = { ...next, origin: 'admin' };
  }
  const selected = (r) => finalists.some((f) => f.team === r.team);
  const votes = scores.filter((r) => selected(r) && validScores(r.round, r.scores));
  if (has('ranking')) result.ranking = { final: ranking('final', votes, times) };
  if (has('finalistas'))
    Object.assign(result, { agentRanking, finalists, provisional: now < new Date(window.deadline) });
  if (has('jurado')) {
    result.scores = user.rol === 'admin' ? votes : votes.filter((r) => r.judge === user.usuario);
    if (user.rol === 'jurado') {
      result.submissions = submissions.filter(selected);
      result.reports = reports.filter(selected);
    }
  }
  return result;
}
