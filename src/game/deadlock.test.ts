import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARENA_CONFIG,
  createInitialPhysicsState,
} from '../physics/airHockeyPhysics';
import { ARENAS } from '../physics/arenas';
import {
  createDeadlockTracker,
  FACE_OFF_RESET_SECONDS,
  nextFaceoffServeDirection,
  performFaceoffReset,
  resetDeadlockTracker,
  STALLED_PUCK_SPEED,
  updateDeadlockTracker,
} from './deadlock';

test('deadlock tracker triggers faceoff only after prolonged low puck speed', () => {
  const state = createInitialPhysicsState();
  const tracker = createDeadlockTracker();
  state.puck.velocity = { x: STALLED_PUCK_SPEED * 0.25, y: 0 };

  let status = updateDeadlockTracker(
    tracker,
    state,
    FACE_OFF_RESET_SECONDS - 0.1,
  );

  assert.equal(status.shouldFaceoffReset, false);

  status = updateDeadlockTracker(tracker, state, 0.11);
  assert.equal(status.shouldFaceoffReset, true);
});

test('deadlock tracker clears once puck speed recovers', () => {
  const state = createInitialPhysicsState();
  const tracker = createDeadlockTracker();
  state.puck.velocity = { x: 0, y: 0 };

  updateDeadlockTracker(tracker, state, FACE_OFF_RESET_SECONDS / 2);
  assert.ok(tracker.stalledSeconds > 0);

  state.puck.velocity = { x: STALLED_PUCK_SPEED + 1, y: 0 };
  const status = updateDeadlockTracker(tracker, state, 1);

  assert.equal(status.stalledSeconds, 0);
  assert.equal(status.shouldFaceoffReset, false);
});

test('faceoff reset preserves match-owned state by only resetting puck physics', () => {
  const state = createInitialPhysicsState();
  const previousPlayerPaddle = { ...state.playerPaddle.position };
  const previousAiPaddle = { ...state.aiPaddle.position };

  state.puck.position = { x: 12, y: 118 };
  state.puck.velocity = { x: 0, y: 0 };

  performFaceoffReset(state, 'player', ARENA_CONFIG);

  assert.deepEqual(state.puck.position, {
    x: ARENA_CONFIG.width / 2,
    y: ARENA_CONFIG.height / 2,
  });
  assert.ok(state.puck.velocity.y > STALLED_PUCK_SPEED);
  assert.deepEqual(state.playerPaddle.position, previousPlayerPaddle);
  assert.deepEqual(state.aiPaddle.position, previousAiPaddle);
});

test('faceoff serve direction alternates to avoid repeated same-side resets', () => {
  assert.equal(nextFaceoffServeDirection('player'), 'ai');
  assert.equal(nextFaceoffServeDirection('ai'), 'player');
});

test('wind tunnel force naturally clears low-speed stalls before reset', () => {
  const state = createInitialPhysicsState();
  const tracker = createDeadlockTracker();
  state.puck.velocity = { x: 0, y: 0 };
  state.arenaRuntime.windTunnel = {
    direction: 1,
    elapsedSeconds: 0,
    nextChangeSeconds: 3,
    seed: 1,
  };

  for (let index = 0; index < 30; index += 1) {
    ARENAS.windTunnel.forces.forEach((force) => {
      const acceleration = force({
        puckPosition: state.puck.position,
        puckVelocity: state.puck.velocity,
        config: ARENAS.windTunnel.config,
        deltaSeconds: 1 / 60,
        runtime: state.arenaRuntime,
      });
      state.puck.velocity.x += acceleration.x / 60;
      state.puck.velocity.y += acceleration.y / 60;
    });
    updateDeadlockTracker(tracker, state, 1 / 60);
  }

  assert.equal(tracker.stalledSeconds, 0);
  resetDeadlockTracker(tracker);
  assert.equal(tracker.stalledSeconds, 0);
});
