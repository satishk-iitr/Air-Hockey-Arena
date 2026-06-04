import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  gameUiReducer,
  INITIAL_STATE,
  GOALS_PER_SET,
  WINNING_SETS,
  INITIAL_SCORE,
  type GameUiState,
  type GameAction,
} from './matchState';

function applyActions(
  state: GameUiState,
  actions: GameAction[],
): GameUiState {
  return actions.reduce(
    (currentState, action) => gameUiReducer(currentState, action),
    state,
  );
}

function scoreGoals(scorer: 'player' | 'ai', count: number): GameAction[] {
  return Array.from({ length: count }, () => ({
    type: 'score' as const,
    scorer,
  }));
}

// ---------- Set progression tests ----------

test('scoring 3 goals wins a set and enters set transition', () => {
  const state = applyActions(
    INITIAL_STATE,
    scoreGoals('player', GOALS_PER_SET),
  );

  assert.equal(state.sets.player, 1);
  assert.equal(state.sets.ai, 0);
  assert.equal(state.setTransition, 'player');
  assert.equal(state.winner, null);
  assert.equal(state.currentSet, 2);
});

test('nextSet action resets goals and clears transition', () => {
  let state = applyActions(
    INITIAL_STATE,
    scoreGoals('ai', GOALS_PER_SET),
  );

  assert.equal(state.setTransition, 'ai');

  state = gameUiReducer(state, { type: 'nextSet' });

  assert.deepEqual(state.score, INITIAL_SCORE);
  assert.equal(state.setTransition, null);
  assert.equal(state.sets.ai, 1);
  assert.equal(state.winner, null);
});

test('goals cannot be scored during set transition', () => {
  let state = applyActions(
    INITIAL_STATE,
    scoreGoals('player', GOALS_PER_SET),
  );

  assert.equal(state.setTransition, 'player');

  state = gameUiReducer(state, { type: 'score', scorer: 'ai' });

  // Score should not change during transition
  assert.equal(state.score.ai, 0);
  assert.equal(state.score.player, GOALS_PER_SET);
});

test('set number increments correctly through match', () => {
  assert.equal(INITIAL_STATE.currentSet, 1);

  let state = applyActions(
    INITIAL_STATE,
    scoreGoals('player', GOALS_PER_SET),
  );
  assert.equal(state.currentSet, 2);

  state = gameUiReducer(state, { type: 'nextSet' });
  assert.equal(state.currentSet, 2);

  state = applyActions(state, scoreGoals('ai', GOALS_PER_SET));
  assert.equal(state.currentSet, 3);
});

// ---------- Match completion tests ----------

test('winning 2 sets wins the match', () => {
  // Player wins set 1
  let state = applyActions(
    INITIAL_STATE,
    scoreGoals('player', GOALS_PER_SET),
  );
  state = gameUiReducer(state, { type: 'nextSet' });

  assert.equal(state.sets.player, 1);
  assert.equal(state.winner, null);

  // Player wins set 2
  state = applyActions(state, scoreGoals('player', GOALS_PER_SET));

  assert.equal(state.sets.player, 2);
  assert.equal(state.winner, 'player');
  assert.equal(state.setTransition, null);
});

test('AI can win the match 2-1', () => {
  // Player wins set 1
  let state = applyActions(
    INITIAL_STATE,
    scoreGoals('player', GOALS_PER_SET),
  );
  state = gameUiReducer(state, { type: 'nextSet' });

  // AI wins set 2
  state = applyActions(state, scoreGoals('ai', GOALS_PER_SET));
  state = gameUiReducer(state, { type: 'nextSet' });

  assert.equal(state.sets.player, 1);
  assert.equal(state.sets.ai, 1);
  assert.equal(state.winner, null);

  // AI wins set 3
  state = applyActions(state, scoreGoals('ai', GOALS_PER_SET));

  assert.equal(state.sets.ai, 2);
  assert.equal(state.winner, 'ai');
});

test('goals cannot be scored after match winner is decided', () => {
  // Player wins 2-0
  let state = applyActions(
    INITIAL_STATE,
    scoreGoals('player', GOALS_PER_SET),
  );
  state = gameUiReducer(state, { type: 'nextSet' });
  state = applyActions(state, scoreGoals('player', GOALS_PER_SET));

  assert.equal(state.winner, 'player');

  const prevScore = { ...state.score };
  state = gameUiReducer(state, { type: 'score', scorer: 'ai' });

  assert.deepEqual(state.score, prevScore);
});

test('restart resets everything including sets', () => {
  // Play a full match
  let state = applyActions(
    INITIAL_STATE,
    scoreGoals('player', GOALS_PER_SET),
  );
  state = gameUiReducer(state, { type: 'nextSet' });
  state = applyActions(state, scoreGoals('player', GOALS_PER_SET));

  assert.equal(state.winner, 'player');

  state = gameUiReducer(state, { type: 'restart' });

  assert.deepEqual(state.score, INITIAL_SCORE);
  assert.deepEqual(state.sets, INITIAL_SCORE);
  assert.equal(state.currentSet, 1);
  assert.equal(state.setTransition, null);
  assert.equal(state.winner, null);
});

test('goals reset to 0 between sets', () => {
  let state = applyActions(INITIAL_STATE, [
    ...scoreGoals('player', 2),
    ...scoreGoals('ai', GOALS_PER_SET),
  ]);

  // AI won the set; goals should show the final score.
  assert.equal(state.score.player, 2);
  assert.equal(state.score.ai, GOALS_PER_SET);

  // After nextSet, goals reset
  state = gameUiReducer(state, { type: 'nextSet' });
  assert.equal(state.score.player, 0);
  assert.equal(state.score.ai, 0);
});

test('GOALS_PER_SET is 3 and WINNING_SETS is 2', () => {
  assert.equal(GOALS_PER_SET, 3);
  assert.equal(WINNING_SETS, 2);
});

test('applySettings with same values does not restart', () => {
  let state = applyActions(INITIAL_STATE, scoreGoals('player', 2));

  const prevResetKey = state.resetKey;
  state = gameUiReducer(state, {
    type: 'applySettings',
    arenaId: state.arenaId,
    difficulty: state.difficulty,
  });

  assert.equal(state.resetKey, prevResetKey);
  assert.equal(state.score.player, 2);
});

test('applySettings with different arena restarts the match', () => {
  let state = applyActions(INITIAL_STATE, scoreGoals('player', 2));

  const prevResetKey = state.resetKey;
  state = gameUiReducer(state, {
    type: 'applySettings',
    arenaId: 'ice',
    difficulty: state.difficulty,
  });

  assert.equal(state.resetKey, prevResetKey + 1);
  assert.deepEqual(state.score, INITIAL_SCORE);
  assert.equal(state.arenaId, 'ice');
});

