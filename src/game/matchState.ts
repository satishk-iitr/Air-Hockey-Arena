import type { Scorer } from '../physics/airHockeyPhysics';
import type { AiDifficulty } from '../ai/opponent';
import { DEFAULT_ARENA_ID, type ArenaId } from '../physics/arenas';

/** Goals required to win a single set. */
export const GOALS_PER_SET = 3;

/** Sets required to win the match (Best of 3). */
export const WINNING_SETS = 2;

export type Score = {
  player: number;
  ai: number;
};

export type GameUiState = {
  score: Score;
  sets: Score;
  currentSet: number;
  setTransition: Scorer | null;
  paused: boolean;
  winner: Scorer | null;
  lastScorer: Scorer | null;
  scorePulseKey: number;
  resetKey: number;
  difficulty: AiDifficulty;
  arenaId: ArenaId;
};

export type GameAction =
  | { type: 'score'; scorer: Scorer }
  | { type: 'togglePause' }
  | { type: 'restart' }
  | {
      type: 'applySettings';
      difficulty: AiDifficulty;
      arenaId: ArenaId;
    }
  | { type: 'clearScorePulse' }
  | { type: 'nextSet' };

export const INITIAL_SCORE: Score = {
  player: 0,
  ai: 0,
};

export const INITIAL_STATE: GameUiState = {
  score: INITIAL_SCORE,
  sets: INITIAL_SCORE,
  currentSet: 1,
  setTransition: null,
  paused: false,
  winner: null,
  lastScorer: null,
  scorePulseKey: 0,
  resetKey: 0,
  difficulty: 'medium',
  arenaId: DEFAULT_ARENA_ID,
};

export function gameUiReducer(
  state: GameUiState,
  action: GameAction,
): GameUiState {
  switch (action.type) {
    case 'score': {
      if (state.winner || state.setTransition) {
        return state;
      }

      const nextScore = {
        ...state.score,
        [action.scorer]: state.score[action.scorer] + 1,
      };

      // Check if this goal wins the current set
      if (nextScore[action.scorer] >= GOALS_PER_SET) {
        const nextSets = {
          ...state.sets,
          [action.scorer]: state.sets[action.scorer] + 1,
        };

        // Check if this set wins the match
        if (nextSets[action.scorer] >= WINNING_SETS) {
          return {
            ...state,
            score: nextScore,
            sets: nextSets,
            winner: action.scorer,
            lastScorer: action.scorer,
            scorePulseKey: state.scorePulseKey + 1,
          };
        }

        // Set won but match continues; enter set transition.
        return {
          ...state,
          score: nextScore,
          sets: nextSets,
          currentSet: state.currentSet + 1,
          setTransition: action.scorer,
          paused: false,
          lastScorer: action.scorer,
          scorePulseKey: state.scorePulseKey + 1,
        };
      }

      // Normal goal; set continues.
      return {
        ...state,
        score: nextScore,
        paused: false,
        lastScorer: action.scorer,
        scorePulseKey: state.scorePulseKey + 1,
      };
    }

    case 'nextSet': {
      if (!state.setTransition) {
        return state;
      }

      return {
        ...state,
        score: INITIAL_SCORE,
        setTransition: null,
        paused: false,
        lastScorer: null,
        resetKey: state.resetKey + 1,
      };
    }

    case 'togglePause':
      if (state.winner || state.setTransition) {
        return state;
      }

      return {
        ...state,
        paused: !state.paused,
      };

    case 'restart':
      return {
        ...state,
        score: INITIAL_SCORE,
        sets: INITIAL_SCORE,
        currentSet: 1,
        setTransition: null,
        paused: false,
        winner: null,
        lastScorer: null,
        scorePulseKey: state.scorePulseKey + 1,
        resetKey: state.resetKey + 1,
      };

    case 'applySettings': {
      const restartsMatch =
        action.arenaId !== state.arenaId ||
        action.difficulty !== state.difficulty;

      return {
        ...state,
        score: restartsMatch ? INITIAL_SCORE : state.score,
        sets: restartsMatch ? INITIAL_SCORE : state.sets,
        currentSet: restartsMatch ? 1 : state.currentSet,
        setTransition: restartsMatch ? null : state.setTransition,
        paused: restartsMatch ? false : state.paused,
        winner: restartsMatch ? null : state.winner,
        lastScorer: restartsMatch ? null : state.lastScorer,
        scorePulseKey: restartsMatch
          ? state.scorePulseKey + 1
          : state.scorePulseKey,
        arenaId: action.arenaId,
        difficulty: action.difficulty,
        resetKey: restartsMatch ? state.resetKey + 1 : state.resetKey,
      };
    }

    case 'clearScorePulse':
      return {
        ...state,
        lastScorer: null,
      };

    default:
      return state;
  }
}
