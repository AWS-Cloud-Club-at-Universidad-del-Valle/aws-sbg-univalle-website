import { CRITERIA, ROUNDS, type CriterionId } from './criteria';
import type { Dashboard, Report, SubmissionRow } from './types';

function node(tag: string, text = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

export function hour(iso: string) {
  return new Date(iso).toLocaleTimeString('es-CO', {
    timeZone: 'America/Bogota',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function renderViews(data: Dashboard) {
  const deliveries = document.getElementById('Entregas')!;
  const submitted = new Map(data.submissions.map((row) => [row.team.toLowerCase(), row]));
  const count = data.teams.length;
  deliveries.replaceChildren(
    node(
      'h2',
      count
        ? `${count} inscritos · ${submitted.size} entregados · Faltan ${count - submitted.size}`
        : 'Todavía no hay equipos inscritos.',
    ),
  );
  const list = node('div');
  list.className = 'grid';
  for (const { team } of data.teams) {
    const card = node('article');
    card.append(node('h3', team));
    const row = submitted.get(team.toLowerCase());
    if (row) {
      const link = node('a', row.repo.replace('https://github.com/', ''));
      if (row.repo.startsWith('https://github.com/')) link.setAttribute('href', row.repo);
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
      card.append(
        link,
        node('p', hour(row.submittedAt) + ' · Envíos ' + row.count),
        node('code', 'Commit ' + row.commit.slice(0, 7)),
        node('p', row.description),
      );
    } else card.append(node('p', 'Entrega pendiente'));
    list.append(card);
  }
  deliveries.append(list);

  const ranking = document.getElementById('Ranking')!;
  ranking.replaceChildren();
  for (const { id, label, max } of ROUNDS) {
    const column = node('div');
    column.append(node('h2', label + ' · Máx. ' + max));
    if (!data.ranking[id].length) column.append(node('p', 'Aún no hay calificaciones.'));
    for (const row of data.ranking[id]) {
      const card = node('article');
      if (id === 'feria' && row.position <= 5) card.className = 'top';
      card.append(
        node('h3', '#' + row.position + ' · ' + row.team),
        node('p', row.total + ' / ' + max + ' · Jurados ' + row.judges),
      );
      column.append(card);
    }
    ranking.append(column);
  }

  const reports = document.getElementById('Informes')!;
  const expanded = new Set(
    Array.from(reports.querySelectorAll<HTMLDetailsElement>('details[open]'), (d) => d.dataset.team),
  );
  reports.replaceChildren(node('h2', 'Informes del agente'));
  if (!data.reports.length)
    reports.append(node('p', 'Aún no hay informes. Actualiza cuando termine la evaluación.'));
  for (const { team, commit, report } of data.reports) {
    const item = document.createElement('details');
    item.dataset.team = team;
    item.open = expanded.has(team);
    item.append(node('summary', team + ' · ' + commit.slice(0, 7)));
    renderReport(item, submitted.get(team.toLowerCase()), commit, report);
    for (const { id, label } of CRITERIA) {
      const block = node('div');
      renderSuggestion(block, id, report);
      if (block.childElementCount) item.append(node('h3', label), block);
    }
    reports.append(item);
  }
}

export function renderSuggestion(block: Element, id: CriterionId, report?: Report) {
  block.replaceChildren();
  const suggestion = id === 'pitch' ? undefined : report?.suggested?.[id];
  const valid = suggestion && [1, 2, 3, 4, 5].includes(suggestion.score);
  if (valid) {
    const { score, why, confidence, evidence } = suggestion;
    const parts = ['Agente sugiere ' + score + '/5'];
    if (confidence) parts.push('confianza ' + confidence);
    if (report?.consistency?.unstable?.includes(id)) parts.push('sugerencia inestable');
    block.append(node('strong', parts.join(' · ')));
    if (why) block.append(node('p', why));
    if (Array.isArray(evidence)) for (const path of evidence) block.append(node('code', path));
  }
  const note = report?.notes?.[id];
  if (note) block.append(node('p', note));
  return valid ? suggestion.score : undefined;
}

export function renderReport(root: HTMLElement, submission?: SubmissionRow, commit?: string, report?: Report) {
  function section(title: string, entries?: string[], warning = false) {
    if (!warning && !(Array.isArray(entries) && entries.length)) return;
    const group = node('div');
    if (warning) group.className = 'warning';
    group.append(node('h3', title));
    if (Array.isArray(entries) && entries.length) {
      const list = node('ul');
      for (const entry of entries) list.append(node('li', entry));
      group.append(list);
    }
    root.append(group);
  }
  if (report?.injection?.detected)
    section('Posible intento de manipular al evaluador', report.injection.findings, true);
  if (report && commit !== submission?.commit)
    section('El equipo reenvió: este informe es del commit anterior', [], true);

  const repo = submission?.repo.replace(/\/$/, '');
  if (repo?.startsWith('https://github.com/')) {
    const links = node('p');
    function link(text: string, href: string) {
      const anchor = document.createElement('a');
      anchor.textContent = text;
      anchor.href = href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      links.append(anchor);
    }
    link(repo.slice('https://github.com/'.length), repo);
    if (commit && /^[a-f0-9]{7,40}$/i.test(commit)) {
      links.append(' · ');
      link('Commit ' + commit.slice(0, 7), repo + '/commit/' + commit);
    }
    root.append(links);
  }
  if (!report) {
    root.append(node('p', submission
      ? 'El agente aún no ha evaluado esta entrega (tarda ~1 min después de entregar).'
      : 'Este equipo no ha entregado.'));
    return;
  }
  if (report.summary) root.append(node('p', report.summary));
  section('Puntos fuertes', report.strengths);
  section('Riesgos', report.risks);
  section('Alertas', report.alerts);
  const facts = report.repoFacts;
  const k = report.kiro;
  const table = node('dl');
  function fact(label: string, value?: string | number | boolean) {
    if (value == null) return;
    table.append(node('dt', label), node('dd', typeof value === 'boolean' ? (value ? 'Sí' : 'No') : String(value)));
  }
  fact('Commits', facts?.commits);
  fact('Autores', facts?.authors);
  fact('Primer commit', facts?.firstCommit);
  fact('Último commit', facts?.lastCommit);
  fact('Archivos', facts?.files);
  fact('Lenguajes', facts?.languages?.join(', '));
  fact('Pruebas', facts?.hasTests);
  fact('README', facts?.hasReadme);
  fact('.kiro', k?.hasKiroDir);
  for (const key of ['specs', 'hooks', 'steering'] as const)
    if (k?.[key]?.length) fact(key, k[key].join(', '));
  if (table.childElementCount || k?.evidence) root.append(node('h3', 'Repositorio'), table, node('p', k?.evidence));
  section('Preguntas para la demo', report.questionsForJudge);
  const meta = [report.engine, report.consistency && report.consistency.runs + ' evaluaciones'].filter(Boolean);
  if (meta.length) root.append(node('p', meta.join(' · ')));
}
