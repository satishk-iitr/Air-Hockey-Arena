import {
  resetPuck,
  type ArenaConfig,
  type HockeyPhysicsState,
  type Scorer,
} from '../physics/airHockeyPhysics';
import { getVectorLength } from '../physics/vector';

export const STALLED_PUCK_SPEED = 2.2;
export const FACE_OFF_RESET_SECONDS = 5.5;

export type DeadlockTracker = {
  stalledSeconds: number;
};

export type DeadlockStatus = {
  stalledSeconds: number;
  shouldFaceoffReset: boolean;
};

export function createDeadlockTracker(): DeadlockTracker {
  return {
    stalledSeconds: 0,
  };
}

export function resetDeadlockTracker(tracker: DeadlockTracker) {
  tracker.stalledSeconds = 0;
}

export function updateDeadlockTracker(
  tracker: DeadlockTracker,
  state: HockeyPhysicsState,
  deltaSeconds: number,
): DeadlockStatus {
  const puckSpeed = getVectorLength(state.puck.velocity);

  if (puckSpeed > STALLED_PUCK_SPEED) {
    resetDeadlockTracker(tracker);
  } else {
    tracker.stalledSeconds += deltaSeconds;
  }

  return {
    stalledSeconds: tracker.stalledSeconds,
    shouldFaceoffReset: tracker.stalledSeconds >= FACE_OFF_RESET_SECONDS,
  };
}

export function performFaceoffReset(
  state: HockeyPhysicsState,
  serveDirection: Scorer,
  config: ArenaConfig,
) {
  resetPuck(state, serveDirection, config);
}

export function nextFaceoffServeDirection(current: Scorer): Scorer {
  return current === 'player' ? 'ai' : 'player';
}
