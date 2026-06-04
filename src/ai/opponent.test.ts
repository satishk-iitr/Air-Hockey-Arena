import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AI_DIFFICULTY_PROFILES,
  classifyAiState,
  createOpponentMove,
  type AiState,
} from './opponent';
import {
  ARENA_CONFIG,
  createInitialPhysicsState,
} from '../physics/airHockeyPhysics';
import { ARENAS } from '../physics/arenas';

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

function stateWith(
  puckX: number,
  puckY: number,
  vx = 0,
  vy = 0,
) {
  const state = createInitialPhysicsState();
  state.puck.position = { x: puckX, y: puckY };
  state.puck.velocity = { x: vx, y: vy };
  return state;
}

// ---------------------------------------------------------------------------
// State classification tests
// ---------------------------------------------------------------------------

test('classify: stationary puck in AI half → attack', () => {
  const state = stateWith(50, 30, 0, 0);
  const result = classifyAiState(state, AI_DIFFICULTY_PROFILES.medium, ARENA_CONFIG);
  assert.equal(result, 'attack' satisfies AiState);
});

test('classify: slow puck in AI half → attack', () => {
  const state = stateWith(40, 45, 5, 5);
  const result = classifyAiState(state, AI_DIFFICULTY_PROFILES.medium, ARENA_CONFIG);
  assert.equal(result, 'attack' satisfies AiState);
});

test('classify: fast puck heading toward AI → intercept', () => {
  const state = stateWith(30, 50, 10, -60);
  const result = classifyAiState(state, AI_DIFFICULTY_PROFILES.medium, ARENA_CONFIG);
  assert.equal(result, 'intercept' satisfies AiState);
});

test('classify: fast puck in AI half moving away → intercept', () => {
  const state = stateWith(50, 40, 0, 50);
  // Puck is in AI half (y=40 < 70) but speed=50 > attackThreshold=35
  const result = classifyAiState(state, AI_DIFFICULTY_PROFILES.medium, ARENA_CONFIG);
  assert.equal(result, 'intercept' satisfies AiState);
});

test('classify: puck in player half moving away → defend', () => {
  const state = stateWith(50, 100, 0, 30);
  const result = classifyAiState(state, AI_DIFFICULTY_PROFILES.medium, ARENA_CONFIG);
  assert.equal(result, 'defend' satisfies AiState);
});

test('classify: stationary puck just past center triggers attack', () => {
  // Puck at y=71 is just past the center (70) but within paddle+puck reach
  const state = stateWith(50, 71, 0, 0);
  const result = classifyAiState(state, AI_DIFFICULTY_PROFILES.medium, ARENA_CONFIG);
  assert.equal(result, 'attack' satisfies AiState);
});

test('classify: easy AI has lower attack threshold than hard', () => {
  // Speed 25: above easy threshold (20), below hard threshold (50)
  const state = stateWith(50, 40, 15, 20);
  const easyResult = classifyAiState(state, AI_DIFFICULTY_PROFILES.easy, ARENA_CONFIG);
  const hardResult = classifyAiState(state, AI_DIFFICULTY_PROFILES.hard, ARENA_CONFIG);

  // easy should not attack (speed 25 > threshold 20), hard should attack (25 < 50)
  assert.notEqual(easyResult, 'attack');
  assert.equal(hardResult, 'attack');
});

// ---------------------------------------------------------------------------
// Attack targeting tests
// ---------------------------------------------------------------------------

test('attack: target Y is past puck toward player goal', () => {
  const state = stateWith(50, 40, 0, 0);
  const move = createOpponentMove(state, 'medium');

  // Target should be puck.y + paddleRadius + puckRadius = 40 + 7.2 + 3.2 = 50.4
  // (clamped to AI half max of 62.8)
  assert.ok(move.target.y > 40, `target.y (${move.target.y}) should be > puck.y (40)`);
  assert.ok(move.target.y <= 62.8, `target.y (${move.target.y}) should be <= 62.8`);
});

test('attack: target Y is clamped to AI half boundary', () => {
  const state = stateWith(50, 60, 0, 0);
  const move = createOpponentMove(state, 'hard');

  // Puck at 60, overshoot 10.4 → 70.4 → clamped to 62.8
  assert.ok(move.target.y <= 62.8, `target.y (${move.target.y}) clamped to AI half`);
});

test('attack: uses full speed', () => {
  const state = stateWith(50, 35, 0, 0);
  const move = createOpponentMove(state, 'medium');
  assert.equal(move.maxSpeed, AI_DIFFICULTY_PROFILES.medium.maxSpeed);
});

test('attack: AI does not get stuck for slow puck in AI half', () => {
  const state = stateWith(50, 50, 5, 5);
  const move = createOpponentMove(state, 'medium');

  // Paddle should target past the puck to hit it
  assert.ok(
    move.target.y >= 50,
    `target.y (${move.target.y}) should be >= puck.y (50) to reach it`,
  );
});

test('stalled puck recovery alternates windup and strike targets', () => {
  const state = stateWith(42, 54, 0, 0);

  const windupMove = createOpponentMove(state, 'medium', ARENAS.classic, {
    stalledSeconds: 0.85,
  });
  const strikeMove = createOpponentMove(state, 'medium', ARENAS.classic, {
    stalledSeconds: 1.3,
  });

  assert.ok(
    windupMove.target.y < state.puck.position.y,
    `windup target (${windupMove.target.y}) should move behind puck`,
  );
  assert.ok(
    strikeMove.target.y > state.puck.position.y,
    `strike target (${strikeMove.target.y}) should drive through puck`,
  );
  assert.equal(strikeMove.maxSpeed, AI_DIFFICULTY_PROFILES.medium.maxSpeed);
});

// ---------------------------------------------------------------------------
// Defend targeting tests
// ---------------------------------------------------------------------------

test('defend: AI retreats to home row', () => {
  const state = stateWith(50, 110, 0, 30);
  const move = createOpponentMove(state, 'medium');
  const homeY = ARENA_CONFIG.height * AI_DIFFICULTY_PROFILES.medium.homeY;

  assert.ok(
    Math.abs(move.target.y - homeY) < 1,
    `target.y (${move.target.y}) should be near homeY (${homeY})`,
  );
});

test('defend: uses reduced speed', () => {
  const state = stateWith(50, 110, 0, 30);
  const move = createOpponentMove(state, 'medium');
  assert.ok(move.maxSpeed < AI_DIFFICULTY_PROFILES.medium.maxSpeed);
});

// ---------------------------------------------------------------------------
// Intercept targeting tests
// ---------------------------------------------------------------------------

test('intercept: AI advances toward puck proportionally', () => {
  const state = stateWith(30, 30, 0, -40);
  const move = createOpponentMove(state, 'hard');
  const profile = AI_DIFFICULTY_PROFILES.hard;
  const homeY = ARENA_CONFIG.height * profile.homeY;
  const maxAiY = ARENA_CONFIG.height / 2 - ARENA_CONFIG.paddleRadius;

  // Should advance beyond homeY toward the puck
  assert.ok(move.target.y > homeY, `target.y (${move.target.y}) > homeY (${homeY})`);
  // Must stay within AI half
  assert.ok(move.target.y <= maxAiY, `target.y (${move.target.y}) <= maxAiY (${maxAiY})`);
});

test('intercept: tracks puck X with reaction factor', () => {
  const state = stateWith(20, 30, 0, -40);
  const move = createOpponentMove(state, 'hard');
  const centerX = ARENA_CONFIG.width / 2;

  // AI should move toward the puck's X, not stay at center
  assert.ok(move.target.x < centerX, `target.x (${move.target.x}) should be < center (${centerX})`);
});

test('intercept: uses full speed', () => {
  const state = stateWith(30, 30, 0, -80);
  const move = createOpponentMove(state, 'medium');
  assert.equal(move.maxSpeed, AI_DIFFICULTY_PROFILES.medium.maxSpeed);
});

// ---------------------------------------------------------------------------
// Difficulty differentiation tests
// ---------------------------------------------------------------------------

test('easy AI has lower maxSpeed than hard', () => {
  const state = stateWith(50, 40, 0, 0);
  const easyMove = createOpponentMove(state, 'easy');
  const hardMove = createOpponentMove(state, 'hard');

  assert.ok(easyMove.maxSpeed <= hardMove.maxSpeed);
});

test('hard AI tracks puck X more closely than easy', () => {
  const state = stateWith(20, 30, 0, -80);
  const easyMove = createOpponentMove(state, 'easy');
  const hardMove = createOpponentMove(state, 'hard');

  // Hard should be closer to puck X (20) than easy
  const easyDist = Math.abs(easyMove.target.x - 20);
  const hardDist = Math.abs(hardMove.target.x - 20);
  assert.ok(
    hardDist < easyDist,
    `hard (${hardDist}) should track closer than easy (${easyDist})`,
  );
});

// ---------------------------------------------------------------------------
// Arena-specific tests
// ---------------------------------------------------------------------------

test('wind tunnel: AI still attacks stationary puck', () => {
  const state = stateWith(40, 45, 0, 0);
  state.arenaRuntime.windTunnel = {
    direction: 1,
    elapsedSeconds: 0,
    nextChangeSeconds: 3,
    seed: 1,
  };

  const move = createOpponentMove(state, 'medium', ARENAS.windTunnel);

  // Should attack — not retreat home
  assert.equal(move.maxSpeed, AI_DIFFICULTY_PROFILES.medium.maxSpeed);
  assert.ok(move.target.y > 45, `target.y (${move.target.y}) should be past puck (45)`);
});

test('wind tunnel: puck with horizontal drift still triggers engagement', () => {
  const state = stateWith(40, 45, 30, 2);
  const move = createOpponentMove(state, 'medium', ARENAS.windTunnel);

  // Speed = sqrt(900+4) ≈ 30.07, below medium attackThreshold of 35
  assert.equal(move.maxSpeed, AI_DIFFICULTY_PROFILES.medium.maxSpeed);
});

test('gravity arena: AI attacks stationary puck in AI half', () => {
  const state = stateWith(50, 30, 0, 0);
  const move = createOpponentMove(state, 'medium', ARENAS.gravity);

  assert.equal(move.maxSpeed, AI_DIFFICULTY_PROFILES.medium.maxSpeed);
  assert.ok(move.target.y > 30, `target.y (${move.target.y}) > puck.y (30)`);
});

test('magnetic arena: AI attacks stationary puck in AI half', () => {
  const state = stateWith(30, 40, 0, 0);
  const move = createOpponentMove(state, 'medium', ARENAS.magnetic);

  assert.equal(move.maxSpeed, AI_DIFFICULTY_PROFILES.medium.maxSpeed);
  assert.ok(move.target.y > 40, `target.y (${move.target.y}) > puck.y (40)`);
});

test('classic arena: AI attacks stationary puck', () => {
  const state = stateWith(50, 50, 0, 0);
  const move = createOpponentMove(state, 'medium', ARENAS.classic);

  assert.equal(move.maxSpeed, AI_DIFFICULTY_PROFILES.medium.maxSpeed);
  assert.ok(move.target.y > 50, `target.y (${move.target.y}) > puck.y (50)`);
});

test('ice arena: AI attacks stationary puck', () => {
  const state = stateWith(50, 35, 0, 0);
  const move = createOpponentMove(state, 'medium', ARENAS.ice);

  assert.equal(move.maxSpeed, AI_DIFFICULTY_PROFILES.medium.maxSpeed);
  assert.ok(move.target.y > 35, `target.y (${move.target.y}) > puck.y (35)`);
});

// ---------------------------------------------------------------------------
// Boundary / safety tests
// ---------------------------------------------------------------------------

test('all targets stay within AI half bounds', () => {
  const scenarios = [
    stateWith(0, 0, 0, 0),
    stateWith(100, 70, 0, 0),
    stateWith(50, 68, 0, -100),
    stateWith(50, 10, 50, 50),
    stateWith(3, 3, -20, -20),
  ];

  const maxY = ARENA_CONFIG.height / 2 - ARENA_CONFIG.paddleRadius;
  const minY = ARENA_CONFIG.paddleRadius;

  for (const state of scenarios) {
    for (const diff of ['easy', 'medium', 'hard'] as const) {
      const move = createOpponentMove(state, diff);
      assert.ok(
        move.target.y >= minY && move.target.y <= maxY,
        `target.y (${move.target.y}) out of bounds for diff=${diff}, ` +
        `puck=(${state.puck.position.x},${state.puck.position.y})`,
      );
      assert.ok(
        move.target.x >= ARENA_CONFIG.paddleRadius &&
        move.target.x <= ARENA_CONFIG.width - ARENA_CONFIG.paddleRadius,
        `target.x (${move.target.x}) out of bounds`,
      );
    }
  }
});

test('passing ArenaConfig directly still works (backward compat)', () => {
  const state = stateWith(50, 40, 0, 0);
  const move = createOpponentMove(state, 'medium', ARENA_CONFIG);

  assert.ok(move.target.y > 0);
  assert.ok(move.maxSpeed > 0);
});
