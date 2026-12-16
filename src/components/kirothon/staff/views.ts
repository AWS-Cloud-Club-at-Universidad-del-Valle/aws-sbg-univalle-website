import { CRITERIA, ROUNDS } from './criteria';
import type { Dashboard } from './types';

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
    if (submitted.get(team.toLowerCase())?.commit !== commit)
      item.append(node('strong', 'Este informe no corresponde a la entrega actual.'));
    item.append(node('p', report.summary), node('h3', 'Sugerencias y notas'));
    for (const { id, label } of CRITERIA) {
      const suggestion = report.suggested?.[id];
      if (suggestion)
        item.append(node('p', label + ' · ' + suggestion.score + '/5 ' + (suggestion.why ?? '')));
      if (report.notes?.[id]) item.append(node('p', label + ' · ' + report.notes[id]));
    }
    const k = report.kiro;
    item.append(
      node('h3', 'Kiro'),
      node('p', k?.evidence || (k?.hasKiroDir ? 'Se encontró .kiro' : 'Sin evidencia registrada.')),
    );
    for (const field of ['specs', 'hooks', 'steering'] as const) {
      if (k?.[field]?.length) item.append(node('p', field + ' · ' + k[field].join(', ')));
    }
    item.append(
      node('h3', 'Alertas'),
      node('p', report.alerts?.join(' · ') || 'Sin alertas.'),
      node('h3', 'Preguntas para la demo'),
    );
    for (const question of report.questionsForJudge ?? []) item.append(node('p', question));
    reports.append(item);
  }
}
