import { ARENA_CONFIG, type ArenaConfig } from './airHockeyPhysics';
import type { Vector2 } from './vector';

export type ArenaId = 'classic' | 'ice' | 'gravity' | 'magnetic' | 'windTunnel';

export type WindTunnelState = {
  direction: -1 | 1;
  elapsedSeconds: number;
  nextChangeSeconds: number;
  seed: number;
};

export type ArenaRuntimeState = {
  windTunnel?: WindTunnelState;
};

export type ArenaForceContext = {
  puckPosition: Vector2;
  puckVelocity: Vector2;
  config: ArenaConfig;
  deltaSeconds: number;
  runtime: ArenaRuntimeState;
};

export type ArenaForce = (context: ArenaForceContext) => Vector2;

export type ArenaDefinition = {
  id: ArenaId;
  label: string;
  summary: string;
  config: ArenaConfig;
  forces: ArenaForce[];
  updateRuntime?: (runtime: ArenaRuntimeState, deltaSeconds: number) => void;
};

const ICE_CONFIG: ArenaConfig = {
  ...ARENA_CONFIG,
  friction: 0.998,
  maxPuckSpeed: 188,
  minBounceSpeed: 46,
};

const WIND_FORCE = 34;
const WIND_INITIAL_INTERVAL = 3.2;
const WIND_MIN_INTERVAL = 2.6;
const WIND_INTERVAL_RANGE = 2.1;

export const ARENAS: Record<ArenaId, ArenaDefinition> = {
  classic: {
    id: 'classic',
    label: 'Classic',
    summary: 'Balanced speed and control',
    config: ARENA_CONFIG,
    forces: [],
  },
  ice: {
    id: 'ice',
    label: 'Ice',
    summary: 'Reduced friction, faster puck',
    config: ICE_CONFIG,
    forces: [],
  },
  gravity: {
    id: 'gravity',
    label: 'Gravity',
    summary: 'Constant downward force',
    config: ARENA_CONFIG,
    forces: [
      () => ({
        x: 0,
        y: 58,
      }),
    ],
  },
  magnetic: {
    id: 'magnetic',
    label: 'Magnetic',
    summary: 'Puck pulled toward center',
    config: ARENA_CONFIG,
    forces: [
      ({ puckPosition, config }) => ({
        x: (config.width / 2 - puckPosition.x) * 1.55,
        y: (config.height / 2 - puckPosition.y) * 1.55,
      }),
    ],
  },
  windTunnel: {
    id: 'windTunnel',
    label: 'Wind Tunnel',
    summary: 'Side winds shift every few seconds',
    config: ARENA_CONFIG,
    updateRuntime: updateWindTunnelRuntime,
    forces: [
      ({ runtime }) => ({
        x: (runtime.windTunnel?.direction ?? 1) * WIND_FORCE,
        y: 0,
      }),
    ],
  },
};

export const ARENA_OPTIONS = Object.values(ARENAS);

export const DEFAULT_ARENA_ID: ArenaId = 'classic';

export function getArenaDefinition(arenaId: ArenaId) {
  return ARENAS[arenaId];
}

export function getWindTunnelDirection(runtime: ArenaRuntimeState) {
  return runtime.windTunnel?.direction ?? 1;
}

function updateWindTunnelRuntime(
  runtime: ArenaRuntimeState,
  deltaSeconds: number,
) {
  const windState = runtime.windTunnel ?? createInitialWindTunnelState();

  windState.elapsedSeconds += deltaSeconds;

  if (windState.elapsedSeconds >= windState.nextChangeSeconds) {
    const nextSeed = nextRandomSeed(windState.seed);
    const intervalSeed = nextRandomSeed(nextSeed);
    const proposedDirection: -1 | 1 = nextSeed / 0x100000000 < 0.5 ? -1 : 1;

    windState.direction =
      proposedDirection === windState.direction
        ? invertWindDirection(windState.direction)
        : proposedDirection;
    windState.seed = intervalSeed;
    windState.elapsedSeconds = 0;
    windState.nextChangeSeconds =
      WIND_MIN_INTERVAL + (intervalSeed / 0x100000000) * WIND_INTERVAL_RANGE;
  }

  runtime.windTunnel = windState;
}

function createInitialWindTunnelState(): WindTunnelState {
  return {
    direction: 1,
    elapsedSeconds: 0,
    nextChangeSeconds: WIND_INITIAL_INTERVAL,
    seed: 0x9e3779b9,
  };
}

function nextRandomSeed(seed: number) {
  return (seed * 1664525 + 1013904223) >>> 0;
}

function invertWindDirection(direction: -1 | 1): -1 | 1 {
  return direction === 1 ? -1 : 1;
}
