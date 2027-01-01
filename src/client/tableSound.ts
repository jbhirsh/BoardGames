/**
 * The sounds of the timer, Who goes first and Pick for us (#422, #855) in Web Audio, no downloads.
 * Phones need a tap, so `unlockSound()` or `tapFanfare()` runs in it. Otherwise sounds are skipped.
 * An iPhone can leave a home-screen app's engine silent once put away. The next tap makes a new one.
 */

import { present } from '../../shared/must';

type AudioContextCtor = typeof AudioContext;

let context: AudioContext | null = null;
/** The page has been hidden since the engine was made, so the next tap replaces it. */
let stale = false;
let watching = false;

/** A locked phone interrupts the engine, and a timer ending later has no tap to restart it with. */
function watch(): void {
  if (watching) return;
  watching = true;
  document.addEventListener('visibilitychange', () => {
    // Nothing is resumed on the way out: what is waiting in a stopped engine would play then.
    if (document.visibilityState === 'hidden') stale = true;
    else if (context) void wake(context)?.catch(() => {});
  });
}

function make(): AudioContext | null {
  if (context) return context;
  // Older Safari has only the prefixed one, and a browser with no Web Audio has neither.
  const audio = window as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  const Ctor = audio.AudioContext ?? audio.webkitAudioContext;
  if (!Ctor) return null;
  try {
    context = new Ctor();
  } catch {
    context = null;
  }
  if (context) watch();
  return context;
}

/** The engine for a tap, which alone can start a new one. Closing the old one drops what it never played. */
function tapped(): AudioContext | null {
  if (context && (stale || context.state === 'closed')) {
    void context.close().catch(() => {});
    context = null;
  }
  stale = false;
  return make();
}

/** Resumes a stopped engine: 'suspended', or iOS's 'interrupted' after a lock. */
function wake(ctx: AudioContext): Promise<void> | null {
  return ctx.state === 'running' || ctx.state === 'closed' ? null : ctx.resume();
}

/** Call from a tap: starts (or resumes) the audio engine. Returns whether sound can play. */
export function unlockSound(): boolean {
  const ctx = tapped();
  if (!ctx) return false;
  void wake(ctx)?.catch(() => {});
  return ctx.state !== 'closed';
}

let release = 0;

/**
 * Silent mode mutes Safari's 'ambient' Web Audio, and 'transient' is the same. So a game's sound
 * takes 'playback' while it lasts, which stops other music.
 */
function heard(ms: number): void {
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (!session || context?.state !== 'running') return;
  session.type = 'playback';
  window.clearTimeout(release);
  release = window.setTimeout(() => (session.type = 'auto'), ms + 4000);
}

/**
 * Play the fanfare in a tap, or right after the one that unlocked the sound. A context that tap has
 * only just started isn't running yet, so the fanfare waits for it.
 */
export function tapFanfare(): void {
  if (tapped()) soon(() => playFanfare());
}

/** One short tone at `hz` for `ms`, starting `at` ms from now. */
function tone(hz: number, ms: number, at: number, volume: number, type: OscillatorType): void {
  const ctx = context;
  if (!ctx || ctx.state !== 'running') return;
  const start = ctx.currentTime + at / 1000;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = hz;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + ms / 1000);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + ms / 1000 + 0.02);
}

/** Time's up: a chime, three rising notes (G, B, E) played twice, each with a softer octave above. */
export function playEnd(): void {
  for (let pass = 0; pass < 2; pass++) {
    [784, 988, 1319].forEach((hz, i) => {
      const at = pass * 1300 + i * 220;
      tone(hz, 900, at, 0.22, 'sine');
      tone(hz * 2, 500, at, 0.07, 'sine');
    });
  }
}

/** A tick: the wheel passing a segment, or hot potato counting: a soft wooden tap. */
export function playTick(): void {
  heard(55);
  tone(330, 55, 0, 0.35, 'sine');
}

/** A brassy note: two slightly detuned saw waves through a low-pass, held then released. */
function brass(hz: number, ms: number, at: number, volume: number): void {
  const ctx = context;
  if (!ctx || ctx.state !== 'running') return;
  const start = ctx.currentTime + at / 1000;
  const end = start + ms / 1000;
  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(900, start);
  filter.frequency.exponentialRampToValueAtTime(3200, start + 0.06);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.03);
  gain.gain.setValueAtTime(volume * 0.8, end - 0.12);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  filter.connect(gain).connect(ctx.destination);
  for (const cents of [-7, 7]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = hz;
    osc.detune.value = cents;
    osc.connect(filter);
    osc.start(start);
    osc.stop(end + 0.02);
  }
}

/** A fanfare, "ta-ta-ta TAAA" on a major chord with a sparkle: a pick has landed, `at` ms from now. */
export function playFanfare(at = 0): void {
  heard(at + 1400);
  brass(523, 140, at, 0.03);
  brass(659, 140, at + 160, 0.03);
  brass(784, 140, at + 320, 0.03);
  for (const hz of [523, 659, 784, 1047]) brass(hz, 900, at + 500, 0.014);
  [2093, 2637, 3136, 4186].forEach((hz, i) => tone(hz, 260, at + 560 + i * 70, 0.015, 'sine'));
}

/** A soft pop that rises: a finger touching down. */
export function playPop(): void {
  heard(130);
  const ctx = context;
  if (!ctx || ctx.state !== 'running') return;
  const start = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(380, start);
  osc.frequency.exponentialRampToValueAtTime(760, start + 0.09);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.3, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + 0.13);
}

const SPY_BASS = [110, 110, 131, 110, 147, 110, 131, 98];

/** A hot-potato beat: walking bass, halfway tick, accent every fourth. */
export function playPotatoBeat(n: number, gapMs: number): void {
  heard(gapMs);
  tone(present(SPY_BASS[n % SPY_BASS.length]), gapMs * 0.7, 0, 0.3, 'triangle');
  tone(2200, 25, gapMs / 2, 0.04, 'square');
  if (n % 4 === 0) tone(220, gapMs * 0.4, 0, 0.08, 'square');
}

/** Hot potato's end: two low buzzes, then a high ping. */
export function playPotatoEnd(): void {
  heard(2200);
  tone(110, 500, 0, 0.12, 'sawtooth');
  tone(110, 500, 650, 0.12, 'sawtooth');
  tone(1320, 900, 1300, 0.2, 'sine');
  tone(2640, 500, 1300, 0.06, 'sine');
}

/** A wheel's peg passing its pointer: a short wooden clack, `strength` 0 to 1. */
export function playClack(strength = 1): void {
  heard(45);
  const ctx = context;
  if (!ctx || ctx.state !== 'running') return;
  const start = ctx.currentTime;
  const length = Math.floor(ctx.sampleRate * 0.03);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 4;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1700 + Math.random() * 250;
  filter.Q.value = 1.2;
  const gain = ctx.createGain();
  gain.gain.value = 0.5 * strength;
  noise.connect(filter).connect(gain).connect(ctx.destination);
  noise.start(start);
  tone(190, 45, 0, 0.22 * strength, 'triangle');
}

/** The spotlight hopping to tile `n`: a soft marimba note, each tile its own. */
export function playHop(n: number): void {
  heard(160);
  const hz = present([392, 440, 523, 587, 659, 784, 880, 1047][n % 8]);
  tone(hz, 160, 0, 0.16, 'sine');
  tone(hz * 4, 40, 0, 0.03, 'sine');
}

/** Plays once the engine runs, unless that takes so long the moment has gone. */
function soon(play: (ctx: AudioContext) => void): void {
  const ctx = context;
  if (!ctx) return;
  const woken = wake(ctx);
  if (!woken) {
    play(ctx);
    return;
  }
  const asked = Date.now();
  void woken.then(
    () => {
      if (Date.now() - asked < 1000) play(ctx);
    },
    () => {},
  );
}

/** Paper sliding: a burst of noise whose pitch falls from `from` to `to` hertz over `ms`. */
function swish(ctx: AudioContext, at: number, ms: number, [from, to]: [number, number], volume: number): void {
  const start = ctx.currentTime + at / 1000;
  const end = start + ms / 1000;
  const length = Math.floor(ctx.sampleRate * (ms / 1000));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, end);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + ms / 3000);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  noise.connect(filter).connect(gain).connect(ctx.destination);
  noise.start(start);
}

/** Fortune cards dealt: each slides in as its card flies (110ms apart) and taps down as it lands. */
export function playDeal(cards: number, still: boolean): void {
  soon((ctx) => {
    heard(cards * 110 + 480);
    if (still) {
      tone(240, 60, 0, 0.3, 'triangle');
      return;
    }
    for (let i = 0; i < cards; i++) {
      swish(ctx, i * 110, 300, [3200, 900], 0.35);
      tone(240, 60, i * 110 + 420, 0.3, 'triangle');
    }
  });
}

/** A fortune card chosen: it sweeps up, three notes ring as its glow opens (550ms), then the fanfare. */
export function playChosen(still: boolean): void {
  soon((ctx) => {
    if (!still) swish(ctx, 0, 500, [500, 3000], 0.3);
    const at = still ? 0 : 550;
    [1047, 1319, 1568].forEach((hz, i) => tone(hz, 500, at + i * 90, 0.18, 'sine'));
    playFanfare(at + 550);
  });
}
