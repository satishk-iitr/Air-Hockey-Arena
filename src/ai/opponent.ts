import {
  ARENA_CONFIG,
  type ArenaConfig,
  type HockeyPhysicsState,
} from '../physics/airHockeyPhysics';
import { getVectorLength, type Vector2 } from '../physics/vector';
import { clamp } from '../utils/clamp';
import type { ArenaDefinition } from '../physics/arenas';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type AiDifficulty = 'easy' | 'medium' | 'hard';

export type AiState = 'defend' | 'intercept' | 'attack';

export type AiMove = {
  target: Vector2;
  maxSpeed: number;
};

export type AiMoveOptions = {
  stalledSeconds?: number;
};

const STALL_RECOVERY_START_SECONDS = 0.75;
const STALL_RECOVERY_PHASE_SECONDS = 0.42;

// ---------------------------------------------------------------------------
// Difficulty profiles
// ---------------------------------------------------------------------------

export type AiDifficultyProfile = {
  label: string;
  /** Maximum paddle speed (world-units / second). */
  maxSpeed: number;
  /** How closely the AI tracks the puck's X position (0–1). */
  reactionFactor: number;
  /** How far the AI advances toward the puck during intercept (0–1). */
  advanceFactor: number;
  /** Positioning error magnitude (world-units). */
  aimError: number;
  /** Puck speed threshold below which AI commits to attack. */
  attackThreshold: number;
  /** Defensive resting Y position as a fraction of arena height. */
  homeY: number;
};

export const AI_DIFFICULTY_PROFILES: Record<
  AiDifficulty,
  AiDifficultyProfile
> = {
  easy: {
    label: 'Easy',
    maxSpeed: 46,
    reactionFactor: 0.5,
    advanceFactor: 0.4,
    aimError: 12,
    attackThreshold: 20,
    homeY: 0.18,
  },
  medium: {
    label: 'Medium',
    maxSpeed: 66,
    reactionFactor: 0.75,
    advanceFactor: 0.65,
    aimError: 5,
    attackThreshold: 35,
    homeY: 0.22,
  },
  hard: {
    label: 'Hard',
    maxSpeed: 100,
    reactionFactor: 0.95,
    advanceFactor: 0.85,
    aimError: 1.5,
    attackThreshold: 50,
    homeY: 0.25,
  },
};

// ---------------------------------------------------------------------------
// State classification
// ---------------------------------------------------------------------------

/**
 * Determines the AI's behavioural state based on puck position and velocity.
 *
 * - **attack**: puck is in AI half (or just across center within reach) AND
 *   slow enough to strike.
 * - **intercept**: puck is heading toward AI or is in AI half but too fast to
 *   attack directly.
 * - **defend**: puck is in the player half and moving away from the AI.
 */
export function classifyAiState(
  state: HockeyPhysicsState,
  profile: AiDifficultyProfile,
  config: ArenaConfig,
): AiState {
  const puck = state.puck;
  const puckSpeed = getVectorLength(puck.velocity);
  const centerY = config.height / 2;
  const puckInAiHalf = puck.position.y < centerY;
  const puckNearCenter =
    puck.position.y < centerY + config.puckRadius + config.paddleRadius;
  const puckMovingTowardAi = puck.velocity.y < 0;

  // Attack: puck is reachable (in AI half or just past center) and slow
  if ((puckInAiHalf || puckNearCenter) && puckSpeed < profile.attackThreshold) {
    return 'attack';
  }

  // Intercept: puck is heading toward AI or is in AI half
  if (puckMovingTowardAi || puckInAiHalf) {
    return 'intercept';
  }

  // Defend: puck is in player half and moving away
  return 'defend';
}

// ---------------------------------------------------------------------------
// Arena-force compensation
// ---------------------------------------------------------------------------

/**
 * Estimates the lateral (X) bias from arena forces so the AI can compensate.
 * This is a simple heuristic — not a full trajectory simulation.
 */
function estimateArenaXBias(
  arena: ArenaDefinition | undefined,
  state: HockeyPhysicsState,
  config: ArenaConfig,
): number {
  if (!arena || arena.forces.length === 0) {
    return 0;
  }

  // Sample the aggregate force at the puck's current position
  const sampleForce = arena.forces.reduce(
    (acc, force) => {
      const f = force({
        puckPosition: state.puck.position,
        puckVelocity: state.puck.velocity,
        config,
        deltaSeconds: 0.016,
        runtime: state.arenaRuntime,
      });
      return { x: acc.x + f.x, y: acc.y + f.y };
    },
    { x: 0, y: 0 },
  );

  // Return a proportional X bias (scaled to ~0.5s of force effect)
  return sampleForce.x * 0.5;
}

// ---------------------------------------------------------------------------
// Deterministic error (stable per-frame, avoids jitter)
// ---------------------------------------------------------------------------

function getDeterministicError(puck: Vector2, magnitude: number): number {
  return Math.sin(puck.y * 0.31 + puck.x * 0.17) * magnitude;
}

// ---------------------------------------------------------------------------
// Target computation for each state
// ---------------------------------------------------------------------------

function computeDefendTarget(
  profile: AiDifficultyProfile,
  puckX: number,
  config: ArenaConfig,
): AiMove {
  const centerX = config.width / 2;
  // Loosely track puck X from the home row
  const targetX =
    centerX + (puckX - centerX) * profile.reactionFactor * 0.5;

  return {
    target: {
      x: targetX,
      y: config.height * profile.homeY,
    },
    maxSpeed: profile.maxSpeed * 0.65,
  };
}

function computeInterceptTarget(
  state: HockeyPhysicsState,
  profile: AiDifficultyProfile,
  config: ArenaConfig,
  arenaXBias: number,
): AiMove {
  const puck = state.puck;
  const centerX = config.width / 2;
  const homeY = config.height * profile.homeY;

  // Track puck X with reaction factor + arena compensation
  const error = getDeterministicError(puck.position, profile.aimError);
  const targetX =
    centerX +
    (puck.position.x - centerX) * profile.reactionFactor +
    arenaXBias * profile.reactionFactor +
    error;

  // Advance toward puck Y proportionally
  const puckY = puck.position.y;
  const targetY = homeY + (puckY - homeY) * profile.advanceFactor;

  return {
    target: {
      x: clamp(targetX, config.paddleRadius, config.width - config.paddleRadius),
      y: clampAiPaddleY(targetY, config),
    },
    maxSpeed: profile.maxSpeed,
  };
}

function computeAttackTarget(
  state: HockeyPhysicsState,
  profile: AiDifficultyProfile,
  config: ArenaConfig,
  arenaXBias: number,
): AiMove {
  const puck = state.puck;
  const centerX = config.width / 2;

  // Aim at the puck's X with reaction + arena compensation + error
  const error = getDeterministicError(puck.position, profile.aimError);
  const targetX =
    centerX +
    (puck.position.x - centerX) * profile.reactionFactor +
    arenaXBias * profile.reactionFactor * 0.5 +
    error;

  // Target a position *past* the puck (toward the player goal) so the paddle
  // drives through it. The overshoot is the combined radii so collision is
  // guaranteed when the paddle reaches the puck.
  const strikeOvershoot = config.paddleRadius + config.puckRadius;
  const targetY = puck.position.y + strikeOvershoot;

  return {
    target: {
      x: clamp(targetX, config.paddleRadius, config.width - config.paddleRadius),
      y: clampAiPaddleY(targetY, config),
    },
    maxSpeed: profile.maxSpeed,
  };
}

function computeStallRecoveryTarget(
  state: HockeyPhysicsState,
  profile: AiDifficultyProfile,
  config: ArenaConfig,
  stalledSeconds: number,
): AiMove {
  const puck = state.puck;
  const centerX = config.width / 2;
  const minimumDistance = config.paddleRadius + config.puckRadius;
  const windupPhase =
    Math.floor(stalledSeconds / STALL_RECOVERY_PHASE_SECONDS) % 2 === 0;
  const lateralNudge = getDeterministicError(puck.position, profile.aimError);
  const targetX =
    centerX + (puck.position.x - centerX) * profile.reactionFactor + lateralNudge;
  const targetY = windupPhase
    ? puck.position.y - minimumDistance * 0.9
    : puck.position.y + minimumDistance * 1.2;

  return {
    target: {
      x: clamp(targetX, config.paddleRadius, config.width - config.paddleRadius),
      y: clampAiPaddleY(targetY, config),
    },
    maxSpeed: profile.maxSpeed,
  };
}

function canAiReachStalledPuck(state: HockeyPhysicsState, config: ArenaConfig) {
  const reachableY =
    config.height / 2 + config.paddleRadius + config.puckRadius;

  return state.puck.position.y <= reachableY;
}

// ---------------------------------------------------------------------------
// Paddle Y clamping (AI stays in its half)
// ---------------------------------------------------------------------------

function clampAiPaddleY(y: number, config: ArenaConfig): number {
  return clamp(y, config.paddleRadius, config.height / 2 - config.paddleRadius);
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

/**
 * Computes the AI's desired paddle target for a single frame.
 *
 * The AI uses a 3-state model:
 * - **defend** — patrol home row, loosely tracking puck X
 * - **intercept** — advance toward puck position proportionally
 * - **attack** — drive through the puck toward the player goal
 *
 * The function is pure (no side effects, no internal timers). Arena forces
 * are sampled to bias the intercept/attack X position so the AI compensates
 * for wind, gravity, and magnetism.
 */
export function createOpponentMove(
  state: HockeyPhysicsState,
  difficulty: AiDifficulty,
  configOrArena: ArenaConfig | ArenaDefinition = ARENA_CONFIG,
  options: AiMoveOptions = {},
): AiMove {
  const isArena =
    typeof configOrArena === 'object' && 'forces' in configOrArena;
  const arena: ArenaDefinition | undefined = isArena
    ? (configOrArena as ArenaDefinition)
    : undefined;
  const config: ArenaConfig = isArena
    ? (configOrArena as ArenaDefinition).config
    : (configOrArena as ArenaConfig);

  const profile = AI_DIFFICULTY_PROFILES[difficulty];
  const aiState = classifyAiState(state, profile, config);
  const arenaXBias = estimateArenaXBias(arena, state, config);

  if (
    (options.stalledSeconds ?? 0) >= STALL_RECOVERY_START_SECONDS &&
    canAiReachStalledPuck(state, config)
  ) {
    return computeStallRecoveryTarget(
      state,
      profile,
      config,
      options.stalledSeconds ?? 0,
    );
  }

  switch (aiState) {
    case 'defend':
      return computeDefendTarget(profile, state.puck.position.x, config);

    case 'intercept':
      return computeInterceptTarget(state, profile, config, arenaXBias);

    case 'attack':
      return computeAttackTarget(state, profile, config, arenaXBias);
  }
}
