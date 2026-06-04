import { clamp } from '../utils/clamp';
import {
  addVectors,
  dotVectors,
  getVectorLength,
  limitVector,
  normalizeVector,
  reflectVector,
  scaleVector,
  subtractVectors,
  type Vector2,
} from './vector';
import type { ArenaDefinition } from './arenas';
import type { ArenaRuntimeState } from './arenas';

export type Scorer = 'player' | 'ai';

export type Body = {
  position: Vector2;
  previousPosition: Vector2;
  velocity: Vector2;
  radius: number;
};

export type HockeyPhysicsState = {
  puck: Body;
  playerPaddle: Body;
  aiPaddle: Body;
  arenaRuntime: ArenaRuntimeState;
};

export type CollisionKind = 'paddle' | 'wall';

export type CollisionEvent = {
  kind: CollisionKind;
  impact: number;
  position: Vector2;
};

export type PhysicsStepEvents = {
  collisions: CollisionEvent[];
};

export type ArenaConfig = {
  width: number;
  height: number;
  goalWidth: number;
  puckRadius: number;
  paddleRadius: number;
  paddleMaxSpeed: number;
  aiMaxSpeed: number;
  friction: number;
  restitution: number;
  maxPuckSpeed: number;
  minBounceSpeed: number;
  puckMass: number;
  paddleMass: number;
  cornerRadius: number;
  quadraticDrag: number;
};

export const ARENA_CONFIG: ArenaConfig = {
  width: 100,
  height: 140,
  goalWidth: 36,
  puckRadius: 3.2,
  paddleRadius: 7.2,
  paddleMaxSpeed: 145,
  aiMaxSpeed: 86,
  friction: 0.992,
  restitution: 0.92,
  maxPuckSpeed: 150,
  minBounceSpeed: 38,
  puckMass: 1,
  paddleMass: 5,
  cornerRadius: 5,
  quadraticDrag: 0.00008,
};

/** Fixed sub-step duration in seconds (~480 Hz physics). */
const PHYSICS_SUBSTEP = 1 / 480;

/** Maximum sub-steps per frame to prevent spiral-of-death. */
const MAX_SUBSTEPS = 16;

/** Below this speed the puck is put to sleep to end micro-bounces in corners. */
const PUCK_SLEEP_SPEED = 0.15;

const CENTER: Vector2 = {
  x: ARENA_CONFIG.width / 2,
  y: ARENA_CONFIG.height / 2,
};

export function createInitialPhysicsState(): HockeyPhysicsState {
  return {
    puck: createBody(CENTER, ARENA_CONFIG.puckRadius),
    playerPaddle: createBody(
      { x: ARENA_CONFIG.width / 2, y: ARENA_CONFIG.height * 0.78 },
      ARENA_CONFIG.paddleRadius,
    ),
    aiPaddle: createBody(
      { x: ARENA_CONFIG.width / 2, y: ARENA_CONFIG.height * 0.22 },
      ARENA_CONFIG.paddleRadius,
    ),
    arenaRuntime: {},
  };
}

export function getArenaCenter(config = ARENA_CONFIG): Vector2 {
  return {
    x: config.width / 2,
    y: config.height / 2,
  };
}

export function resetPuck(
  state: HockeyPhysicsState,
  serveDirection: Scorer,
  config = ARENA_CONFIG,
) {
  const center = getArenaCenter(config);
  const yVelocity = serveDirection === 'player' ? 54 : -54;

  state.puck.position = { ...center };
  state.puck.previousPosition = { ...center };
  state.puck.velocity = {
    x: serveDirection === 'player' ? 12 : -12,
    y: yVelocity,
  };

  keepPaddleInHalf(state.playerPaddle, 'player', config);
  keepPaddleInHalf(state.aiPaddle, 'ai', config);
}

export function movePaddleToward(
  paddle: Body,
  target: Vector2,
  side: Scorer,
  deltaSeconds: number,
  config = ARENA_CONFIG,
) {
  const clampedTarget = clampPaddlePosition(target, side, config);
  const movement = subtractVectors(clampedTarget, paddle.position);
  const maxDistance = config.paddleMaxSpeed * deltaSeconds;
  const limitedMovement = {
    x: clamp(movement.x, -maxDistance, maxDistance),
    y: clamp(movement.y, -maxDistance, maxDistance),
  };

  paddle.previousPosition = { ...paddle.position };
  paddle.position = addVectors(paddle.position, limitedMovement);
  paddle.velocity = scaleVector(
      limitedMovement,
    1 / Math.max(deltaSeconds, 0.001),
  );
  keepPaddleInHalf(paddle, side, config);
}

export function moveAiPaddle(
  paddle: Body,
  target: Vector2,
  deltaSeconds: number,
  maxSpeed = ARENA_CONFIG.aiMaxSpeed,
  config = ARENA_CONFIG,
) {
  const clampedTarget = clampPaddlePosition(target, 'ai', config);
  const movement = subtractVectors(clampedTarget, paddle.position);
  const limitedMovement = limitVector(movement, maxSpeed * deltaSeconds);

  paddle.previousPosition = { ...paddle.position };
  paddle.position = addVectors(paddle.position, limitedMovement);
  paddle.velocity = scaleVector(
    limitedMovement,
    1 / Math.max(deltaSeconds, 0.001),
  );
  keepPaddleInHalf(paddle, 'ai', config);
}

// ---------------------------------------------------------------------------
// Main physics step — fixed-timestep sub-stepping
// ---------------------------------------------------------------------------

export function stepPhysics(
  state: HockeyPhysicsState,
  deltaSeconds: number,
  arenaOrConfig: ArenaDefinition | ArenaConfig = ARENA_CONFIG,
  events?: PhysicsStepEvents,
): Scorer | null {
  let arena: ArenaDefinition | null = null;
  let config: ArenaConfig = ARENA_CONFIG;

  if (isArenaDefinition(arenaOrConfig)) {
    arena = arenaOrConfig;
    config = arenaOrConfig.config;
  } else {
    config = arenaOrConfig;
  }

  // Store the frame-start position for rendering interpolation
  state.puck.previousPosition = { ...state.puck.position };

  // Apply arena runtime updates once per frame (not per sub-step)
  if (arena) {
    arena.updateRuntime?.(state.arenaRuntime, deltaSeconds);
  }

  // Sub-step the physics
  const substepCount = Math.min(
    MAX_SUBSTEPS,
    Math.ceil(deltaSeconds / PHYSICS_SUBSTEP),
  );
  const dt = deltaSeconds / Math.max(substepCount, 1);

  for (let step = 0; step < substepCount; step++) {
    // Apply arena forces (gravity, magnets, wind, etc.)
    if (arena) {
      state.puck.velocity = applyArenaForces(
        state.puck.position,
        state.puck.velocity,
        dt,
        arena,
        state.arenaRuntime,
      );
    }

    // Integrate position
    state.puck.position = addVectors(
      state.puck.position,
      scaleVector(state.puck.velocity, dt),
    );

    // Apply speed-dependent friction: exponential base + quadratic drag
    const speed = getVectorLength(state.puck.velocity);
    const baseFriction = Math.pow(config.friction, dt * 60);
    const dragFactor = Math.max(0, 1 - config.quadraticDrag * speed * dt * 60);
    state.puck.velocity = scaleVector(
      state.puck.velocity,
      baseFriction * dragFactor,
    );

    // Resolve paddle collisions (impulse-based)
    recordPaddleCollision(
      resolvePaddleCollision(state.puck, state.playerPaddle, 'player', config),
      state.puck.position,
      events,
    );
    recordPaddleCollision(
      resolvePaddleCollision(state.puck, state.aiPaddle, 'ai', config),
      state.puck.position,
      events,
    );

    // Resolve wall + corner collisions (CCD-style)
    const scorer = resolveWallCollision(state.puck, config, events);

    if (scorer) {
      return scorer;
    }

    // Clamp puck speed
    state.puck.velocity = limitVector(state.puck.velocity, config.maxPuckSpeed);
  }

  return null;
}

// ---------------------------------------------------------------------------
// Arena forces
// ---------------------------------------------------------------------------

function applyArenaForces(
  puckPosition: Vector2,
  puckVelocity: Vector2,
  deltaSeconds: number,
  arena: ArenaDefinition,
  runtime: ArenaRuntimeState,
) {
  return arena.forces.reduce(
    (velocity, force) =>
      addVectors(
        velocity,
        scaleVector(
          force({
            puckPosition,
            puckVelocity: velocity,
            config: arena.config,
            deltaSeconds,
            runtime,
          }),
          deltaSeconds,
        ),
      ),
    puckVelocity,
  );
}

function isArenaDefinition(
  arenaOrConfig: ArenaDefinition | ArenaConfig,
): arenaOrConfig is ArenaDefinition {
  return 'forces' in arenaOrConfig;
}

// ---------------------------------------------------------------------------
// Coordinate conversion
// ---------------------------------------------------------------------------

export function worldFromCanvasPoint(
  point: Vector2,
  canvasSize: Vector2,
  config = ARENA_CONFIG,
): Vector2 {
  const scale = Math.max(
    0.001,
    Math.min(canvasSize.x / config.width, canvasSize.y / config.height),
  );
  const offsetX = (canvasSize.x - config.width * scale) / 2;
  const offsetY = (canvasSize.y - config.height * scale) / 2;

  return {
    x: (point.x - offsetX) / scale,
    y: (point.y - offsetY) / scale,
  };
}

export function movePaddleTargetByCanvasMovement(
  target: Vector2,
  movement: Vector2,
  canvasSize: Vector2,
  side: Scorer,
  config = ARENA_CONFIG,
): Vector2 {
  const scale = Math.max(
    0.001,
    Math.min(canvasSize.x / config.width, canvasSize.y / config.height),
  );

  const nextTarget = {
    x: target.x + movement.x / scale,
    y: target.y + movement.y / scale,
  };

  return clampPaddlePosition(nextTarget, side, config);
}

// ---------------------------------------------------------------------------
// Body creation
// ---------------------------------------------------------------------------

function createBody(position: Vector2, radius: number): Body {
  return {
    position: { ...position },
    previousPosition: { ...position },
    velocity: { x: 0, y: 0 },
    radius,
  };
}

// ---------------------------------------------------------------------------
// Collision event helpers
// ---------------------------------------------------------------------------

function recordPaddleCollision(
  impact: number | null,
  position: Vector2,
  events?: PhysicsStepEvents,
) {
  if (!impact) {
    return;
  }

  events?.collisions.push({
    kind: 'paddle',
    impact,
    position: { ...position },
  });
}

function recordWallCollision(
  position: Vector2,
  impact: number,
  events?: PhysicsStepEvents,
) {
  events?.collisions.push({
    kind: 'wall',
    impact,
    position: { ...position },
  });
}

// ---------------------------------------------------------------------------
// Wall + corner collision resolution (CCD-style)
// ---------------------------------------------------------------------------

/**
 * Corner arc definition — each corner is a quarter-circle centered at
 * (cornerRadius, cornerRadius) inset from the arena corner.
 */
type CornerArc = {
  center: Vector2;
  /** Start angle of the 90° arc (radians). */
  angleStart: number;
  /** Unit direction from the arc into the playable field. */
  escape: Vector2;
};

function getCornerArcs(config: ArenaConfig): CornerArc[] {
  const r = config.cornerRadius;

  return [
    // Top-left
    { center: { x: r, y: r }, angleStart: Math.PI, escape: { x: 1, y: 1 } },
    // Top-right
    {
      center: { x: config.width - r, y: r },
      angleStart: -Math.PI / 2,
      escape: { x: -1, y: 1 },
    },
    // Bottom-left
    {
      center: { x: r, y: config.height - r },
      angleStart: Math.PI / 2,
      escape: { x: 1, y: -1 },
    },
    // Bottom-right
    {
      center: { x: config.width - r, y: config.height - r },
      angleStart: 0,
      escape: { x: -1, y: -1 },
    },
  ];
}

function resolveWallCollision(
  puck: Body,
  config: ArenaConfig,
  events?: PhysicsStepEvents,
): Scorer | null {
  const goalLeft = config.width / 2 - config.goalWidth / 2;
  const goalRight = config.width / 2 + config.goalWidth / 2;
  const puckInGoal =
    puck.position.x >= goalLeft && puck.position.x <= goalRight;

  // Check goals first
  if (puck.position.y - puck.radius < 0 && puckInGoal) {
    return 'player';
  }

  if (puck.position.y + puck.radius > config.height && puckInGoal) {
    return 'ai';
  }

  resolveGeometricCornerPockets(puck, config);
  resolveCornerCollisions(puck, config, events);
  resolveStraightWallCollisions(puck, config, puckInGoal, events);
  settlePuckIfNearlyStationary(puck);

  return null;
}

function resolveStraightWallCollisions(
  puck: Body,
  config: ArenaConfig,
  puckInGoal: boolean,
  events?: PhysicsStepEvents,
) {
  // Left wall — position correction always; bounce only when moving into wall
  if (puck.position.x - puck.radius < 0) {
    const impact = Math.abs(puck.velocity.x);
    puck.position.x = puck.radius;
    if (puck.velocity.x < 0) {
      puck.velocity.x = -puck.velocity.x * config.restitution;
      recordWallCollision(puck.position, impact, events);
    }
  }

  // Right wall
  if (puck.position.x + puck.radius > config.width) {
    const impact = Math.abs(puck.velocity.x);
    puck.position.x = config.width - puck.radius;
    if (puck.velocity.x > 0) {
      puck.velocity.x = -puck.velocity.x * config.restitution;
      recordWallCollision(puck.position, impact, events);
    }
  }

  // Top wall (non-goal sections)
  if (puck.position.y - puck.radius < 0 && !puckInGoal) {
    const impact = Math.abs(puck.velocity.y);
    puck.position.y = puck.radius;
    if (puck.velocity.y < 0) {
      puck.velocity.y = -puck.velocity.y * config.restitution;
      recordWallCollision(puck.position, impact, events);
    }
  }

  // Bottom wall (non-goal sections)
  if (puck.position.y + puck.radius > config.height && !puckInGoal) {
    const impact = Math.abs(puck.velocity.y);
    puck.position.y = config.height - puck.radius;
    if (puck.velocity.y > 0) {
      puck.velocity.y = -puck.velocity.y * config.restitution;
      recordWallCollision(puck.position, impact, events);
    }
  }
}

/**
 * Snaps the puck out of the square pocket where two straight walls meet but
 * the rounded arc does not yet cover the puck center.
 */
function resolveGeometricCornerPockets(puck: Body, config: ArenaConfig) {
  const r = puck.radius;
  const pocketMargin = 0.2;
  const snapDist = config.cornerRadius + r;

  const pockets: Array<{ test: () => boolean; center: Vector2; escape: Vector2 }> =
    [
      {
        test: () =>
          puck.position.x <= r + pocketMargin &&
          puck.position.y <= r + pocketMargin,
        center: { x: config.cornerRadius, y: config.cornerRadius },
        escape: { x: 1, y: 1 },
      },
      {
        test: () =>
          puck.position.x >= config.width - r - pocketMargin &&
          puck.position.y <= r + pocketMargin,
        center: { x: config.width - config.cornerRadius, y: config.cornerRadius },
        escape: { x: -1, y: 1 },
      },
      {
        test: () =>
          puck.position.x <= r + pocketMargin &&
          puck.position.y >= config.height - r - pocketMargin,
        center: {
          x: config.cornerRadius,
          y: config.height - config.cornerRadius,
        },
        escape: { x: 1, y: -1 },
      },
      {
        test: () =>
          puck.position.x >= config.width - r - pocketMargin &&
          puck.position.y >= config.height - r - pocketMargin,
        center: {
          x: config.width - config.cornerRadius,
          y: config.height - config.cornerRadius,
        },
        escape: { x: -1, y: -1 },
      },
    ];

  for (const pocket of pockets) {
    if (!pocket.test()) {
      continue;
    }

    const escapeNormal = normalizeVector(pocket.escape);
    puck.position = addVectors(
      pocket.center,
      scaleVector(escapeNormal, snapDist),
    );
    break;
  }
}

function settlePuckIfNearlyStationary(puck: Body) {
  if (getVectorLength(puck.velocity) < PUCK_SLEEP_SPEED) {
    puck.velocity = { x: 0, y: 0 };
  }
}

/**
 * Resolves collisions with the rounded corner arcs.
 */
function resolveCornerCollisions(
  puck: Body,
  config: ArenaConfig,
  events?: PhysicsStepEvents,
) {
  const corners = getCornerArcs(config);

  for (const corner of corners) {
    const diff = subtractVectors(puck.position, corner.center);
    const dist = getVectorLength(diff);
    const minDist = config.cornerRadius + puck.radius;

    if (dist >= minDist) {
      continue;
    }

    const angle = Math.atan2(diff.y, diff.x);
    const normalizedAngle =
      ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const arcStart =
      ((corner.angleStart % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const arcEnd = (arcStart + Math.PI / 2) % (2 * Math.PI);

    let inArc: boolean;
    if (arcStart < arcEnd) {
      inArc = normalizedAngle >= arcStart && normalizedAngle <= arcEnd;
    } else {
      inArc = normalizedAngle >= arcStart || normalizedAngle <= arcEnd;
    }

    if (!inArc) {
      continue;
    }

    // Use the actual radial direction from the arc center to the puck
    // so the puck is pushed outward naturally instead of snapping to a
    // fixed diagonal that can land it inside an adjacent wall.
    const normal =
      dist > 0.001
        ? normalizeVector(diff)
        : normalizeVector(corner.escape);
    puck.position = addVectors(corner.center, scaleVector(normal, minDist));

    const velocityAlongNormal = dotVectors(puck.velocity, normal);
    if (velocityAlongNormal < 0) {
      puck.velocity = reflectVector(puck.velocity, normal);
      puck.velocity = scaleVector(puck.velocity, config.restitution);

      const impact = Math.abs(velocityAlongNormal);
      recordWallCollision(puck.position, impact, events);
    }
  }
}

// ---------------------------------------------------------------------------
// Impulse-based paddle collision
// ---------------------------------------------------------------------------

function resolvePaddleCollision(
  puck: Body,
  paddle: Body,
  side: Scorer,
  config: ArenaConfig,
): number | null {
  const difference = subtractVectors(puck.position, paddle.position);
  const distance = getVectorLength(difference);
  const minimumDistance = puck.radius + paddle.radius;

  if (distance >= minimumDistance) {
    return null;
  }

  // Collision normal (from paddle center to puck center)
  const normal =
    distance === 0
      ? { x: 0, y: side === 'player' ? -1 : 1 }
      : normalizeVector(difference);

  // Separate the bodies (push puck out of overlap)
  const overlap = minimumDistance - distance;
  puck.position = addVectors(
    puck.position,
    scaleVector(normal, overlap + 0.01),
  );

  // Relative velocity of puck w.r.t. paddle
  const relativeVelocity = subtractVectors(puck.velocity, paddle.velocity);
  const velocityAlongNormal = dotVectors(relativeVelocity, normal);

  // Only resolve if the puck is moving toward the paddle (or paddle is
  // actively pushing), otherwise they're already separating
  if (velocityAlongNormal > 0 && getVectorLength(paddle.velocity) < 4) {
    return null;
  }

  // Impulse-based collision with mass ratio
  // j = -(1 + e) * v_rel·n / (1/m_puck + 1/m_paddle)
  const inverseMassSum = 1 / config.puckMass + 1 / config.paddleMass;
  const restitution = config.restitution;
  const impulseScalar =
    -(1 + restitution) * velocityAlongNormal / inverseMassSum;

  // Apply impulse along the normal to the puck
  const impulse = scaleVector(normal, impulseScalar / config.puckMass);
  puck.velocity = addVectors(puck.velocity, impulse);

  // Tangent transfer — paddle's sideways motion imparts spin/curve
  const tangent = { x: -normal.y, y: normal.x };
  const paddleTangentSpeed = dotVectors(paddle.velocity, tangent);
  const tangentTransfer = paddleTangentSpeed * 0.6;
  puck.velocity = addVectors(
    puck.velocity,
    scaleVector(tangent, tangentTransfer),
  );

  // Enforce a minimum outgoing speed so gentle taps still propel the puck
  const outgoingSpeed = getVectorLength(puck.velocity);
  if (outgoingSpeed < config.minBounceSpeed) {
    const normalSpeed = dotVectors(puck.velocity, normal);
    const currentTangentSpeed = dotVectors(puck.velocity, tangent);

    // Boost the normal component to meet the minimum
    const boostedNormal = Math.max(
      Math.abs(normalSpeed),
      config.minBounceSpeed,
    );
    puck.velocity = addVectors(
      scaleVector(normal, boostedNormal * Math.sign(normalSpeed || 1)),
      scaleVector(tangent, currentTangentSpeed),
    );
  }

  return Math.abs(dotVectors(puck.velocity, normal));
}

// ---------------------------------------------------------------------------
// Paddle clamping
// ---------------------------------------------------------------------------

function keepPaddleInHalf(paddle: Body, side: Scorer, config: ArenaConfig) {
  paddle.position = clampPaddlePosition(paddle.position, side, config);
}

export function clampPaddlePosition(
  position: Vector2,
  side: Scorer,
  config: ArenaConfig,
): Vector2 {
  const minY =
    side === 'player'
      ? config.height / 2 + config.paddleRadius
      : config.paddleRadius;
  const maxY =
    side === 'player'
      ? config.height - config.paddleRadius
      : config.height / 2 - config.paddleRadius;

  return {
    x: clamp(
      position.x,
      config.paddleRadius,
      config.width - config.paddleRadius,
    ),
    y: clamp(position.y, minY, maxY),
  };
}
