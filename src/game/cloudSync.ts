import {
  BestScoresMap,
  GameDuration,
  GameMode,
} from '../types/game';
import { getBestScore, getBestScoreKey } from './engine';

export const MAX_DISPLAY_NAME_LENGTH = 60;
export const MAX_EMAIL_LENGTH = 254;
export const MAX_PHOTO_URL_LENGTH = 500;
export const MAX_SCORE_VALUE = 100_000;
export const MAX_CPS_VALUE = 100;

export interface ClampedRecordMetrics {
  bestScore: number;
  bestHits: number;
  bestAccuracy: number;
  bestCps: number;
}

export function buildRecordDocId(
  uid: string,
  mode: GameMode,
  duration: GameDuration,
): string {
  return `${uid}_${mode}_${duration}`;
}

export function sanitizeDisplayName(rawName: string | null | undefined): string {
  const trimmed = (rawName ?? '').trim();
  if (!trimmed) {
    return 'Jogador';
  }
  return trimmed.slice(0, MAX_DISPLAY_NAME_LENGTH);
}

export function sanitizeEmail(rawEmail: string | null | undefined): string {
  const trimmed = (rawEmail ?? '').trim();
  return trimmed.slice(0, MAX_EMAIL_LENGTH);
}

export function sanitizePhotoURL(rawUrl: string | null | undefined): string | undefined {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed || trimmed.length > MAX_PHOTO_URL_LENGTH) {
    return undefined;
  }
  if (!trimmed.startsWith('https://') && !trimmed.startsWith('http://')) {
    return undefined;
  }
  return trimmed;
}

export function clampRecordMetrics(input: {
  score: number;
  hits: number;
  accuracy: number;
  cps: number;
}): ClampedRecordMetrics {
  const bestScore = Math.max(0, Math.min(MAX_SCORE_VALUE, Math.floor(input.score || 0)));
  const bestHits = Math.max(0, Math.min(MAX_SCORE_VALUE, Math.floor(input.hits || 0)));
  const bestAccuracy = Math.max(0, Math.min(100, Math.round(input.accuracy || 0)));
  const rawCps = Number.isFinite(input.cps) ? input.cps : 0;
  const bestCps = Math.max(0, Math.min(MAX_CPS_VALUE, Math.round(rawCps * 10) / 10));

  return {
    bestScore,
    bestHits,
    bestAccuracy,
    bestCps,
  };
}

export function mergeBestScores(
  localScores: BestScoresMap,
  cloudScores: BestScoresMap,
): {
  merged: BestScoresMap;
  pendingCloudUploads: Array<{ mode: GameMode; duration: GameDuration; score: number }>;
} {
  const modes: GameMode[] = ['period', 'coordination'];
  const durations: GameDuration[] = ['short', 'average', 'long'];
  const merged: BestScoresMap = {};
  const pendingCloudUploads: Array<{ mode: GameMode; duration: GameDuration; score: number }> = [];

  for (const mode of modes) {
    for (const duration of durations) {
      const key = getBestScoreKey(mode, duration);
      const localVal = getBestScore(localScores, mode, duration);
      const cloudVal = getBestScore(cloudScores, mode, duration);
      const best = Math.max(localVal, cloudVal);

      if (best > 0) {
        merged[key] = best;
      }
      if (localVal > cloudVal) {
        pendingCloudUploads.push({ mode, duration, score: localVal });
      }
    }
  }

  return { merged, pendingCloudUploads };
}

export interface SafeFirestoreErrorInfo {
  error: string;
  operationType: string;
  collection: string;
  isSignedIn: boolean;
  emailVerified: boolean;
}

export function buildSafeFirestoreErrorInfo(
  error: unknown,
  operationType: string,
  path: string | null,
  authState: { isSignedIn: boolean; emailVerified: boolean },
): SafeFirestoreErrorInfo {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const redactedMessage = rawMessage
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[redacted-email]')
    .replace(/\b(users|records)\/[a-zA-Z0-9_-]+/g, '$1/[redacted-id]');
  const collection = path ? path.split('/')[0] || 'unknown' : 'unknown';

  return {
    error: redactedMessage,
    operationType,
    collection,
    isSignedIn: authState.isSignedIn,
    emailVerified: authState.emailVerified,
  };
}

export const LEADERBOARD_LIMIT = 20;

export interface LeaderboardEntry {
  id: string;
  uid: string;
  displayName: string;
  mode: GameMode;
  duration: GameDuration;
  bestScore: number;
  bestHits: number;
  bestAccuracy: number;
  bestCps: number;
  rank: number;
}

export interface RawLeaderboardRecord {
  id: string;
  uid?: unknown;
  displayName?: unknown;
  mode?: unknown;
  duration?: unknown;
  bestScore?: unknown;
  bestHits?: unknown;
  bestAccuracy?: unknown;
  bestCps?: unknown;
}

export type RankingErrorKind = 'index_required' | 'rules_required' | 'offline' | 'unknown';

export function formatLeaderboardEntries(
  rawDocs: RawLeaderboardRecord[],
  maxEntries: number = LEADERBOARD_LIMIT,
): LeaderboardEntry[] {
  const valid: Omit<LeaderboardEntry, 'rank'>[] = [];

  for (const item of rawDocs) {
    if (
      typeof item.uid !== 'string' ||
      !item.uid ||
      (item.mode !== 'period' && item.mode !== 'coordination') ||
      (item.duration !== 'short' && item.duration !== 'average' && item.duration !== 'long') ||
      typeof item.bestScore !== 'number' ||
      !Number.isFinite(item.bestScore) ||
      item.bestScore <= 0
    ) {
      continue;
    }

    const metrics = clampRecordMetrics({
      score: item.bestScore,
      hits: typeof item.bestHits === 'number' && Number.isFinite(item.bestHits) ? item.bestHits : 0,
      accuracy:
        typeof item.bestAccuracy === 'number' && Number.isFinite(item.bestAccuracy)
          ? item.bestAccuracy
          : 0,
      cps: typeof item.bestCps === 'number' && Number.isFinite(item.bestCps) ? item.bestCps : 0,
    });

    valid.push({
      id: item.id,
      uid: item.uid,
      displayName: sanitizeDisplayName(
        typeof item.displayName === 'string' ? item.displayName : undefined,
      ),
      mode: item.mode,
      duration: item.duration,
      bestScore: metrics.bestScore,
      bestHits: metrics.bestHits,
      bestAccuracy: metrics.bestAccuracy,
      bestCps: metrics.bestCps,
    });
  }

  valid.sort((a, b) => {
    if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
    if (b.bestAccuracy !== a.bestAccuracy) return b.bestAccuracy - a.bestAccuracy;
    if (b.bestCps !== a.bestCps) return b.bestCps - a.bestCps;
    return a.displayName.localeCompare(b.displayName, 'pt-BR');
  });

  const safeCap = Math.max(1, Math.min(50, Math.floor(maxEntries)));
  return valid.slice(0, safeCap).map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}

export function findCurrentUserRank(
  entries: LeaderboardEntry[],
  uid: string | null | undefined,
): LeaderboardEntry | null {
  if (!uid) return null;
  return entries.find((entry) => entry.uid === uid) ?? null;
}

export function classifyRankingError(error: unknown): RankingErrorKind {
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof error === 'string'
        ? error.toLowerCase()
        : '';
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code).toLowerCase()
      : '';

  if (code.includes('failed-precondition') || message.includes('requires an index')) {
    return 'index_required';
  }
  if (code.includes('permission-denied') || message.includes('missing or insufficient permissions')) {
    return 'rules_required';
  }
  if (
    code.includes('unavailable') ||
    message.includes('the client is offline') ||
    message.includes('network')
  ) {
    return 'offline';
  }
  return 'unknown';
}

export function hasMissingRecordMetrics(entry: {
  bestScore: number;
  bestHits: number;
  bestAccuracy: number;
  bestCps: number;
}): boolean {
  return (
    entry.bestScore > 0 &&
    entry.bestHits === 0 &&
    entry.bestAccuracy === 0 &&
    entry.bestCps === 0
  );
}


