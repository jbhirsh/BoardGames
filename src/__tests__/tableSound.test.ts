import { describe, it, expect, vi, afterEach } from 'vitest';

// Sounds (tableSound.ts): silent before unlock, safe without Web Audio, no
// vibration where unsupported.

type Oscillator = {
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  frequency: {
    value: number;
    setValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  detune: { value: number };
};

function stubAudio(state: AudioContextState = 'running') {
  const oscillators: Oscillator[] = [];
  const noises: { start: ReturnType<typeof vi.fn> }[] = [];
  const resume = vi.fn(async () => {});
  const close = vi.fn(async () => {});
  const made: unknown[] = [];
  class FakeContext {
    constructor() {
      made.push(this);
    }
    close = close;
    state = state;
    currentTime = 0;
    destination = {};
    resume = resume;
    createOscillator() {
      const osc: Oscillator & { connect: () => unknown; type: string } = {
        start: vi.fn(),
        stop: vi.fn(),
        frequency: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        detune: { value: 0 },
        type: '',
        connect: () => ({ connect: () => ({}) }),
      };
      oscillators.push(osc);
      return osc;
    }
    sampleRate = 1000;
    createBuffer(_channels: number, length: number) {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    }
    createBufferSource() {
      const source = { buffer: null, start: vi.fn(), connect: () => ({ connect: () => ({ connect: () => ({}) }) }) };
      noises.push(source);
      return source;
    }
    createBiquadFilter() {
      const param = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
      return { type: '', frequency: param, Q: { value: 0 }, connect: () => ({ connect: () => ({}) }) };
    }
    createGain() {
      const param = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
      return { gain: { ...param, value: 0 }, connect: () => ({ connect: () => ({}) }) };
    }
  }
  vi.stubGlobal('AudioContext', FakeContext);
  return { oscillators, resume, noises, close, made };
}

/** The page is put away, or brought back. */
function show(state: 'hidden' | 'visible') {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('tableSound', () => {
  it('plays nothing until a tap has unlocked the audio', async () => {
    const { oscillators } = stubAudio();
    const sound = await import('../client/tableSound');
    sound.playEnd();
    sound.playTick();
    expect(oscillators).toHaveLength(0);
    expect(sound.unlockSound()).toBe(true);
    sound.playTick();
    expect(oscillators).toHaveLength(1);
    expect(oscillators[0].start).toHaveBeenCalled();
  });

  it('chimes six notes at the end, and plays a four-note fanfare', async () => {
    const { oscillators } = stubAudio();
    const sound = await import('../client/tableSound');
    sound.unlockSound();
    sound.playEnd();
    expect(oscillators.map((o) => o.frequency.value)).toEqual([
      784, 1568, 988, 1976, 1319, 2638, 784, 1568, 988, 1976, 1319, 2638,
    ]);
    oscillators.length = 0;
    sound.playFanfare();
    expect(oscillators.map((o) => o.frequency.value)).toEqual([
      523, 523, 659, 659, 784, 784, 523, 523, 659, 659, 784, 784, 1047, 1047, 2093, 2637, 3136, 4186,
    ]);
  });

  it('plays a potato beat of a bass note and a tick (and an accent every fourth), and ends on two buzzes and a ping', async () => {
    const { oscillators } = stubAudio();
    const sound = await import('../client/tableSound');
    sound.unlockSound();
    sound.playPotatoBeat(1, 300);
    expect(oscillators.map((o) => o.frequency.value)).toEqual([110, 2200]);
    oscillators.length = 0;
    sound.playPotatoBeat(4, 300);
    expect(oscillators.map((o) => o.frequency.value)).toEqual([147, 2200, 220]);
    oscillators.length = 0;
    sound.playPotatoEnd();
    expect(oscillators.map((o) => o.frequency.value)).toEqual([110, 110, 1320, 2640]);
  });

  it('clacks a peg with a burst of noise and a low knock, and gives each spotlight tile its own note', async () => {
    const { oscillators, noises } = stubAudio();
    const sound = await import('../client/tableSound');
    sound.playClack();
    expect(noises).toHaveLength(0);
    sound.unlockSound();
    sound.playClack(0.5);
    expect(noises).toHaveLength(1);
    expect(noises[0].start).toHaveBeenCalled();
    expect(oscillators.map((o) => o.frequency.value)).toEqual([190]);
    oscillators.length = 0;
    sound.playHop(0);
    sound.playHop(9);
    expect(oscillators.map((o) => o.frequency.value)).toEqual([392, 1568, 440, 1760]);
  });

  it('resumes a suspended context from the tap, and plays nothing while it stays suspended', async () => {
    const { oscillators, resume } = stubAudio('suspended');
    const sound = await import('../client/tableSound');
    expect(sound.unlockSound()).toBe(true);
    expect(resume).toHaveBeenCalled();
    sound.playPop();
    expect(oscillators).toHaveLength(0);
  });

  // iOS leaves the context 'interrupted' after the phone has been locked (#780).
  it('resumes an interrupted context from a tap, and on coming back to the page', async () => {
    const { resume } = stubAudio('interrupted');
    const sound = await import('../client/tableSound');
    sound.unlockSound();
    expect(resume).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(resume).toHaveBeenCalledTimes(2);
  });

  // The listener also runs as the page is hidden, where iOS can refuse.
  it('takes a refusal to resume on coming back quietly', async () => {
    const { resume } = stubAudio('interrupted');
    // A stand-in that shows who takes the refusal: vi.fn would handle a rejected promise itself.
    const taken = vi.fn();
    resume.mockReturnValue({ catch: taken, then: () => {} } as unknown as Promise<void>);
    const sound = await import('../client/tableSound');
    sound.unlockSound();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(taken).toHaveBeenCalledTimes(2);
  });

  // An iPhone's home-screen app leaves the engine silent, and plays its backlog as the app closes.
  it('wakes nothing as the page is put away, and makes a new engine at the next tap', async () => {
    const { resume, close, made } = stubAudio('interrupted');
    const sound = await import('../client/tableSound');
    sound.unlockSound();
    resume.mockClear();
    show('hidden');
    expect(resume).not.toHaveBeenCalled();
    show('visible');
    expect(resume).toHaveBeenCalledTimes(1);
    expect(made).toHaveLength(1);
    sound.unlockSound();
    expect(close).toHaveBeenCalledTimes(1);
    expect(made).toHaveLength(2);
    sound.unlockSound();
    expect(made).toHaveLength(2);
  });

  it('drops the fanfare a tap asks for when the engine takes too long to start', async () => {
    vi.useFakeTimers();
    const { oscillators, resume } = stubAudio('suspended');
    resume.mockImplementation(function (this: { state: AudioContextState }) {
      return new Promise<void>((done) => {
        setTimeout(() => {
          this.state = 'running';
          done();
        }, 1500);
      });
    });
    const sound = await import('../client/tableSound');
    sound.tapFanfare();
    await vi.advanceTimersByTimeAsync(1500);
    expect(oscillators).toHaveLength(0);
    vi.useRealTimers();
  });

  it('plays the fanfare a tap asks for once a suspended context has resumed', async () => {
    const { oscillators, resume } = stubAudio('suspended');
    let running = () => {};
    resume.mockImplementation(function (this: { state: AudioContextState }) {
      return new Promise<void>((done) => {
        running = () => {
          this.state = 'running';
          done();
        };
      });
    });
    const sound = await import('../client/tableSound');
    sound.tapFanfare();
    expect(oscillators).toHaveLength(0);
    running();
    await vi.waitFor(() => expect(oscillators).toHaveLength(18));
  });

  it('plays the fanfare a tap asks for at once when the context is running, and stays quiet if it cannot resume', async () => {
    const running = stubAudio();
    let sound = await import('../client/tableSound');
    sound.tapFanfare();
    expect(running.oscillators).toHaveLength(18);
    vi.resetModules();
    const refused = stubAudio('suspended');
    refused.resume.mockImplementation(() => Promise.reject(new Error('not allowed')));
    sound = await import('../client/tableSound');
    sound.tapFanfare();
    await Promise.resolve();
    expect(refused.oscillators).toHaveLength(0);
  });

  // Safari's audio session: taken only while a game's sound plays, then handed back.
  it('asks to be heard over silent mode only for as long as a game sound lasts', async () => {
    vi.useFakeTimers();
    const session = { type: 'auto' };
    vi.stubGlobal('navigator', { audioSession: session });
    stubAudio();
    const sound = await import('../client/tableSound');
    sound.playClack();
    sound.unlockSound();
    sound.playEnd();
    expect(session.type).toBe('auto');
    sound.playClack();
    expect(session.type).toBe('playback');
    vi.advanceTimersByTime(3000);
    sound.playFanfare();
    vi.advanceTimersByTime(5000);
    expect(session.type).toBe('playback');
    vi.advanceTimersByTime(400);
    expect(session.type).toBe('auto');
    vi.useRealTimers();
  });

  it.each([
    ['dealt', false, 5, 5],
    ['dealt with less motion', true, 5, 0],
  ] as const)('sounds the fortune cards as they are %s', async (_how, still, cards, swishes) => {
    const { noises, oscillators } = stubAudio();
    const sound = await import('../client/tableSound');
    sound.unlockSound();
    sound.playDeal(cards, still);
    expect(noises).toHaveLength(swishes);
    expect(oscillators).toHaveLength(still ? 1 : cards);
  });

  it('sweeps, rings and plays the fanfare for a chosen card, with no sweep for less motion', async () => {
    const { noises, oscillators } = stubAudio();
    const sound = await import('../client/tableSound');
    sound.unlockSound();
    sound.playChosen(false);
    expect(noises).toHaveLength(1);
    expect(oscillators).toHaveLength(21);
    expect(oscillators.slice(0, 3).map((o) => o.frequency.value)).toEqual([1047, 1319, 1568]);
    sound.playChosen(true);
    expect(noises).toHaveLength(1);
  });

  it('is quiet and never throws where Web Audio is missing', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const sound = await import('../client/tableSound');
    expect(sound.unlockSound()).toBe(false);
    expect(() => {
      sound.playEnd();
      sound.playFanfare();
      sound.tapFanfare();
    }).not.toThrow();
  });
});
