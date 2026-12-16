import {
  DURATION_OPTIONS,
  GameDuration,
  GameMode,
  GameStatus,
  MODE_OPTIONS,
} from '../types/game';

interface GameControlsProps {
  mode: GameMode;
  duration: GameDuration;
  status: GameStatus;
  onSelectMode: (mode: GameMode) => void;
  onSelectDuration: (duration: GameDuration) => void;
}

export function GameControls({
  mode,
  duration,
  status,
  onSelectMode,
  onSelectDuration,
}: GameControlsProps) {
  const locked = status === 'playing';
  const activeModeMeta = MODE_OPTIONS.find((m) => m.id === mode) ?? MODE_OPTIONS[0];

  return (
    <section
      aria-label="Configurações da partida"
      className="w-full bg-white border border-slate-200 rounded-xl px-4 sm:px-5 py-3.5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 sm:gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5">
            <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
              Modo
            </span>
            <div
              role="group"
              aria-label="Seletor de modo de jogo"
              className="grid grid-cols-2 sm:inline-flex items-center p-1 bg-slate-100 rounded-lg w-full sm:w-auto"
            >
              {MODE_OPTIONS.map((option) => {
                const active = option.id === mode;
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={locked}
                    aria-pressed={active}
                    onClick={() => onSelectMode(option.id)}
                    className={`px-3 py-1.5 min-h-9 text-xs sm:text-sm font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    } ${locked ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5">
            <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
              Duração
            </span>
            <div
              role="group"
              aria-label="Seletor de duração da partida"
              className="grid grid-cols-3 sm:inline-flex items-center p-1 bg-slate-100 rounded-lg w-full sm:w-auto"
            >
              {DURATION_OPTIONS.map((option) => {
                const active = option.id === duration;
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={locked}
                    aria-pressed={active}
                    onClick={() => onSelectDuration(option.id)}
                    className={`px-2 sm:px-3 py-1.5 min-h-9 text-xs sm:text-sm font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    } ${locked ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    {option.label} ({option.badge})
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-slate-600 font-medium lg:text-right">
          {activeModeMeta.shortRule}
        </p>
      </div>
    </section>
  );
}
