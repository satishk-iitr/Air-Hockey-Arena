import { useCallback, useEffect, useRef, useState } from 'react';
import { createOpponentMove, type AiDifficulty } from '../../ai/opponent';
import {
  createArenaRenderer,
  type RenderTheme,
} from '../../game/canvasRenderer';
import {
  createDeadlockTracker,
  nextFaceoffServeDirection,
  performFaceoffReset,
  resetDeadlockTracker,
  updateDeadlockTracker,
} from '../../game/deadlock';
import { gameSound } from '../../game/soundEffects';
import { useAnimationFrame } from '../../hooks/useAnimationFrame';
import {
  ARENA_CONFIG,
  clampPaddlePosition,
  createInitialPhysicsState,
  movePaddleTargetByCanvasMovement,
  moveAiPaddle,
  movePaddleToward,
  resetPuck,
  stepPhysics,
  worldFromCanvasPoint,
  type HockeyPhysicsState,
  type PhysicsStepEvents,
  type Scorer,
} from '../../physics/airHockeyPhysics';
import { getArenaDefinition, type ArenaId } from '../../physics/arenas';

type GameCanvasProps = {
  paused: boolean;
  winner: Scorer | null;
  resetKey: number;
  difficulty: AiDifficulty;
  arenaId: ArenaId;
  theme: RenderTheme;
  onScore: (scorer: Scorer) => void;
};

export function GameCanvas({
  paused,
  winner,
  resetKey,
  difficulty,
  arenaId,
  theme,
  onScore,
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<ReturnType<typeof createArenaRenderer> | null>(
    null,
  );
  const physicsRef = useRef<HockeyPhysicsState>(createInitialPhysicsState());
  const playerTargetRef = useRef({
    x: ARENA_CONFIG.width / 2,
    y: ARENA_CONFIG.height * 0.78,
  });
  const previousTimeRef = useRef(0);
  const pausedRef = useRef(paused);
  const winnerRef = useRef(winner);
  const difficultyRef = useRef(difficulty);
  const arenaRef = useRef(getArenaDefinition(arenaId));
  const themeRef = useRef(theme);
  const scoreHandlerRef = useRef(onScore);
  const deadlockTrackerRef = useRef(createDeadlockTracker());
  const nextFaceoffServeRef = useRef<Scorer>('player');
  const faceoffNoticeTimeoutRef = useRef<number | null>(null);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [faceoffNoticeVisible, setFaceoffNoticeVisible] = useState(false);

  const showFaceoffNotice = useCallback(() => {
    setFaceoffNoticeVisible(true);

    if (faceoffNoticeTimeoutRef.current) {
      window.clearTimeout(faceoffNoticeTimeoutRef.current);
    }

    faceoffNoticeTimeoutRef.current = window.setTimeout(() => {
      setFaceoffNoticeVisible(false);
      faceoffNoticeTimeoutRef.current = null;
    }, 1100);
  }, []);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    winnerRef.current = winner;
  }, [winner]);

  useEffect(() => {
    difficultyRef.current = difficulty;
  }, [difficulty]);

  useEffect(() => {
    arenaRef.current = getArenaDefinition(arenaId);
  }, [arenaId]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    scoreHandlerRef.current = onScore;
  }, [onScore]);

  useEffect(() => {
    physicsRef.current = createInitialPhysicsState();
    resetPuck(physicsRef.current, 'player', arenaRef.current.config);
    playerTargetRef.current = clampPaddlePosition(
      {
        x: arenaRef.current.config.width / 2,
        y: arenaRef.current.config.height * 0.78,
      },
      'player',
      arenaRef.current.config,
    );
    resetDeadlockTracker(deadlockTrackerRef.current);
    previousTimeRef.current = 0;
  }, [resetKey]);

  useEffect(() => {
    return () => {
      if (faceoffNoticeTimeoutRef.current) {
        window.clearTimeout(faceoffNoticeTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const activeCanvas = canvas;
    rendererRef.current = createArenaRenderer(activeCanvas);

    function updatePlayerTarget(event: PointerEvent) {
      const bounds = activeCanvas.getBoundingClientRect();
      const config = arenaRef.current.config;

      playerTargetRef.current = clampPaddlePosition(
        worldFromCanvasPoint(
          {
            x: event.clientX - bounds.left,
            y: event.clientY - bounds.top,
          },
          {
            x: bounds.width,
            y: bounds.height,
          },
          config,
        ),
        'player',
        config,
      );
    }

    function updatePlayerTargetFromMovement(event: PointerEvent) {
      const bounds = activeCanvas.getBoundingClientRect();
      const config = arenaRef.current.config;

      playerTargetRef.current = movePaddleTargetByCanvasMovement(
        playerTargetRef.current,
        {
          x: event.movementX,
          y: event.movementY,
        },
        {
          x: bounds.width,
          y: bounds.height,
        },
        'player',
        config,
      );
    }

    function handlePointerMove(event: PointerEvent) {
      if (document.pointerLockElement === activeCanvas) {
        updatePlayerTargetFromMovement(event);
        return;
      }

      updatePlayerTarget(event);
    }

    function handlePointerDown(event: PointerEvent) {
      gameSound.unlock();
      updatePlayerTarget(event);

      try {
        activeCanvas.requestPointerLock();
      } catch {
        setPointerLocked(false);
      }
    }

    function handlePointerLockChange() {
      setPointerLocked(document.pointerLockElement === activeCanvas);
    }

    activeCanvas.addEventListener('pointermove', handlePointerMove);
    activeCanvas.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('pointerlockchange', handlePointerLockChange);

    return () => {
      if (document.pointerLockElement === activeCanvas) {
        document.exitPointerLock();
      }

      activeCanvas.removeEventListener('pointermove', handlePointerMove);
      activeCanvas.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener(
        'pointerlockchange',
        handlePointerLockChange,
      );
      rendererRef.current = null;
    };
  }, []);

  useAnimationFrame((elapsedTime) => {
    const renderer = rendererRef.current;

    if (!renderer) {
      return;
    }

    const deltaSeconds = Math.min(
      0.024,
      (elapsedTime - previousTimeRef.current) / 1000 || 0,
    );
    previousTimeRef.current = elapsedTime;

    if (!pausedRef.current && !winnerRef.current) {
      movePaddleToward(
        physicsRef.current.playerPaddle,
        playerTargetRef.current,
        'player',
        deltaSeconds,
        arenaRef.current.config,
      );
      const aiMove = createOpponentMove(
        physicsRef.current,
        difficultyRef.current,
        arenaRef.current,
        {
          stalledSeconds: deadlockTrackerRef.current.stalledSeconds,
        },
      );
      moveAiPaddle(
        physicsRef.current.aiPaddle,
        aiMove.target,
        deltaSeconds,
        aiMove.maxSpeed,
        arenaRef.current.config,
      );

      const physicsEvents: PhysicsStepEvents = { collisions: [] };
      const scorer = stepPhysics(
        physicsRef.current,
        deltaSeconds,
        arenaRef.current,
        physicsEvents,
      );

      for (const collision of physicsEvents.collisions) {
        renderer.addCollisionImpact(
          collision.position,
          collision.impact,
          arenaRef.current,
          themeRef.current,
        );

        if (collision.kind === 'paddle') {
          gameSound.playPaddleHit(collision.impact, elapsedTime);
        } else {
          gameSound.playWallBounce(collision.impact, elapsedTime);
        }
      }

      if (scorer) {
        resetDeadlockTracker(deadlockTrackerRef.current);
        renderer.spawnGoalBurst(scorer, arenaRef.current, themeRef.current);
        gameSound.playGoal(scorer);
        scoreHandlerRef.current(scorer);
        resetPuck(
          physicsRef.current,
          scorer === 'player' ? 'ai' : 'player',
          arenaRef.current.config,
        );
      } else {
        const deadlockStatus = updateDeadlockTracker(
          deadlockTrackerRef.current,
          physicsRef.current,
          deltaSeconds,
        );

        if (deadlockStatus.shouldFaceoffReset) {
          performFaceoffReset(
            physicsRef.current,
            nextFaceoffServeRef.current,
            arenaRef.current.config,
          );
          nextFaceoffServeRef.current = nextFaceoffServeDirection(
            nextFaceoffServeRef.current,
          );
          resetDeadlockTracker(deadlockTrackerRef.current);
          showFaceoffNotice();
        }
      }
    }

    renderer.render({
      physics: physicsRef.current,
      paused: pausedRef.current,
      winner: winnerRef.current,
      arena: arenaRef.current,
      theme: themeRef.current,
    });
  });

  return (
    <div className="game-canvas-shell">
      <canvas
        aria-label="Air hockey table. Click to lock cursor control."
        className="game-canvas"
        ref={canvasRef}
      />
      <div className={pointerLocked ? 'pointer-hint locked' : 'pointer-hint'}>
        {pointerLocked
          ? 'Pointer locked - press Esc to release'
          : 'Click arena to lock cursor'}
      </div>
      {faceoffNoticeVisible ? (
        <div className="faceoff-notice" role="status" aria-live="polite">
          Faceoff Reset
        </div>
      ) : null}
    </div>
  );
}
