const HEADERS = [
  'Fecha', 'Equipo', 'Líder nombre', 'Líder correo', 'Integrante 2 nombre',
  'Integrante 2 correo', 'Integrante 3 nombre', 'Integrante 3 correo', 'Meetup', 'Consentimiento',
];
const EMAIL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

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
  if (payload.action !== undefined && payload.action !== "register") {
    try {
      if (payload.action === "submit") return submitProject(payload);
      if (payload.action === "staff") return staff(payload);
      return failure("Acción no válida.");
    } catch {
      return failure("No pudimos procesar la solicitud en este momento.");
    }
  }
  if (payload.website) return json({ ok: true });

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
      new Date(), sheetText(team),
      // Siempre 3 pares de columnas; los integrantes ausentes quedan vacíos.
      ...[0, 1, 2].flatMap((i) => members[i] ? [sheetText(members[i].name), sheetText(members[i].email)] : ['', '']),
      true, true,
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
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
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
  const match = /^https:\/\/(?:www\.)?github\.com\/([a-z0-9-]+)\/([a-z0-9._-]+)(?:\/tree\/[^\s?#]+|\/)?$/i.exec(clean(value));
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
  return !!clean(expected) && key === expected;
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
  return name && readRows(db, 'Equipos').find(row => normalized(row[1]) === name);
}

function upsert(db, name, matches, makeRow, result = {}) {
  const lock = LockService.getScriptLock();
  try {
    if (!lock.tryLock(10000)) return failure('El registro está ocupado en este momento.');
    const sheet = db.getSheetByName(name) || db.insertSheet(name);
    if (!sheet.getLastRow()) sheet.appendRow(TABLES[name]);
    const rows = readRows(db, name);
    const index = rows.findIndex(matches);
    const values = makeRow(rows[index]).map(value => typeof value === 'string' ? sheetText(value) : value);
    if (index < 0) sheet.appendRow(values);
    else sheet.getRange(index + 2, 1, 1, values.length).setValues([values]);
    SpreadsheetApp.flush();
    return json({ ok: true, ...result });
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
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
  const result = upsert(db, 'Entregas', old => old[0] === team, old => [
    team, row[3], repo, description, commit.sha, commit.date, now, old ? Number(old[7]) + 1 : 1,
  ], { team, repo, commit: commit.sha, submittedAt: now.toISOString() });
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
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'Kirothon' },
      payload: JSON.stringify({ event_type: 'entrega' }),
      muteHttpExceptions: true,
      followRedirects: false,
    });
  } catch {
    // Sin aviso: el respaldo programado la recoge.
  }
}

const WEIGHTS = { solucion: 25, calidad: 15, proceso: 20, creatividad: 15, validacion: 10, pitch: 15 };

function criteria(round) {
  return Object.keys(WEIGHTS).filter(key => key !== 'pitch' || round === 'final');
}

function validScores(round, scores) {
  if (!['feria', 'final'].includes(round) || !scores || typeof scores !== 'object') return false;
  const keys = criteria(round);
  return Object.keys(scores).length === keys.length && keys.every(key =>
    Number.isInteger(scores[key]) && scores[key] >= 1 && scores[key] <= 5);
}

function ranking(round, scores) {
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
  const compare = (a, b) => b.total - a.total ||
    b.perCriterion.solucion - a.perCriterion.solucion ||
    b.perCriterion.calidad - a.perCriterion.calidad;
  rows.sort(compare);
  rows.forEach((row, i) => {
    row.position = i && !compare(rows[i - 1], row) ? rows[i - 1].position : i + 1;
  });
  return rows;
}

function staff(payload) {
  const properties = PropertiesService.getScriptProperties().getProperties();
  if (!validKey(payload.key, properties.STAFF_KEY)) return failure('Clave incorrecta.');
  const db = database(properties);
  if (payload.op === 'dashboard') return dashboard(db, properties);
  const registered = findTeam(db, payload.team);
  if (!registered) return failure('No encontramos ese equipo.');
  const team = registered[1];
  if (payload.op === 'score') {
    const { round, scores } = payload;
    const judge = clean(payload.judge);
    if (!judge || !validScores(round, scores)) return failure('La calificación no es válida.');
    return upsert(db, 'Calificaciones',
      row => row[0] === round && row[1] === judge && row[2] === team,
      () => [round, judge, team, JSON.stringify(scores), new Date()]);
  }
  if (payload.op === 'report') {
    const { commit, report } = payload;
    if (!SHA.test(clean(commit)) || !report || typeof report !== 'object' || Array.isArray(report)) {
      return failure('El informe no es válido.');
    }
    const data = JSON.stringify(report);
    if (data.length > 45000) return failure('El informe supera los 45.000 caracteres.');
    return upsert(db, 'Informes', row => row[0] === team, () => [team, clean(commit), new Date(), data]);
  }
  return failure('Operación no válida.');
}

function dashboard(db, properties) {
  const teams = readRows(db, 'Equipos').filter(row => row[1]).map(row => ({
    team: row[1], leader: row[2], members: [row[2], row[4], row[6]].filter(Boolean).length,
    registeredAt: row[0],
  }));
  const submissions = readRows(db, 'Entregas').filter(row => row[0]).map(row => ({
    team: row[0], repo: row[2], description: row[3], commit: row[4],
    commitDate: row[5], submittedAt: row[6], count: row[7],
  }));
  const reports = readRows(db, 'Informes').filter(row => row[0]).map(row => ({
    team: row[0], commit: row[1], createdAt: row[2], report: JSON.parse(row[3]),
  }));
  const scores = readRows(db, 'Calificaciones').filter(row => row[0]).map(row => ({
    round: row[0], judge: row[1], team: row[2], scores: JSON.parse(row[3]), updatedAt: row[4],
  }));
  return json({
    ok: true, now: new Date(), window: submissionWindow(properties), teams, submissions, reports, scores,
    ranking: { feria: ranking('feria', scores), final: ranking('final', scores) },
  });
}
