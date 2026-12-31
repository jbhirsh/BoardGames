// PdfReader jumping to a cited page (split from PdfReader.test.tsx).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';
import { waitForHook } from './helpers/waitForHook';

// The stand-in for pdf.js, shared by the reader's test files.
vi.mock('pdfjs-dist', async () => (await import('./helpers/pdfjsFake')).pdfjsFake);

import PdfReader from '../components/PdfReader';
import { stubMatchMedia } from './helpers/stubMatchMedia';

import { pdf } from './helpers/pdfjsFake';
import { flush, marks, observers, open, resize, runDue, search, stubReader, watching } from './helpers/pdfReader';

beforeEach(stubReader);
afterEach(() => vi.unstubAllGlobals());

describe('PdfReader', () => {
  describe('jumping to a cited page', () => {
    const scrolled: { page: string | undefined; options: unknown; above?: string }[] = [];
    const page = (n: number) => screen.getByRole('group', { name: (label) => label.startsWith(`Page ${n} of`) });
    const ringed = () =>
      [...document.querySelectorAll('.pdf-page--cited')].map((el) => (el as HTMLElement).dataset.page);
    // Jumps a reader has made are remembered for the session, so each test's keys are its own.
    let n = 0;
    const key = () => `test-${++n}`;
    // Where a page's top is on screen: 0, where a jump puts it, unless a test moves it.
    let top!: (page: string | undefined) => number;

    beforeEach(() => {
      scrolled.length = 0;
      top = vi.fn<(page?: string) => number>(() => 0);
      // A jump scrolls the pages' box, having put focus on the page it goes to.
      Element.prototype.scrollBy = function (this: Element, options?: unknown) {
        const above = document.querySelector<HTMLElement>('[data-page="2"]')?.style.aspectRatio;
        const { behavior } = options as ScrollToOptions;
        const page = (document.activeElement as HTMLElement).dataset.page;
        scrolled.push({ page, options: { block: 'start', behavior }, above });
      };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        return { top: top((this as HTMLElement).dataset.page), bottom: 0, height: 0 } as DOMRect;
      });
    });
    afterEach(() => {
      delete (Element.prototype as Partial<Element>).scrollBy;
      vi.restoreAllMocks();
      // Changing the DOM with something focused starts jsdom's frame timer (setTimeout). One left on a
      // fake clock stops every later frame. So unmount, then run it, while the clock is still there.
      if (vi.isFakeTimers()) {
        cleanup();
        vi.runOnlyPendingTimers();
      }
      vi.useRealTimers();
    });

    async function openAt(
      pages: string[][],
      jump: { page: number; endPage?: number; key: string; place?: string; quote?: string },
    ) {
      pdf.pages = pages;
      const view = render(<PdfReader src="/rules/x.pdf" title="X rules" jump={jump} />);
      await screen.findAllByRole('group');
      await act(async () => {});
      return view;
    }
    const pagesBox = () => document.querySelector('[data-page]')!.parentElement!;
    const endScroll = () => pagesBox().dispatchEvent(new Event('scrollend'));
    const jumpTo = (
      view: { rerender: (ui: React.ReactElement) => void },
      jump: { page: number; key: string; quote?: string },
    ) => act(() => Promise.resolve(view.rerender(<PdfReader src="/rules/x.pdf" title="X rules" jump={jump} />)));

    it('rings no page whose jump was left for another before its image was drawn', async () => {
      let paint = () => {};
      pdf.paint = new Promise<void>((resolve) => {
        paint = resolve;
      });
      const view = await openAt([['One'], ['Two'], ['Three']], { page: 2, key: key() });
      await jumpTo(view, { page: 3, key: key() });
      await act(() => Promise.resolve(paint()));
      await flush();
      expect(ringed()).toEqual(['3']);
    });

    it('names each page with the count, so focus on one says where it is', async () => {
      await open([['One'], ['Two']]);
      expect(screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual([
        'Page 1 of 2',
        'Page 2 of 2',
      ]);
      expect(page(1)).toHaveAttribute('tabindex', '-1');
    });

    it('scrolls to the page, puts focus on it without a scroll of its own, and rings it', async () => {
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');
      await openAt([['One'], ['Two'], ['Three']], { page: 2, key: key() });
      expect(scrolled).toMatchObject([{ page: '2', options: { block: 'start', behavior: 'smooth' } }]);
      expect(page(2)).toHaveFocus();
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      expect(ringed()).toEqual(['2']);
    });

    it('reads the heights of the pages above before it scrolls, so none moves the page', async () => {
      pdf.away = true;
      pdf.heights = [130, 50, 260];
      await openAt([['One'], ['Two'], ['Three']], { page: 3, key: key() });
      // Page 2 was never drawn, yet had its own height when the scroll began.
      expect(scrolled).toMatchObject([{ page: '3', above: '1 / 0.5' }]);
      expect(pdf.renders).toBe(1);
    });

    it('rings the page only once its image is drawn', async () => {
      let paint = () => {};
      pdf.paint = new Promise<void>((resolve) => {
        paint = resolve;
      });
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      expect(scrolled).toHaveLength(1);
      expect(ringed()).toEqual([]);
      await act(() => Promise.resolve(paint()));
      expect(ringed()).toEqual(['2']);
    });

    it('draws the cited page first, and the pages on screen only once it is drawn', async () => {
      let paint = () => {};
      pdf.paint = new Promise<void>((resolve) => {
        paint = resolve;
      });
      await openAt([['One'], ['Two'], ['Three']], { page: 3, key: key() });
      // All pages are on screen, but only the cited one draws during the
      // jump; text waits.
      expect(pdf.rendered).toEqual([3]);
      expect(screen.queryByText('One')).not.toBeInTheDocument();
      expect(ringed()).toEqual([]);
      await act(() => Promise.resolve(paint()));
      expect(ringed()).toEqual(['3']);
      expect(pdf.rendered).toEqual([3, 1, 2]);
      expect(screen.getByText('One')).toBeInTheDocument();
    });

    it('starts drawing the cited page while the heights above it are still being read', async () => {
      let read = () => {};
      pdf.slowPage = 2;
      pdf.slowUntil = new Promise<void>((resolve) => {
        read = resolve;
      });
      pdf.pages = [['One'], ['Two'], ['Three']];
      render(<PdfReader src="/rules/x.pdf" title="X rules" jump={{ page: 3, key: key() }} />);
      await screen.findAllByRole('group');
      await act(async () => {});
      expect(pdf.rendered).toEqual([3]);
      expect(scrolled).toEqual([]);
      await act(() => Promise.resolve(read()));
      expect(scrolled).toMatchObject([{ page: '3' }]);
      expect(ringed()).toEqual(['3']);
    });

    it('rings a cited page redrawn at a new width once the new drawing is done', async () => {
      let paint = () => {};
      pdf.paint = new Promise<void>((resolve) => {
        paint = resolve;
      });
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      // Turned mid-drawing: that drawing is cancelled and another started.
      act(() => resize(200));
      await act(async () => {});
      expect(pdf.rendered).toEqual([2, 2]);
      expect(ringed()).toEqual([]);
      await act(() => Promise.resolve(paint()));
      expect(ringed()).toEqual(['2']);
      expect(pdf.rendered).toEqual([2, 2, 1]);
    });

    it('rings a page that failed to draw once a later drawing works', async () => {
      pdf.failRender = 2;
      const view = await openAt([['One'], ['Two']], { page: 2, key: key() });
      expect(ringed()).toEqual([]);
      pdf.failRender = 0;
      act(() => resize(200));
      await act(async () => {});
      await jumpTo(view, { page: 2, key: key() });
      expect(ringed()).toEqual(['2']);
    });

    it('keeps a page drawn as it was while a jump passes it, and starts none it passes', async () => {
      pdf.away = true;
      pdf.pages = [['One'], ['Two'], ['Three']];
      const view = render(<PdfReader src="/rules/x.pdf" title="X rules" />);
      await screen.findAllByRole('group');
      await act(async () => {});
      act(() => observers[0]([{ isIntersecting: true }]));
      await act(async () => {});
      expect(pdf.rendered).toEqual([1]);
      let paint = () => {};
      pdf.paint = new Promise<void>((resolve) => {
        paint = resolve;
      });
      await jumpTo(view, { page: 3, key: key() });
      const [first, second] = document.querySelectorAll('canvas');
      act(() => {
        observers[0]([{ isIntersecting: false }]);
        observers[1]([{ isIntersecting: true }]);
      });
      await act(async () => {});
      expect(first.width).toBeGreaterThan(0);
      expect(pdf.rendered).toEqual([1, 3]);
      // Over: the page left behind gives its image back, the one now near is drawn.
      await act(() => Promise.resolve(paint()));
      expect(first.width).toBe(0);
      expect(second.width).toBeGreaterThan(0);
      expect(pdf.rendered).toEqual([1, 3, 2]);
    });

    it('draws a page waiting its turn at once when a citation asks for it', async () => {
      pdf.stepwise = true;
      pdf.away = true;
      pdf.pages = [['One'], ['Two']];
      const view = render(<PdfReader src="/rules/x.pdf" title="X rules" />);
      await screen.findAllByRole('group');
      await flush();
      act(() => observers[0]([{ isIntersecting: true }]));
      await flush();
      act(() => observers[1]([{ isIntersecting: true }]));
      await flush();
      expect(pdf.rendered).toEqual([1]);
      await jumpTo(view, { page: 2, key: key() });
      await flush();
      expect(pdf.rendered).toEqual([1, 2]);
    });

    it('says where a jump went once, when someone takes the scroll over before the page is drawn', async () => {
      let paint = () => {};
      pdf.paint = new Promise<void>((resolve) => {
        paint = resolve;
      });
      top = (p) => (p === '2' ? 400 : 0);
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      await act(() => {
        window.dispatchEvent(new Event('touchstart'));

        return Promise.resolve();
      });
      const said = document.querySelector('[aria-live="polite"]')!;
      await waitForHook(() => expect(said).toHaveTextContent(/^Page 2$/));
      await act(() => Promise.resolve(paint()));
      // Not emptied to be said again.
      expect(said).toHaveTextContent(/^Page 2$/);
    });

    it('lets the other pages draw once someone takes the scroll over', async () => {
      pdf.paint = new Promise<void>(() => {});
      top = (p) => (p === '2' ? 400 : 0);
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      expect(pdf.rendered).toEqual([2]);
      await act(() => {
        window.dispatchEvent(new Event('touchstart'));

        return Promise.resolve();
      });
      expect(pdf.rendered).toEqual([2, 1]);
      expect(ringed()).toEqual([]);
    });

    it('lets the other pages draw when the cited page fails to, and rings nothing', async () => {
      pdf.failRender = 2;
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      expect(scrolled).toHaveLength(1);
      expect(pdf.rendered).toEqual([2, 1]);
      expect(ringed()).toEqual([]);
    });

    it('waits for the scroll to end, then puts the page right if something above moved it', async () => {
      top = (p) => (p === '2' ? 400 : 0);
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      expect(scrolled).toHaveLength(1);
      expect(ringed()).toEqual([]);
      await act(() => {
        endScroll();

        return Promise.resolve();
      });
      expect(scrolled).toMatchObject([{ page: '2' }, { page: '2', options: { block: 'start', behavior: 'instant' } }]);
      expect(ringed()).toEqual(['2']);
    });

    it('stops waiting for a scroll that never says it ended', async () => {
      // Fake timeouts and frames only, here and in the ring tests. jsdom
      // starts its frame timer from global setTimeout (31.2) or setInterval
      // (older). Real frames would start it on a clock that dies with the
      // test.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
      top = (p) => (p === '2' ? 400 : 0);
      pdf.pages = [['One'], ['Two']];
      render(<PdfReader src="/rules/x.pdf" title="X rules" jump={{ page: 2, key: key() }} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });
      expect(scrolled).toHaveLength(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1900);
      });
      expect(scrolled).toHaveLength(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(scrolled).toHaveLength(2);
      expect(ringed()).toEqual(['2']);
    });

    it('leaves the page where someone who took the scroll over put it', async () => {
      top = (p) => (p === '2' ? 400 : 0);
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      await act(() => {
        window.dispatchEvent(new Event('touchstart'));

        return Promise.resolve();
      });
      await act(() => {
        endScroll();

        return Promise.resolve();
      });
      expect(scrolled).toHaveLength(1);
      expect(ringed()).toEqual(['2']);
    });

    it('counts a page that sits at the top of its box, give or take a pixel, as there already', async () => {
      top = (p) => (p === '2' ? 1 : 0);
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      // No wait for a scroll that has nowhere to go, and nothing to put right.
      expect(scrolled).toHaveLength(1);
      expect(ringed()).toEqual(['2']);
    });

    it('waits for a page two pixels off the top of its box', async () => {
      top = (p) => (p === '2' ? 2 : 0);
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      expect(ringed()).toEqual([]);
      await act(() => {
        endScroll();

        return Promise.resolve();
      });
      expect(scrolled).toHaveLength(2);
      expect(ringed()).toEqual(['2']);
    });

    it('scrolls at once for someone who asked for less motion, and waits for nothing', async () => {
      stubMatchMedia((q) => q === '(prefers-reduced-motion: reduce)');
      top = (p) => (p === '2' ? 400 : 0);
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      expect(scrolled).toMatchObject([
        { page: '2', options: { block: 'start', behavior: 'instant' } },
        { page: '2', options: { block: 'start', behavior: 'instant' } },
      ]);
      expect(ringed()).toEqual(['2']);
    });

    it('scrolls smoothly when motion is fine', async () => {
      stubMatchMedia(false);
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      expect(scrolled).toMatchObject([{ page: '2', options: { block: 'start', behavior: 'smooth' } }]);
    });

    it('lets the ring go after a moment, for the stylesheet to fade, and keeps focus there', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
      pdf.pages = [['One'], ['Two']];
      const view = render(<PdfReader src="/rules/x.pdf" title="X rules" />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      await jumpTo(view, { page: 2, key: key() });
      expect(ringed()).toEqual(['2']);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1599);
      });
      expect(ringed()).toEqual(['2']);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(ringed()).toEqual([]);
      expect(page(2)).toHaveFocus();
    });

    it('keeps the ring its full time on a second tap of the same page', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
      pdf.pages = [['One'], ['Two']];
      const view = render(<PdfReader src="/rules/x.pdf" title="X rules" />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      await jumpTo(view, { page: 2, key: key() });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      await jumpTo(view, { page: 2, key: key() });
      // The first tap's timer went with it.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(ringed()).toEqual(['2']);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });
      expect(ringed()).toEqual([]);
    });

    it('jumps again for each new tap, and moves the ring to the page asked for', async () => {
      const first = { page: 2, key: key() };
      const view = await openAt([['One'], ['Two'], ['Three']], first);
      await jumpTo(view, { ...first });
      expect(scrolled).toHaveLength(1);
      await jumpTo(view, { page: 2, key: key() });
      expect(scrolled.map((s) => s.page)).toEqual(['2', '2']);
      await jumpTo(view, { page: 3, key: key() });
      expect(scrolled.map((s) => s.page)).toEqual(['2', '2', '3']);
      expect(ringed()).toEqual(['3']);
      expect(page(3)).toHaveFocus();
    });

    it('makes a jump once: back on the page, or reloaded, it stays where it was left', async () => {
      const jump = { page: 2, key: key() };
      const { unmount } = await openAt([['One'], ['Two']], jump);
      expect(scrolled).toHaveLength(1);
      unmount();
      await openAt([['One'], ['Two']], jump);
      expect(scrolled).toHaveLength(1);
      expect(page(2)).not.toHaveFocus();
      expect(JSON.parse(sessionStorage.getItem('pdf-reader:jumps')!)).toContain(`${jump.key} /rules/x.pdf 2`);
    });

    it('passes over a jump an earlier load of the page made, and keeps the last 50', async () => {
      const jump = { page: 2, key: key() };
      const older = Array.from({ length: 60 }, (_, i) => `old-${i} /rules/x.pdf 1`);
      sessionStorage.setItem('pdf-reader:jumps', JSON.stringify([...older, `${jump.key} /rules/x.pdf 2`]));
      const view = await openAt([['One'], ['Two']], jump);
      expect(scrolled).toEqual([]);
      await jumpTo(view, { page: 1, key: key() });
      const kept = JSON.parse(sessionStorage.getItem('pdf-reader:jumps')!) as string[];
      expect(kept).toHaveLength(50);
      expect(kept.at(-1)).toMatch(/ \/rules\/x\.pdf 1$/);
      sessionStorage.clear();
    });

    it("says where a jump went, by its rulebook's tab when it has one", async () => {
      const view = await openAt([['One'], ['Two']], { page: 2, key: key(), place: 'Base game' });
      const said = document.querySelector('[aria-live="polite"]')!;
      await waitForHook(() => expect(said).toHaveTextContent('Base game, page 2'));
      await jumpTo(view, { page: 1, key: key() });
      await waitForHook(() => expect(said).toHaveTextContent('Page 1'));
    });

    it('keeps the cited page drawn when it is far from the screen', async () => {
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      const [first, second] = document.querySelectorAll('canvas');
      act(() => {
        observers[0]([{ isIntersecting: false }]);
        observers[1]([{ isIntersecting: false }]);
      });
      expect(first.width).toBe(0);
      expect(second.width).toBeGreaterThan(0);
    });

    it('goes to the last page like any other', async () => {
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      expect(scrolled.map((s) => s.page)).toEqual(['2']);
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
    });

    it('says when the rulebook has no such page, again on each tap, and goes nowhere', async () => {
      // Frames run on demand: a busy machine's real frame could precede
      // the empty-region check.
      const frames = new Map<number, FrameRequestCallback>();
      let id = 0;
      vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
        frames.set(++id, cb);
        return id;
      });
      vi.stubGlobal('cancelAnimationFrame', (n: number) => {
        frames.delete(n);
      });
      const runFrames = () => runDue(frames);
      const view = await openAt([['One'], ['Two']], { page: 9, key: key() });
      const status = screen.getByRole('status');
      runFrames();
      expect(status).toHaveTextContent('This rulebook has 2 pages, so it has no page 9.');
      expect(scrolled).toEqual([]);
      // Emptied and said again, so a screen reader hears it again.
      await jumpTo(view, { page: 9, key: key() });
      expect(status).toBeEmptyDOMElement();
      runFrames();
      expect(status).toHaveTextContent('so it has no page 9.');
      // A search says its own piece.
      await search('two');
      expect(status).toHaveTextContent('1 of 1 · page 2');
    });

    it("tells the page when the rulebook can't be shown", async () => {
      pdf.fail = true;
      const onFail = vi.fn();
      render(<PdfReader src="/rules/x.pdf" title="X rules" onFail={onFail} />);
      await screen.findByText(/couldn’t be shown here/);
      expect(onFail).toHaveBeenCalledTimes(1);
    });

    it('draws nothing for a page that loads only after the reader has closed', async () => {
      pdf.slowPage = 2;
      let load = () => {};
      pdf.slowUntil = new Promise<void>((resolve) => {
        load = resolve;
      });
      pdf.pages = [['One'], ['Two']];
      const view = render(<PdfReader src="/rules/x.pdf" title="X rules" />);
      await screen.findAllByRole('group');
      await flush();
      view.unmount();
      await act(() => Promise.resolve(load()));
      await flush();
      expect(pdf.rendered).toEqual([1]);
    });

    it('reads no text for a page whose drawing was called off', async () => {
      pdf.stepwise = true;
      pdf.pages = [['One']];
      const view = render(<PdfReader src="/rules/x.pdf" title="X rules" />);
      await screen.findAllByRole('group');
      await flush();
      expect(pdf.calls).toEqual(['render 1']);
      view.unmount();
      await flush();
      expect(pdf.calls).toEqual(['render 1']);
    });

    it('lays no text over a page that is closed while its text is read, and calls off the layer when redrawn', async () => {
      let read = () => {};
      pdf.slowText = 1;
      pdf.textUntil = new Promise<void>((resolve) => {
        read = resolve;
      });
      pdf.pages = [['One']];
      const view = render(<PdfReader src="/rules/x.pdf" title="X rules" />);
      await screen.findAllByRole('group');
      await flush();
      const layer = document.querySelector('.textLayer')!;
      view.unmount();
      await act(() => Promise.resolve(read()));
      await flush();
      expect(layer.childElementCount).toBe(0);
    });

    it('calls off a text layer when the width changes, and watches the column no more once closed', async () => {
      const view = await open([['One']]);
      expect(pdf.textCancels).toBe(0);
      act(() => resize(200));
      await flush();
      expect(pdf.textCancels).toBe(1);
      expect(watching.resizeDisconnected).toBe(0);
      view.unmount();
      expect(watching.resizeDisconnected).toBe(1);
    });

    it('does not hear of a failure after the reader has closed', async () => {
      pdf.fail = true;
      const onFail = vi.fn();
      const view = render(<PdfReader src="/rules/x.pdf" title="X rules" onFail={onFail} />);
      view.unmount();
      await flush();
      expect(onFail).not.toHaveBeenCalled();
    });

    it('opens a new rulebook when the address changes under it', async () => {
      const view = await open([['One']]);
      view.rerender(<PdfReader src="/rules/y.pdf" title="Y rules" />);
      await flush();
      expect(pdf.opened).toEqual(['/rules/x.pdf', '/rules/y.pdf']);
    });

    it('listens to the box’s scroll without blocking it', async () => {
      const added = vi.spyOn(HTMLDivElement.prototype, 'addEventListener');
      await open([['One']]);
      // React's own listeners on the root aside.
      const scrolls = added.mock.calls.filter(([type, , options]) => type === 'scroll' && typeof options === 'object');
      expect(scrolls.map((call) => call[2])).toEqual([{ passive: true }]);
    });
    it('marks hits, the current one and the cited passage each in its own colour, and scrolls to the current', async () => {
      const scrolls: ScrollToOptions[] = [];
      Element.prototype.scrollBy = function (options?: unknown) {
        scrolls.push(options as ScrollToOptions);
      };
      try {
        await open([['An outbreak, then an outbreak']]);
        await search('outbreak');
        const hits = [...document.querySelectorAll('mark.pdf-hit')];
        expect(hits[0].className).toContain('bg-search-current');
        expect(hits[1].className).toContain('bg-search-hit');
        expect(hits[1].className).not.toContain('undefined');
        // Once, to centre the current match in the box.
        expect(scrolls).toEqual([{ top: 0, behavior: 'instant' }]);
      } finally {
        delete (Element.prototype as Partial<Element>).scrollBy;
      }
    });

    it('marks and reads the match on a page that is away from the screen', async () => {
      pdf.away = true;
      await open([['One'], ['Two outbreak']]);
      await search('outbreak');
      expect(marks()).toEqual(['outbreak']);
    });

    it('leaves the scroll alone at the top of the page, once its place is known', async () => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
      const by = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const el = this as HTMLElement;
        if (el.dataset.page) return { top: -50, bottom: 150, height: 200, width: 300 } as DOMRect;
        if (el.classList.contains('bg-border')) return { top: 0, bottom: 0, height: 0, width: 300 } as DOMRect;
        return { top: 0, bottom: 0, height: 0, width: 0 } as DOMRect;
      });
      try {
        await open([['One']]);
        act(() => {
          window.dispatchEvent(new Event('scroll'));
        });
        act(() => resize(200));
        expect(by).not.toHaveBeenCalled();
      } finally {
        delete (window as { scrollY?: number }).scrollY;
      }
    });

    it('speaks no more once its reader closes while the scroll is on its way', async () => {
      top = (p) => (p === '2' ? 400 : 0);
      let frames = 0;
      vi.stubGlobal('requestAnimationFrame', () => ++frames);
      const view = await openAt([['One'], ['Two']], { page: 2, key: key() });
      const before = frames;
      const box = pagesBox();
      view.unmount();
      await act(() => {
        box.dispatchEvent(new Event('scrollend'));

        return Promise.resolve();
      });
      await flush();
      expect(frames).toBe(before);
    });

    it('rings and speaks nothing for a page that is drawn only after its reader closes', async () => {
      let paint = () => {};
      pdf.paint = new Promise<void>((resolve) => {
        paint = resolve;
      });
      let frames = 0;
      vi.stubGlobal('requestAnimationFrame', () => ++frames);
      const view = await openAt([['One'], ['Two']], { page: 2, key: key() });
      const el = page(2);
      const before = frames;
      view.unmount();
      await act(() => Promise.resolve(paint()));
      await flush();
      expect(el.classList.contains('pdf-page--cited')).toBe(false);
      expect(frames).toBe(before);
    });

    it('draws the pages around a citation past the end, and keeps no jump for it on a second visit', async () => {
      const view = await openAt([['One'], ['Two']], { page: 9, key: 'past-end' });
      await flush();
      expect(pdf.rendered).toContain(1);
      expect(pdf.rendered).toContain(2);
      view.unmount();
      const frames = new Map<number, FrameRequestCallback>();
      let id = 0;
      vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
        frames.set(++id, cb);
        return id;
      });
      await openAt([['One'], ['Two']], { page: 9, key: 'past-end' });
      expect(frames.size).toBe(0);
    });

    it('says where a passage starts, not where its page does', async () => {
      const frames = new Map<number, FrameRequestCallback>();
      let id = 0;
      vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
        frames.set(++id, cb);
        return id;
      });
      vi.stubGlobal('cancelAnimationFrame', (n: number) => {
        frames.delete(n);
      });
      await openAt(
        [
          ['Setup is quick.'],
          [
            'A preface nobody needs.',
            'If you roll a 7, nobody collects resources.',
            'Then you must move the robber to another hex.',
          ],
        ],
        { page: 2, key: key(), quote: 'On a 7 nobody collects resources, and you move the robber' },
      );
      await flush();
      act(() => {
        for (const cb of frames.values()) cb(0);
      });
      expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent(
        /^Page 2\. Highlighted: If you roll a 7, nobody…$/,
      );
    });

    it('lays one text layer, not two, when the width changes while the text is read', async () => {
      let read = () => {};
      pdf.slowText = 1;
      pdf.textUntil = new Promise<void>((resolve) => {
        read = resolve;
      });
      pdf.pages = [['One']];
      render(<PdfReader src="/rules/x.pdf" title="X rules" />);
      await screen.findAllByRole('group');
      await flush();
      act(() => resize(200));
      await flush();
      await act(() => Promise.resolve(read()));
      await flush();
      expect(pdf.textLayers).toBe(1);
    });

    it('lays one text layer, not two, when the width changes while the text of a page now far away is read', async () => {
      let read = () => {};
      pdf.slowText = 1;
      pdf.textUntil = new Promise<void>((resolve) => {
        read = resolve;
      });
      pdf.pages = [['One']];
      render(<PdfReader src="/rules/x.pdf" title="X rules" />);
      await screen.findAllByRole('group');
      await flush();
      // The page goes far from the screen: no drawing holds the text layer back, which keeps its place.
      act(() => observers[0]([{ isIntersecting: false }]));
      await flush();
      act(() => resize(200));
      await flush();
      await act(() => Promise.resolve(read()));
      await flush();
      expect(pdf.textLayers).toBe(1);
    });

    it('puts no text layer from before a width change on the page when its drawing ends after it', async () => {
      let finish = () => {};
      pdf.layerHolds = [
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
      ];
      pdf.pages = [['Only page']];
      render(<PdfReader src="/rules/x.pdf" title="X rules" />);
      await screen.findAllByRole('group');
      await flush();
      act(() => resize(200));
      await flush();
      expect(pdf.textLayers).toBe(2);
      await act(() => Promise.resolve(finish()));
      await flush();
      // The words are found in the layer now on the page, not the one called off.
      await search('only');
      expect(document.querySelectorAll('mark').length).toBeGreaterThan(0);
    });

    it('says where a jump went once, though the scroll was taken over and the page drawn after', async () => {
      top = (p) => (p === '2' ? 400 : 0);
      let paint = () => {};
      pdf.paint = new Promise<void>((resolve) => {
        paint = resolve;
      });
      let frames = 0;
      vi.stubGlobal('requestAnimationFrame', () => ++frames);
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      await act(() => {
        window.dispatchEvent(new Event('touchstart'));

        return Promise.resolve();
      });
      await flush();
      expect(frames).toBe(1);
      await act(() => Promise.resolve(paint()));
      await flush();
      expect(frames).toBe(1);
    });

    it('keeps the ring of the jump it is on when an earlier jump’s heights arrive late', async () => {
      pdf.slowPage = 2;
      let load = () => {};
      pdf.slowUntil = new Promise<void>((resolve) => {
        load = resolve;
      });
      const view = await openAt([['One'], ['Two']], { page: 2, key: key() });
      await jumpTo(view, { page: 1, key: key() });
      await flush();
      expect(ringed()).toEqual(['1']);
      await act(() => Promise.resolve(load()));
      await flush();
      expect(ringed()).toEqual(['1']);
    });

    it('listens for someone taking the scroll over while it waits, and lets go once it ends', async () => {
      top = (p) => (p === '2' ? 400 : 0);
      const added = vi.spyOn(window, 'addEventListener');
      const onBox = vi.spyOn(HTMLDivElement.prototype, 'addEventListener');
      const offBox = vi.spyOn(HTMLDivElement.prototype, 'removeEventListener');
      const removed = vi.spyOn(window, 'removeEventListener');
      const cleared = vi.spyOn(globalThis, 'clearTimeout');
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
        const call = added.mock.calls.find(([t]) => t === type)!;
        expect(call[2]).toEqual({ passive: true });
        expect(removed.mock.calls.some(([t]) => t === type)).toBe(false);
      }
      cleared.mockClear();
      await act(() => {
        endScroll();

        return Promise.resolve();
      });
      const ended = onBox.mock.calls.find(([t, , options]) => t === 'scrollend' && options === undefined)!;
      expect(offBox.mock.calls).toContainEqual(['scrollend', ended[1]]);
      for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
        const was = added.mock.calls.find(([t]) => t === type)!;
        expect(removed.mock.calls).toContainEqual([type, was[1]]);
      }
      expect(cleared.mock.calls.some(([timer]) => timer !== undefined)).toBe(true);
    });

    it('stops listening when the reader closes while it waits for the scroll', async () => {
      top = (p) => (p === '2' ? 400 : 0);
      const removed = vi.spyOn(window, 'removeEventListener');
      const offBox = vi.spyOn(HTMLDivElement.prototype, 'removeEventListener');
      const view = await openAt([['One'], ['Two']], { page: 2, key: key() });
      removed.mockClear();
      offBox.mockClear();
      view.unmount();
      expect(offBox.mock.calls.some(([t]) => t === 'scrollend')).toBe(true);
      for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
        expect(removed.mock.calls.some(([t]) => t === type)).toBe(true);
      }
    });

    it('says a missing page once, and says nothing of it for a jump to a page that is there', async () => {
      const frames = new Map<number, FrameRequestCallback>();
      let id = 0;
      vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
        frames.set(++id, cb);
        return id;
      });
      vi.stubGlobal('cancelAnimationFrame', (n: number) => {
        frames.delete(n);
      });
      const runFrames = () => runDue(frames);
      const view = await openAt([['One'], ['Two']], { page: 9, key: key() });
      runFrames();
      const status = screen.getByRole('status');
      expect(status).toHaveTextContent('no page 9');
      await jumpTo(view, { page: 2, key: key() });
      runFrames();
      expect(status).not.toHaveTextContent('no page 9');
      expect(status).toBeEmptyDOMElement();
    });

    it('hands back the frame it was waiting for when it speaks again or the reader closes', async () => {
      let id = 0;
      const cancels: number[] = [];
      vi.stubGlobal('requestAnimationFrame', () => ++id);
      vi.stubGlobal('cancelAnimationFrame', (n: number) => cancels.push(n));
      const view = await openAt([['One'], ['Two']], { page: 9, key: key() });
      await jumpTo(view, { page: 9, key: key() });
      expect(cancels.filter((n) => n > 0)).toEqual([1]);
      view.unmount();
      expect(cancels.filter((n) => n > 0)).toEqual([1, 2]);
    });
  });
});
