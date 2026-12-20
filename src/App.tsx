import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { GameArena } from './components/GameArena';
import { GameControls } from './components/GameControls';
import { GameHeaderHUD } from './components/GameHeaderHUD';
import { RankingModal } from './components/RankingModal';
import { auth, googleProvider } from './firebase';
import { mergeBestScores } from './game/cloudSync';
import {
  applyArenaMiss,
  applyTargetHit,
  computeRunMetrics,
  createInitialRoundState,
  generateRandomTargetPosition,
  getBestScore,
  getBestScoreKey,
  getDurationMs,
  loadBestMetrics,
  loadBestScores,
  RoundState,
  saveBestMetrics,
  saveBestScore,
} from './game/engine';
import {
  loadCloudBestScores,
  saveCloudRecord,
  syncUserProfile,
} from './services/firestoreService';
import {
  ArenaFeedback,
  BestScoresMap,
  CENTER_TARGET_POSITION,
  GameDuration,
  GameMode,
  RunSummary,
  TargetZonePoints,
} from './types/game';
import { playFinishSound, playHitSound, playMissSound, playStartSound } from './utils/sound';

function formatAuthError(error: unknown): string | null {
  if (!error || typeof error !== 'object') {
    return 'Não foi possível concluir o login com o Google.';
  }
  const code = 'code' in error ? String((error as { code?: unknown }).code) : '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return null;
  }
  if (code === 'auth/popup-blocked') {
    return 'Pop-up bloqueado pelo navegador. Permita pop-ups para entrar com sua conta Google.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Este domínio ainda não está autorizado no Firebase Auth (Authorized domains).';
  }
  return 'Não foi possível autenticar com o Google no momento.';
}

export default function App() {
  const [round, setRound] = useState<RoundState>(() =>
    createInitialRoundState('period', 'short'),
  );
  const [bestScores, setBestScores] = useState<BestScoresMap>(() => loadBestScores());
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [feedbacks, setFeedbacks] = useState<ArenaFeedback[]>([]);
  const [missFlashId, setMissFlashId] = useState(0);
  const [muted, setMuted] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [rankingOpen, setRankingOpen] = useState(false);
  const rankingOpenRef = useRef(rankingOpen);
  rankingOpenRef.current = rankingOpen;

  const feedbackIdRef = useRef(0);
  const lastTickRef = useRef<number>(0);
  const roundRef = useRef(round);
  roundRef.current = round;
  const bestScoresRef = useRef(bestScores);
  bestScoresRef.current = bestScores;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const userRef = useRef(user);
  userRef.current = user;
  const autostartDoneRef = useRef(false);

  const activeBestScore = getBestScore(bestScores, round.mode, round.duration);

  // Sync document.body.dataset.state with game status
  useEffect(() => {
    document.body.dataset.state = round.status;
  }, [round.status]);

  // Auth readiness gate and initial cloud record sync
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setBestScores(loadBestScores());
        return;
      }

      if (!nextUser.emailVerified) {
        setAuthMessage('Sua conta Google precisa de um e-mail verificado para salvar na nuvem.');
        return;
      }

      try {
        await syncUserProfile(nextUser);
        const cloudScores = await loadCloudBestScores(nextUser.uid);
        if (!active) return;

        const guestLocalScores = loadBestScores();
        const guestLocalMetrics = loadBestMetrics();
        const { merged, pendingCloudUploads } = mergeBestScores(guestLocalScores, cloudScores);
        setBestScores(merged);

        for (const pending of pendingCloudUploads) {
          const comboKey = getBestScoreKey(pending.mode, pending.duration);
          const savedMetrics = guestLocalMetrics[comboKey];
          await saveCloudRecord(nextUser, {
            mode: pending.mode,
            duration: pending.duration,
            score: pending.score,
            hits: savedMetrics?.hits ?? 0,
            accuracy: savedMetrics?.accuracy ?? 0,
            cps: savedMetrics?.cps ?? 0,
          });
        }
      } catch {
        if (active) {
          setAuthMessage('Não foi possível sincronizar seus recordes na nuvem agora.');
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleSignIn = useCallback(async () => {
    setAuthBusy(true);
    setAuthMessage(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = formatAuthError(error);
      if (msg) {
        setAuthMessage(msg);
      }
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthBusy(true);
    setAuthMessage(null);
    try {
      await signOut(auth);
      setBestScores(loadBestScores());
    } catch {
      setAuthMessage('Não foi possível sair da conta agora.');
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const spawnFeedback = useCallback(
    (
      kind: 'hit' | 'miss',
      label: string,
      xPercent: number,
      yPercent: number,
      points?: TargetZonePoints,
    ) => {
      const id = ++feedbackIdRef.current;
      setFeedbacks((prev) => [
        ...prev.slice(-10),
        { id, kind, label, points, xPercent, yPercent },
      ]);
      window.setTimeout(() => {
        setFeedbacks((prev) => prev.filter((item) => item.id !== id));
      }, 480);
    },
    [],
  );

  // Compute summary and persist best score (cloud when signed in, localStorage for guests)
  useEffect(() => {
    if (round.status !== 'finished' || summary !== null) {
      return;
    }

    const totalMs = getDurationMs(round.duration);
    const elapsedMs = Math.max(0, totalMs - round.remainingMs);
    const { cps, accuracy } = computeRunMetrics(round.hits, round.misses, elapsedMs);

    const activeUser = userRef.current;
    const key = getBestScoreKey(round.mode, round.duration);
    const previousBest = getBestScore(bestScoresRef.current, round.mode, round.duration);
    const cleanScore = Math.max(0, Math.floor(round.score));
    const isNewBest = cleanScore > previousBest;
    const nextBest = isNewBest ? cleanScore : previousBest;

    if (activeUser && activeUser.emailVerified) {
      if (isNewBest) {
        setBestScores((prev) => ({ ...prev, [key]: cleanScore }));
      }
      if (isNewBest || (cleanScore > 0 && cleanScore === previousBest)) {
        void saveCloudRecord(activeUser, {
          mode: round.mode,
          duration: round.duration,
          score: cleanScore,
          hits: round.hits,
          accuracy,
          cps,
        }).catch(() => {
          if (isNewBest) {
            setAuthMessage('Recorde registrado localmente na sessão, mas falhou ao enviar ao Firebase.');
          }
        });
      }
    } else {
      const saved = saveBestScore(
        bestScoresRef.current,
        round.mode,
        round.duration,
        cleanScore,
      );
      if (saved.isNewBest) {
        saveBestMetrics(round.mode, round.duration, {
          hits: round.hits,
          accuracy,
          cps,
        });
      }
      setBestScores(saved.bestScores);
    }

    setSummary({
      mode: round.mode,
      duration: round.duration,
      score: round.score,
      hits: round.hits,
      hitBreakdown: round.hitBreakdown,
      misses: round.misses,
      bestScore: nextBest,
      isNewBest,
      elapsedMs,
      cps,
      accuracy,
    });
    playFinishSound(mutedRef.current);
  }, [round, summary]);

  const startRound = useCallback((modeOverride?: GameMode, durationOverride?: GameDuration) => {
    const targetMode = modeOverride ?? roundRef.current.mode;
    const targetDuration = durationOverride ?? roundRef.current.duration;

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    const initialPosition =
      targetMode === 'coordination'
        ? generateRandomTargetPosition(CENTER_TARGET_POSITION)
        : { ...CENTER_TARGET_POSITION };

    lastTickRef.current = performance.now();
    setSummary(null);
    setFeedbacks([]);
    setMissFlashId(0);
    setRound({
      mode: targetMode,
      duration: targetDuration,
      status: 'playing',
      score: 0,
      hits: 0,
      hitBreakdown: { center: 0, middle: 0, outer: 0 },
      misses: 0,
      remainingMs: getDurationMs(targetDuration),
      targetPosition: initialPosition,
    });
    playStartSound(mutedRef.current);
  }, []);

  const resetToIdle = useCallback(() => {
    setSummary(null);
    setFeedbacks([]);
    setMissFlashId(0);
    setRound((prev) => createInitialRoundState(prev.mode, prev.duration));
  }, []);

  const handleStartOrRestart = useCallback(() => {
    if (roundRef.current.status === 'playing') {
      resetToIdle();
    } else {
      startRound();
    }
  }, [resetToIdle, startRound]);

  const handleSelectMode = useCallback((nextMode: GameMode) => {
    if (roundRef.current.status === 'playing') return;
    setSummary(null);
    setFeedbacks([]);
    setRound((prev) => createInitialRoundState(nextMode, prev.duration));
  }, []);

  const handleSelectDuration = useCallback((nextDuration: GameDuration) => {
    if (roundRef.current.status === 'playing') return;
    setSummary(null);
    setFeedbacks([]);
    setRound((prev) => createInitialRoundState(prev.mode, nextDuration));
  }, []);

  const handleTargetHit = useCallback(
    (xPercent: number, yPercent: number, points: TargetZonePoints) => {
      if (roundRef.current.status !== 'playing') return;
      playHitSound(mutedRef.current, points);
      spawnFeedback('hit', `+${points}`, xPercent, yPercent, points);
      setRound((prev) => applyTargetHit(prev, points));
    },
    [spawnFeedback],
  );

  const handleArenaMiss = useCallback(
    (xPercent: number, yPercent: number) => {
      const current = roundRef.current;
      if (current.status !== 'playing') return;

      setRound((prev) => applyArenaMiss(prev));

      if (current.mode === 'coordination') {
        playMissSound(mutedRef.current);
        setMissFlashId((id) => id + 1);
        spawnFeedback('miss', '-1s', xPercent, yPercent);
      }
    },
    [spawnFeedback],
  );

  // Precision countdown timer loop during active play
  useEffect(() => {
    if (round.status !== 'playing') {
      return;
    }

    lastTickRef.current = performance.now();
    const intervalId = window.setInterval(() => {
      const now = performance.now();
      const delta = Math.max(0, now - lastTickRef.current);
      lastTickRef.current = now;

      setRound((prev) => {
        if (prev.status !== 'playing') return prev;
        const nextRemaining = Math.max(0, prev.remainingMs - delta);
        if (nextRemaining === 0) {
          return {
            ...prev,
            remainingMs: 0,
            status: 'finished',
          };
        }
        return {
          ...prev,
          remainingMs: nextRemaining,
        };
      });
    }, 50);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [round.status]);

  // Keyboard shortcut: Enter / Space starts from idle
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (rankingOpenRef.current) return;
      if (roundRef.current.status === 'idle' && (e.key === ' ' || e.key === 'Enter')) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON') return;
        e.preventDefault();
        startRound();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [startRound]);

  // Support ?autostart=1 query parameter
  useEffect(() => {
    if (autostartDoneRef.current) return;
    autostartDoneRef.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      startRound();
    }
  }, [startRound]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F4F6] text-slate-900">
      <GameHeaderHUD
        status={round.status}
        remainingMs={round.remainingMs}
        score={round.score}
        bestScore={activeBestScore}
        muted={muted}
        user={user}
        authReady={authReady}
        authBusy={authBusy}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onOpenRanking={() => setRankingOpen(true)}
        onToggleMute={() => setMuted((m) => !m)}
        onStartOrRestart={handleStartOrRestart}
      />

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-5 flex flex-col gap-3.5 sm:gap-4">
        {authMessage && (
          <div
            role="alert"
            className="w-full bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
          >
            <span>{authMessage}</span>
            <button
              type="button"
              onClick={() => setAuthMessage(null)}
              className="font-semibold text-amber-800 hover:text-amber-950 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Fechar
            </button>
          </div>
        )}

        <GameControls
          mode={round.mode}
          duration={round.duration}
          status={round.status}
          onSelectMode={handleSelectMode}
          onSelectDuration={handleSelectDuration}
        />

        <GameArena
          mode={round.mode}
          duration={round.duration}
          status={round.status}
          remainingMs={round.remainingMs}
          targetPosition={round.targetPosition}
          feedbacks={feedbacks}
          missFlashId={missFlashId}
          summary={summary}
          bestScore={activeBestScore}
          isAuthenticated={Boolean(user && user.emailVerified)}
          onStart={() => startRound()}
          onResetToIdle={resetToIdle}
          onOpenRanking={() => setRankingOpen(true)}
          onTargetHit={handleTargetHit}
          onArenaMiss={handleArenaMiss}
        />
      </main>

      <RankingModal
        isOpen={rankingOpen}
        initialMode={round.mode}
        initialDuration={round.duration}
        user={user}
        authReady={authReady}
        authBusy={authBusy}
        onClose={() => setRankingOpen(false)}
        onSignIn={handleSignIn}
        onPlaySelection={(mode, duration) => {
          setRankingOpen(false);
          setSummary(null);
          setFeedbacks([]);
          setRound(createInitialRoundState(mode, duration));
        }}
      />
    </div>
  );
}
