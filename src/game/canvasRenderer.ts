import {
  ARENA_CONFIG,
  type ArenaConfig,
  type HockeyPhysicsState,
  type Scorer,
} from '../physics/airHockeyPhysics';
import {
  getWindTunnelDirection,
  type ArenaDefinition,
  type ArenaId,
} from '../physics/arenas';
import type { Vector2 } from '../physics/vector';

export type ArenaRenderState = {
  physics: HockeyPhysicsState;
  paused: boolean;
  winner: Scorer | null;
  arena?: ArenaDefinition;
  theme: RenderTheme;
};

export type RenderTheme = 'light' | 'dark';

type ArenaTheme = {
  background: [string, string];
  accent: string;
  secondary: string;
  goal: string;
  line: string;
  particle: string;
};

type Particle = {
  position: Vector2;
  velocity: Vector2;
  age: number;
  life: number;
  radius: number;
  color: string;
};

type GoalFlash = {
  age: number;
  life: number;
  scorer: Scorer;
  color: string;
};

const MAX_PARTICLES = 120;
const GOAL_PARTICLE_COUNT = 42;
let tableBackgroundCache: {
  key: string;
  fill: CanvasGradient;
} | null = null;

const ARENA_THEMES: Record<RenderTheme, Record<ArenaId, ArenaTheme>> = {
  light: {
    classic: {
      background: ['#f8fbff', '#e8f4f8'],
      accent: 'rgba(8, 145, 178, 0.82)',
      secondary: 'rgba(15, 23, 42, 0.34)',
      goal: 'rgba(8, 145, 178, 0.16)',
      line: 'rgba(15, 23, 42, 0.16)',
      particle: '#0891b2',
    },
    ice: {
      background: ['#f4fbff', '#dff3fb'],
      accent: 'rgba(14, 116, 144, 0.78)',
      secondary: 'rgba(56, 189, 248, 0.3)',
      goal: 'rgba(14, 116, 144, 0.14)',
      line: 'rgba(14, 116, 144, 0.18)',
      particle: '#0e7490',
    },
    gravity: {
      background: ['#fffaf1', '#f2edf7'],
      accent: 'rgba(180, 83, 9, 0.78)',
      secondary: 'rgba(14, 165, 233, 0.28)',
      goal: 'rgba(180, 83, 9, 0.13)',
      line: 'rgba(120, 53, 15, 0.16)',
      particle: '#b45309',
    },
    magnetic: {
      background: ['#f8f7ff', '#edf6ff'],
      accent: 'rgba(37, 99, 235, 0.76)',
      secondary: 'rgba(8, 145, 178, 0.28)',
      goal: 'rgba(37, 99, 235, 0.12)',
      line: 'rgba(37, 99, 235, 0.15)',
      particle: '#2563eb',
    },
    windTunnel: {
      background: ['#f7fff8', '#e6f7f3'],
      accent: 'rgba(15, 118, 110, 0.78)',
      secondary: 'rgba(8, 145, 178, 0.28)',
      goal: 'rgba(15, 118, 110, 0.13)',
      line: 'rgba(15, 118, 110, 0.16)',
      particle: '#0f766e',
    },
  },
  dark: {
    classic: {
      background: ['#111827', '#0f172a'],
      accent: 'rgba(34, 211, 238, 0.82)',
      secondary: 'rgba(148, 163, 184, 0.34)',
      goal: 'rgba(34, 211, 238, 0.13)',
      line: 'rgba(226, 232, 240, 0.14)',
      particle: '#22d3ee',
    },
    ice: {
      background: ['#0f2430', '#0f172a'],
      accent: 'rgba(56, 189, 248, 0.76)',
      secondary: 'rgba(125, 211, 252, 0.28)',
      goal: 'rgba(56, 189, 248, 0.13)',
      line: 'rgba(125, 211, 252, 0.16)',
      particle: '#38bdf8',
    },
    gravity: {
      background: ['#211827', '#111827'],
      accent: 'rgba(251, 146, 60, 0.76)',
      secondary: 'rgba(34, 211, 238, 0.24)',
      goal: 'rgba(251, 146, 60, 0.12)',
      line: 'rgba(251, 146, 60, 0.14)',
      particle: '#fb923c',
    },
    magnetic: {
      background: ['#101d38', '#0f172a'],
      accent: 'rgba(96, 165, 250, 0.78)',
      secondary: 'rgba(34, 211, 238, 0.25)',
      goal: 'rgba(96, 165, 250, 0.12)',
      line: 'rgba(96, 165, 250, 0.15)',
      particle: '#60a5fa',
    },
    windTunnel: {
      background: ['#0f2524', '#0f172a'],
      accent: 'rgba(45, 212, 191, 0.76)',
      secondary: 'rgba(34, 211, 238, 0.24)',
      goal: 'rgba(45, 212, 191, 0.12)',
      line: 'rgba(45, 212, 191, 0.14)',
      particle: '#2dd4bf',
    },
  },
};

export function createArenaRenderer(
  canvas: HTMLCanvasElement,
  config = ARENA_CONFIG,
) {
  const context = canvas.getContext('2d');

  if (!context) {
    throw new Error('Canvas 2D context is not available.');
  }

  const drawingContext: CanvasRenderingContext2D = context;
  const particles: Particle[] = [];
  const goalFlashes: GoalFlash[] = [];
  let shakeIntensity = 0;
  let previousRenderTime = performance.now() / 1000;

  function resizeCanvas() {
    const bounds = canvas.getBoundingClientRect();
    const pixelRatio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.floor(bounds.width * pixelRatio));
    const height = Math.max(1, Math.floor(bounds.height * pixelRatio));

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  function spawnGoalBurst(
    scorer: Scorer,
    arena?: ArenaDefinition,
    renderTheme: RenderTheme = 'light',
  ) {
    const renderConfig = arena?.config ?? config;
    const theme = getArenaTheme(arena, renderTheme);
    const y = scorer === 'player' ? 0 : renderConfig.height;
    const direction = scorer === 'player' ? 1 : -1;
    const centerX = renderConfig.width / 2;

    goalFlashes.length = Math.min(goalFlashes.length, 2);
    goalFlashes.push({
      age: 0,
      life: 0.52,
      scorer,
      color: theme.particle,
    });
    shakeIntensity = Math.max(shakeIntensity, 0.26);

    for (let index = 0; index < GOAL_PARTICLE_COUNT; index += 1) {
      const spread = (Math.random() - 0.5) * renderConfig.goalWidth * 1.25;
      const speed = 18 + Math.random() * 46;
      const angle = -Math.PI / 2 + Math.random() * Math.PI;

      particles.push({
        position: {
          x: centerX + spread,
          y,
        },
        velocity: {
          x: Math.cos(angle) * speed,
          y: Math.abs(Math.sin(angle)) * speed * direction,
        },
        age: 0,
        life: 0.34 + Math.random() * 0.38,
        radius: 0.55 + Math.random() * 1.2,
        color: Math.random() > 0.28 ? theme.particle : theme.secondary,
      });
    }

    trimParticles();
  }

  function addCollisionImpact(
    position: Vector2,
    impact: number,
    arena?: ArenaDefinition,
    renderTheme: RenderTheme = 'light',
  ) {
    const theme = getArenaTheme(arena, renderTheme);
    const intensity = Math.min(1, Math.max(0, (impact - 112) / 76));

    if (intensity <= 0) {
      return;
    }

    shakeIntensity = Math.max(shakeIntensity, intensity);

    for (let index = 0; index < 4 + intensity * 5; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 12 + Math.random() * 32 * intensity;

      particles.push({
        position: { ...position },
        velocity: {
          x: Math.cos(angle) * speed,
          y: Math.sin(angle) * speed,
        },
        age: 0,
        life: 0.14 + Math.random() * 0.16,
        radius: 0.34 + Math.random() * 0.66,
        color:
          Math.random() > 0.45
            ? theme.particle
            : renderTheme === 'dark'
              ? '#e2e8f0'
              : '#0f172a',
      });
    }

    trimParticles();
  }

  function render(state: ArenaRenderState) {
    resizeCanvas();

    const now = performance.now() / 1000;
    const deltaSeconds = Math.min(0.04, now - previousRenderTime);
    previousRenderTime = now;

    updateEffects(deltaSeconds);

    const renderConfig = state.arena?.config ?? config;
    const theme = getArenaTheme(state.arena, state.theme);
    const shakeOffset = createShakeOffset();

    clearTable(drawingContext, canvas, theme);

    drawingContext.save();
    drawingContext.translate(shakeOffset.x, shakeOffset.y);
    drawThemeDetails(
      drawingContext,
      canvas,
      renderConfig,
      state.arena,
      state.physics,
      now,
      state.theme,
    );
    drawTable(drawingContext, canvas, renderConfig, theme);
    drawGoals(drawingContext, canvas, renderConfig, theme);
    drawGoalFlashes(drawingContext, canvas, renderConfig, goalFlashes);
    drawMallet(
      drawingContext,
      canvas,
      renderConfig,
      state.physics.aiPaddle.position,
      state.physics.aiPaddle.radius,
      '#a78bfa',
      state.theme,
    );
    drawMallet(
      drawingContext,
      canvas,
      renderConfig,
      state.physics.playerPaddle.position,
      state.physics.playerPaddle.radius,
      '#22d3ee',
      state.theme,
    );
    drawPuck(
      drawingContext,
      canvas,
      renderConfig,
      state.physics.puck.position,
      state.physics.puck.radius,
      state.theme,
    );
    drawParticles(drawingContext, canvas, renderConfig, particles);
    drawingContext.restore();

    if (state.paused || state.winner) {
      drawOverlay(drawingContext, canvas, state.winner, state.theme);
    }
  }

  return { addCollisionImpact, render, spawnGoalBurst };

  function updateEffects(deltaSeconds: number) {
    shakeIntensity = Math.max(0, shakeIntensity - deltaSeconds * 2.8);

    for (const particle of particles) {
      particle.age += deltaSeconds;
      particle.position.x += particle.velocity.x * deltaSeconds;
      particle.position.y += particle.velocity.y * deltaSeconds;
      particle.velocity.x *= Math.pow(0.86, deltaSeconds * 60);
      particle.velocity.y *= Math.pow(0.86, deltaSeconds * 60);
    }

    for (const flash of goalFlashes) {
      flash.age += deltaSeconds;
    }

    removeExpired(particles);
    removeExpired(goalFlashes);
  }

  function createShakeOffset() {
    if (shakeIntensity <= 0.01) {
      return { x: 0, y: 0 };
    }

    const amount =
      shakeIntensity * Math.min(canvas.width, canvas.height) * 0.0028;

    return {
      x: (Math.random() - 0.5) * amount,
      y: (Math.random() - 0.5) * amount,
    };
  }

  function trimParticles() {
    if (particles.length > MAX_PARTICLES) {
      particles.splice(0, particles.length - MAX_PARTICLES);
    }
  }
}

function getArenaTheme(
  arena?: ArenaDefinition,
  renderTheme: RenderTheme = 'light',
) {
  return ARENA_THEMES[renderTheme][arena?.id ?? 'classic'];
}

function removeExpired(effects: Array<{ age: number; life: number }>) {
  for (let index = effects.length - 1; index >= 0; index -= 1) {
    if (effects[index].age >= effects[index].life) {
      effects.splice(index, 1);
    }
  }
}

function clearTable(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  theme: ArenaTheme,
) {
  const key = `${canvas.width}:${canvas.height}:${theme.background.join(':')}`;

  if (!tableBackgroundCache || tableBackgroundCache.key !== key) {
    const fill = context.createLinearGradient(
      0,
      0,
      canvas.width,
      canvas.height,
    );
    fill.addColorStop(0, theme.background[0]);
    fill.addColorStop(1, theme.background[1]);
    tableBackgroundCache = { key, fill };
  }

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = tableBackgroundCache.fill;
  context.fillRect(0, 0, canvas.width, canvas.height);
}

function drawThemeDetails(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  arena: ArenaDefinition | undefined,
  physics: HockeyPhysicsState,
  elapsedTime: number,
  renderTheme: RenderTheme,
) {
  const arenaId = arena?.id ?? 'classic';

  const border = toCanvas(canvas, config, { x: 0, y: 0 });
  const bottomRight = toCanvas(canvas, config, {
    x: config.width,
    y: config.height,
  });
  const scale = Math.min(canvas.width / config.width, canvas.height / config.height);
  const radius = config.cornerRadius * scale;

  context.save();
  // Clip to table rounded rectangle boundary
  roundedRect(
    context,
    border.x,
    border.y,
    bottomRight.x - border.x,
    bottomRight.y - border.y,
    radius,
  );
  context.clip();

  if (arenaId === 'ice') {
    drawIceStreaks(context, canvas, config, elapsedTime, renderTheme);
  } else if (arenaId === 'gravity') {
    drawGravityBands(context, canvas, config, elapsedTime, renderTheme);
  } else if (arenaId === 'magnetic') {
    drawMagneticField(context, canvas, config, elapsedTime, renderTheme);
  } else if (arenaId === 'windTunnel') {
    drawWindTunnelIndicators(context, canvas, config, physics, elapsedTime, renderTheme);
  } else {
    drawClassicGrid(context, canvas, config, renderTheme);
  }

  context.restore();
}

function drawWindTunnelIndicators(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  physics: HockeyPhysicsState,
  elapsedTime: number,
  renderTheme: RenderTheme,
) {
  const direction = getWindTunnelDirection(physics.arenaRuntime);
  const arrowWidth = toCanvasRadius(canvas, config, config.width * 0.045);
  const spacing = config.width / 7;
  const drift = (elapsedTime * 30 * direction) % spacing;

  context.save();
  context.strokeStyle =
    renderTheme === 'dark'
      ? 'rgba(153, 246, 228, 0.18)'
      : 'rgba(187, 247, 208, 0.18)';
  context.fillStyle =
    renderTheme === 'dark'
      ? 'rgba(45, 212, 191, 0.36)'
      : 'rgba(132, 204, 22, 0.42)';
  context.lineWidth = Math.max(2, toCanvasRadius(canvas, config, 0.3));

  for (let row = 0; row < 4; row += 1) {
    const yPhysics = config.height * (0.2 + row * 0.19);

    for (let index = -1; index < 8; index += 1) {
      const xPhysics = index * spacing + drift;
      const point = toCanvas(canvas, config, { x: xPhysics, y: yPhysics });
      drawWindArrow(context, point.x, point.y, arrowWidth, direction);
    }
  }

  context.restore();
}

function drawWindArrow(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  direction: -1 | 1,
) {
  const tail = width * 0.55 * direction;
  const head = width * 0.26;

  context.beginPath();
  context.moveTo(x - tail, y);
  context.lineTo(x + tail, y);
  context.stroke();

  context.beginPath();
  context.moveTo(x + tail, y);
  context.lineTo(x + tail - head * direction, y - head);
  context.lineTo(x + tail - head * direction, y + head);
  context.closePath();
  context.fill();
}

function drawClassicGrid(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  renderTheme: RenderTheme,
) {
  context.strokeStyle =
    renderTheme === 'dark'
      ? 'rgba(226, 232, 240, 0.08)'
      : 'rgba(15, 23, 42, 0.08)';
  context.lineWidth = 1;

  for (let x = 10; x < config.width; x += 10) {
    const start = toCanvas(canvas, config, { x, y: 0 });
    const end = toCanvas(canvas, config, { x, y: config.height });
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();
  }

  for (let y = 10; y < config.height; y += 10) {
    const start = toCanvas(canvas, config, { x: 0, y });
    const end = toCanvas(canvas, config, { x: config.width, y });
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();
  }
}

function drawIceStreaks(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  elapsedTime: number,
  renderTheme: RenderTheme,
) {
  context.strokeStyle =
    renderTheme === 'dark'
      ? 'rgba(125, 211, 252, 0.13)'
      : 'rgba(14, 116, 144, 0.12)';
  context.lineWidth = Math.max(1, toCanvasRadius(canvas, config, 0.2));

  for (let index = 0; index < 16; index += 1) {
    const y = ((index * 13 + elapsedTime * 12) % (config.height + 20)) - 10;
    const start = toCanvas(canvas, config, { x: -10, y });
    const end = toCanvas(canvas, config, { x: config.width + 10, y: y - config.height * 0.12 });
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();
  }
}

function drawGravityBands(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  elapsedTime: number,
  renderTheme: RenderTheme,
) {
  const spacing = config.width / 6;

  context.lineWidth = Math.max(2, toCanvasRadius(canvas, config, 0.4));

  for (let index = 0; index <= 6; index += 1) {
    const xPhysics = index * spacing;
    const start = toCanvas(canvas, config, { x: xPhysics, y: 0 });
    const end = toCanvas(canvas, config, { x: xPhysics, y: config.height });
    const alpha = 0.1 + Math.sin(elapsedTime * 2 + index) * 0.035;
    const gradient = context.createLinearGradient(start.x, start.y, end.x, end.y);
    gradient.addColorStop(
      0,
      renderTheme === 'dark'
        ? `rgba(251, 146, 60, ${alpha})`
        : `rgba(180, 83, 9, ${alpha})`,
    );
    gradient.addColorStop(
      1,
      renderTheme === 'dark' ? 'rgba(34, 211, 238, 0)' : 'rgba(14, 165, 233, 0)',
    );
    context.strokeStyle = gradient;
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();
  }
}

function drawMagneticField(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  elapsedTime: number,
  renderTheme: RenderTheme,
) {
  const center = toCanvas(canvas, config, {
    x: config.width / 2,
    y: config.height / 2,
  });
  const maxRadius = toCanvasRadius(canvas, config, config.width * 0.5);

  context.lineWidth = Math.max(1, toCanvasRadius(canvas, config, 0.2));

  for (let index = 0; index < 6; index += 1) {
    const radius =
      ((index / 6) * maxRadius + ((elapsedTime * 24) % (maxRadius / 6))) %
      maxRadius;
    context.strokeStyle =
      renderTheme === 'dark'
        ? `rgba(96, 165, 250, ${0.17 - index * 0.015})`
        : `rgba(37, 99, 235, ${0.16 - index * 0.015})`;
    context.beginPath();
    context.arc(center.x, center.y, radius, 0, Math.PI * 2);
    context.stroke();
  }

  context.strokeStyle =
    renderTheme === 'dark'
      ? 'rgba(34, 211, 238, 0.1)'
      : 'rgba(8, 145, 178, 0.1)';
  for (let index = 0; index < 8; index += 1) {
    const angle = (Math.PI * 2 * index) / 8 + elapsedTime * 0.14;
    context.beginPath();
    context.moveTo(center.x, center.y);
    context.lineTo(
      center.x + Math.cos(angle) * maxRadius,
      center.y + Math.sin(angle) * maxRadius,
    );
    context.stroke();
  }
}

function drawTable(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  theme: ArenaTheme,
) {
  const border = toCanvas(canvas, config, { x: 0, y: 0 });
  const bottomRight = toCanvas(canvas, config, {
    x: config.width,
    y: config.height,
  });
  const scale = Math.min(canvas.width / config.width, canvas.height / config.height);
  const radius = config.cornerRadius * scale;

  context.save();
  context.strokeStyle = theme.accent;
  context.lineWidth = Math.max(3, toCanvasRadius(canvas, config, 0.6));
  roundedRect(
    context,
    border.x,
    border.y,
    bottomRight.x - border.x,
    bottomRight.y - border.y,
    radius,
  );
  context.stroke();

  context.strokeStyle = theme.line;
  context.lineWidth = Math.max(1, toCanvasRadius(canvas, config, 0.3));
  drawWorldLine(
    context,
    canvas,
    config,
    { x: 0, y: config.height / 2 },
    { x: config.width, y: config.height / 2 },
  );

  const center = toCanvas(canvas, config, {
    x: config.width / 2,
    y: config.height / 2,
  });
  context.beginPath();
  context.arc(
    center.x,
    center.y,
    toCanvasRadius(canvas, config, 17),
    0,
    Math.PI * 2,
  );
  context.stroke();
  context.restore();
}

function drawGoals(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  theme: ArenaTheme,
) {
  const goalLeft = config.width / 2 - config.goalWidth / 2;
  const topGoal = toCanvas(canvas, config, { x: goalLeft, y: 0 });
  const bottomGoal = toCanvas(canvas, config, {
    x: goalLeft,
    y: config.height,
  });
  const goalWidth = toCanvasRadius(canvas, config, config.goalWidth);
  const goalHeight = Math.max(8, toCanvasRadius(canvas, config, 3.5));

  context.save();
  context.fillStyle = theme.goal;
  context.fillRect(topGoal.x, topGoal.y, goalWidth, goalHeight);
  context.fillRect(
    bottomGoal.x,
    bottomGoal.y - goalHeight,
    goalWidth,
    goalHeight,
  );
  context.restore();
}

function drawGoalFlashes(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  goalFlashes: GoalFlash[],
) {
  for (const flash of goalFlashes) {
    const progress = flash.age / flash.life;
    const y = flash.scorer === 'player' ? 0 : canvas.height;
    const gradient = context.createRadialGradient(
      canvas.width / 2,
      y,
      0,
      canvas.width / 2,
      y,
      canvas.width * 0.55,
    );

    gradient.addColorStop(0, hexToRgba(flash.color, 0.34 * (1 - progress)));
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');

    context.save();
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.restore();
  }
}

function drawMallet(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  position: Vector2,
  radius: number,
  color: string,
  renderTheme: RenderTheme,
) {
  const canvasPosition = toCanvas(canvas, config, position);
  const canvasRadius = toCanvasRadius(canvas, config, radius);

  context.save();
  context.lineWidth = Math.max(1, canvas.width * 0.002);
  context.beginPath();
  context.arc(canvasPosition.x, canvasPosition.y, canvasRadius, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();
  context.strokeStyle =
    renderTheme === 'dark'
      ? 'rgba(226, 232, 240, 0.18)'
      : 'rgba(15, 23, 42, 0.16)';
  context.stroke();

  context.beginPath();
  context.arc(
    canvasPosition.x,
    canvasPosition.y,
    canvasRadius * 0.46,
    0,
    Math.PI * 2,
  );
  context.fillStyle = 'rgba(255, 255, 255, 0.78)';
  context.fill();
  context.restore();
}

function drawPuck(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  position: Vector2,
  radius: number,
  renderTheme: RenderTheme,
) {
  const canvasPosition = toCanvas(canvas, config, position);
  const canvasRadius = toCanvasRadius(canvas, config, radius);

  context.save();
  context.lineWidth = Math.max(1, canvas.width * 0.0018);
  context.beginPath();
  context.arc(canvasPosition.x, canvasPosition.y, canvasRadius, 0, Math.PI * 2);
  context.fillStyle = renderTheme === 'dark' ? '#020617' : '#0f172a';
  context.fill();
  context.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  context.stroke();

  context.beginPath();
  context.arc(
    canvasPosition.x - canvasRadius * 0.22,
    canvasPosition.y - canvasRadius * 0.22,
    canvasRadius * 0.28,
    0,
    Math.PI * 2,
  );
  context.fillStyle = '#cbd5e1';
  context.fill();
  context.restore();
}

function drawParticles(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  particles: Particle[],
) {
  context.save();
  context.globalCompositeOperation = 'source-over';

  for (const particle of particles) {
    const progress = particle.age / particle.life;
    const position = toCanvas(canvas, config, particle.position);
    const radius = toCanvasRadius(canvas, config, particle.radius);

    context.globalAlpha = Math.max(0, 1 - progress);
    context.fillStyle = particle.color;
    context.beginPath();
    context.arc(position.x, position.y, radius, 0, Math.PI * 2);
    context.fill();
  }

  context.restore();
}

function drawOverlay(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  winner: Scorer | null,
  renderTheme: RenderTheme,
) {
  const title = winner
    ? `${winner === 'player' ? 'Player' : 'AI'} wins`
    : 'Paused';
  const subtitle = winner ? 'Match complete' : 'Press Resume to continue';
  const panelWidth = Math.min(canvas.width * 0.78, 460);
  const panelHeight = Math.max(104, canvas.height * 0.16);
  const panelX = canvas.width / 2 - panelWidth / 2;
  const panelY = canvas.height / 2 - panelHeight / 2;

  context.save();
  context.fillStyle =
    renderTheme === 'dark'
      ? 'rgba(15, 23, 42, 0.7)'
      : 'rgba(241, 245, 249, 0.68)';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle =
    renderTheme === 'dark'
      ? 'rgba(17, 24, 39, 0.94)'
      : 'rgba(255, 255, 255, 0.92)';
  context.strokeStyle =
    renderTheme === 'dark'
      ? 'rgba(148, 163, 184, 0.22)'
      : 'rgba(15, 23, 42, 0.14)';
  context.lineWidth = Math.max(1, canvas.width * 0.002);
  roundedRect(context, panelX, panelY, panelWidth, panelHeight, 8);
  context.fill();
  context.stroke();

  context.fillStyle =
    renderTheme === 'dark'
      ? 'rgba(203, 213, 225, 0.82)'
      : 'rgba(51, 65, 85, 0.78)';
  context.font = `800 ${Math.max(11, canvas.width * 0.018)}px Trebuchet MS, Verdana, sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(subtitle, canvas.width / 2, panelY + panelHeight * 0.32);

  context.fillStyle = renderTheme === 'dark' ? '#f8fafc' : '#0f172a';
  context.font = `900 ${Math.max(24, canvas.width * 0.052)}px Trebuchet MS, Verdana, sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(title, canvas.width / 2, panelY + panelHeight * 0.62);
  context.restore();
}

function drawWorldLine(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  start: Vector2,
  end: Vector2,
) {
  const canvasStart = toCanvas(canvas, config, start);
  const canvasEnd = toCanvas(canvas, config, end);

  context.beginPath();
  context.moveTo(canvasStart.x, canvasStart.y);
  context.lineTo(canvasEnd.x, canvasEnd.y);
  context.stroke();
}

function toCanvas(
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  position: Vector2,
): Vector2 {
  const scale = Math.min(canvas.width / config.width, canvas.height / config.height);
  const offsetX = (canvas.width - config.width * scale) / 2;
  const offsetY = (canvas.height - config.height * scale) / 2;
  return {
    x: offsetX + position.x * scale,
    y: offsetY + position.y * scale,
  };
}

function toCanvasRadius(
  canvas: HTMLCanvasElement,
  config: ArenaConfig,
  radius: number,
) {
  const scale = Math.min(canvas.width / config.width, canvas.height / config.height);
  return radius * scale;
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(
    x + width,
    y + height,
    x + width - radius,
    y + height,
  );
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
}

function hexToRgba(hex: string, alpha: number) {
  const normalized = hex.replace('#', '');
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);

  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}
