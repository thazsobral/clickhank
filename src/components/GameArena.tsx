import React, { useRef } from 'react';
import { Play, RotateCcw, Trophy } from 'lucide-react';
import {
  ArenaFeedback,
  DURATION_SECONDS,
  GameDuration,
  GameMode,
  GameStatus,
  MODE_OPTIONS,
  RunSummary,
  TargetPosition,
  TargetZonePoints,
} from '../types/game';
import { getDurationMs, getTargetHitPoints } from '../game/engine';

interface GameArenaProps {
  mode: GameMode;
  duration: GameDuration;
  status: GameStatus;
  remainingMs: number;
  targetPosition: TargetPosition;
  feedbacks: ArenaFeedback[];
  missFlashId: number;
  summary: RunSummary | null;
  bestScore: number;
  isAuthenticated: boolean;
  onStart: () => void;
  onResetToIdle: () => void;
  onOpenRanking: () => void;
  onTargetHit: (xPercent: number, yPercent: number, points: TargetZonePoints) => void;
  onArenaMiss: (xPercent: number, yPercent: number) => void;
}

export function GameArena({
  mode,
  duration,
  status,
  remainingMs,
  targetPosition,
  feedbacks,
  missFlashId,
  summary,
  bestScore,
  isAuthenticated,
  onStart,
  onResetToIdle,
  onOpenRanking,
  onTargetHit,
  onArenaMiss,
}: GameArenaProps) {
  const arenaRef = useRef<HTMLDivElement>(null);
  const totalMs = getDurationMs(duration);
  const progressRatio = Math.max(0, Math.min(1, remainingMs / totalMs));
  const modeMeta = MODE_OPTIONS.find((m) => m.id === mode) ?? MODE_OPTIONS[0];
  const durationSec = DURATION_SECONDS[duration];

  const getRelativePercent = (clientX: number, clientY: number): TargetPosition => {
    const rect = arenaRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      return { xPercent: 50, yPercent: 50 };
    }
    const xPercent = Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100));
    const yPercent = Math.max(4, Math.min(96, ((clientY - rect.top) / rect.height) * 100));
    return { xPercent, yPercent };
  };

  const handleArenaPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (status !== 'playing') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const pos = getRelativePercent(e.clientX, e.clientY);
    onArenaMiss(pos.xPercent, pos.yPercent);
  };

  const handleTargetPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (status !== 'playing') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();

    const rect = e.currentTarget.getBoundingClientRect();
    const radius = rect.width / 2;
    const centerX = rect.left + radius;
    const centerY = rect.top + rect.height / 2;
    const points = getTargetHitPoints(e.clientX - centerX, e.clientY - centerY, radius);

    onTargetHit(targetPosition.xPercent, targetPosition.yPercent, points);
  };

  const handleTargetKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (status !== 'playing') return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      onTargetHit(targetPosition.xPercent, targetPosition.yPercent, 3);
    }
  };

  return (
    <div
      ref={arenaRef}
      data-testid="game-arena"
      data-mode={mode}
      data-status={status}
      onPointerDown={handleArenaPointerDown}
      className="relative w-full flex-1 min-h-[380px] sm:min-h-[460px] bg-[#11161F] border-2 border-slate-800 rounded-xl overflow-hidden select-none shadow-sm"
    >
      {/* Subtle precision calibration grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148,163,184,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.06) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      {/* Center crosshair reference axes */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-slate-700/35"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-slate-700/35"
      />

      {/* Top countdown progress line */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-slate-800">
        <div
          className={`h-full origin-left transition-colors ${
            remainingMs <= 5000 && status === 'playing' ? 'bg-red-500' : 'bg-orange-500'
          }`}
          style={{ transform: `scaleX(${progressRatio})` }}
        />
      </div>

      {/* Miss flash perimeter indicator (coordination mode) */}
      {missFlashId > 0 && (
        <div
          key={missFlashId}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 border-4 border-red-500 rounded-xl animate-miss-flash"
        />
      )}

      {/* Subtle bottom-left scoring layer reference during play */}
      {status === 'playing' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-3 left-4 z-10 flex items-center gap-2 text-xs font-mono text-slate-400"
        >
          <span>Centro +3</span>
          <span>·</span>
          <span>Meio +2</span>
          <span>·</span>
          <span>Borda +1</span>
        </div>
      )}

      {/* Active Target Button (3 concentric scoring rings: 25% = +3, 62% = +2, 100% = +1) */}
      {status === 'playing' && (
        <button
          type="button"
          data-testid="game-target"
          aria-label="Alvo — clicar para pontuar (+3 centro, +2 meio, +1 borda)"
          onPointerDown={handleTargetPointerDown}
          onKeyDown={handleTargetKeyDown}
          style={{
            left: `${targetPosition.xPercent}%`,
            top: `${targetPosition.yPercent}%`,
            transform: 'translate(-50%, -50%)',
          }}
          className="absolute z-10 w-[72px] h-[72px] sm:w-[76px] sm:h-[76px] rounded-full bg-orange-600 hover:bg-orange-500 active:scale-95 ring-2 ring-inset ring-white flex items-center justify-center shadow-lg cursor-crosshair focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        >
          <span className="w-[62%] h-[62%] rounded-full border-2 border-white/90 bg-orange-500/65 flex items-center justify-center pointer-events-none">
            <span className="w-[40.3%] h-[40.3%] rounded-full bg-white pointer-events-none" />
          </span>
        </button>
      )}

      {/* Floating hit & miss feedback */}
      {status === 'playing' &&
        feedbacks.map((fb) => (
          <div key={fb.id} aria-hidden="true" className="pointer-events-none">
            {fb.kind === 'hit' && (
              <span
                className={`absolute z-20 w-[72px] h-[72px] sm:w-[76px] sm:h-[76px] rounded-full border-2 animate-ripple-ring ${
                  fb.points === 3
                    ? 'border-amber-300'
                    : fb.points === 2
                      ? 'border-orange-300'
                      : 'border-orange-400/80'
                }`}
                style={{ left: `${fb.xPercent}%`, top: `${fb.yPercent}%` }}
              />
            )}
            <span
              className={`absolute z-20 font-mono text-sm sm:text-base font-bold tabular-nums animate-hit-float ${
                fb.kind === 'miss'
                  ? 'text-red-400'
                  : fb.points === 3
                    ? 'text-amber-300'
                    : fb.points === 2
                      ? 'text-orange-200'
                      : 'text-orange-300'
              }`}
              style={{ left: `${fb.xPercent}%`, top: `${fb.yPercent}%` }}
            >
              {fb.label}
            </span>
          </div>
        ))}

      {/* Idle State Overlay */}
      {status === 'idle' && (
        <div className="relative z-20 w-full h-full min-h-[380px] sm:min-h-[460px] flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-md bg-white text-slate-900 rounded-xl border border-slate-200 p-6 sm:p-7 shadow-xl text-center">
            <p className="text-xs font-semibold tracking-wider uppercase text-orange-600">
              {modeMeta.label} · {durationSec}s
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-1.5 text-balance">
              Pronto para começar?
            </h1>
            <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
              {modeMeta.description}
            </p>

            <div className="mt-4 flex items-center justify-center gap-3 text-xs font-mono text-slate-600">
              <span>Centro +3</span>
              <span aria-hidden="true">·</span>
              <span>Meio +2</span>
              <span aria-hidden="true">·</span>
              <span>Borda +1</span>
            </div>

            <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-center gap-6 text-sm">
              <div>
                <span className="block text-xs text-slate-500">Duração</span>
                <span className="font-mono font-bold tabular-nums text-slate-900">{durationSec}s</span>
              </div>
              <div className="h-7 w-px bg-slate-200" aria-hidden="true" />
              <div>
                <span className="block text-xs text-slate-500">
                  {isAuthenticated ? 'Melhor na nuvem' : 'Melhor local'}
                </span>
                <span className="font-mono font-bold tabular-nums text-orange-600">{bestScore} pts</span>
              </div>
            </div>

            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="mt-6 w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-11 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold text-sm sm:text-base transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Iniciar Jogo</span>
            </button>

            <p className="text-xs text-slate-500 mt-3">
              {isAuthenticated
                ? 'Conta conectada · Recordes salvos no Firebase'
                : 'Dica: pressione Espaço ou Enter para iniciar'}
            </p>
          </div>
        </div>
      )}

      {/* Finished State Overlay */}
      {status === 'finished' && summary && (
        <div className="relative z-20 w-full h-full min-h-[380px] sm:min-h-[460px] flex items-center justify-center p-4 sm:p-6 bg-[#11161F]/70">
          <div
            data-testid="results-card"
            className="w-full max-w-md bg-white text-slate-900 rounded-xl border border-slate-200 p-6 sm:p-7 shadow-xl text-center"
          >
            <p className="text-xs font-semibold tracking-wider uppercase text-slate-500">
              {modeMeta.label} · {DURATION_SECONDS[summary.duration]}s
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-1 text-balance">
              Tempo Esgotado
            </h2>
            {summary.isNewBest && (
              <p className="text-sm font-semibold text-orange-600 mt-1">
                {isAuthenticated
                  ? 'Novo recorde salvo na nuvem!'
                  : 'Novo recorde local registrado!'}
              </p>
            )}

            <div className="mt-5 py-4 border-y border-slate-100 grid grid-cols-2 gap-y-4 gap-x-6 text-left">
              <div>
                <span className="block text-xs text-slate-500">Pontuação Final</span>
                <span
                  data-testid="final-score"
                  className="font-mono text-2xl font-bold tabular-nums text-slate-900"
                >
                  {summary.score}
                </span>
              </div>
              <div>
                <span className="block text-xs text-slate-500">Melhor Pontuação</span>
                <span
                  data-testid="final-best"
                  className="font-mono text-2xl font-bold tabular-nums text-orange-600"
                >
                  {summary.bestScore}
                </span>
              </div>
              <div>
                <span className="block text-xs text-slate-500">Ritmo Médio</span>
                <span className="font-mono text-lg font-semibold tabular-nums text-slate-800">
                  {summary.cps.toFixed(1)} clq/s
                </span>
              </div>
              <div>
                <span className="block text-xs text-slate-500">
                  {summary.mode === 'coordination' ? 'Precisão' : 'Acertos'}
                </span>
                <span className="font-mono text-lg font-semibold tabular-nums text-slate-800">
                  {summary.mode === 'coordination' ? `${summary.accuracy}%` : summary.hits}
                </span>
              </div>
            </div>

            <div
              data-testid="hit-breakdown"
              className="mt-3.5 flex items-center justify-center gap-3 text-xs font-mono text-slate-600 tabular-nums"
            >
              <span>+3: {summary.hitBreakdown.center}</span>
              <span aria-hidden="true">·</span>
              <span>+2: {summary.hitBreakdown.middle}</span>
              <span aria-hidden="true">·</span>
              <span>+1: {summary.hitBreakdown.outer}</span>
            </div>

            <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={onStart}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-11 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold text-sm transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Jogar Novamente</span>
              </button>
              <button
                type="button"
                onClick={onResetToIdle}
                className="inline-flex items-center justify-center px-4 py-2.5 min-h-11 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
              >
                Configurar
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenRanking}
              className="mt-2.5 w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-10 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
            >
              <Trophy className="w-4 h-4 text-orange-600" />
              <span>Ver Ranking Global</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
