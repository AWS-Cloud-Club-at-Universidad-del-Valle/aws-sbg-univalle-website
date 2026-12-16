import { CRITERIA, criteriaFor, maxFor, totalFor, type Round, type Scores } from './criteria';
import type { Dashboard } from './types';
import { hour, renderViews } from './views';

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const key = get<HTMLInputElement>('key');
const judge = get<HTMLInputElement>('judge');
const team = get<HTMLSelectElement>('team');
const round = get<HTMLSelectElement>('round');
const score = get<HTMLFormElement>('score');
const feedback = get('feedback');
const editor = get<HTMLFieldSetElement>('editor');
const error = get('error');
const storageKey = 'kirothon-staff';
const judgeKey = 'kirothon-judge';
let data: Dashboard | undefined;
let busy = false;
let signedOut = false;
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
  data = undefined;
  get('login').hidden = false;
  get('panel').hidden = get('actions').hidden = true;
  key.value = '';
  key.focus();
  for (const id of ['Entregas', 'Ranking', 'Informes', 'team', 'feedback', 'time']) get(id).replaceChildren();
  score.reset();
  updateEditor(true);
}
get('exit').onclick = () => {
  signedOut = true;
  clearSession();
  location.reload();
};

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
  const report = data?.reports.find(
    (r) => r.team.toLowerCase() === selected.toLowerCase() && r.commit === current?.commit,
  );
  const saved = data?.scores.find(
    (s) => s.round === round.value && s.judge === judge.value.trim() && s.team === selected,
  );
  if (reset) feedback.textContent = '';
  for (const { id, finalOnly } of CRITERIA) {
    const field = get<HTMLFieldSetElement>(id);
    field.hidden = field.disabled = !!finalOnly && round.value === 'feria';
    const suggestion = report?.report.suggested?.[id];
    field.querySelector('p.suggestion')!.textContent = suggestion
      ? `Sugerencia del agente · ${suggestion.score}/5 ${suggestion.why ?? ''}`
      : '';
    if (reset)
      for (const radio of field.querySelectorAll('input'))
        radio.checked = Number(radio.value) === saved?.scores[id];
  }
  preview();
}
judge.value = localStorage.getItem(judgeKey) ?? '';
judge.onchange = () => {
  localStorage.setItem(judgeKey, judge.value.trim());
  updateEditor(true);
};
team.onchange = round.onchange = () => updateEditor(true);
score.oninput = () => {
  feedback.textContent = '';
  preview();
};

function dashboard(next: Dashboard) {
  const previous = team.value;
  const names = next.teams.map((row) => row.team);
  if (!data || JSON.stringify(names) !== JSON.stringify(data.teams.map((row) => row.team))) {
    team.replaceChildren(
      new Option(names.length ? 'Selecciona un equipo' : 'Sin equipos inscritos', ''),
      ...names.map((name) => new Option(name, name)),
    );
    if (names.includes(previous)) team.value = previous;
  }
  data = next;
  updateEditor(previous !== team.value);
  renderViews(next);
  get('time').textContent = 'Actualizado ' + hour(next.now) + ' · Colombia · Cada 30 s';
  get('login').hidden = true;
  get('panel').hidden = get('actions').hidden = false;
}

async function request(payload?: { round: string; judge: string; team: string; scores: Scores }) {
  const endpoint = import.meta.env.PUBLIC_KIROTHON_FORM_URL?.trim();
  const secret = key.value || sessionStorage.getItem(storageKey);
  if (!endpoint) {
    error.textContent = 'El panel aún no está configurado.';
    return;
  }
  if (busy || !secret) return;
  busy = true;
  error.textContent = '';
  for (const id of ['enter', 'refresh', 'save']) get<HTMLButtonElement>(id).disabled = true;
  if (payload) {
    editor.disabled = true;
    feedback.textContent = 'Guardando…';
  } else if (!data) get('enter').textContent = 'Entrando…';
  let saved = false;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'staff',
        key: secret,
        op: payload ? 'score' : 'dashboard',
        ...payload,
      }),
      signal: AbortSignal.timeout(25000),
    });
    const result = await response.json();
    if (signedOut) return;
    if (result.ok === false) {
      if (result.error === 'Clave incorrecta.' || !data) clearSession();
      (payload && data ? feedback : error).textContent = result.error;
      return;
    }
    if (!response.ok || result.ok !== true) throw Error();
    if (payload) {
      saved = true;
      feedback.textContent = 'Calificación guardada para ' + payload.team + ' · ' + payload.round;
    } else {
      dashboard(result);
      sessionStorage.setItem(storageKey, secret);
      key.value = '';
    }
  } catch {
    if (!data) sessionStorage.removeItem(storageKey);
    (payload ? feedback : error).textContent =
      'No pudimos confirmar la operación. Revisa tu conexión y vuelve a intentarlo.';
  } finally {
    busy = false;
    editor.disabled = false;
    get('enter').textContent = 'Entrar';
    for (const id of ['enter', 'refresh', 'save']) get<HTMLButtonElement>(id).disabled = false;
  }
  if (saved) void request();
}
get('login').onsubmit = (e) => {
  e.preventDefault();
  void request();
};
get('refresh').onclick = () => void request();
score.onsubmit = (e) => {
  e.preventDefault();
  void request({
    round: round.value,
    judge: judge.value.trim(),
    team: team.value,
    scores: values(),
  });
};
if (sessionStorage.getItem(storageKey)) void request();
setInterval(() => {
  if (data) void request();
}, 30000);
