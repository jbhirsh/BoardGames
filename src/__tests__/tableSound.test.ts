import { describe, it, expect, vi, afterEach } from 'vitest';

// The sounds (src/client/tableSound.ts): nothing plays before a tap unlocks
// Web Audio, nothing throws where it is missing, and vibrating is skipped
// where the browser can't.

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
  const resume = vi.fn(async () => {});
  class FakeContext {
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
    createBiquadFilter() {
      const param = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
      return { type: '', frequency: param, connect: () => ({ connect: () => ({}) }) };
    }
    createGain() {
      const param = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
      return { gain: param, connect: () => ({ connect: () => ({}) }) };
    }
  }
  vi.stubGlobal('AudioContext', FakeContext);
  return { oscillators, resume };
}

afterEach(() => {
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
    expect(oscillators[0]!.start).toHaveBeenCalled();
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

  it('resumes a suspended context from the tap, and plays nothing while it stays suspended', async () => {
    const { oscillators, resume } = stubAudio('suspended');
    const sound = await import('../client/tableSound');
    expect(sound.unlockSound()).toBe(true);
    expect(resume).toHaveBeenCalled();
    sound.playPop();
    expect(oscillators).toHaveLength(0);
  });

  it('is quiet and never throws where Web Audio is missing', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const sound = await import('../client/tableSound');
    expect(sound.unlockSound()).toBe(false);
    expect(() => {
      sound.playEnd();
      sound.playFanfare();
    }).not.toThrow();
  });
});
