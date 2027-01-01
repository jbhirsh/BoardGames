// PdfReader marking the passage a citation points to (split from PdfReader.test.tsx).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';
import { waitForHook } from './helpers/waitForHook';

// The stand-in for pdf.js, shared by the reader's test files.
vi.mock('pdfjs-dist', async () => (await import('./helpers/pdfjsFake')).pdfjsFake);

import PdfReader from '../components/PdfReader';

import { pdf } from './helpers/pdfjsFake';
import { currentMark, flush, marks, resize, runDue, search, stubReader } from './helpers/pdfReader';

beforeEach(stubReader);
afterEach(() => vi.unstubAllGlobals());

describe('PdfReader', () => {
  describe('jumping to a cited page', () => {
    const scrolled: { page: string | undefined; options: unknown; above?: string }[] = [];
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
      // A jump scrolls the pages' box, with focus on the page it goes to. A passage
      // out of sight in the box scrolls it again.
      Element.prototype.scrollBy = function (this: Element, options?: unknown) {
        const { top: by, behavior } = options as ScrollToOptions;
        const focused = document.activeElement as HTMLElement;
        const page = focused.dataset.page;
        // The jump goes by the focused page's distance from the box's top.
        const jumped = by === focused.getBoundingClientRect().top - this.getBoundingClientRect().top;
        scrolled.push({ page: jumped ? page : undefined, options: { block: jumped ? 'start' : 'center', behavior } });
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
      jump: {
        page: number;
        endPage?: number;
        key: string;
        place?: string;
        quote?: string;
        more?: { quote: string }[];
      },
    ) {
      pdf.pages = pages;
      const view = render(<PdfReader src="/rules/x.pdf" title="X rules" jump={jump} />);
      await screen.findAllByRole('group');
      await act(async () => {});
      return view;
    }
    const jumpTo = (
      view: { rerender: (ui: React.ReactElement) => void },
      jump: { page: number; key: string; quote?: string },
    ) => act(() => Promise.resolve(view.rerender(<PdfReader src="/rules/x.pdf" title="X rules" jump={jump} />)));

    describe('marking the passage a citation points to', () => {
      const ROBBER = [
        ['Setup is quick.'],
        ['If you roll a 7, nobody collects resources.', 'Then you must move the robber to another hex.'],
      ];
      const QUOTE = 'On a 7 nobody collects resources, and you move the robber';
      const PASSAGE = ['If you roll a 7, nobody collects resources.', 'Then you must move the robber to another hex.'];
      const cites = () => [...document.querySelectorAll('mark.pdf-hit--cited')].map((m) => m.textContent);
      const said = () => document.querySelector('[aria-live="polite"]')!;
      /** Puts the marks `at` pixels down the screen, 20px tall; pages stay where `top` puts them. */
      const marksAt = (at: number) =>
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
          // The pages' box shows the first 768px of the screen.
          if (this.firstElementChild?.matches('[data-page]')) return { top: 0, bottom: 768, height: 768 } as DOMRect;
          const y = this.tagName === 'MARK' ? at : top((this as HTMLElement).dataset.page);
          return { top: y, bottom: y + 20, height: 20 } as DOMRect;
        });

      it('marks every passage a chip cites, says how many, and brings them all into view', async () => {
        const trade = 'Trade with the bank at four to one.';
        const by = vi.fn();
        Element.prototype.scrollBy = (options?: unknown) => {
          if ((options as ScrollToOptions).top) by(options);
        };
        // The dice's sentence 900px down and the bank's 1100px: both below the box's 768px.
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
          if (this.firstElementChild?.matches('[data-page]')) return { top: 0, bottom: 768, height: 768 } as DOMRect;
          if (this.tagName !== 'MARK') return { top: 0, bottom: 20, height: 20 } as DOMRect;
          const y = this.textContent === trade ? 1100 : 900;
          return { top: y, bottom: y + 20, height: 20 } as DOMRect;
        });
        await openAt([['Setup is quick.'], [...PASSAGE, trade]], {
          page: 2,
          key: key(),
          quote: 'Trade with the bank at four to one',
          more: [{ quote: QUOTE }, { quote: 'Nothing like this is on the page at all' }],
        });
        await flush();
        expect(cites()).toEqual([...PASSAGE, trade]);
        // From 900 to 1120 is 220px, in the box's 768px: 274px above it.
        expect(by).toHaveBeenCalledExactlyOnceWith({ top: 626, behavior: 'smooth' });
        await waitForHook(() =>
          expect(said()).toHaveTextContent('Page 2. Highlighted 2 passages: If you roll a 7, nobody…'),
        );
      });

      it("marks the passage the answer's words point to, like a match, and says where it starts", async () => {
        await openAt(ROBBER, { page: 2, key: key(), quote: QUOTE });
        // Whole sentences, so each mark is a whole item of the text layer.
        expect(cites()).toEqual(PASSAGE);
        expect(marks()).toEqual(cites());
        expect(ringed()).toEqual(['2']);
        await waitForHook(() => expect(said()).toHaveTextContent('Page 2. Highlighted: If you roll a 7, nobody…'));
      });

      it('keeps the passage of the jump it is on when the text of an earlier jump comes in late', async () => {
        let late = () => {};
        pdf.slowText = 2;
        pdf.textUntil = new Promise<void>((resolve) => {
          late = resolve;
        });
        const view = await openAt([['Setup is quick.'], ['Trade with the bank at four to one.'], ROBBER[1]], {
          page: 2,
          key: key(),
          quote: 'Trade with the bank at four to one',
        });
        await jumpTo(view, { page: 3, key: key(), quote: QUOTE });
        await flush();
        expect(cites()).toEqual(PASSAGE);
        await act(() => Promise.resolve(late()));
        await flush();
        expect(cites()).toEqual(PASSAGE);
      });

      it('says nothing more once a passage said at the landing is cleared by a search', async () => {
        await openAt(ROBBER, { page: 2, key: key(), quote: QUOTE });
        await waitForHook(() => expect(said()).toHaveTextContent('Page 2. Highlighted: If you roll a 7, nobody…'));
        await search('robber');
        await flush();
        expect(cites()).toEqual([]);
        expect(said()).toHaveTextContent(/^Page 2\. Highlighted: If you roll a 7, nobody…$/);
      });

      it('says nothing more once a passage said after the landing is cleared by a search', async () => {
        let text = () => {};
        pdf.slowText = 2;
        pdf.textUntil = new Promise<void>((resolve) => {
          text = resolve;
        });
        await openAt(ROBBER, { page: 2, key: key(), quote: QUOTE });
        await waitForHook(() => expect(said()).toHaveTextContent(/^Page 2$/));
        await act(() => Promise.resolve(text()));
        await flush();
        await waitForHook(() => expect(said()).toHaveTextContent(/^Highlighted: If you roll a 7, nobody…$/));
        await search('robber');
        await flush();
        expect(cites()).toEqual([]);
        expect(said()).toHaveTextContent(/^Highlighted: If you roll a 7, nobody…$/);
      });

      it('marks nothing, and only rings the page, when too few of the words are there', async () => {
        await openAt(ROBBER, { page: 2, key: key(), quote: 'Trade with the bank at four to one' });
        expect(cites()).toEqual([]);
        expect(ringed()).toEqual(['2']);
        await waitForHook(() => expect(said()).toHaveTextContent(/^Page 2$/));
      });

      it("jumps without waiting for the page's text, and marks the passage, and says it, once the text comes", async () => {
        let text = () => {};
        pdf.slowText = 2;
        pdf.textUntil = new Promise<void>((resolve) => {
          text = resolve;
        });
        await openAt(ROBBER, { page: 2, key: key(), quote: QUOTE });
        expect(scrolled).toMatchObject([{ page: '2' }]);
        expect(ringed()).toEqual(['2']);
        expect(cites()).toEqual([]);
        await waitForHook(() => expect(said()).toHaveTextContent(/^Page 2$/));
        await act(() => Promise.resolve(text()));
        await flush();
        expect(cites()).toEqual(PASSAGE);
        // Said on its own, after the place, which has been said already.
        await waitForHook(() => expect(said()).toHaveTextContent(/^Highlighted: If you roll a 7, nobody…$/));
      });

      it('says the place and the passage as one when the passage is found before the place is said', async () => {
        // Frames run only when the test runs them.
        const frames = new Map<number, FrameRequestCallback>();
        let id = 0;
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
          frames.set(++id, cb);
          return id;
        });
        vi.stubGlobal('cancelAnimationFrame', (n: number) => {
          frames.delete(n);
        });
        let text = () => {};
        pdf.slowText = 2;
        pdf.textUntil = new Promise<void>((resolve) => {
          text = resolve;
        });
        await openAt(ROBBER, { page: 2, key: key(), quote: QUOTE });
        expect(scrolled).toMatchObject([{ page: '2' }]);
        await act(() => Promise.resolve(text()));
        await flush();
        act(() => {
          for (const cb of frames.values()) cb(0);
        });
        expect(said()).toHaveTextContent(/^Page 2\. Highlighted: If you roll a 7, nobody…$/);
      });

      it('says nothing more of a passage found after someone took the scroll over, but marks it', async () => {
        // Frames run on demand, so "nothing more" means no pending
        // frame, not silence.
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
        let text = () => {};
        pdf.slowText = 2;
        pdf.textUntil = new Promise<void>((resolve) => {
          text = resolve;
        });
        top = (p) => (p === '2' ? 400 : 0);
        await openAt(ROBBER, { page: 2, key: key(), quote: QUOTE });
        await act(() => {
          window.dispatchEvent(new Event('touchstart'));

          return Promise.resolve();
        });
        await flush();
        runFrames();
        expect(said()).toHaveTextContent(/^Page 2$/);
        await act(() => Promise.resolve(text()));
        await flush();
        expect(cites()).toEqual(PASSAGE);
        expect(frames.size).toBe(0);
        expect(said()).toHaveTextContent(/^Page 2$/);
      });

      it("still jumps when the page's text won't load", async () => {
        pdf.failPage = 2;
        await openAt(ROBBER, { page: 2, key: key(), quote: QUOTE });
        expect(scrolled).toMatchObject([{ page: '2' }]);
        expect(ringed()).toEqual(['2']);
        expect(cites()).toEqual([]);
      });

      it('keeps the mark until a search, which marks only its own matches', async () => {
        await openAt(ROBBER, { page: 2, key: key(), quote: QUOTE });
        expect(cites()).toHaveLength(2);
        await search('setup');
        expect(cites()).toEqual([]);
        expect(marks()).toEqual(['Setup']);
        expect(screen.getByRole('status')).toHaveTextContent('1 of 1 · page 1');
      });

      it('moves to the next jump, and goes with one that has no words', async () => {
        const view = await openAt([...ROBBER, ['Roll a 7 and move the robber at once.']], {
          page: 2,
          key: key(),
          quote: QUOTE,
        });
        expect(cites()).toHaveLength(2);
        await jumpTo(view, { page: 3, key: key(), quote: QUOTE });
        expect(cites()).toEqual(['Roll a 7 and move the robber at once.']);
        await jumpTo(view, { page: 3, key: key() });
        expect(cites()).toEqual([]);
      });

      it('still shows the current search match when it falls inside the passage', async () => {
        const view = await openAt(ROBBER, { page: 1, key: key() });
        await search('robber');
        await jumpTo(view, { page: 2, key: key(), quote: QUOTE });
        expect(cites()).toEqual([PASSAGE[0], 'Then you must move the ', ' to another hex.']);
        expect(marks()).toEqual([PASSAGE[0], 'Then you must move the ', 'robber', ' to another hex.']);
        expect(currentMark()).toBe('robber');
        expect(document.querySelector('mark.pdf-hit--current')!.parentElement).toHaveTextContent(PASSAGE[1]);
      });

      it('marks the passage around a search match that starts inside it and runs past it', async () => {
        const view = await openAt([['x'], ['Move the robber now.', 'Robber steals.']], { page: 1, key: key() });
        await search('now. Robber');
        await jumpTo(view, { page: 2, key: key(), quote: 'Moving the robber now' });
        expect(marks()).toEqual(['Move the robber ', 'now.', 'Robber']);
        expect(cites()).toEqual(['Move the robber ']);
      });

      it('brings a passage below the fold on screen once the jump is over', async () => {
        marksAt(2000);
        await openAt(ROBBER, { page: 2, key: key(), quote: QUOTE });
        expect(scrolled).toMatchObject([
          { page: '2', options: { block: 'start' } },
          { page: undefined, options: { block: 'center', behavior: 'smooth' } },
        ]);
      });

      it('brings up a passage above the box’s top, on a page already laid out', async () => {
        const view = await openAt(ROBBER, { page: 1, key: key() });
        marksAt(-30);
        scrolled.length = 0;
        await jumpTo(view, { page: 2, key: key(), quote: QUOTE });
        expect(scrolled).toMatchObject([{ page: '2' }, { page: undefined, options: { block: 'center' } }]);
      });

      it('leaves a passage already on screen where it is', async () => {
        marksAt(300);
        await openAt(ROBBER, { page: 2, key: key(), quote: QUOTE });
        expect(scrolled).toMatchObject([{ page: '2' }]);
        expect(scrolled).toHaveLength(1);
      });

      it.each([
        ['top at the box’s top', 0],
        ['bottom at the box’s foot', 748],
      ])('leaves a passage with its %s where it is', async (_name, at) => {
        marksAt(at);
        await openAt(ROBBER, { page: 2, key: key(), quote: QUOTE });
        expect(scrolled).toHaveLength(1);
      });

      it('brings a passage up once, and not again when the text is laid anew', async () => {
        marksAt(300);
        await openAt(ROBBER, { page: 2, key: key(), quote: QUOTE });
        expect(scrolled).toHaveLength(1);
        marksAt(2000);
        act(() => resize(200));
        await flush();
        expect(scrolled).toHaveLength(1);
      });

      it('does not bring a passage up for a jump that was taken over because an earlier one was waiting to', async () => {
        let text = () => {};
        pdf.slowText = 2;
        pdf.textUntil = new Promise<void>((resolve) => {
          text = resolve;
        });
        marksAt(2000);
        // The first jump lands with no passage marked yet: it would bring the passage up when it is.
        const view = await openAt(ROBBER, { page: 2, key: key(), quote: QUOTE });
        // The second is left to the visitor, who scrolls it away.
        const again = jumpTo(view, { page: 2, key: key(), quote: QUOTE });
        top = (p) => (p === '2' ? 400 : 0);
        await again;
        await act(() => {
          window.dispatchEvent(new Event('touchstart'));

          return Promise.resolve();
        });
        await act(() => Promise.resolve(text()));
        await flush();
        expect(cites()).toHaveLength(2);
        expect(scrolled.filter((s) => (s.options as { block?: string } | undefined)?.block === 'center')).toEqual([]);
      });

      it('leaves the scroll to someone who took it over', async () => {
        top = (p) => (p === '2' ? 400 : 0);
        marksAt(2000);
        await openAt(ROBBER, { page: 2, key: key(), quote: QUOTE });
        await act(() => {
          window.dispatchEvent(new Event('touchstart'));

          return Promise.resolve();
        });
        await act(async () => {});
        expect(cites()).toHaveLength(2);
        expect(scrolled).toHaveLength(1);
      });

      // A quote that a page break cuts (#594): page 1's last words and page 2's first.
      describe('across a page break', () => {
        const DEAL = 'Shuffle the mission deck and deal five cards.';
        const DISCARD = 'Afterwards discard every unused trade token.';
        const SPLIT = [
          [DEAL, 'Every mounted knight guards one village'],
          ['and repels barbarian attackers without moving.', DISCARD],
        ];
        const KNIGHT = 'Every mounted knight guards one village and repels barbarian attackers without moving.';
        const HALVES = ['Every mounted knight guards one village', 'and repels barbarian attackers without moving.'];
        const by = vi.fn();
        beforeEach(() => {
          by.mockClear();
          // The jump's own scroll has nowhere to go here, so only the passage's counts.
          Element.prototype.scrollBy = (options?: unknown) => {
            if ((options as ScrollToOptions).top) by(options);
          };
          top = () => 100;
        });
        /** Page 1's mark at `first` pixels down the screen and page 2's at `second`, each 20px tall. */
        const halvesAt = (first: number, second: number) =>
          vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
            const own = this.tagName === 'MARK' ? this.closest<HTMLElement>('[data-page]')!.dataset.page : null;
            // The pages' box shows from 100 to 800 down the screen.
            if (own === null) return { top: 100, bottom: 800, height: 700 } as DOMRect;
            const y = own === '1' ? first : second;
            return { top: y, bottom: y + 20, height: 20 } as DOMRect;
          });
        const jump = () => ({ page: 1, endPage: 2, key: key(), quote: KNIGHT });
        const quoted = () => [...document.querySelectorAll('[data-quoted]')].map((e) => e.getAttribute('data-quoted'));

        it('marks each half on its page, says both pages, and centers the whole', async () => {
          halvesAt(700, 1000);
          // A third page saying it all again is none of the passage's.
          await openAt([...SPLIT, [KNIGHT]], jump());
          await flush();
          expect(cites()).toEqual(HALVES);
          expect(quoted()).toEqual(['here next']);
          // From 700 to 1020 is 320px, in the box's 700px: 190px above it.
          expect(by).toHaveBeenCalledExactlyOnceWith({ top: 410, behavior: 'smooth' });
          await waitForHook(() =>
            expect(said()).toHaveTextContent(
              'Page 1. Highlighted across pages 1 and 2: Every mounted knight guards one village…',
            ),
          );
        });

        it('puts the first half at the box’s top when both cannot fit', async () => {
          halvesAt(700, 1700);
          await openAt(SPLIT, jump());
          await flush();
          expect(by).toHaveBeenCalledExactlyOnceWith({ top: 600, behavior: 'smooth' });
        });

        it('waits for the second page to be marked, though it is off screen', async () => {
          halvesAt(700, 1000);
          pdf.away = true;
          await openAt(SPLIT, jump());
          await flush();
          expect(cites()).toEqual(HALVES);
          expect(by).toHaveBeenCalledOnce();
        });

        it('marks the one page a passage is all on', async () => {
          halvesAt(700, 1000);
          await openAt(SPLIT, { ...jump(), quote: DEAL });
          await flush();
          expect(cites()).toEqual([DEAL]);
          await waitForHook(() =>
            expect(said()).toHaveTextContent('Page 1. Highlighted: Shuffle the mission deck and deal…'),
          );
        });

        it('marks only the second page for a passage that is all there', async () => {
          halvesAt(700, 1000);
          await openAt(SPLIT, { ...jump(), quote: DISCARD });
          await flush();
          expect(cites()).toEqual([DISCARD]);
          expect(quoted()).toEqual(['next']);
          expect(by).toHaveBeenCalledOnce();
          await waitForHook(() =>
            expect(said()).toHaveTextContent(
              'Page 1. Highlighted on page 2: Afterwards discard every unused trade token.',
            ),
          );
        });

        it('searches the one page when the rulebook ends at it', async () => {
          halvesAt(700, 1000);
          await openAt(SPLIT.slice(0, 1), jump());
          await flush();
          expect(by).not.toHaveBeenCalled();
          expect(cites()).toEqual(HALVES.slice(0, 1));
        });
      });
    });
  });
});
