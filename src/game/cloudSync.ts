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

