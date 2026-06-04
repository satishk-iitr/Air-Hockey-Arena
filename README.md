# Air Hockey Arena

Browser-based air hockey built with **React 19**, **TypeScript**, and **Vite 7**. Gameplay runs on a custom **canvas** physics and rendering layer, with no game engine, so match logic, collisions, and visuals stay explicit and testable.

## Features

- Real-time canvas air hockey with pointer lock and mouse fallback
- **Best-of-3 match**: first to **3 goals** per set, first to **2 sets** wins the match
- Scoreboard with set indicators, set-transition overlay, and match win panel
- **Five arenas** with distinct physics: Classic, Ice, Gravity, Magnetic, and Wind Tunnel
- **AI difficulty**: Easy, Medium, and Hard
- **Quick settings** bar for arena, difficulty, and theme
- **Themes**: System, Light, and Dark, persisted in `localStorage`
- **Fullscreen** on the game shell, so scoreboard, settings, and arena scale together
- Synthesized Web Audio sound effects with mute toggle
- Automated tests for arenas, corner physics, AI behavior, and match state

## How To Play

1. Click inside the arena to lock the pointer.
2. Move the mouse to control the player paddle in the bottom half.
3. Press `Esc` to release pointer lock.
4. Score on the AI goal and defend your own.

## Controls

| Control | Action |
|--------|--------|
| Sound | Toggle effects |
| Fullscreen | Enter or exit fullscreen on the game shell |
| Pause | Pause or resume, disabled during set transition or after match end |
| Restart | Reset the current match |

## Quick Settings

| Group | Effect |
|-------|--------|
| Arena | Switches arena mechanics and restarts the match |
| Difficulty | Changes AI profile and restarts the match |
| Theme | System, Light, or Dark; applies immediately without restarting |

Gameplay pauses automatically during set transitions and when the match winner overlay is shown.

## Match Format

| Rule | Value |
|------|--------|
| Goals to win a set | 3 (`GOALS_PER_SET`) |
| Sets to win the match | 2 (`WINNING_SETS`) |
| Structure | Best of 3 sets |

After a set ends, a short transition panel appears for about 2.2 seconds before the next set. The win panel offers **Play Again** to restart the full match.

## Arenas

Definitions live in `src/physics/arenas.ts`. Each arena provides a label, summary, `ArenaConfig`, optional force functions, and optional runtime updates.

| Arena | Behavior |
|-------|----------|
| Classic | Baseline friction and speed |
| Ice | Lower friction and higher max puck speed |
| Gravity | Constant downward force on the puck |
| Magnetic | Attraction toward table center |
| Wind Tunnel | Periodic side wind; direction changes on an interval; canvas shows wind indicators |

Arena forces are applied inside the physics step. Arena-specific logic does not leak into the React game loop.

## Physics

Core simulation: `src/physics/airHockeyPhysics.ts`

- Fixed sub-stepping, about 480 Hz and capped per frame, for stable collisions
- Impulse-based paddle hits with mass ratio and minimum outgoing speed
- Rounded corners plus geometric pocket correction so the puck does not trap in square corners
- Approach-only straight-wall bounces, so velocity does not flip when already moving away
- Sleep threshold for very low puck speed to stop corner micro-bounces
- Speed-dependent friction and light quadratic drag
- Collision events (`paddle` / `wall`) for sound and visual effects only; outcomes are not driven by the renderer
- Code-level internal letterboxing/pillarboxing and uniform scaling, ensuring visual representation matches physics boundaries 1:1 on any screen aspect ratio or window size

## AI

Logic: [opponent.ts](file:///c:/Users/MY%20%20%20PC/OneDrive%20-%20iitr.ac.in/Documents/Air%20Hockey/Air%20Hockey%20Arena/src/ai/opponent.ts)

AI behavior is driven by a 3-state Finite State Machine:
- **Defend**: Patrols behind the center line, tracking puck X position loosely at a reduced speed when the puck is in the player half.
- **Intercept**: Moves at full speed to intercept the puck as it enters the AI half, forecasting its path.
- **Attack**: Commits to driving *through* the puck (applying overshoot behind it) if the puck is slow/reachable in the AI half.

Difficulty profiles (Easy, Medium, Hard) configure parameters such as `maxSpeed`, `reactionFactor`, `advanceFactor`, `aimError`, `attackThreshold`, and `homeY`.

The AI is also **arena-force aware**, applying horizontal bias calculations to compensate for lateral wind in the Wind Tunnel arena and magnetic forces in the Magnetic arena, ensuring fair and consistent gameplay across all layouts.

## Theme System

- Preference key: `air-hockey-theme` with `system`, `light`, or `dark`
- Resolved theme is applied through `document.documentElement.dataset.theme` and `colorScheme`
- Canvas renderer receives the resolved theme for table and overlay colors

## Project Structure

```text
Air Hockey Arena/
  src/
    ai/                    AI profiles, createOpponentMove, tests
    components/
      LandingPage.tsx      Page shell and header
      LandingPage.css      Layout, themes, fullscreen styles
      game/
        AirHockeyGame.tsx  Scoreboard, quick settings, match UI
        GameCanvas.tsx     Pointer lock, animation loop, physics hookup
    game/
      matchState.ts        Reducer: score, sets, pause, settings apply
      matchSystem.test.ts  Match/set transition tests
      canvasRenderer.ts    Table drawing, particles, arena visuals
      soundEffects.ts      Web Audio synthesis
    hooks/
      useAnimationFrame.ts
    physics/
      airHockeyPhysics.ts  Bodies, step, walls, corners, paddles
      arenas.ts            Arena definitions and wind runtime
      vector.ts
      arenas.test.ts
      cornerPhysics.test.ts
    utils/
      clamp.ts
  scripts/
    run-tests.mjs          Bundle TS tests for node:test
```

## Tests

`npm test` runs **58** tests across four suites:

| Suite | Focus |
|-------|--------|
| `arenas.test.ts` | Arena forces and wind direction changes |
| `cornerPhysics.test.ts` | Corner traps, low-speed walls, settling, and aspect ratio mapping |
| `opponent.test.ts` | AI states, transitions, wind, magnetic, and gravity compensation |
| `matchSystem.test.ts` | Sets, transitions, winner, `applySettings` |

## Development

Install and run:

```bash
cd "Air Hockey Arena"
npm install
npm run dev
```

Other scripts:

```bash
npm test          # node:test via scripts/run-tests.mjs
npm run lint      # ESLint
npm run build     # tsc + Vite production build
npm run preview   # Preview production build
npm run format    # Prettier
```

On Windows PowerShell, if `npm.ps1` is blocked:

```bash
npm.cmd test
npm.cmd run build
```

## Verification Checklist

```bash
npm test
npm run lint
npm run build
```

Manual checks worth doing after UI changes:

- Pointer lock and paddle control in the player half
- Fullscreen shows scoreboard, quick settings, and arena
- Arena and difficulty changes restart the match; theme does not
- Set transition and match win overlays behave correctly
- Light, Dark, and System themes are readable on shell and canvas
- Puck rests or escapes corners without endless jitter

## Design Notes

- Gameplay outcomes are separate from particles, shake, and sounds
- Arena behavior is modular: forces plus optional runtime state
- Match rules are tested in `matchState.ts` without mounting React
- UI stays compact, readable, and professional in light and dark themes

## Tech Stack

| Layer | Choice |
|-------|--------|
| UI | React 19 |
| Build | Vite 7, TypeScript 5.9 |
| Rendering | Canvas 2D (`canvasRenderer.ts`) |
| Tests | Node.js built-in `node:test` + esbuild bundle |
| Lint / format | ESLint 9, Prettier 3 |
