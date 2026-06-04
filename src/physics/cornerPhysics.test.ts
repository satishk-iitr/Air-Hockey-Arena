import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARENA_CONFIG,
  clampPaddlePosition,
  createInitialPhysicsState,
  movePaddleTargetByCanvasMovement,
  movePaddleToward,
  stepPhysics,
  worldFromCanvasPoint,
  type PhysicsStepEvents,
} from './airHockeyPhysics';
import { getVectorLength } from './vector';

function simulatePuck(
  position: { x: number; y: number },
  velocity: { x: number; y: number },
  stepCount: number,
  deltaSeconds = 1 / 60,
) {
  const state = createInitialPhysicsState();
  state.puck.position = { ...position };
  state.puck.velocity = { ...velocity };

  let wallHits = 0;
  const speeds: number[] = [];

  for (let i = 0; i < stepCount; i++) {
    const events: PhysicsStepEvents = { collisions: [] };
    stepPhysics(state, deltaSeconds, ARENA_CONFIG, events);
    wallHits += events.collisions.filter((c) => c.kind === 'wall').length;
    speeds.push(getVectorLength(state.puck.velocity));
  }

  const tail = speeds.slice(-50);

  return {
    wallHits,
    position: { ...state.puck.position },
    velocity: { ...state.puck.velocity },
    avgTailSpeed: tail.reduce((sum, s) => sum + s, 0) / tail.length,
    maxTailSpeed: Math.max(...tail),
    minTailSpeed: Math.min(...tail),
  };
}

test('geometric corner pocket does not infinite wall bounce', () => {
  const r = ARENA_CONFIG.puckRadius;
  const result = simulatePuck({ x: r, y: r }, { x: -2, y: -2 }, 800);

  assert.ok(
    result.wallHits < 60,
    `excessive wall hits in pocket: ${result.wallHits}`,
  );
  assert.ok(
    result.maxTailSpeed < 0.15 || result.avgTailSpeed < 0.05,
    `puck still jittering: tail=[${result.minTailSpeed},${result.maxTailSpeed}]`,
  );
});

test('puck trapped in rounded corner eventually rests or escapes', () => {
  const cr = ARENA_CONFIG.cornerRadius;
  const r = ARENA_CONFIG.puckRadius;
  const result = simulatePuck(
    { x: cr + r - 0.05, y: cr + r - 0.05 },
    { x: -1.5, y: -1.5 },
    1200,
  );

  const stuckOscillating =
    result.wallHits > 80 &&
    result.minTailSpeed > 0.08 &&
    result.maxTailSpeed < 8;

  assert.ok(
    !stuckOscillating,
    `corner oscillation: wallHits=${result.wallHits} tailSpeed=[${result.minTailSpeed},${result.maxTailSpeed}]`,
  );
});

test('very low velocity wall contact does not amplify speed', () => {
  const state = createInitialPhysicsState();

  state.puck.position = {
    x: ARENA_CONFIG.puckRadius - 0.02,
    y: ARENA_CONFIG.height / 2,
  };
  state.puck.velocity = { x: 0.3, y: 0 };

  const before = getVectorLength(state.puck.velocity);

  for (let i = 0; i < 30; i++) {
    stepPhysics(state, 1 / 480, ARENA_CONFIG);
  }

  const after = getVectorLength(state.puck.velocity);
  assert.ok(after <= before + 0.5, `speed grew from ${before} to ${after}`);
});

test('repeated wall collisions settle within bounded steps', () => {
  const result = simulatePuck({ x: 15, y: 12 }, { x: 4, y: 3 }, 900);

  assert.ok(result.wallHits < 120, `excessive wall hits: ${result.wallHits}`);
  assert.ok(
    result.avgTailSpeed < PUCK_SLEEP_THRESHOLD,
    `puck did not settle, avgTail=${result.avgTailSpeed}`,
  );
});

const PUCK_SLEEP_THRESHOLD = 0.09;

test('player paddle bounds include every legal player-half corner', () => {
  const minX = ARENA_CONFIG.paddleRadius;
  const maxX = ARENA_CONFIG.width - ARENA_CONFIG.paddleRadius;
  const minY = ARENA_CONFIG.height / 2 + ARENA_CONFIG.paddleRadius;
  const maxY = ARENA_CONFIG.height - ARENA_CONFIG.paddleRadius;

  assert.deepEqual(
    clampPaddlePosition({ x: -100, y: -100 }, 'player', ARENA_CONFIG),
    { x: minX, y: minY },
  );
  assert.deepEqual(
    clampPaddlePosition({ x: 200, y: 200 }, 'player', ARENA_CONFIG),
    { x: maxX, y: maxY },
  );
});

test('pointer-lock movement target stays clamped and reverses immediately at edges', () => {
  const canvasSize = { x: 500, y: 700 };
  let target = {
    x: ARENA_CONFIG.paddleRadius,
    y: ARENA_CONFIG.height - ARENA_CONFIG.paddleRadius,
  };

  target = movePaddleTargetByCanvasMovement(
    target,
    { x: -5000, y: 5000 },
    canvasSize,
    'player',
    ARENA_CONFIG,
  );
  assert.equal(target.x, ARENA_CONFIG.paddleRadius);
  assert.equal(target.y, ARENA_CONFIG.height - ARENA_CONFIG.paddleRadius);

  target = movePaddleTargetByCanvasMovement(
    target,
    { x: 50, y: -50 },
    canvasSize,
    'player',
    ARENA_CONFIG,
  );

  assert.ok(
    target.x > ARENA_CONFIG.paddleRadius,
    `target.x (${target.x}) should leave the wall immediately`,
  );
  assert.ok(
    target.y < ARENA_CONFIG.height - ARENA_CONFIG.paddleRadius,
    `target.y (${target.y}) should leave the bottom wall immediately`,
  );
});

test('player paddle can reach the extreme left and right legal bounds', () => {
  const state = createInitialPhysicsState();
  const minX = ARENA_CONFIG.paddleRadius;
  const maxX = ARENA_CONFIG.width - ARENA_CONFIG.paddleRadius;
  const playerY = ARENA_CONFIG.height * 0.78;

  state.playerPaddle.position = { x: ARENA_CONFIG.width / 2, y: playerY };

  movePaddleToward(
    state.playerPaddle,
    { x: -100, y: playerY },
    'player',
    1,
    ARENA_CONFIG,
  );

  assert.ok(
    Math.abs(state.playerPaddle.position.x - minX) < 0.0001,
    `left bound should clamp to ${minX}, got ${state.playerPaddle.position.x}`,
  );

  state.playerPaddle.position = { x: ARENA_CONFIG.width / 2, y: playerY };
  movePaddleToward(
    state.playerPaddle,
    { x: 200, y: playerY },
    'player',
    1,
    ARENA_CONFIG,
  );

  assert.ok(
    Math.abs(state.playerPaddle.position.x - maxX) < 0.0001,
    `right bound should clamp to ${maxX}, got ${state.playerPaddle.position.x}`,
  );
});

test('worldFromCanvasPoint maps correctly with standard and mismatched aspect ratios', () => {
  const matchingCanvas = { x: 500, y: 700 }; // Aspect ratio matches exactly (10:14)
  assert.deepEqual(
    worldFromCanvasPoint({ x: 250, y: 350 }, matchingCanvas, ARENA_CONFIG),
    { x: 50, y: 70 },
  );
  assert.deepEqual(
    worldFromCanvasPoint({ x: 0, y: 0 }, matchingCanvas, ARENA_CONFIG),
    { x: 0, y: 0 },
  );

  const tallCanvas = { x: 500, y: 1000 }; // Tall canvas, will letterbox vertically
  // offsetX = 0, offsetY = (1000 - 700)/2 = 150, scale = 5
  assert.deepEqual(
    worldFromCanvasPoint({ x: 250, y: 500 }, tallCanvas, ARENA_CONFIG),
    { x: 50, y: 70 },
  );
  assert.deepEqual(
    worldFromCanvasPoint({ x: 250, y: 150 }, tallCanvas, ARENA_CONFIG),
    { x: 50, y: 0 },
  );
  assert.deepEqual(
    worldFromCanvasPoint({ x: 250, y: 850 }, tallCanvas, ARENA_CONFIG),
    { x: 50, y: 140 },
  );

  const wideCanvas = { x: 1000, y: 700 }; // Wide canvas, will pillarbox horizontally
  // offsetX = (1000 - 500)/2 = 250, offsetY = 0, scale = 5
  assert.deepEqual(
    worldFromCanvasPoint({ x: 500, y: 350 }, wideCanvas, ARENA_CONFIG),
    { x: 50, y: 70 },
  );
  assert.deepEqual(
    worldFromCanvasPoint({ x: 250, y: 350 }, wideCanvas, ARENA_CONFIG),
    { x: 0, y: 70 },
  );
  assert.deepEqual(
    worldFromCanvasPoint({ x: 750, y: 350 }, wideCanvas, ARENA_CONFIG),
    { x: 100, y: 70 },
  );
});

test('movePaddleTargetByCanvasMovement scales uniformly under mismatched aspect ratios', () => {
  const tallCanvas = { x: 500, y: 1000 }; // scale = 5
  const startTarget = { x: 50, y: 70 };
  
  // movement = (50, 100) -> world delta = (10, 20) -> target = (60, 90)
  const nextTarget = movePaddleTargetByCanvasMovement(
    startTarget,
    { x: 50, y: 100 },
    tallCanvas,
    'player',
    ARENA_CONFIG,
  );
  
  assert.deepEqual(nextTarget, { x: 60, y: 90 });
});
