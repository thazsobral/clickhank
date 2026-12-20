import { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { LogIn, RefreshCw, Trophy, X } from 'lucide-react';
import {
  classifyRankingError,
  findCurrentUserRank,
  hasMissingRecordMetrics,
  LeaderboardEntry,
  RankingErrorKind,
} from '../game/cloudSync';
import { loadLeaderboard } from '../services/firestoreService';
import {
  DURATION_OPTIONS,
  GameDuration,
  GameMode,
  MODE_OPTIONS,
} from '../types/game';

interface RankingModalProps {
  isOpen: boolean;
  initialMode: GameMode;
  initialDuration: GameDuration;
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  onClose: () => void;
  onSignIn: () => void;
  onPlaySelection: (mode: GameMode, duration: GameDuration) => void;
}

function getErrorCopy(kind: RankingErrorKind): { title: string; detail: string } {
  if (kind === 'index_required') {
    return {
      title: 'Índice do ranking pendente no Firebase',
      detail:
        'No Firebase Console > Firestore > Índices, crie o índice composto na coleção "records": mode (Asc), duration (Asc) e bestScore (Desc).',
    };
  }
  if (kind === 'rules_required') {
    return {
      title: 'Regras de leitura ainda não publicadas',
      detail:
        'Publique a versão atualizada do arquivo firestore.rules no Firebase Console do projeto clickhank-6cab1 para liberar a consulta do Top 20.',
    };
  }
  if (kind === 'offline') {
    return {
      title: 'Sem conexão com o Firestore',
      detail:
        'Verifique sua internet ou as restrições de domínio da API Key e tente novamente.',
    };
  }
  return {
    title: 'Não foi possível carregar o ranking',
    detail: 'Ocorreu um erro temporário ao consultar os recordes. Tente novamente em instantes.',
  };
}

export function RankingModal({
  isOpen,
  initialMode,
  initialDuration,
  user,
  authReady,
  authBusy,
  onClose,
  onSignIn,
  onPlaySelection,
}: RankingModalProps) {
  const [selectedMode, setSelectedMode] = useState<GameMode>(initialMode);
  const [selectedDuration, setSelectedDuration] = useState<GameDuration>(initialDuration);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorKind, setErrorKind] = useState<RankingErrorKind | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedMode(initialMode);
      setSelectedDuration(initialDuration);
    }
  }, [isOpen, initialMode, initialDuration]);

  const fetchEntries = useCallback(async () => {
    if (!isOpen || !user) {
      return;
    }
    setLoading(true);
    setErrorKind(null);
    try {
      const result = await loadLeaderboard(selectedMode, selectedDuration);
      setEntries(result);
    } catch (error) {
      setEntries([]);
      setErrorKind(classifyRankingError(error));
    } finally {
      setLoading(false);
    }
  }, [isOpen, user, selectedMode, selectedDuration]);

  useEffect(() => {
    if (!isOpen || !user) {
      return;
    }
    void fetchEntries();
  }, [isOpen, user, fetchEntries]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const currentUserEntry = findCurrentUserRank(entries, user?.uid);
  const errorCopy = errorKind ? getErrorCopy(errorKind) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#11161F]/70"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ranking-modal-title"
      data-testid="ranking-modal"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white text-slate-900 rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#11161F] text-orange-500 flex items-center justify-center shrink-0">
              <Trophy className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="ranking-modal-title"
                className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 leading-tight"
              >
                Ranking Global
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Top 20 jogadores por modo e duração
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {user && (
              <button
                type="button"
                onClick={() => void fetchEntries()}
                disabled={loading}
                aria-label="Atualizar ranking"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar ranking"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div
            role="group"
            aria-label="Modo do ranking"
            className="grid grid-cols-2 sm:inline-flex items-center p-1 bg-slate-200/70 rounded-lg"
          >
            {MODE_OPTIONS.map((option) => {
              const active = option.id === selectedMode;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedMode(option.id)}
                  className={`px-3 py-1.5 min-h-8 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Duração do ranking"
            className="grid grid-cols-3 sm:inline-flex items-center p-1 bg-slate-200/70 rounded-lg"
          >
            {DURATION_OPTIONS.map((option) => {
              const active = option.id === selectedDuration;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedDuration(option.id)}
                  className={`px-2.5 py-1.5 min-h-8 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {option.label} ({option.badge})
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 min-h-[260px]">
          {!user ? (
            <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center px-4 py-6">
              <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mb-3">
                <Trophy className="w-6 h-6 text-orange-600" />
              </div>
              <h3 className="font-display text-base sm:text-lg font-bold text-slate-900">
                Entre para ver o ranking global
              </h3>
              <p className="text-sm text-slate-600 mt-1.5 max-w-sm leading-relaxed">
                Conecte sua conta Google para consultar o Top 20 e disputar as primeiras posições com segurança.
              </p>
              <button
                type="button"
                disabled={!authReady || authBusy}
                onClick={onSignIn}
                className="mt-5 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-10 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
              >
                <LogIn className="w-4 h-4" />
                <span>{authBusy ? 'Entrando...' : 'Entrar com Google'}</span>
              </button>
            </div>
          ) : loading ? (
            <div className="space-y-2.5 py-2" aria-label="Carregando ranking">
              {[0, 1, 2, 3, 4].map((row) => (
                <div
                  key={row}
                  className="h-11 rounded-lg bg-slate-100 animate-pulse"
                />
              ))}
            </div>
          ) : errorCopy ? (
            <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center px-4 py-6">
              <h3 className="font-display text-base font-bold text-slate-900">
                {errorCopy.title}
              </h3>
              <p className="text-sm text-slate-600 mt-1.5 max-w-md leading-relaxed">
                {errorCopy.detail}
              </p>
              <button
                type="button"
                onClick={() => void fetchEntries()}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 min-h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Tentar novamente</span>
              </button>
            </div>
          ) : entries.length === 0 ? (
            <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center px-4 py-6">
              <h3 className="font-display text-base font-bold text-slate-900">
                Nenhum recorde ainda nesta categoria
              </h3>
              <p className="text-sm text-slate-600 mt-1.5 max-w-sm leading-relaxed">
                Finalize uma partida com pontuação maior que zero para inaugurar o placar.
              </p>
              <button
                type="button"
                onClick={() => onPlaySelection(selectedMode, selectedDuration)}
                className="mt-4 inline-flex items-center justify-center px-4 py-2.5 min-h-10 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Jogar este modo
              </button>
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-3 w-12">#</th>
                    <th className="py-2 pr-3">Jogador</th>
                    <th className="py-2 px-3 text-right">Pontos</th>
                    <th className="py-2 px-3 text-right hidden sm:table-cell">Ritmo</th>
                    <th className="py-2 pl-3 text-right hidden sm:table-cell">
                      {selectedMode === 'coordination' ? 'Precisão' : 'Acertos'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {entries.map((entry) => {
                    const isMe = entry.uid === user.uid;
                    const missingMetrics = hasMissingRecordMetrics(entry);
                    const rankClass =
                      entry.rank === 1
                        ? 'text-orange-600 font-bold'
                        : entry.rank === 2
                          ? 'text-slate-800 font-bold'
                          : entry.rank === 3
                            ? 'text-amber-700 font-bold'
                            : 'text-slate-500 font-medium';

                    return (
                      <tr
                        key={entry.id}
                        className={isMe ? 'bg-orange-50/70' : 'hover:bg-slate-50/70'}
                      >
                        <td className={`py-2.5 pr-3 font-mono tabular-nums ${rankClass}`}>
                          {entry.rank}º
                        </td>
                        <td className="py-2.5 pr-3 max-w-[200px]">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`truncate ${isMe ? 'font-bold text-slate-900' : 'font-medium text-slate-800'}`}
                            >
                              {entry.displayName}
                            </span>
                            {isMe && (
                              <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 shrink-0">
                                Você
                              </span>
                            )}
                          </div>
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                            entry.rank <= 3 || isMe ? 'text-orange-600' : 'text-slate-900'
                          }`}
                        >
                          {entry.bestScore}
                        </td>
                        <td
                          className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 hidden sm:table-cell"
                          title={
                            missingMetrics
                              ? 'Recorde importado do modo visitante sem detalhes da partida'
                              : undefined
                          }
                        >
                          {missingMetrics ? '—' : `${entry.bestCps.toFixed(1)} clq/s`}
                        </td>
                        <td
                          className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-600 hidden sm:table-cell"
                          title={
                            missingMetrics
                              ? 'Recorde importado do modo visitante sem detalhes da partida'
                              : undefined
                          }
                        >
                          {missingMetrics
                            ? '—'
                            : selectedMode === 'coordination'
                              ? `${entry.bestAccuracy}%`
                              : entry.bestHits}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {currentUserEntry
              ? `Sua posição: ${currentUserEntry.rank}º lugar (${currentUserEntry.bestScore} pts)`
              : 'Somente apelido e pontuação aparecem no placar'}
          </span>
          <span className="font-mono">
            {MODE_OPTIONS.find((m) => m.id === selectedMode)?.label} ·{' '}
            {DURATION_OPTIONS.find((d) => d.id === selectedDuration)?.badge}
          </span>
        </div>
      </div>
    </div>
  );
}
