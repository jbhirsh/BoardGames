import { describe, it, expect, vi, afterEach } from 'vitest';
import { pollImage, titleWords } from '../client/pollImage';

// A new poll's link preview, drawn on a canvas (jsdom has none, so it records).

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** jsdom has no such class, which is how pollImage knows it can't draw. */
const CanvasStandIn = () => {};

/** A canvas that records what is drawn, and images that load, fail or hang by their address. */
function fakeCanvas({ width = 40, tainted = false } = {}) {
  const drawn = { text: [] as string[], art: [] as string[] };
  const ctx = new Proxy(
    {
      measureText: (t: string) => ({ width: t.length * width }),
      fillText: (t: string) => drawn.text.push(t),
      drawImage: (img: { src: string }) => drawn.art.push(img.src),
      createLinearGradient: () => ({ addColorStop: () => {} }),
    },
    { get: (target, key: string) => (Reflect.get(target, key) as unknown) ?? (() => {}), set: () => true },
  );
  vi.stubGlobal('CanvasRenderingContext2D', CanvasStandIn);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => {
    if (tainted) throw new Error('tainted');
    return 'data:image/jpeg;base64,abcd';
  });
  vi.stubGlobal(
    'Image',
    class {
      width = 100;
      height = 80;
      onload?: () => void;
      onerror?: () => void;
      #src = '';
      get src() {
        return this.#src;
      }
      set src(url: string) {
        this.#src = url;
        if (url.startsWith('hang')) return;
        queueMicrotask(() => (url.startsWith('bad') ? this.onerror?.() : this.onload?.()));
      }
    },
  );
  return drawn;
}

describe('titleWords', () => {
  it('colours the middle word, as the site colours "Game"', () => {
    expect(titleWords('Our Game Room').map((w) => w.accent)).toEqual([false, true, false]);
    expect(titleWords('  Friday   night ')).toEqual([
      { text: 'Friday', accent: false },
      { text: 'night', accent: true },
    ]);
    expect(titleWords('Sunday')).toEqual([{ text: 'Sunday', accent: false }]);
  });
});

describe('pollImage', () => {
  it('is nothing where the browser cannot draw', async () => {
    expect(await pollImage('Game night', [])).toBeNull();
    vi.stubGlobal('CanvasRenderingContext2D', CanvasStandIn);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(await pollImage('Game night', [])).toBeNull();
  });

  it("draws the name over up to seven games' art, skipping what has none or won't load", async () => {
    const drawn = fakeCanvas();
    const arts = [undefined, 'bad', ...Array.from({ length: 9 }, (_, i) => `art-${i}`)];
    expect(await pollImage('Six of us', arts)).toBe('abcd');
    expect(drawn.text).toContain('Vote on which games to play tonight.');
    expect(drawn.text).toContain(' of');
    // Seven covers are tried, the failed one among them.
    expect(drawn.art).toEqual(['art-0', 'art-1', 'art-2', 'art-3', 'art-4', 'art-5']);
  });

  it('goes on without a cover that never loads, and names an untitled poll', async () => {
    const drawn = fakeCanvas({ width: 400 });
    vi.useFakeTimers();
    const made = pollImage(' ', ['hang']);
    await vi.advanceTimersByTimeAsync(4000);
    expect(await made).toBe('abcd');
    expect(drawn.art).toEqual([]);
    expect(drawn.text).toContain('Game');
  });

  it('is nothing where a cover taints the canvas', async () => {
    fakeCanvas({ tainted: true });
    expect(await pollImage('Game night', ['art'])).toBeNull();
  });
});
