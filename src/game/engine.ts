import {
  BestScoreComboKey,
  BestScoresMap,
  CENTER_TARGET_POSITION,
  DURATION_SECONDS,
  GameDuration,
  GameMode,
  GameStatus,
  TargetHitBreakdown,
  TargetPosition,
  TargetZonePoints,
} from '../types/game';

export const BEST_SCORES_STORAGE_KEY = 'clickhank:best-scores:v1';
export const BEST_METRICS_STORAGE_KEY = 'clickhank:best-metrics:v1';
export const MISS_PENALTY_MS = 1000;

export interface BestRunMetrics {
  hits: number;
  accuracy: number;
  cps: number;
}

export type BestMetricsMap = Partial<Record<BestScoreComboKey, BestRunMetrics>>;

export const TARGET_BOUNDS = {
  minX: 12,
  maxX: 88,
  minY: 16,
  maxY: 84,
} as const;

export const TARGET_LAYER_RATIOS = {
  center: 0.25,
  middle: 0.62,
  outer: 1,
} as const;

export interface RoundState {
  mode: GameMode;
  duration: GameDuration;
  status: GameStatus;
  score: number;
  hits: number;
  hitBreakdown: TargetHitBreakdown;
  misses: number;
  remainingMs: number;
  targetPosition: TargetPosition;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function getDurationMs(duration: GameDuration): number {
  return DURATION_SECONDS[duration] * 1000;
}

export function formatClock(remainingMs: number): string {
  const clampedMs = Math.max(0, remainingMs);
  const totalSeconds = Math.ceil(clampedMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function getBestScoreKey(mode: GameMode, duration: GameDuration): BestScoreComboKey {
  return `${mode}_${duration}`;
}

export function getBestScore(
  bestScores: BestScoresMap,
  mode: GameMode,
  duration: GameDuration,
): number {
  const key = getBestScoreKey(mode, duration);
  const value = bestScores[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}

export function loadBestScores(storage?: StorageLike | null): BestScoresMap {
  const targetStorage = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!targetStorage) {
    return {};
  }

  try {
    const raw = targetStorage.getItem(BEST_SCORES_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    const sanitized: BestScoresMap = {};
    const validModes: GameMode[] = ['period', 'coordination'];
    const validDurations: GameDuration[] = ['short', 'average', 'long'];

    for (const mode of validModes) {
      for (const duration of validDurations) {
        const key = getBestScoreKey(mode, duration);
        const val = (parsed as Record<string, unknown>)[key];
        if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
          sanitized[key] = Math.floor(val);
        }
      }
    }
    return sanitized;
  } catch {
    return {};
  }
}

export function persistBestScoresMap(
  scores: BestScoresMap,
  storage?: StorageLike | null,
): void {
  const targetStorage = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (targetStorage) {
    try {
      targetStorage.setItem(BEST_SCORES_STORAGE_KEY, JSON.stringify(scores));
    } catch {
      // Ignore storage quota or privacy-mode errors gracefully
    }
  }
}

export function saveBestScore(
  bestScores: BestScoresMap,
  mode: GameMode,
  duration: GameDuration,
  score: number,
  storage?: StorageLike | null,
): { bestScores: BestScoresMap; isNewBest: boolean; bestScore: number } {
  const key = getBestScoreKey(mode, duration);
  const previousBest = getBestScore(bestScores, mode, duration);
  const cleanScore = Math.max(0, Math.floor(score));

  if (cleanScore <= previousBest) {
    return {
      bestScores,
      isNewBest: false,
      bestScore: previousBest,
    };
  }

  const nextBestScores: BestScoresMap = {
    ...bestScores,
    [key]: cleanScore,
  };

  persistBestScoresMap(nextBestScores, storage);

  return {
    bestScores: nextBestScores,
    isNewBest: true,
    bestScore: cleanScore,
  };
}

export function loadBestMetrics(storage?: StorageLike | null): BestMetricsMap {
  const targetStorage = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!targetStorage) {
    return {};
  }

  try {
    const raw = targetStorage.getItem(BEST_METRICS_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    const sanitized: BestMetricsMap = {};
    const validModes: GameMode[] = ['period', 'coordination'];
    const validDurations: GameDuration[] = ['short', 'average', 'long'];

    for (const mode of validModes) {
      for (const duration of validDurations) {
        const key = getBestScoreKey(mode, duration);
        const entry = (parsed as Record<string, unknown>)[key];
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          continue;
        }
        const rec = entry as Record<string, unknown>;
        const hits =
          typeof rec.hits === 'number' && Number.isFinite(rec.hits) && rec.hits >= 0
            ? Math.floor(rec.hits)
            : 0;
        const accuracy =
          typeof rec.accuracy === 'number' && Number.isFinite(rec.accuracy) && rec.accuracy >= 0
            ? Math.min(100, Math.round(rec.accuracy))
            : 0;
        const cps =
          typeof rec.cps === 'number' && Number.isFinite(rec.cps) && rec.cps >= 0
            ? Math.min(100, Math.round(rec.cps * 10) / 10)
            : 0;
        if (hits > 0 || accuracy > 0 || cps > 0) {
          sanitized[key] = { hits, accuracy, cps };
        }
      }
    }

    return sanitized;
  } catch {
    return {};
  }
}

export function saveBestMetrics(
  mode: GameMode,
  duration: GameDuration,
  metrics: BestRunMetrics,
  storage?: StorageLike | null,
): void {
  const targetStorage = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!targetStorage) {
    return;
  }
  const key = getBestScoreKey(mode, duration);
  const current = loadBestMetrics(targetStorage);
  const next: BestMetricsMap = {
    ...current,
    [key]: {
      hits: Math.max(0, Math.floor(metrics.hits || 0)),
      accuracy: Math.max(0, Math.min(100, Math.round(metrics.accuracy || 0))),
      cps: Math.max(0, Math.min(100, Math.round((Number.isFinite(metrics.cps) ? metrics.cps : 0) * 10) / 10)),
    },
  };
  try {
    targetStorage.setItem(BEST_METRICS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
}

export function generateRandomTargetPosition(
  previous?: TargetPosition,
  rng: () => number = Math.random,
): TargetPosition {
  const spanX = TARGET_BOUNDS.maxX - TARGET_BOUNDS.minX;
  const spanY = TARGET_BOUNDS.maxY - TARGET_BOUNDS.minY;

  let candidate: TargetPosition = {
    xPercent: TARGET_BOUNDS.minX + rng() * spanX,
    yPercent: TARGET_BOUNDS.minY + rng() * spanY,
  };

  if (!previous) {
    return {
      xPercent: Math.round(candidate.xPercent * 10) / 10,
      yPercent: Math.round(candidate.yPercent * 10) / 10,
    };
  }

  // Ensure noticeable movement from previous target center
  for (let attempt = 0; attempt < 8; attempt++) {
    const dx = candidate.xPercent - previous.xPercent;
    const dy = candidate.yPercent - previous.yPercent;
    if (Math.hypot(dx, dy) >= 16) {
      break;
    }
    candidate = {
      xPercent: TARGET_BOUNDS.minX + rng() * spanX,
      yPercent: TARGET_BOUNDS.minY + rng() * spanY,
    };
  }

  return {
    xPercent: Math.round(candidate.xPercent * 10) / 10,
    yPercent: Math.round(candidate.yPercent * 10) / 10,
  };
}

export function getTargetHitPoints(
  offsetX: number,
  offsetY: number,
  radius: number,
): TargetZonePoints {
  if (radius <= 0) {
    return 1;
  }

  const distance = Math.hypot(offsetX, offsetY);
  const ratio = distance / radius;

  if (ratio <= TARGET_LAYER_RATIOS.center) {
    return 3;
  }
  if (ratio <= TARGET_LAYER_RATIOS.middle) {
    return 2;
  }
  return 1;
}

export function createInitialRoundState(mode: GameMode, duration: GameDuration): RoundState {
  return {
    mode,
    duration,
    status: 'idle',
    score: 0,
    hits: 0,
    hitBreakdown: { center: 0, middle: 0, outer: 0 },
    misses: 0,
    remainingMs: getDurationMs(duration),
    targetPosition: { ...CENTER_TARGET_POSITION },
  };
}

export function applyTargetHit(
  state: RoundState,
  points: TargetZonePoints = 1,
  rng: () => number = Math.random,
): RoundState {
  if (state.status !== 'playing') {
    return state;
  }

  const nextBreakdown: TargetHitBreakdown = {
    center: state.hitBreakdown.center + (points === 3 ? 1 : 0),
    middle: state.hitBreakdown.middle + (points === 2 ? 1 : 0),
    outer: state.hitBreakdown.outer + (points === 1 ? 1 : 0),
  };

  return {
    ...state,
    score: state.score + points,
    hits: state.hits + 1,
    hitBreakdown: nextBreakdown,
    targetPosition:
      state.mode === 'coordination'
        ? generateRandomTargetPosition(state.targetPosition, rng)
        : { ...CENTER_TARGET_POSITION },
  };
}

export function applyArenaMiss(state: RoundState): RoundState {
  if (state.status !== 'playing') {
    return state;
  }

  if (state.mode === 'period') {
    return {
      ...state,
      misses: state.misses + 1,
    };
  }

  const nextRemainingMs = Math.max(0, state.remainingMs - MISS_PENALTY_MS);
  return {
    ...state,
    misses: state.misses + 1,
    remainingMs: nextRemainingMs,
    status: nextRemainingMs === 0 ? 'finished' : state.status,
  };
}

export function computeRunMetrics(
  hits: number,
  misses: number,
  elapsedMs: number,
): { cps: number; accuracy: number } {
  const totalClicks = hits + misses;
  const accuracy = totalClicks > 0 ? Math.round((hits / totalClicks) * 100) : 0;
  const elapsedSeconds = Math.max(0.1, elapsedMs / 1000);
  const cps = Math.round((hits / elapsedSeconds) * 10) / 10;

  return { cps, accuracy };
}
