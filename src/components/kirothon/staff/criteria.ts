/**
 * Criterios y pesos de hackathon/evaluacion.md. NO cambiar sin cambiar también el Apps Script.
 * El panel solo los usa para pintar el formulario y una vista previa del total:
 * el ranking oficial lo calcula el servidor.
 */
export type Round = 'final';
export type CriterionId = 'solucion' | 'usoKiro' | 'calidad' | 'proceso' | 'creatividad' | 'validacion' | 'pitch';
export type Scores = Partial<Record<CriterionId, number>>;

export interface Criterion {
  id: CriterionId;
  label: string;
  weight: number;
  hint: string;
  finalOnly?: boolean;
}

export const CRITERIA: readonly Criterion[] = [
  {
    id: 'solucion',
    label: 'Solución y demo',
    weight: 20,
    hint: '¿Resuelve un problema real? ¿La demo funciona de punta a punta?',
  },
  {
    id: 'usoKiro',
    label: 'Uso de Kiro',
    weight: 15,
    hint: '1 sin .kiro · 2 decorativo · 3 specs completas (requirements, design y tasks con tareas marcadas) · 4 specs y dos funciones usadas realmente entre steering, hooks, MCP y powers · 5 además coincide con el código y el README explica cada uso de Kiro como herramienta principal.',
  },
  {
    id: 'proceso',
    label: 'Proceso',
    weight: 15,
    hint: 'Decisiones técnicas, reparto del trabajo y qué cambiaron cuando algo falló.',
  },
  { id: 'calidad', label: 'Calidad técnica', weight: 15, hint: 'Código claro, buen diseño y fácil de ejecutar.' },
  { id: 'creatividad', label: 'Creatividad', weight: 15, hint: 'Originalidad de la idea y del enfoque.' },
  {
    id: 'validacion',
    label: 'Validación',
    weight: 5,
    hint: 'Comprobaron que cumple lo que promete y reconocen sus límites.',
  },
  {
    id: 'pitch',
    label: 'Pitch',
    weight: 15,
    hint: 'Claridad del problema, la solución y su impacto.',
    finalOnly: true,
  },
];

export const ROUNDS: readonly { id: Round; label: string; max: number }[] = [
  { id: 'final', label: 'Final', max: 100 },
];

export const criteriaFor = (round: Round) =>
  CRITERIA.filter((criterion) => round === 'final' || !criterion.finalOnly);
export const maxFor = (_round: Round) => 100;

/** Σ nota × peso / 5. Devuelve null si falta algún criterio. */
export function totalFor(round: Round, scores: Scores): number | null {
  let total = 0;
  for (const { id, weight } of criteriaFor(round)) {
    const score = scores[id];
    if (!score) return null;
    total += (score * weight) / 5;
  }
  return total;
}
