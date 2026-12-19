import { CRITERIA, criteriaFor, maxFor, totalFor, type Round, type Scores } from './criteria';
import type { Dashboard, User } from './types';
import { node, hour, renderViews, renderReport, renderSuggestion } from './views';

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const key = get<HTMLInputElement>('key');
const team = get<HTMLSelectElement>('team');
const round = get<HTMLSelectElement>('round');
const score = get<HTMLFormElement>('score');
const feedback = get('feedback');
const editor = get<HTMLFieldSetElement>('editor');
const error = get('error');
const storageKey = 'kirothon-staff';
let data: Dashboard | undefined;
let busy = false;
const tabs = document.querySelectorAll<HTMLButtonElement>('nav button');
for (const tab of tabs)
  tab.onclick = () => {
    for (const button of tabs) {
      button.setAttribute('aria-pressed', String(button === tab));
      get(button.getAttribute('aria-controls')!).hidden = button !== tab;
    }
  };

function clearSession() {
  sessionStorage.removeItem(storageKey);
  location.reload();
}
get('exit').onclick = clearSession;

function values() {
  const fields = new FormData(score);
  const scores: Scores = {};
  for (const { id } of criteriaFor(round.value as Round)) {
    if (fields.has(id)) scores[id] = Number(fields.get(id));
  }
  return scores;
}
function preview() {
  const stage = round.value as Round;
  const total = totalFor(stage, values());
  get('preview').textContent =
    total === null ? 'Elige una nota de 1 a 5 en cada criterio.' : `Tu puntaje · ${total} / ${maxFor(stage)}`;
}
function updateEditor(reset: boolean) {
  const selected = team.value;
  const current = data?.submissions.find((s) => s.team.toLowerCase() === selected.toLowerCase());
  const rows = current ? data?.reports.filter((r) => r.team.toLowerCase() === selected.toLowerCase()) : [];
  const report =
    rows?.find((r) => r.commit === current?.commit) ??
    rows?.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  const content = get('report-content');
  get('agent').hidden = !selected;
  const signature = JSON.stringify([current, report]);
  if (signature !== content.dataset.signature) {
    content.dataset.signature = signature;
    content.replaceChildren();
    if (selected) renderReport(content, current, report?.commit, report?.report);
  }
  const suggested: Scores = {};
  const saved = data?.scores.find(
    (s) => s.round === round.value && s.judge === data?.user.usuario && s.team === selected,
  );
  if (reset) feedback.textContent = '';
  for (const { id } of CRITERIA) {
    const field = get<HTMLFieldSetElement>(id);
    const value = renderSuggestion(field.querySelector('.suggestion')!, id, report?.report);
    if (value) suggested[id] = value;
    if (reset)
      for (const radio of field.querySelectorAll('input'))
        radio.checked = Number(radio.value) === saved?.scores[id];
  }
  const total = data?.finalists.find((r) => r.team === selected)?.total;
  get('agent-total').textContent = total == null ? '' : 'Agente · ' + total + ' / 85 · sin pitch';
  const apply = get('apply');
  apply.hidden = !Object.keys(suggested).length;
  apply.onclick = () => {
    for (const { id } of CRITERIA) {
      if (suggested[id])
        get(id).querySelector<HTMLInputElement>(`input[value="${suggested[id]}"]`)!.checked = true;
    }
    feedback.textContent = 'Sugerencias aplicadas. Revisa las notas antes de guardar.';
    preview();
  };
  preview();
}
team.onchange = round.onchange = () => updateEditor(true);
score.oninput = () => {
  feedback.textContent = '';
  preview();
};

function dashboard(next: Dashboard) {
  const previous = team.value;
  const names = next.finalists.map((row) => row.team);
  if (!data || JSON.stringify(names) !== JSON.stringify(data.finalists.map((row) => row.team))) {
    team.replaceChildren(
      new Option(names.length ? 'Selecciona un equipo' : 'Sin finalistas', ''),
      ...names.map((name) => new Option(name, name)),
    );
    if (names.includes(previous)) team.value = previous;
  }
  data = next;
  updateEditor(previous !== team.value);
  renderViews(next);
  extraViews(next);
  get('time').textContent =
    next.user.nombre + ' · ' + next.user.rol + ' · Actualizado ' + hour(next.now) + ' · Colombia · Cada 30 s';
  get('login').hidden = true;
  get('panel').hidden = get('actions').hidden = false;
}

const account = get<HTMLFormElement>('account');
const login = get<HTMLFormElement>('login');
const master = get<HTMLFieldSetElement>('master');
const personal = get<HTMLFieldSetElement>('personal');
const temporary = get<HTMLDialogElement>('temporary');
const username = account.querySelector<HTMLInputElement>('[name=usuario]')!;
const role = account.querySelector('select')!;
function modules() {
  get<HTMLFieldSetElement>('modules').hidden = role.value !== 'staff';
}
role.onchange = modules;
account.onreset = () => {
  username.readOnly = false;
  get('create').textContent = 'Crear usuario';
  queueMicrotask(modules);
};
get('mode').onclick = () => {
  personal.hidden = personal.disabled = !personal.hidden;
  master.hidden = master.disabled = !personal.hidden;
  get('mode').textContent = master.hidden ? 'Entrar con llave maestra' : 'Entrar con usuario';
};
temporary.onclose = () => {
  get('once').textContent = '';
  get('copy').textContent = 'Copiar';
};
get('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(get('once').textContent || '');
    get('copy').textContent = 'Copiada';
  } catch {
    get('copy').textContent = 'Selecciona y copia el texto';
  }
};

function extraViews(d: Dashboard) {
  for (const tab of tabs) {
    tab.hidden = !d.user.modulos.includes(tab.textContent!.toLowerCase());
    if (tab.hidden) get(tab.getAttribute('aria-controls')!).hidden = true;
  }
  if (![...tabs].some((t) => !t.hidden && t.getAttribute('aria-pressed') === 'true'))
    [...tabs].find((t) => !t.hidden)?.click();
  get('change').hidden = d.user.usuario === 'maestro';
  get('Inscripciones').replaceChildren(
    ...d.teams.map((t) => node('article', t.team + ' · ' + t.leader + ' · Integrantes ' + t.members)),
  );
  get('top').replaceChildren(
    node('h2', 'Top 5' + (d.provisional ? ' · Provisional' : '')),
    ...d.finalists.map((r) => node('article', r.team + ' · ' + r.total + ' / 85 · ' + r.origin)),
  );
  // Los jurados solo ven equipos con informe del agente: los "sin informe" se ocultan.
  const ranking = d.user.rol === 'jurado' ? d.agentRanking.filter((r) => r.total !== null) : d.agentRanking;
  get('full').replaceChildren(
    node('h2', 'Ranking del agente'),
    ...ranking.map((r, i) =>
      node('p', r.total === null ? r.team + ' · sin informe' : i + 1 + '. ' + r.team + ' · ' + r.total + ' / 85'),
    ),
  );
  get('swap').hidden = d.user.rol !== 'admin';
  const outside = d.agentRanking.filter((r) => r.total !== null && !d.finalists.some((f) => f.team === r.team));
  get<HTMLButtonElement>('replace').disabled = !outside.length;
  for (const select of get('swap').querySelectorAll('select')) {
    const rows = select.name === 'sale' ? d.finalists : outside;
    const previous = select.value;
    select.replaceChildren(...rows.map((r) => new Option(r.team, r.team)));
    if (rows.some((r) => r.team === previous)) select.value = previous;
  }
}

function renderUsers(users: User[]) {
  const table = get('users');
  if (table.dataset.signature === JSON.stringify(users)) return;
  table.dataset.signature = JSON.stringify(users);
  table.replaceChildren();
  for (const u of users) {
    const row = node('tr'),
      cell = node('td');
    for (const value of [u.usuario, u.nombre, u.rol, u.modulos.join(', ')]) row.append(node('td', value));
    function button(label: string, click: () => void) {
      const b = node('button', label);
      b.onclick = click;
      cell.append(b);
    }
    button('Editar', () => {
      username.value = u.usuario;
      username.readOnly = true;
      account.querySelector<HTMLInputElement>('[name=nombre]')!.value = u.nombre;
      role.value = u.rol;
      modules();
      for (const input of account.querySelectorAll<HTMLInputElement>('[name=modulos]'))
        input.checked = u.rol === 'staff' && u.modulos.includes(input.value);
      get('create').textContent = 'Guardar cambios';
      username.focus();
    });
    button(u.activo ? 'Desactivar' : 'Activar', () =>
      request('users.update', { usuario: u.usuario, activo: !u.activo }),
    );
    button('Restablecer contraseña', () => {
      if (confirm('¿Reemplazar la contraseña de ' + u.usuario + '?'))
        void request('users.reset', { usuario: u.usuario });
    });
    row.append(cell);
    table.append(row);
  }
}

async function api(op: string, fields: Record<string, unknown> = {}) {
  const endpoint = import.meta.env.PUBLIC_KIROTHON_FORM_URL?.trim();
  if (!endpoint) throw Error();
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'staff',
      op,
      token: op === 'login' ? undefined : sessionStorage.getItem(storageKey),
      ...fields,
    }),
    signal: AbortSignal.timeout(45000),
  });
  const result = await response.json();
  if (result.expired) clearSession();
  if (!response.ok || result.ok !== true) throw new Error(result.error || 'Operación fallida.');
  return result;
}

async function request(op = 'dashboard', fields: Record<string, unknown> = {}) {
  if (busy) return;
  busy = true;
  error.textContent = '';
  const buttons = document.querySelectorAll<HTMLButtonElement>(
    'form:not([method=dialog]) button:enabled,#refresh,#users button',
  );
  buttons.forEach((b) => (b.disabled = true));
  editor.disabled = op === 'score';
  try {
    if (op !== 'dashboard') {
      const result = await api(op, fields);
      if (op === 'login') {
        sessionStorage.setItem(storageKey, result.token);
        login.reset();
      } else if (op === 'score') feedback.textContent = 'Calificación guardada para ' + fields.team;
      else get('notice').textContent = 'Cambios guardados.';
      if (op.startsWith('users.')) account.reset();
      if (op === 'password.change') get<HTMLFormElement>('password').reset();
      if (result.password) {
        get('once').textContent = result.password;
        temporary.showModal();
      }
    }
    const next = await api('dashboard');
    dashboard({
      teams: [],
      reports: [],
      submissions: [],
      scores: [],
      ranking: { final: [] },
      agentRanking: [],
      finalists: [],
      ...next,
    });
    if (next.user.rol === 'admin') renderUsers((await api('users.list')).users);
  } catch (e) {
    error.textContent =
      e instanceof Error && e.name === 'Error' && e.message
        ? e.message
        : 'No pudimos confirmar la operación. Revisa tu conexión y vuelve a intentarlo.';
  } finally {
    busy = false;
    editor.disabled = false;
    buttons.forEach((b) => (b.disabled = false));
    get<HTMLButtonElement>('replace').disabled = !get('swap').querySelector('[name=entra] option');
  }
}
function bind(id: string, submit: (fields: FormData) => void) {
  const form = get<HTMLFormElement>(id);
  form.onsubmit = (e) => {
    e.preventDefault();
    submit(new FormData(form));
  };
}
bind('login', (f) => request('login', master.hidden ? Object.fromEntries(f) : { key: key.value }));
bind('account', (f) =>
  request(username.readOnly ? 'users.update' : 'users.create', {
    ...Object.fromEntries(f),
    modulos: role.value === 'staff' ? f.getAll('modulos') : [],
  }),
);
bind('password', (f) => request('password.change', Object.fromEntries(f)));
bind('swap', (f) => request('finalists.swap', Object.fromEntries(f)));
bind('score', () => request('score', { team: team.value, round: 'final', scores: values() }));
get('automatic').onclick = () => request('finalists.reset');
get('refresh').onclick = () => request();
if (sessionStorage.getItem(storageKey)) void request();
setInterval(() => {
  if (data) void request();
}, 30000);
