import { useCallback, useEffect, useRef, useState } from 'react';
import { GameArena } from './components/GameArena';
import { GameControls } from './components/GameControls';
import { GameHeaderHUD } from './components/GameHeaderHUD';
import {
  applyArenaMiss,
  applyTargetHit,
  computeRunMetrics,
  createInitialRoundState,
  generateRandomTargetPosition,
  getBestScore,
  getDurationMs,
  loadBestScores,
  RoundState,
  saveBestScore,
} from './game/engine';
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

export default function App() {
  const [round, setRound] = useState<RoundState>(() =>
    createInitialRoundState('period', 'short'),
  );
  const [bestScores, setBestScores] = useState<BestScoresMap>(() => loadBestScores());
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [feedbacks, setFeedbacks] = useState<ArenaFeedback[]>([]);
  const [missFlashId, setMissFlashId] = useState(0);
  const [muted, setMuted] = useState(false);

  const feedbackIdRef = useRef(0);
  const lastTickRef = useRef<number>(0);
  const roundRef = useRef(round);
  roundRef.current = round;
  const bestScoresRef = useRef(bestScores);
  bestScoresRef.current = bestScores;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const autostartDoneRef = useRef(false);

  const activeBestScore = getBestScore(bestScores, round.mode, round.duration);

  // Sync document.body.dataset.state with game status
  useEffect(() => {
    document.body.dataset.state = round.status;
  }, [round.status]);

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

  // Compute summary and persist best score whenever a round finishes
  useEffect(() => {
    if (round.status !== 'finished' || summary !== null) {
      return;
    }

    const totalMs = getDurationMs(round.duration);
    const elapsedMs = Math.max(0, totalMs - round.remainingMs);
    const { cps, accuracy } = computeRunMetrics(round.hits, round.misses, elapsedMs);

    const saved = saveBestScore(
      bestScoresRef.current,
      round.mode,
      round.duration,
      round.score,
    );
    setBestScores(saved.bestScores);
    setSummary({
      mode: round.mode,
      duration: round.duration,
      score: round.score,
      hits: round.hits,
      hitBreakdown: round.hitBreakdown,
      misses: round.misses,
      bestScore: saved.bestScore,
      isNewBest: saved.isNewBest,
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
        onToggleMute={() => setMuted((m) => !m)}
        onStartOrRestart={handleStartOrRestart}
      />

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-5 flex flex-col gap-3.5 sm:gap-4">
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
          onStart={() => startRound()}
          onResetToIdle={resetToIdle}
          onTargetHit={handleTargetHit}
          onArenaMiss={handleArenaMiss}
        />
      </main>
    </div>
  );
}
