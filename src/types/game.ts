export type GameMode = 'period' | 'coordination';

export type GameDuration = 'short' | 'average' | 'long';

export type GameStatus = 'idle' | 'playing' | 'finished';

export type TargetZonePoints = 1 | 2 | 3;

export interface TargetHitBreakdown {
  center: number;
  middle: number;
  outer: number;
}

export interface TargetPosition {
  xPercent: number;
  yPercent: number;
}

export interface ArenaFeedback {
  id: number;
  kind: 'hit' | 'miss';
  label: string;
  points?: TargetZonePoints;
  xPercent: number;
  yPercent: number;
}

export type BestScoreComboKey = `${GameMode}_${GameDuration}`;

export type BestScoresMap = Partial<Record<BestScoreComboKey, number>>;

export interface RunSummary {
  mode: GameMode;
  duration: GameDuration;
  score: number;
  hits: number;
  hitBreakdown: TargetHitBreakdown;
  misses: number;
  bestScore: number;
  isNewBest: boolean;
  elapsedMs: number;
  cps: number;
  accuracy: number;
}

export const DURATION_SECONDS: Record<GameDuration, number> = {
  short: 30,
  average: 60,
  long: 180,
};

export interface ModeMeta {
  id: GameMode;
  label: string;
  shortRule: string;
  description: string;
}

export const MODE_OPTIONS: ModeMeta[] = [
  {
    id: 'period',
    label: 'Período',
    shortRule: 'Alvo fixo · +3 / +2 / +1 pts por camada',
    description:
      'Alvo estático no centro da arena. Quanto mais perto do centro, maior a pontuação: 3, 2 ou 1 ponto.',
  },
  {
    id: 'coordination',
    label: 'Coordenação',
    shortRule: 'Alvo móvel · +3 / +2 / +1 pts · -1s ao errar',
    description:
      'O alvo muda de posição a cada acerto (3, 2 ou 1 pt do centro para fora). Clicar fora do alvo subtrai 1s.',
  },
];

export interface DurationMeta {
  id: GameDuration;
  label: string;
  seconds: number;
  badge: string;
}

export const DURATION_OPTIONS: DurationMeta[] = [
  {
    id: 'short',
    label: 'Curta',
    seconds: 30,
    badge: '30s',
  },
  {
    id: 'average',
    label: 'Média',
    seconds: 60,
    badge: '60s',
  },
  {
    id: 'long',
    label: 'Longa',
    seconds: 180,
    badge: '180s',
  },
];

export const CENTER_TARGET_POSITION: TargetPosition = {
  xPercent: 50,
  yPercent: 50,
};
