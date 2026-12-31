import { describe, it, expect, vi, afterEach, type Mock } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import CardPopup from '../components/CardPopup';
import { FilterProvider } from '../context/FilterContext';
import { releaseScrollLock } from '../hooks/useScrollLock';

vi.mock('../hooks/useScrollLock', async (orig) => ({
  ...(await orig<typeof import('../hooks/useScrollLock')>()),
  releaseScrollLock: vi.fn(),
}));

// The sheet's scroller as a browser would measure it, and the foot bar's height.
const geometry = { scrollTop: 0, scrollHeight: 0, clientHeight: 0, foot: 0 };
const observers: { cb: () => void; observed: Element[]; disconnect: Mock<() => void> }[] = [];

function layout(g: Partial<typeof geometry>) {
  Object.assign(geometry, { scrollTop: 0, scrollHeight: 0, clientHeight: 0, foot: 0 }, g);
  observers.length = 0;
  const isScroller = (el: HTMLElement) => el.hasAttribute('data-sheet-scroll');
  vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockImplementation(function (this: HTMLElement) {
    return isScroller(this) ? geometry.scrollTop : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return isScroller(this) ? geometry.scrollHeight : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return isScroller(this) ? geometry.clientHeight : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute('data-sheet-foot') ? geometry.foot : 0;
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      rec: (typeof observers)[number];
      constructor(cb: () => void) {
        this.rec = { cb, observed: [], disconnect: vi.fn<() => void>() };
        observers.push(this.rec);
      }
      observe(el: Element) {
        this.rec.observed.push(el);
      }
      unobserve() {}
      disconnect() {
        this.rec.disconnect();
      }
    },
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.mocked(releaseScrollLock).mockClear();
});

const inApp = ({ children }: { children: React.ReactNode }) => (
  <MemoryRouter>
    <FilterProvider>{children}</FilterProvider>
  </MemoryRouter>
);

const popup = (props: Partial<React.ComponentProps<typeof CardPopup>> = {}) =>
  render(
    <CardPopup
      id="p"
      anchor="game-azul"
      name="Azul"
      players="2–4"
      short="Tiles."
      kw={[]}
      onClose={() => {}}
      {...props}
    />,
    { wrapper: inApp },
  );
const bar = () => document.querySelector<HTMLElement>('.pointer-events-none.absolute.top-5')!;
const thumb = () => bar().firstElementChild as HTMLElement;
const scroller = () => document.querySelector<HTMLElement>('[data-sheet-scroll]')!;

describe('CardPopup scroll indicator', () => {
  it('hides itself while the write-up fits, up to a pixel over', () => {
    layout({ clientHeight: 400, scrollHeight: 401 });
    popup();
    expect(thumb().style.opacity).toBe('0');
    expect(thumb().style.height).toBe('');
    cleanup();
    layout({ clientHeight: 400, scrollHeight: 402 });
    popup();
    expect(thumb().style.opacity).toBe('1');
  });

  it('draws a thumb in proportion to the page, and moves it with the scroll', () => {
    layout({ clientHeight: 400, scrollHeight: 1000, scrollTop: 300 });
    popup();
    // The track is the scroller less 20px each end: 360px; the thumb 0.4 of it.
    expect(bar().style.bottom).toBe('20px');
    expect(thumb().style.height).toBe('144px');
    expect(thumb().style.transform).toBe('translateY(108px)');
    geometry.scrollTop = 600;
    fireEvent.scroll(scroller());
    expect(thumb().style.transform).toBe('translateY(216px)');
  });

  it('never makes the thumb smaller than 32px', () => {
    layout({ clientHeight: 400, scrollHeight: 100000, scrollTop: 0 });
    popup();
    expect(thumb().style.height).toBe('32px');
    geometry.scrollTop = 99600;
    fireEvent.scroll(scroller());
    expect(thumb().style.transform).toBe('translateY(328px)');
  });

  it('ends above the foot bar when there is one', () => {
    layout({ clientHeight: 400, scrollHeight: 1000, scrollTop: 0, foot: 60 });
    popup({ foot: <button type="button">Play</button> });
    // 60 for the bar and 8 of gap below the thumb; 400 - 20 - 68 = 312 of track.
    expect(bar().style.bottom).toBe('68px');
    expect(thumb().style.height).toBe('124.8px');
    expect(thumb().style.transform).toBe('translateY(0px)');
  });

  it('listens to the scroll without blocking it, and to the sheet and each of its parts resizing', () => {
    layout({ clientHeight: 400, scrollHeight: 1000 });
    const add = vi.spyOn(HTMLElement.prototype, 'addEventListener');
    popup({ foot: <p>Foot</p> });
    const scrolls = add.mock.calls.filter((c, i) => c[0] === 'scroll' && add.mock.contexts[i] === scroller());
    expect(scrolls).toHaveLength(1);
    expect(scrolls[0]?.[2]).toEqual({ passive: true });
    const watching = observers.find((o) => o.observed.includes(scroller()))!;
    expect(watching.observed).toEqual([scroller(), ...Array.from(scroller().children)]);
    expect(scroller().children.length).toBeGreaterThan(1);
    geometry.scrollHeight = 2000;
    act(() => watching.cb());
    expect(thumb().style.height).toBe('72px');
  });

  it('lets go of the scroll and the resize watch when it closes', () => {
    layout({ clientHeight: 400, scrollHeight: 1000 });
    const { unmount } = popup();
    const sc = scroller();
    const draw = vi.spyOn(sc, 'removeEventListener');
    unmount();
    expect(draw.mock.calls.some((c) => c[0] === 'scroll')).toBe(true);
    expect(observers.every((o) => o.disconnect.mock.calls.length > 0)).toBe(true);
  });
});

describe('CardPopup content', () => {
  it('shows no write-up headings, and no foot bar, when it has none', () => {
    layout({});
    popup();
    expect(screen.queryByText('Stryker was here')).toBeNull();
    expect(document.querySelector('[data-sheet-foot]')).toBeNull();
    cleanup();
    popup({ foot: <button type="button">Play</button> });
    expect(document.querySelector('[data-sheet-foot]')).toContainElement(screen.getByRole('button', { name: 'Play' }));
  });

  it('lets go of the page lock for a link that leaves it, not for a new tab or a button', () => {
    layout({});
    popup({
      children: (
        <>
          <a href="#rules">Rules</a>
          <a href="https://example.com" target="_blank" rel="noreferrer">
            Video
          </a>
          <button type="button">Other</button>
        </>
      ),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Other' }));
    fireEvent.click(screen.getByRole('link', { name: 'Video' }));
    expect(releaseScrollLock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('link', { name: 'Rules' }));
    expect(releaseScrollLock).toHaveBeenCalledTimes(1);
  });
});

describe('CardPopup, turning its page', () => {
  const body = () => document.querySelector<HTMLElement>('p.text-text2')!.parentElement!;
  const hero = () => document.querySelector<HTMLElement>('[class*="[--corner-art:88px]"]')!.parentElement!;

  it('slides the text in from the side the page turned from, and not at all on opening', () => {
    popup({ turn: 1 });
    expect(body()).toHaveClass('animate-page-next');
    expect(body()).not.toHaveClass('animate-page-prev');
    expect(hero()).toHaveClass('animate-page-next');
    cleanup();
    popup({ turn: -1 });
    expect(body()).toHaveClass('animate-page-prev');
    expect(body()).not.toHaveClass('animate-page-next');
    expect(hero()).toHaveClass('animate-page-prev');
    cleanup();
    popup({ turn: 0 });
    expect(body().className).not.toContain('animate-page');
    expect(hero().className).not.toContain('animate-page');
    cleanup();
    popup();
    expect(body().className).not.toContain('animate-page');
  });

  it('draws no detail section when it has none', () => {
    popup();
    expect(document.querySelector('.detail-section')).toBeNull();
  });
});

describe('CardPopup, its title', () => {
  const title = () => screen.getByRole('heading', { level: 2 });

  it('is 30px, and steps down to 22px only once the name is longer than 16 characters', () => {
    popup({ name: 'Sixteen letters!' });
    expect(title()).toHaveClass('text-[30px]');
    expect(title()).not.toHaveClass('text-[22px]');
    cleanup();
    popup({ name: 'Seventeen letters!' });
    expect(title()).toHaveClass('text-[22px]');
    expect(title()).not.toHaveClass('text-[30px]');
  });

  it('keeps room for the corner button on its first line only', () => {
    popup({});
    expect(title().querySelector<HTMLElement>('span[aria-hidden]')!).toHaveClass('float-right', 'w-9');
  });
});

describe('CardPopup, its keyword tiles', () => {
  const svgClass = () => document.querySelector('[aria-label="Keywords"] svg')?.getAttribute('class');

  it('draws the icons as it opens, and not on a page turned to, back again included', () => {
    const at = (name: string) => (
      <CardPopup
        id="p"
        anchor="game-azul"
        name={name}
        players="2–4"
        short="Tiles."
        kw={['cooperative']}
        onClose={() => {}}
      />
    );
    const { rerender } = render(at('Azul'), { wrapper: inApp });
    expect(svgClass()).toContain('animate-[ink');
    rerender(at('Azul: Summer Pavilion'));
    expect(svgClass()).not.toContain('animate-[ink');
    rerender(at('Azul'));
    expect(svgClass()).not.toContain('animate-[ink');
  });

  it('keeps its usual padding where there are none', () => {
    popup({ kw: [] });
    expect(screen.queryByRole('list', { name: 'Keywords' })).toBeNull();
    expect(document.querySelector('.pb-2')).toBeNull();
    cleanup();
    popup({ kw: [], expansion: true });
    expect(screen.getByRole('list', { name: 'Keywords' })).toHaveTextContent('Expansion');
    expect(document.querySelector('.pb-2')).not.toBeNull();
  });
});
