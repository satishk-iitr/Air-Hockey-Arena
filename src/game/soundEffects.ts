import type { Scorer } from '../physics/airHockeyPhysics';

let audioContext: AudioContext | null = null;
let soundEnabled = true;

/**
 * Cooldown tracking – prevents audio spam when collisions fire in rapid
 * succession. Separate cooldowns for paddle and wall hits so a paddle
 * hit immediately after a wall bounce is still audible.
 */
let lastPaddleSoundTime = 0;
let lastWallSoundTime = 0;

/** Minimum milliseconds between successive paddle-hit sounds. */
const PADDLE_COOLDOWN_MS = 55;

/** Minimum milliseconds between successive wall-bounce sounds. */
const WALL_COOLDOWN_MS = 40;

if (typeof window !== 'undefined') {
  const handleGlobalUnlock = () => {
    if (soundEnabled) {
      unlock();
    }
  };
  window.addEventListener('pointerdown', handleGlobalUnlock, { once: true });
  window.addEventListener('keydown', handleGlobalUnlock, { once: true });
}

export const gameSound = {
  isEnabled,
  setEnabled,
  toggleEnabled,
  unlock,
  playPaddleHit,
  playWallBounce,
  playGoal,
  playMenu,
};

function isEnabled() {
  return soundEnabled;
}

function setEnabled(enabled: boolean) {
  soundEnabled = enabled;
}

function toggleEnabled() {
  soundEnabled = !soundEnabled;
  return soundEnabled;
}

function unlock() {
  const context = getAudioContext();

  if (!context) {
    return;
  }

  if (context.state === 'suspended') {
    void context.resume();
  }
}

// ---------------------------------------------------------------------------
// Paddle–puck collision — punchy, satisfying thwack
// ---------------------------------------------------------------------------

/**
 * Plays a paddle-puck collision sound. Two layered oscillators produce a
 * richer, more tactile "thwack" than a single tone. Volume scales with
 * impact strength so soft taps are subtle and hard strikes feel powerful.
 *
 * @param impact  Raw impact value from the physics engine (typically 20–180+).
 * @param now     Current elapsed time in ms (for cooldown tracking).
 */
function playPaddleHit(impact: number, now: number) {
  if (!soundEnabled) {
    return;
  }

  if (now - lastPaddleSoundTime < PADDLE_COOLDOWN_MS) {
    return;
  }

  const context = getAudioContext();

  if (!context) {
    return;
  }

  lastPaddleSoundTime = now;

  // Normalize impact to 0–1 range.  Minimum floor of 0.15 ensures even
  // the softest tap is audible; hard hits saturate around impact ≈ 160.
  const intensity = Math.min(1, Math.max(0.15, impact / 160));

  // Layer 1 — low-mid body (triangle wave, warm thump)
  playTone({
    context,
    frequency: 120 + intensity * 180,
    duration: 0.06 + intensity * 0.04,
    gain: 0.06 + intensity * 0.12,
    attackMs: 4,
    type: 'triangle',
  });

  // Layer 2 — high click/snap (square wave, adds definition)
  playTone({
    context,
    frequency: 360 + intensity * 320,
    duration: 0.025 + intensity * 0.02,
    gain: 0.03 + intensity * 0.06,
    attackMs: 2,
    type: 'square',
  });
}

// ---------------------------------------------------------------------------
// Wall bounce — lighter, shorter tap
// ---------------------------------------------------------------------------

/**
 * Plays a wall bounce sound. Intentionally subtler than paddle hits so the
 * two are easy to distinguish.
 *
 * @param impact  Raw impact value from the physics engine.
 * @param now     Current elapsed time in ms (for cooldown tracking).
 */
function playWallBounce(impact: number, now: number) {
  if (!soundEnabled) {
    return;
  }

  if (now - lastWallSoundTime < WALL_COOLDOWN_MS) {
    return;
  }

  const context = getAudioContext();

  if (!context) {
    return;
  }

  lastWallSoundTime = now;

  const intensity = Math.min(1, Math.max(0.1, impact / 140));

  playTone({
    context,
    frequency: 200 + intensity * 260,
    duration: 0.03 + intensity * 0.025,
    gain: 0.02 + intensity * 0.04,
    attackMs: 3,
    type: 'triangle',
  });
}

// ---------------------------------------------------------------------------
// Goal jingle — clearly noticeable celebration / deflation
// ---------------------------------------------------------------------------

function playGoal(scorer: Scorer) {
  if (!soundEnabled) {
    return;
  }

  const context = getAudioContext();

  if (!context) {
    return;
  }

  if (scorer === 'player') {
    // Upward triumphant jingle
    const sequence: ToneSpec[] = [
      { frequency: 523, duration: 0.13, gain: 0.14, type: 'triangle', attackMs: 6, startDelay: 0 },
      { frequency: 659, duration: 0.13, gain: 0.14, type: 'triangle', attackMs: 6, startDelay: 0.10 },
      { frequency: 784, duration: 0.18, gain: 0.16, type: 'sine',     attackMs: 6, startDelay: 0.20 },
    ];

    for (const spec of sequence) {
      playTone({ context, ...spec });
    }
  } else {
    // Descending deflated tones
    const sequence: ToneSpec[] = [
      { frequency: 370, duration: 0.14, gain: 0.12, type: 'triangle', attackMs: 8, startDelay: 0 },
      { frequency: 294, duration: 0.14, gain: 0.12, type: 'triangle', attackMs: 8, startDelay: 0.10 },
      { frequency: 220, duration: 0.22, gain: 0.10, type: 'sine',     attackMs: 8, startDelay: 0.20 },
    ];

    for (const spec of sequence) {
      playTone({ context, ...spec });
    }
  }
}

// ---------------------------------------------------------------------------
// Menu click
// ---------------------------------------------------------------------------

function playMenu() {
  if (!soundEnabled) {
    return;
  }

  unlock();
  const context = getAudioContext();

  if (!context) {
    return;
  }

  playTone({
    context,
    frequency: 520,
    duration: 0.05,
    gain: 0.06,
    attackMs: 3,
    type: 'sine',
  });
}

// ---------------------------------------------------------------------------
// AudioContext management
// ---------------------------------------------------------------------------

function getAudioContext() {
  if (typeof window === 'undefined') {
    return null;
  }

  if (!audioContext) {
    const AudioContextConstructor =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;

    if (!AudioContextConstructor) {
      soundEnabled = false;
      return null;
    }

    try {
      audioContext = new AudioContextConstructor();
    } catch {
      soundEnabled = false;
      return null;
    }
  }

  return audioContext;
}

// ---------------------------------------------------------------------------
// Low-level tone synthesis
// ---------------------------------------------------------------------------

type ToneSpec = {
  frequency: number;
  duration: number;
  gain: number;
  type: OscillatorType;
  attackMs: number;
  startDelay?: number;
};

function playTone({
  context,
  duration,
  frequency,
  gain,
  attackMs,
  startDelay = 0,
  type,
}: ToneSpec & { context: AudioContext }) {
  try {
    const oscillator = context.createOscillator();
    const gainNode = context.createGain();
    const attackSeconds = attackMs / 1000;
    const startTime = context.currentTime + startDelay;
    const peakTime = startTime + attackSeconds;
    const endTime = startTime + duration;

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startTime);

    // Fast attack → peak → smooth exponential decay
    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.exponentialRampToValueAtTime(gain, peakTime);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, endTime);

    oscillator.connect(gainNode);
    gainNode.connect(context.destination);
    oscillator.start(startTime);
    oscillator.stop(endTime + 0.01);
  } catch {
    soundEnabled = false;
  }
}
