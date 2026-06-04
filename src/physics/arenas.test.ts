import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARENA_CONFIG,
  createInitialPhysicsState,
  stepPhysics,
} from './airHockeyPhysics';
import { ARENAS } from './arenas';

test('ice arena has reduced friction and allows a faster puck', () => {
  assert.ok(ARENAS.ice.config.friction > ARENA_CONFIG.friction);
  assert.ok(ARENAS.ice.config.maxPuckSpeed > ARENA_CONFIG.maxPuckSpeed);
});

test('gravity arena applies constant downward force', () => {
  const state = createInitialPhysicsState();
  state.puck.velocity = { x: 0, y: 0 };

  stepPhysics(state, 1, ARENAS.gravity);

  assert.ok(state.puck.velocity.y > 0);
  assert.equal(state.puck.velocity.x, 0);
});

test('magnetic arena attracts puck toward the center', () => {
  const state = createInitialPhysicsState();
  state.puck.position = { x: 20, y: 40 };
  state.puck.previousPosition = { ...state.puck.position };
  state.puck.velocity = { x: 0, y: 0 };

  stepPhysics(state, 1, ARENAS.magnetic);

  assert.ok(state.puck.velocity.x > 0);
  assert.ok(state.puck.velocity.y > 0);
});

test('wind tunnel arena pushes puck in the active wind direction', () => {
  const state = createInitialPhysicsState();
  state.puck.velocity = { x: 0, y: 0 };
  state.arenaRuntime.windTunnel = {
    direction: -1,
    elapsedSeconds: 0,
    nextChangeSeconds: 3,
    seed: 1,
  };

  stepPhysics(state, 1, ARENAS.windTunnel);

  assert.ok(state.puck.velocity.x < 0);
  assert.equal(state.puck.velocity.y, 0);
});

test('wind tunnel arena changes wind direction after its interval', () => {
  const state = createInitialPhysicsState();
  state.puck.velocity = { x: 0, y: 0 };
  state.arenaRuntime.windTunnel = {
    direction: 1,
    elapsedSeconds: 2.95,
    nextChangeSeconds: 3,
    seed: 1,
  };

  stepPhysics(state, 0.1, ARENAS.windTunnel);

  assert.equal(state.arenaRuntime.windTunnel?.direction, -1);
});
