import { useCallback, useEffect, useRef, useReducer, useState } from 'react';
import { GameCanvas } from './GameCanvas';
import type { RenderTheme } from '../../game/canvasRenderer';
import { gameSound } from '../../game/soundEffects';
import { AI_DIFFICULTY_PROFILES, type AiDifficulty } from '../../ai/opponent';
import type { Scorer } from '../../physics/airHockeyPhysics';
import { ARENA_OPTIONS, type ArenaId } from '../../physics/arenas';
import {
  gameUiReducer,
  GOALS_PER_SET,
  INITIAL_STATE,
  WINNING_SETS,
  type GameAction,
} from '../../game/matchState';

const SET_TRANSITION_MS = 2200;
const THEME_STORAGE_KEY = 'air-hockey-theme';

const THEME_OPTIONS = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

type ThemePreference = (typeof THEME_OPTIONS)[number]['value'];
type ResolvedTheme = RenderTheme;

export function AirHockeyGame() {
  const [state, dispatch] = useReducer(gameUiReducer, INITIAL_STATE);
  const [fullscreenActive, setFullscreenActive] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(gameSound.isEnabled());
  const [themePreference, setThemePreference] = useState<ThemePreference>(
    readStoredThemePreference,
  );
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
    resolveThemePreference(readStoredThemePreference()),
  );
  const gameShellRef = useRef<HTMLDivElement | null>(null);

  const handleScore = useCallback((scorer: Scorer) => {
    dispatch({ type: 'score', scorer });
  }, []);

  const dispatchWithSound = useCallback((action: GameAction) => {
    gameSound.playMenu();
    dispatch(action);
  }, []);

  const toggleFullscreen = useCallback(() => {
    gameSound.playMenu();

    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }

    void gameShellRef.current?.requestFullscreen();
  }, []);

  const toggleSound = useCallback(() => {
    const enabled = gameSound.toggleEnabled();

    setSoundEnabled(enabled);

    if (enabled) {
      gameSound.playMenu();
    }
  }, []);

  const handleArenaChange = useCallback(
    (arenaId: ArenaId) => {
      gameSound.playMenu();
      dispatch({
        type: 'applySettings',
        arenaId,
        difficulty: state.difficulty,
      });
    },
    [state.difficulty],
  );

  const handleDifficultyChange = useCallback(
    (difficulty: AiDifficulty) => {
      gameSound.playMenu();
      dispatch({
        type: 'applySettings',
        arenaId: state.arenaId,
        difficulty,
      });
    },
    [state.arenaId],
  );

  const handleThemeChange = useCallback(
    (preference: ThemePreference) => {
      if (preference === themePreference) {
        return;
      }

      gameSound.playMenu();
      setThemePreference(preference);
    },
    [themePreference],
  );

  useEffect(() => {
    function handleFullscreenChange() {
      setFullscreenActive(document.fullscreenElement === gameShellRef.current);
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  useEffect(() => {
    const nextTheme = resolveThemePreference(themePreference);

    setResolvedTheme(nextTheme);

    if (typeof window !== 'undefined') {
      window.localStorage.setItem(THEME_STORAGE_KEY, themePreference);
    }
  }, [themePreference]);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  useEffect(() => {
    if (themePreference !== 'system' || typeof window === 'undefined') {
      return;
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = () => {
      setResolvedTheme(resolveThemePreference('system'));
    };

    mediaQuery.addEventListener('change', handleSystemThemeChange);

    return () => {
      mediaQuery.removeEventListener('change', handleSystemThemeChange);
    };
  }, [themePreference]);

  useEffect(() => {
    if (!state.lastScorer) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      dispatch({ type: 'clearScorePulse' });
    }, 720);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [state.lastScorer, state.scorePulseKey]);

  useEffect(() => {
    if (!state.setTransition) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      dispatch({ type: 'nextSet' });
    }, SET_TRANSITION_MS);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [state.setTransition, state.currentSet]);

  const isGameplayPaused =
    state.paused || Boolean(state.setTransition) || Boolean(state.winner);
  const matchStatus = getMatchStatus(state);

  return (
    <div
      className={`game-shell arena-theme-${state.arenaId}`}
      ref={gameShellRef}
    >
      <div className="game-topbar">
        <div className="scoreboard" aria-label="Scoreboard">
          <div
            className={
              state.lastScorer === 'player'
                ? 'score-card score-card-scored'
                : 'score-card'
            }
          >
            <span className="score-label">Player</span>
            <strong key={`player-${state.scorePulseKey}`}>
              {state.score.player}
            </strong>
            <div className="set-indicators" aria-label="Player sets won">
              {renderSetDots(state.sets.player)}
            </div>
          </div>

          <div className="match-center">
            <div
              className={`match-status ${matchStatus.emphasis ? 'match-status-emphasis' : ''}`}
              aria-live="polite"
            >
              <span className="match-status-label">{matchStatus.label}</span>
              <span className="match-set-label">Set {state.currentSet}</span>
            </div>
            <div className="match-rules-hint">
              First to {GOALS_PER_SET} goals wins a set · Best of {WINNING_SETS * 2 - 1} sets
            </div>
          </div>

          <div
            className={
              state.lastScorer === 'ai'
                ? 'score-card score-card-scored'
                : 'score-card'
            }
          >
            <span className="score-label">AI</span>
            <strong key={`ai-${state.scorePulseKey}`}>{state.score.ai}</strong>
            <div className="set-indicators" aria-label="AI sets won">
              {renderSetDots(state.sets.ai)}
            </div>
          </div>
        </div>

        <div className="game-controls" aria-label="Game controls">
          <button
            className={
              soundEnabled ? 'secondary-button' : 'secondary-button muted'
            }
            type="button"
            onClick={toggleSound}
            aria-pressed={!soundEnabled}
          >
            {soundEnabled ? 'Sound On' : 'Muted'}
          </button>
          <button
            className="secondary-button"
            type="button"
            onClick={toggleFullscreen}
          >
            {fullscreenActive ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>
          <button
            className="secondary-button"
            type="button"
            onClick={() => dispatchWithSound({ type: 'togglePause' })}
            disabled={Boolean(state.winner) || Boolean(state.setTransition)}
          >
            {state.paused ? 'Resume' : 'Pause'}
          </button>
          <button
            className="primary-button"
            type="button"
            onClick={() => dispatchWithSound({ type: 'restart' })}
          >
            Restart
          </button>
        </div>
      </div>

      <div className="quick-settings" aria-label="Quick settings">
        <div className="qs-group" role="radiogroup" aria-label="Arena">
          <span className="qs-label">Arena</span>
          {ARENA_OPTIONS.map((arena) => (
            <button
              className={arena.id === state.arenaId ? 'qs-tab active' : 'qs-tab'}
              key={arena.id}
              type="button"
              role="radio"
              aria-checked={arena.id === state.arenaId}
              onClick={() => handleArenaChange(arena.id)}
            >
              {arena.label}
            </button>
          ))}
        </div>
        <div className="qs-group" role="radiogroup" aria-label="Difficulty">
          <span className="qs-label">Difficulty</span>
          {(['easy', 'medium', 'hard'] as const).map((difficulty) => (
            <button
              className={
                difficulty === state.difficulty ? 'qs-tab active' : 'qs-tab'
              }
              key={difficulty}
              type="button"
              role="radio"
              aria-checked={difficulty === state.difficulty}
              onClick={() => handleDifficultyChange(difficulty)}
            >
              {AI_DIFFICULTY_PROFILES[difficulty].label}
            </button>
          ))}
        </div>
        <div className="qs-group" role="radiogroup" aria-label="Theme">
          <span className="qs-label">Theme</span>
          {THEME_OPTIONS.map((theme) => (
            <button
              className={
                theme.value === themePreference ? 'qs-tab active' : 'qs-tab'
              }
              key={theme.value}
              type="button"
              role="radio"
              aria-checked={theme.value === themePreference}
              onClick={() => handleThemeChange(theme.value)}
            >
              {theme.label}
            </button>
          ))}
        </div>
      </div>

      <div className="arena-card" aria-label="Air hockey arena">
        <GameCanvas
          paused={isGameplayPaused}
          winner={state.winner}
          resetKey={state.resetKey}
          difficulty={state.difficulty}
          arenaId={state.arenaId}
          theme={resolvedTheme}
          onScore={handleScore}
        />

        {state.setTransition && !state.winner ? (
          <div className="set-transition" role="status" aria-live="polite">
            <span className="set-transition-kicker">Set Complete</span>
            <strong>
              {state.setTransition === 'player' ? 'Player' : 'AI'} wins Set{' '}
              {state.currentSet - 1}!
            </strong>
            <div className="set-transition-summary">
              Sets: Player {state.sets.player} - {state.sets.ai} AI
            </div>
            <div className="set-transition-next">Next set starting...</div>
          </div>
        ) : null}

        {state.winner ? (
          <div className="win-panel" role="status" aria-live="polite">
            <span className="win-kicker">Match Complete</span>
            <strong>
              {state.winner === 'player' ? 'Player' : 'AI'} wins the match!
            </strong>
            <div className="win-sets-summary">
              Sets: Player {state.sets.player} - {state.sets.ai} AI
            </div>
            <button
              className="primary-button"
              type="button"
              onClick={() => dispatchWithSound({ type: 'restart' })}
            >
              Play Again
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

type MatchStatus = {
  label: string;
  emphasis: boolean;
};

function getMatchStatus(state: {
  winner: Scorer | null;
  setTransition: Scorer | null;
  paused: boolean;
  score: { player: number; ai: number };
  sets: { player: number; ai: number };
}): MatchStatus {
  if (state.winner) {
    return { label: 'Match Complete', emphasis: true };
  }

  if (state.setTransition) {
    return { label: 'Set Complete', emphasis: true };
  }

  if (state.paused) {
    return { label: 'Paused', emphasis: false };
  }

  const isSetPoint =
    state.score.player >= GOALS_PER_SET - 1 ||
    state.score.ai >= GOALS_PER_SET - 1;

  const isMatchPoint =
    isSetPoint &&
    (state.sets.player >= WINNING_SETS - 1 ||
      state.sets.ai >= WINNING_SETS - 1);

  if (isMatchPoint) {
    return { label: 'Match Point', emphasis: true };
  }

  if (isSetPoint) {
    return { label: 'Set Point', emphasis: true };
  }

  return { label: 'Playing', emphasis: false };
}

function renderSetDots(setsWon: number) {
  const dots = [];

  for (let index = 0; index < WINNING_SETS; index += 1) {
    dots.push(
      <span
        key={index}
        className={index < setsWon ? 'set-dot set-dot-won' : 'set-dot'}
        aria-label={index < setsWon ? 'Set won' : 'Set pending'}
      />,
    );
  }

  return dots;
}

function readStoredThemePreference(): ThemePreference {
  if (typeof window === 'undefined') {
    return 'system';
  }

  const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);

  return isThemePreference(storedTheme) ? storedTheme : 'system';
}

function isThemePreference(value: unknown): value is ThemePreference {
  return THEME_OPTIONS.some((theme) => theme.value === value);
}

function resolveThemePreference(preference: ThemePreference): ResolvedTheme {
  if (preference !== 'system') {
    return preference;
  }

  if (typeof window === 'undefined') {
    return 'light';
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}
