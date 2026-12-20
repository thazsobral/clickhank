import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  buildRecordDocId,
  buildSafeFirestoreErrorInfo,
  clampRecordMetrics,
  formatLeaderboardEntries,
  hasMissingRecordMetrics,
  LEADERBOARD_LIMIT,
  LeaderboardEntry,
  SafeFirestoreErrorInfo,
  sanitizeDisplayName,
  sanitizeEmail,
  sanitizePhotoURL,
} from '../game/cloudSync';
import { getBestScoreKey } from '../game/engine';
import { BestScoresMap, GameDuration, GameMode } from '../types/game';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export type FirestoreErrorInfo = SafeFirestoreErrorInfo;

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo = buildSafeFirestoreErrorInfo(error, operationType, path, {
    isSignedIn: Boolean(auth.currentUser),
    emailVerified: Boolean(auth.currentUser?.emailVerified),
  });
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function syncUserProfile(user: User): Promise<void> {
  if (!user.emailVerified || !user.email) {
    return;
  }

  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const displayName = sanitizeDisplayName(user.displayName);
  const email = sanitizeEmail(user.email);
  const photoURL = sanitizePhotoURL(user.photoURL);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!existingSnap.exists()) {
    const payload: Record<string, unknown> = {
      uid: user.uid,
      displayName,
      email,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photoURL) {
      payload.photoURL = photoURL;
    }

    try {
      await setDoc(userRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
    return;
  }

  const existingData = existingSnap.data();
  const changed =
    existingData.displayName !== displayName ||
    existingData.email !== email ||
    (photoURL ?? undefined) !== (existingData.photoURL ?? undefined);

  if (!changed) {
    return;
  }

  const updatePayload: Record<string, unknown> = {
    displayName,
    email,
    updatedAt: serverTimestamp(),
  };
  if (photoURL) {
    updatePayload.photoURL = photoURL;
  }

  try {
    await updateDoc(userRef, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function loadCloudBestScores(uid: string): Promise<BestScoresMap> {
  const path = 'records';
  try {
    const q = query(collection(db, path), where('uid', '==', uid), limit(6));
    const snapshot = await getDocs(q);
    const result: BestScoresMap = {};

    for (const docSnap of snapshot.docs) {
      const data = docSnap.data();
      const mode = data.mode as GameMode;
      const duration = data.duration as GameDuration;
      const bestScore = data.bestScore;

      if (
        (mode === 'period' || mode === 'coordination') &&
        (duration === 'short' || duration === 'average' || duration === 'long') &&
        typeof bestScore === 'number' &&
        Number.isFinite(bestScore) &&
        bestScore >= 0
      ) {
        result[getBestScoreKey(mode, duration)] = Math.floor(bestScore);
      }
    }

    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudRecord(
  user: User,
  input: {
    mode: GameMode;
    duration: GameDuration;
    score: number;
    hits: number;
    accuracy: number;
    cps: number;
  },
): Promise<boolean> {
  if (!user.emailVerified) {
    return false;
  }

  const recordId = buildRecordDocId(user.uid, input.mode, input.duration);
  const recordPath = `records/${recordId}`;
  const recordRef = doc(db, 'records', recordId);
  const displayName = sanitizeDisplayName(user.displayName);
  const metrics = clampRecordMetrics(input);

  let existingSnap;
  try {
    existingSnap = await getDoc(recordRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, recordPath);
  }

  if (!existingSnap.exists()) {
    try {
      await setDoc(recordRef, {
        uid: user.uid,
        displayName,
        mode: input.mode,
        duration: input.duration,
        bestScore: metrics.bestScore,
        bestHits: metrics.bestHits,
        bestAccuracy: metrics.bestAccuracy,
        bestCps: metrics.bestCps,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, recordPath);
    }
  }

  const existingData = existingSnap.data();
  const currentBest = Number(existingData.bestScore ?? 0);
  const existingHasMissingMetrics = hasMissingRecordMetrics({
    bestScore: currentBest,
    bestHits: Number(existingData.bestHits ?? 0),
    bestAccuracy: Number(existingData.bestAccuracy ?? 0),
    bestCps: Number(existingData.bestCps ?? 0),
  });
  const incomingHasMetrics =
    metrics.bestHits > 0 || metrics.bestAccuracy > 0 || metrics.bestCps > 0;
  const shouldBackfillMetrics =
    metrics.bestScore === currentBest && existingHasMissingMetrics && incomingHasMetrics;

  if (metrics.bestScore < currentBest || (metrics.bestScore === currentBest && !shouldBackfillMetrics)) {
    return false;
  }

  try {
    await updateDoc(recordRef, {
      displayName,
      bestScore: metrics.bestScore,
      bestHits: metrics.bestHits,
      bestAccuracy: metrics.bestAccuracy,
      bestCps: metrics.bestCps,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, recordPath);
  }
}

export async function loadLeaderboard(
  mode: GameMode,
  duration: GameDuration,
  maxEntries: number = LEADERBOARD_LIMIT,
): Promise<LeaderboardEntry[]> {
  const path = 'records';
  const safeLimit = Math.max(1, Math.min(50, Math.floor(maxEntries)));
  try {
    const q = query(
      collection(db, path),
      where('mode', '==', mode),
      where('duration', '==', duration),
      where('bestScore', '>', 0),
      orderBy('bestScore', 'desc'),
      limit(safeLimit),
    );
    const snapshot = await getDocs(q);
    const rawDocs = snapshot.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data(),
    }));
    return formatLeaderboardEntries(rawDocs, safeLimit);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
