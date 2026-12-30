import { describe, it, expect, vi, afterEach, type Mock } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import CollectionCard from '../components/CollectionCard';
import { FilterProvider } from '../context/FilterContext';
import { fromGame } from '../utils/editTarget';
import { quickGame } from './testData';

const realComputedStyle = window.getComputedStyle.bind(window);
const rafs: { id: number; cb: () => void }[] = [];
let resizes: { cb: () => void; el?: Element; d: Mock<() => void> }[] = [];
let observed: Element[] = [];
// Heights of the name by the size class on it: 3 lines, then 2.5-plus, then a fit.
let heights: Record<string, number> = {};
let lineHeight = '20px';

function layout(h: Record<string, number>, line = '20px') {
  heights = h;
  lineHeight = line;
  rafs.length = 0;
  resizes = [];
  observed = [];
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    if (!(this instanceof HTMLHeadingElement)) return 0;
    const size = ['16', '14', '12'].find((s) => this.classList.contains(`text-[${s}px]!`));
    return heights[size ?? 'none'] ?? 0;
  });
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => {
    const style = realComputedStyle(el);
    if (!(el instanceof HTMLHeadingElement)) return style;
    return new Proxy(style, {
      get: (t, k) => {
        if (k === 'lineHeight') return lineHeight;
        const v = Reflect.get(t, k) as unknown;
        return typeof v === 'function' ? (v.bind(t) as unknown) : v;
      },
    });
  });
  let ids = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
    rafs.push({ id: ++ids, cb });
    return ids;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal(
    'ResizeObserver',
    class {
      rec: (typeof resizes)[number];
      constructor(cb: () => void) {
        this.rec = { cb, d: vi.fn<() => void>() };
        resizes.push(this.rec);
      }
      observe(el: Element) {
        this.rec.el = el;
        observed.push(el);
      }
      unobserve() {}
      disconnect() {
        this.rec.d();
      }
    },
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const pager = { name: 'Quick Game', fitting: [], pages: 1, at: 0, go: () => {} };
function card(props: Partial<React.ComponentProps<typeof CollectionCard>> = {}) {
  const ui = (p: typeof props) => (
    <MemoryRouter>
      <FilterProvider>
        <CollectionCard
          anchor="a"
          name="Quick Game"
          keywords={[]}
          pager={pager}
          editTarget={() => fromGame(quickGame)}
          short="One two three"
          popup={(close) => (
            <div role="dialog">
              <button type="button" onClick={close}>
                Close it
              </button>
            </div>
          )}
          {...p}
        />
      </FilterProvider>
    </MemoryRouter>
  );
  const view = render(ui(props));
  return { ...view, again: (p: typeof props) => view.rerender(ui({ ...props, ...p })) };
}
const title = () => screen.getByRole('heading', { name: /Quick Game|Other Game/ });
const sizes = () => ['16', '14', '12'].filter((s) => title().classList.contains(`text-[${s}px]!`));

describe('CollectionCard name fitting', () => {
  it('never animates the name, so each fit measures the size it just set (reduced motion makes every property transition)', () => {
    layout({ none: 50 });
    card();
    expect(title()).toHaveClass('transition-none');
  });

  it('leaves a name that fits in two lines at its own size, to the half line', () => {
    layout({ none: 50 });
    card();
    expect(sizes()).toEqual([]);
  });

  it('steps a name that would need a third line down until it fits, wearing only that size', () => {
    layout({ none: 70, '16': 60, '14': 45, '12': 30 });
    card();
    expect(sizes()).toEqual(['14']);
    cleanup();
    layout({ none: 70, '16': 51, '14': 51, '12': 51 });
    card();
    expect(sizes()).toEqual(['12']);
    cleanup();
    layout({ none: 70, '16': 40, '14': 30, '12': 30 });
    card();
    expect(sizes()).toEqual(['16']);
  });

  it('leaves a name alone where there is no line height to measure by', () => {
    layout({ none: 1000, '16': 1000, '14': 1000, '12': 1000 }, '0px');
    card();
    expect(sizes()).toEqual([]);
    cleanup();
    layout({ none: 1000 }, 'normal');
    card();
    expect(sizes()).toEqual([]);
  });

  it('fits again for another name, from its own size', () => {
    layout({ none: 70, '16': 60, '14': 45 });
    const { again } = card();
    expect(sizes()).toEqual(['14']);
    heights = { none: 30 };
    again({ name: 'Other Game' });
    expect(sizes()).toEqual([]);
  });

  it('fits again, in the next frame, as the name resizes, never twice for one frame', () => {
    layout({ none: 30 });
    card();
    expect(observed).toContain(title());
    const mine = () => resizes.find((r) => r.el === title())!;
    heights = { none: 70, '16': 60, '14': 45 };
    act(() => mine().cb());
    expect(rafs).toHaveLength(1);
    expect(sizes()).toEqual([]);
    act(() => mine().cb());
    expect(cancelAnimationFrame).toHaveBeenCalledWith(rafs[0].id);
    act(() => rafs[1].cb());
    expect(sizes()).toEqual(['14']);
  });

  it('fits again when the fonts finish loading, though its box kept its size, and stops listening when it goes', () => {
    const add = vi.spyOn(document.fonts, 'addEventListener');
    const remove = vi.spyOn(document.fonts, 'removeEventListener');
    layout({ none: 30 });
    const { unmount } = card();
    expect(sizes()).toEqual([]);
    expect(add).toHaveBeenCalledWith('loadingdone', expect.any(Function));
    // The keyword row listens too: tell every listener, as the browser would.
    const refits = add.mock.calls.filter(([type]) => type === 'loadingdone').map(([, run]) => run as () => void);
    heights = { none: 70, '16': 60, '14': 45 };
    act(() => refits.forEach((refit) => refit()));
    expect(sizes()).toEqual(['14']);
    unmount();
    for (const refit of refits) expect(remove).toHaveBeenCalledWith('loadingdone', refit);
  });

  it('stops watching and drops a frame it was waiting for when it goes', () => {
    layout({ none: 30 });
    const { unmount } = card();
    const mine = resizes.find((r) => r.el === title())!;
    act(() => mine.cb());
    const waiting = rafs[0].id;
    unmount();
    expect(mine.d).toHaveBeenCalled();
    // not the last call: the keyword row under the card drops its own frame too
    expect(cancelAnimationFrame).toHaveBeenCalledWith(waiting);
  });
});

describe('CollectionCard taps', () => {
  it('opens its pop-up from a tap on its background, and closes it again', () => {
    layout({ none: 30 });
    card();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(title());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close it' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('draws the row under the description only when given actions', () => {
    layout({ none: 30 });
    const a = card();
    expect(document.querySelector('p.card-desc')?.nextElementSibling).toBeNull();
    a.unmount();
    card({ actions: <button type="button">Do it</button> });
    expect(document.querySelector('p.card-desc')?.nextElementSibling).toContainElement(
      screen.getByRole('button', { name: 'Do it' }),
    );
  });
});
