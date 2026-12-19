import { User } from 'firebase/auth';
import { LogIn, LogOut, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react';
import { sanitizeDisplayName } from '../game/cloudSync';
import { formatClock } from '../game/engine';
import { GameStatus } from '../types/game';

interface GameHeaderHUDProps {
  status: GameStatus;
  remainingMs: number;
  score: number;
  bestScore: number;
  muted: boolean;
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenRanking: () => void;
  onToggleMute: () => void;
  onStartOrRestart: () => void;
}

export function GameHeaderHUD({
  status,
  remainingMs,
  score,
  bestScore,
  muted,
  user,
  authReady,
  authBusy,
  onSignIn,
  onSignOut,
  onOpenRanking,
  onToggleMute,
  onStartOrRestart,
}: GameHeaderHUDProps) {
  const isUrgent = status === 'playing' && remainingMs > 0 && remainingMs <= 5000;
  const playerLabel = user ? sanitizeDisplayName(user.displayName) : null;

  return (
    <header className="w-full bg-white border-b border-slate-200 px-4 sm:px-6 py-3">
      <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-center gap-2 shrink-0">
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect
              x="1.5"
              y="1.5"
              width="25"
              height="25"
              rx="6"
              fill="#11161F"
              stroke="#1E293B"
              strokeWidth="1.5"
            />
            <circle cx="14" cy="14" r="7" stroke="#F97316" strokeWidth="2" />
            <circle cx="14" cy="14" r="2.5" fill="#F97316" />
            <path
              d="M14 4V7M14 21V24M4 14H7M21 14H24"
              stroke="#94A3B8"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
          <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            ClickHank
          </span>
        </div>

        <div
          className="flex items-center gap-4 sm:gap-7 order-3 lg:order-2 w-full lg:w-auto justify-between lg:justify-center border-t lg:border-t-0 pt-2.5 lg:pt-0 border-slate-100"
          aria-live="polite"
        >
          <div className="flex flex-col">
            <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              Cronômetro
            </span>
            <span
              data-testid="hud-timer"
              className={`font-mono text-2xl sm:text-3xl font-bold tabular-nums leading-none mt-1 transition-colors ${
                isUrgent ? 'text-red-600' : 'text-slate-900'
              }`}
            >
              {formatClock(remainingMs)}
            </span>
          </div>

          <div className="h-8 w-px bg-slate-200" aria-hidden="true" />

          <div className="flex flex-col">
            <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              Pontuação
            </span>
            <span
              data-testid="hud-score"
              className="font-mono text-2xl sm:text-3xl font-bold tabular-nums leading-none mt-1 text-slate-900"
            >
              {score}
            </span>
          </div>

          <div className="h-8 w-px bg-slate-200" aria-hidden="true" />

          <div className="flex flex-col">
            <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              {user ? 'Melhor Nuvem' : 'Melhor Local'}
            </span>
            <span
              data-testid="hud-best"
              className="font-mono text-2xl sm:text-3xl font-bold tabular-nums leading-none mt-1 text-orange-600"
            >
              {bestScore}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 order-2 lg:order-3 shrink-0">
          {user ? (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span
                data-testid="auth-user-name"
                className="hidden sm:inline text-xs font-semibold text-slate-700 max-w-[120px] truncate"
                title={playerLabel ?? undefined}
              >
                {playerLabel}
              </span>
              <button
                type="button"
                disabled={authBusy}
                onClick={onSignOut}
                aria-label="Sair da conta"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-10 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={!authReady || authBusy}
              onClick={onSignIn}
              aria-label="Entrar com Google"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-10 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
            >
              <LogIn className="w-4 h-4" />
              <span>{authBusy ? 'Entrando...' : 'Entrar'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenRanking}
            aria-label="Ver ranking"
            data-testid="open-ranking-btn"
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-10 min-w-10 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
          >
            <Trophy className="w-4 h-4 text-orange-600" />
            <span className="hidden sm:inline">Ranking</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Ativar áudio' : 'Silenciar áudio'}
            aria-pressed={muted}
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 transition-colors cursor-pointer shrink-0"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onStartOrRestart}
            className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 min-h-10 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer bg-slate-900 text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
          >
            {status === 'playing' ? (
              <>
                <RotateCcw className="w-4 h-4" />
                <span>Reiniciar</span>
              </>
            ) : (
              <span>{status === 'finished' ? 'Jogar' : 'Iniciar'}</span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
