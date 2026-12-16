import type { CriterionId, Round, Scores } from './criteria';

/** Respuesta de `{action:"staff", op:"dashboard"}` según el contrato del Apps Script. */
export interface Dashboard {
  ok: true;
  now: string;
  window: { opensAt: string; deadline: string };
  teams: TeamRow[];
  submissions: SubmissionRow[];
  reports: ReportRow[];
  scores: ScoreRow[];
  ranking: { feria: RankRow[]; final: RankRow[] };
}

export interface TeamRow { team: string; leader: string; members: number; registeredAt: string }

export interface SubmissionRow {
  team: string;
  repo: string;
  description?: string;
  commit: string;
  commitDate?: string;
  submittedAt: string;
  count: number;
}

export interface ScoreRow { round: Round; judge: string; team: string; scores: Scores; updatedAt: string }

export interface RankRow {
  team: string;
  total: number;
  perCriterion: Partial<Record<CriterionId, number>>;
  judges: number;
  position: number;
}

export interface ReportRow { team: string; commit: string; createdAt: string; report: Report }

export interface Report {
  version?: 2;
  strengths?: string[];
  risks?: string[];
  consistency?: { runs: number; unstable: CriterionId[] };
  injection?: { detected: boolean; findings: string[] };
  engine?: string;
  summary?: string;
  repoFacts?: {
    files?: number;
    languages?: string[];
    hasReadme?: boolean;
    hasTests?: boolean;
    commits?: number;
    authors?: number;
    firstCommit?: string;
    lastCommit?: string;
  };
  suggested?: Partial<Record<CriterionId, { score: number; why?: string; evidence?: string[]; confidence?: 'alta' | 'media' | 'baja' }>>;
  notes?: Partial<Record<CriterionId, string>>;
  kiro?: { hasKiroDir?: boolean; specs?: string[]; hooks?: string[]; steering?: string[]; evidence?: string };
  alerts?: string[];
  questionsForJudge?: string[];
}
