import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { startTransition } from 'react';
import { createRoot } from 'react-dom/client';
import { waitForHook } from './helpers/waitForHook';

// The stand-in for pdf.js, shared by the reader's test files.
vi.mock('pdfjs-dist', async () => (await import('./helpers/pdfjsFake')).pdfjsFake);

import PdfReader from '../components/PdfReader';
import { WARM_TURN_MS } from '../pdfjs/documents';
import { stubMatchMedia } from './helpers/stubMatchMedia';

import { pdf } from './helpers/pdfjsFake';
import {
  currentMark,
  flush,
  marks,
  observers,
  open,
  ports,
  resize,
  search,
  stubReader,
  watching,
} from './helpers/pdfReader';

beforeEach(stubReader);
afterEach(() => vi.unstubAllGlobals());

describe('PdfReader', () => {
  it('loads the PDF on demand and draws every page with its text', async () => {
    await open([['Set up the board'], ['Take turns']]);
    expect(pdf.options).toMatchObject({
      url: '/rules/x.pdf',
      wasmUrl: '/pdfjs/wasm/',
      standardFontDataUrl: '/pdfjs/standard_fonts/',
      disableAutoFetch: true,
      disableStream: true,
    });
    expect(screen.getByRole('region', { name: 'X rules' })).toBeInTheDocument();
    expect(screen.getByText('Set up the board')).toBeInTheDocument();
    expect(screen.getByText('Take turns')).toBeInTheDocument();
    expect(document.querySelectorAll('.pdf-page')).toHaveLength(2);
  });

  it('says so while the PDF loads', () => {
    pdf.pages = [['x']];
    render(<PdfReader src="/rules/x.pdf" title="X rules" />);
    expect(screen.getByText('Loading the rulebook…')).toBeInTheDocument();
  });

  it("says so when the PDF cannot be shown, with no search for a rulebook that isn't there", async () => {
    pdf.fail = true;
    render(<PdfReader src="/rules/x.pdf" title="X rules" />);
    expect(screen.getByRole('button', { name: 'Search the rulebook' })).toBeInTheDocument();
    expect(await screen.findByText(/couldn’t be shown here/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Search the rulebook' })).not.toBeInTheDocument();
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox', { name: 'Search the rulebook' })).not.toBeInTheDocument();
  });

  it('says what the page gives it instead, when given a note, or nothing for a null one', async () => {
    pdf.fail = true;
    const onFail = vi.fn();
    const { rerender } = render(<PdfReader src="/rules/x.pdf" title="X rules" onFail={onFail} failNote={null} />);
    await waitForHook(() => expect(onFail).toHaveBeenCalledWith('/rules/x.pdf'));
    expect(screen.queryByText(/couldn’t be shown here/)).not.toBeInTheDocument();
    expect(screen.queryByText('Loading the rulebook…')).not.toBeInTheDocument();
    rerender(<PdfReader src="/rules/x.pdf" title="X rules" onFail={onFail} failNote={<p>Not saved here.</p>} />);
    expect(screen.getByText('Not saved here.')).toBeInTheDocument();
    expect(screen.queryByText(/couldn’t be shown here/)).not.toBeInTheDocument();
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
  });

  it('finds matches across pages, marks them and steps through them', async () => {
    await open([['An outbreak happens', 'then another outbreak'], ['Outbreak marker']]);
    await search('outbreak');
    expect(screen.getByRole('status')).toHaveTextContent('1 of 3 · page 1');
    expect(marks()).toEqual(['outbreak', 'outbreak', 'Outbreak']);
    expect(currentMark()).toBe('outbreak');
    // The mark wraps only the match; the rest of the item's text stays put.
    expect(document.querySelector('.textLayer span')?.textContent).toBe('An outbreak happens');

    fireEvent.click(screen.getByRole('button', { name: 'Next match' }));
    expect(screen.getByRole('status')).toHaveTextContent('2 of 3 · page 1');
    fireEvent.click(screen.getByRole('button', { name: 'Next match' }));
    expect(screen.getByRole('status')).toHaveTextContent('3 of 3 · page 2');
    expect(currentMark()).toBe('Outbreak');
    fireEvent.click(screen.getByRole('button', { name: 'Next match' }));
    expect(screen.getByRole('status')).toHaveTextContent('1 of 3 · page 1');
    fireEvent.click(screen.getByRole('button', { name: 'Previous match' }));
    expect(screen.getByRole('status')).toHaveTextContent('3 of 3 · page 2');
  });

  it('marks a phrase split across text items in each of them', async () => {
    await open([['Place a research', 'station in Atlanta']]);
    await search('research station');
    expect(screen.getByRole('status')).toHaveTextContent('1 of 1 · page 1');
    expect(marks()).toEqual(['research', 'station']);
    expect(screen.queryByRole('button', { name: 'Next match' })).not.toBeInTheDocument();
  });

  it('clears the old marks on a new search and says when nothing matches', async () => {
    await open([['Draw two cards']]);
    await search('draw');
    expect(marks()).toEqual(['Draw']);
    await search('epidemic');
    expect(screen.getByRole('status')).toHaveTextContent('No matches for “epidemic”.');
    expect(marks()).toEqual([]);
    expect(screen.getByText('Draw two cards')).toBeInTheDocument();
  });

  it('ignores a blank search', async () => {
    await open([['Draw two cards']]);
    await search('   ');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('says a scanned rulebook has no text to search', async () => {
    await open([[], []]);
    await search('werewolf');
    expect(screen.getByRole('status')).toHaveTextContent(/scanned image/);
  });

  it('stops loading when it goes away', async () => {
    const { unmount } = await open([['x']]);
    unmount();
    expect(pdf.destroyed).toBe(1);
  });

  it('ignores a scroll that arrives as the reader goes away', async () => {
    pdf.pages = [['x']];
    const host = document.createElement('div');
    document.body.append(host);
    const actEnv = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const wasAct = actEnv.IS_REACT_ACT_ENVIRONMENT;
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => errors.push(e.message);
    window.addEventListener('error', onError);
    const root = createRoot(host);
    await act(() => Promise.resolve(root.render(<PdfReader src="/rules/x.pdf" title="X rules" />)));
    await screen.findAllByRole('group');
    // A page change commits in a transition. React clears the ref a task before
    // dropping the scroll listener. A scroll between finds no reader.
    actEnv.IS_REACT_ACT_ENVIRONMENT = false;
    const gone = new Promise<void>((resolve) => {
      new MutationObserver((_, watch) => {
        watch.disconnect();
        window.dispatchEvent(new Event('scroll'));
        resolve();
      }).observe(host, { childList: true });
    });
    startTransition(() => root.render(null));
    await gone;
    actEnv.IS_REACT_ACT_ENVIRONMENT = wasAct;
    await act(() => Promise.resolve(root.unmount()));
    window.removeEventListener('error', onError);
    host.remove();
    expect(errors).toEqual([]);
  });

  it('stops listening to the shared worker for failure once it goes away', async () => {
    const { unmount } = await open([['x']]);
    const listeners = ports.map((port) => vi.spyOn(port, 'removeEventListener'));
    unmount();
    expect(listeners.some((spy) => spy.mock.calls.some(([type]) => type === 'error'))).toBe(true);
  });

  it('opens the next rulebook on the same worker, which closing one leaves running', async () => {
    const { rerender } = await open([['First book']]);
    pdf.pages = [['Second book']];
    rerender(<PdfReader key="next" src="/rules/y.pdf" title="Y rules" />);
    expect(await screen.findByText('Second book')).toBeInTheDocument();
    expect(pdf.destroyed).toBe(1);
    // One worker, made once from one port, handed to every document.
    expect(pdf.workers).toHaveLength(1);
    expect(ports).toHaveLength(1);
    expect((pdf.options as { worker: unknown }).worker).toBeInstanceOf(Object);
  });

  it('gives a page image back once the page is far from the screen', async () => {
    await open([['Only page']]);
    const canvas = document.querySelector('canvas')!;
    expect(pdf.renders).toBe(1);
    act(() => observers[0]([{ isIntersecting: false }]));
    expect(canvas.width).toBe(0);
    // Its text stays, for search and selection.
    expect(screen.getByText('Only page')).toBeInTheDocument();
    act(() => observers[0]([{ isIntersecting: true }]));
    await act(async () => {});
    expect(pdf.renders).toBe(2);
  });

  it('draws and lays nothing while the column has no width, and again once it has one', async () => {
    await open([['Only page']]);
    const canvas = document.querySelector('canvas')!;
    const [renders, layers] = [pdf.renders, pdf.textLayers];
    expect(canvas.width).toBe(300);
    act(() => resize(0));
    await flush();
    expect(canvas.width).toBe(0);
    expect(pdf.renders).toBe(renders);
    expect(pdf.textLayers).toBe(layers);
    act(() => resize(200));
    await flush();
    expect(canvas.width).toBe(200);
    expect(pdf.renders).toBeGreaterThan(renders);
  });

  it('lays the text of a page that waited its turn once its drawing is called off, as when the browser is zoomed', async () => {
    const media = stubMatchMedia(false);
    vi.stubGlobal('devicePixelRatio', 1);
    pdf.stepwise = true;
    pdf.pages = [['One'], ['Two'], ['Three']];
    render(<PdfReader src="/rules/x.pdf" title="X rules" />);
    await screen.findAllByRole('group');
    await flush();
    // One page is drawn at a time; the text of every page waits for its image.
    expect(pdf.rendered).toHaveLength(1);
    expect(screen.queryByText('Two')).not.toBeInTheDocument();
    expect(screen.queryByText('Three')).not.toBeInTheDocument();
    vi.stubGlobal('devicePixelRatio', 1.5);
    await act(() => Promise.resolve(media.set(false)));
    await flush();
    // The drawings that were waiting are gone, and their text no longer waits for them.
    expect(screen.getByText('Two')).toBeInTheDocument();
    expect(screen.getByText('Three')).toBeInTheDocument();
    // A drawing cancelled before its turn never starts: page 2 was wanted by text and new drawing only.
    expect(pdf.pageAsks.filter((n) => n === 2)).toHaveLength(2);
  });

  it('draws the pages again for a new pixel ratio, as when the browser is zoomed', async () => {
    const media = stubMatchMedia(false);
    vi.stubGlobal('devicePixelRatio', 1);
    await open([['Only page']]);
    const canvas = document.querySelector('canvas')!;
    expect(canvas.width).toBe(300);
    expect(media.matchMedia).toHaveBeenCalledWith('(resolution: 1dppx)');
    vi.stubGlobal('devicePixelRatio', 1.5);
    await act(() => Promise.resolve(media.set(false)));
    expect(canvas.width).toBe(450);
    // And it listens for the next change from there.
    expect(media.matchMedia).toHaveBeenCalledWith('(resolution: 1.5dppx)');
  });

  it('searches past a page that will not load', async () => {
    pdf.failPage = 1;
    await open([['Broken page'], ['Draw a card']]);
    await search('draw');
    expect(screen.getByRole('status')).toHaveTextContent('1 of 1 · page 2');
  });

  it('draws one page at a time: the most on screen first, then the nearest, each with its text before the next', async () => {
    // 768px screen: page 3 shows 400px, 2 300, 4 68; 1 is 100px above, 5
    // 332px below.
    const boxes: Record<string, [number, number]> = {
      1: [-900, -100],
      2: [-100, 300],
      3: [300, 700],
      4: [700, 1100],
      5: [1100, 1500],
    };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const [top, bottom] = boxes[(this as HTMLElement).dataset.page ?? ''] ?? [0, 0];
      return { top, bottom, height: bottom - top } as DOMRect;
    });
    pdf.stepwise = true;
    pdf.pages = [['One'], ['Two'], ['Three'], ['Four'], ['Five']];
    render(<PdfReader src="/rules/x.pdf" title="X rules" />);
    await screen.findAllByRole('group');
    await flush();
    expect(pdf.rendered).toEqual([3]);
    // A page's text is laid over its image once that is drawn.
    expect(screen.queryByText('Three')).not.toBeInTheDocument();
    for (const [i, next] of [2, 4, 1, 5].entries()) {
      await act(() => Promise.resolve(pdf.steps[i]()));
      await flush();
      expect(pdf.rendered.at(-1)).toBe(next);
      // Never more than one at a time.
      expect(pdf.rendered).toHaveLength(i + 2);
    }
    expect(screen.getByText('Three')).toBeInTheDocument();
    expect(screen.queryByText('Five')).not.toBeInTheDocument();
    // Each page's text is read before the next page is drawn.
    expect(pdf.calls.slice(0, 8)).toEqual([
      'render 3',
      'text 3',
      'render 2',
      'text 2',
      'render 4',
      'text 4',
      'render 1',
      'text 1',
    ]);
    await act(() => Promise.resolve(pdf.steps[4]()));
    await flush();
    expect(screen.getByText('Five')).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it("starts drawing the next page only once the last one's text is read", async () => {
    let text = () => {};
    pdf.slowText = 1;
    pdf.textUntil = new Promise<void>((resolve) => {
      text = resolve;
    });
    pdf.stepwise = true;
    pdf.pages = [['One'], ['Two']];
    render(<PdfReader src="/rules/x.pdf" title="X rules" />);
    await screen.findAllByRole('group');
    await flush();
    await act(() => Promise.resolve(pdf.steps[0]()));
    await flush();
    expect(pdf.rendered).toEqual([1]);
    await act(() => Promise.resolve(text()));
    await flush();
    expect(pdf.rendered).toEqual([1, 2]);
  });

  it("gives a page's turn back at once when it goes away while still loading", async () => {
    pdf.slowPage = 2;
    pdf.slowUntil = new Promise<void>(() => {});
    pdf.away = true;
    pdf.pages = [['One'], ['Two']];
    render(<PdfReader src="/rules/x.pdf" title="X rules" />);
    await screen.findAllByRole('group');
    await flush();
    act(() => observers[1]([{ isIntersecting: true }]));
    await flush();
    act(() => observers[0]([{ isIntersecting: true }]));
    await flush();
    // Page 2 never loads, so page 1 waits for it.
    expect(pdf.rendered).toEqual([]);
    act(() => observers[1]([{ isIntersecting: false }]));
    await flush();
    expect(pdf.rendered).toEqual([1]);
  });

  it("draws a search's match at once, beside a page already being drawn", async () => {
    pdf.stepwise = true;
    pdf.away = true;
    pdf.pages = [['One'], ['Two'], ['Draw three cards']];
    render(<PdfReader src="/rules/x.pdf" title="X rules" />);
    await screen.findAllByRole('group');
    await flush();
    act(() => observers[0]([{ isIntersecting: true }]));
    await flush();
    expect(pdf.rendered).toEqual([1]);
    act(() => observers[1]([{ isIntersecting: true }]));
    await search('cards');
    await flush();
    // Page 2 waits its turn; page 3, holding the match, doesn't.
    expect(pdf.rendered).toEqual([1, 3]);
  });

  describe('getting a cited rulebook ready ahead of a tap', () => {
    const Y = { src: '/rules/y.pdf', page: 2 };
    // A fast connection that isn't mobile data, where a warm fetches the cited page's parts.
    beforeEach(() => {
      Object.defineProperty(navigator, 'connection', { value: { effectiveType: '4g' }, configurable: true });
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(new Response(null))),
      );
    });
    afterEach(() => {
      delete (navigator as { connection?: unknown }).connection;
      vi.useRealTimers();
    });

    it('opens it as the answer lands, draws the cited page out of sight, and the reader for it uses that', async () => {
      pdf.pages = [['One'], ['Two']];
      const { rerender, unmount } = render(<PdfReader src="/rules/x.pdf" title="X rules" />);
      await screen.findByText('One');
      await flush();
      const drawn = pdf.renders;
      rerender(<PdfReader src="/rules/x.pdf" title="X rules" warm={[Y]} />);
      await flush();
      expect(pdf.opened).toEqual(['/rules/x.pdf', '/rules/y.pdf']);
      expect(pdf.rendered.slice(drawn)).toEqual([2]);
      expect(pdf.calls.filter((c) => c === 'text 2')).toHaveLength(2);
      // The tab is changed: no second opening, and the first tab's rulebook closes.
      rerender(<PdfReader key="y" src="/rules/y.pdf" title="Y rules" warm={[Y]} />);
      expect(await screen.findByRole('region', { name: 'Y rules' })).toBeInTheDocument();
      await flush();
      expect(pdf.opened).toEqual(['/rules/x.pdf', '/rules/y.pdf']);
      // Page 2's text, read by the warming, isn't read again.
      expect(pdf.calls.filter((c) => c === 'text 2')).toHaveLength(2);
      expect(pdf.destroyed).toBe(1);
      // Leaving the rules page closes the one kept.
      unmount();
      await flush();
      expect(pdf.destroyed).toBe(2);
    });

    it('waits for its own rulebook to open first', async () => {
      let open = () => {};
      pdf.slowDoc = '/rules/x.pdf';
      pdf.docUntil = new Promise<void>((resolve) => {
        open = resolve;
      });
      pdf.pages = [['One'], ['Two']];
      render(<PdfReader src="/rules/x.pdf" title="X rules" warm={[Y]} />);
      await flush();
      expect(pdf.opened).toEqual(['/rules/x.pdf']);
      await act(() => Promise.resolve(open()));
      await flush();
      expect(pdf.opened).toEqual(['/rules/x.pdf', '/rules/y.pdf']);
    });

    it("draws nothing out of sight that hadn't started when the reader closes", async () => {
      pdf.stepwise = true;
      pdf.pages = [['One'], ['Two']];
      const { unmount } = render(<PdfReader src="/rules/x.pdf" title="X rules" warm={[Y]} />);
      await screen.findAllByRole('group');
      await flush();
      // Pages 1 and 2 are on screen, the first being drawn; y is open, its
      // drawing waiting its turn.
      expect(pdf.opened).toEqual(['/rules/x.pdf', '/rules/y.pdf']);
      unmount();
      await flush();
      expect(pdf.drawn).toEqual(['/rules/x.pdf 1']);
    });

    it("keeps drawing its own pages while the cited rulebook's network stalls", async () => {
      pdf.slowDoc = '/rules/y.pdf';
      pdf.docUntil = new Promise<void>(() => {});
      pdf.pages = [['One'], ['Two'], ['Three']];
      render(<PdfReader src="/rules/x.pdf" title="X rules" warm={[Y]} />);
      await screen.findByText('Three');
      await flush();
      expect(pdf.opened).toEqual(['/rules/x.pdf', '/rules/y.pdf']);
      expect(pdf.drawn).toEqual(['/rules/x.pdf 1', '/rules/x.pdf 2', '/rules/x.pdf 3']);
    });

    it("gives its own pages their turn back when the drawing out of sight doesn't finish", async () => {
      // The warm is timed from drawing start, so fake timeouts from the
      // outset. The flushes yield to the real loop; avoid RTL's async queries.
      // Fake frames too, as jsdom times them off setTimeout.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
      const tick = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
      pdf.hangFrom = '/rules/y.pdf';
      pdf.away = true;
      pdf.pages = [['One'], ['Two']];
      render(<PdfReader src="/rules/x.pdf" title="X rules" warm={[Y]} />);
      await tick();
      await tick();
      expect(screen.getAllByRole('group')).toHaveLength(2);
      // Page 2 comes near, off screen: after the warm, which never finishes.
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        return (
          (this as HTMLElement).dataset.page === '2' ? { top: 900, bottom: 1000 } : { top: -2000, bottom: -1500 }
        ) as DOMRect;
      });
      act(() => observers[1]([{ isIntersecting: true }]));
      await tick();
      expect(pdf.drawn).toEqual(['/rules/y.pdf 2']);
      await tick(WARM_TURN_MS - 1);
      expect(pdf.drawn).toEqual(['/rules/y.pdf 2']);
      await tick(1);
      await tick();
      expect(pdf.drawn).toEqual(['/rules/y.pdf 2', '/rules/x.pdf 2']);
      vi.restoreAllMocks();
    });

    it('opens a kept rulebook afresh, once, when it fails to load after all', async () => {
      let open = () => {};
      pdf.slowDoc = '/rules/y.pdf';
      pdf.docUntil = new Promise<void>((resolve) => {
        open = resolve;
      });
      pdf.failNext = '/rules/y.pdf';
      pdf.pages = [['One'], ['Two']];
      const { rerender } = render(<PdfReader src="/rules/x.pdf" title="X rules" warm={[Y]} />);
      await screen.findByText('One');
      await flush();
      // The tab is changed while y is still opening, and y's opening fails.
      pdf.slowDoc = '';
      rerender(<PdfReader key="y" src="/rules/y.pdf" title="Y rules" warm={[Y]} />);
      await act(() => Promise.resolve(open()));
      await flush();
      expect(pdf.opened).toEqual(['/rules/x.pdf', '/rules/y.pdf', '/rules/y.pdf']);
      expect(await screen.findByText('Two')).toBeInTheDocument();
      expect(screen.queryByText(/couldn’t be shown here/)).not.toBeInTheDocument();
    });

    it('draws nothing of a rulebook that opens only after the reader has closed', async () => {
      let open = () => {};
      pdf.slowDoc = '/rules/y.pdf';
      pdf.docUntil = new Promise<void>((resolve) => {
        open = resolve;
      });
      pdf.pages = [['One'], ['Two']];
      const { unmount } = render(<PdfReader src="/rules/x.pdf" title="X rules" warm={[Y]} />);
      await screen.findAllByRole('group');
      await flush();
      unmount();
      await act(() => Promise.resolve(open()));
      await flush();
      expect(pdf.drawn.filter((d) => d.startsWith('/rules/y.pdf'))).toEqual([]);
    });

    it('does not open a kept rulebook afresh when its reader closed before it failed', async () => {
      let open = () => {};
      pdf.slowDoc = '/rules/y.pdf';
      pdf.docUntil = new Promise<void>((resolve) => {
        open = resolve;
      });
      pdf.failNext = '/rules/y.pdf';
      pdf.pages = [['One'], ['Two']];
      const { rerender } = render(<PdfReader src="/rules/x.pdf" title="X rules" warm={[Y]} />);
      await screen.findByText('One');
      await flush();
      pdf.slowDoc = '';
      rerender(<PdfReader key="y" src="/rules/y.pdf" title="Y rules" warm={[Y]} />);
      rerender(<div />);
      await act(() => Promise.resolve(open()));
      await flush();
      expect(pdf.opened).toEqual(['/rules/x.pdf', '/rules/y.pdf']);
    });

    it('gets nothing ready offline', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      pdf.pages = [['One'], ['Two']];
      render(<PdfReader src="/rules/x.pdf" title="X rules" warm={[Y]} />);
      await screen.findByText('One');
      await flush();
      expect(pdf.opened).toEqual(['/rules/x.pdf']);
      vi.restoreAllMocks();
    });

    it('leaves its own rulebook to itself', async () => {
      pdf.pages = [['One'], ['Two']];
      render(<PdfReader src="/rules/x.pdf" title="X rules" warm={[{ src: '/rules/x.pdf', page: 2 }]} />);
      await screen.findByText('One');
      await flush();
      expect(pdf.opened).toEqual(['/rules/x.pdf']);
    });

    it('waits for the pages on screen, and goes before those off it', async () => {
      pdf.stepwise = true;
      pdf.away = true;
      pdf.pages = [['One'], ['Two']];
      const { rerender } = render(<PdfReader src="/rules/x.pdf" title="X rules" />);
      await screen.findAllByRole('group');
      await flush();
      // Page 1 is on screen and being drawn; page 2 comes near, off screen.
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        return (
          (this as HTMLElement).dataset.page === '2' ? { top: 900, bottom: 1000 } : { top: 0, bottom: 500 }
        ) as DOMRect;
      });
      act(() => observers[0]([{ isIntersecting: true }]));
      await flush();
      act(() => observers[1]([{ isIntersecting: true }]));
      rerender(<PdfReader src="/rules/x.pdf" title="X rules" warm={[Y]} />);
      await flush();
      // Opened at once, outside the queue; drawn only in its turn.
      expect(pdf.opened).toEqual(['/rules/x.pdf', '/rules/y.pdf']);
      expect(pdf.drawn).toEqual(['/rules/x.pdf 1']);
      await act(() => Promise.resolve(pdf.steps[0]()));
      await flush();
      // The warming draws y's page 2; x's page 2, off screen, waits for it.
      expect(pdf.drawn).toEqual(['/rules/x.pdf 1', '/rules/y.pdf 2']);
      await act(() => Promise.resolve(pdf.steps[1]()));
      await flush();
      expect(pdf.drawn).toEqual(['/rules/x.pdf 1', '/rules/y.pdf 2', '/rules/x.pdf 2']);
      vi.restoreAllMocks();
    });
  });

  describe("the reader's bar, its place and its pages' drawing", () => {
    const layout = { readerTop: 0, boxWidth: 300, pages: {} as Record<string, [number, number]> };
    const scrollTo = (y: number) => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: y });
      act(() => {
        window.dispatchEvent(new Event('scroll'));
      });
    };
    const bar = () => document.querySelector<HTMLElement>('.pdf-search')!;
    const hidden = () => bar().classList.contains('-translate-y-full');
    const releasePages = () => {
      layout.readerTop = 0;
      layout.boxWidth = 300;
      layout.pages = {};
    };

    beforeEach(() => {
      releasePages();
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const el = this as HTMLElement;
        if (el.tagName === 'SECTION') return { top: layout.readerTop, bottom: 0, height: 0, width: 0 } as DOMRect;
        const box = layout.pages[el.dataset.page ?? ''];
        if (box) return { top: box[0], bottom: box[1], height: box[1] - box[0], width: 300 } as DOMRect;
        if (el.classList.contains('bg-border'))
          return { top: 0, bottom: 0, height: 0, width: layout.boxWidth } as DOMRect;
        return { top: 0, bottom: 0, height: 0, width: 0 } as DOMRect;
      });
    });
    afterEach(() => {
      delete (window as { scrollY?: number }).scrollY;
      vi.restoreAllMocks();
    });

    describe('the search bar on a scroll', () => {
      it('slides away on a scroll down of more than 6px once the reader has gone off the top, and shows with a scroll up of more than 3px', async () => {
        await open([['One']]);
        layout.readerTop = -9;
        expect(hidden()).toBe(false);
        expect(bar()).not.toHaveAttribute('inert');
        scrollTo(6);
        expect(hidden()).toBe(false);
        scrollTo(13);
        expect(hidden()).toBe(true);
        expect(bar()).toHaveAttribute('inert');
        // Three up is not enough, four is.
        scrollTo(10);
        expect(hidden()).toBe(true);
        scrollTo(6);
        expect(hidden()).toBe(false);
        expect(bar()).not.toHaveAttribute('inert');
        // Each scroll is measured from the one before it.
        scrollTo(12);
        expect(hidden()).toBe(false);
        scrollTo(19);
        expect(hidden()).toBe(true);
      });

      it('stays while the reader is not yet off the top of the screen, and returns when it comes back', async () => {
        await open([['One']]);
        layout.readerTop = -8;
        scrollTo(100);
        expect(hidden()).toBe(false);
        layout.readerTop = -9;
        scrollTo(200);
        expect(hidden()).toBe(true);
        layout.readerTop = 0;
        scrollTo(300);
        expect(hidden()).toBe(false);
      });

      it('stays while the search is open, and returns when it opens', async () => {
        await open([['One']]);
        layout.readerTop = -50;
        scrollTo(100);
        expect(hidden()).toBe(true);
        fireEvent.click(screen.getByRole('button', { name: 'Search the rulebook' }));
        expect(hidden()).toBe(false);
        scrollTo(300);
        expect(hidden()).toBe(false);
        expect(bar()).not.toHaveAttribute('inert');
      });

      it('stops listening when the reader closes', async () => {
        const removed = vi.spyOn(window, 'removeEventListener');
        const view = await open([['One']]);
        view.unmount();
        expect(removed.mock.calls.filter(([type]) => type === 'scroll')).toHaveLength(2);
      });
    });

    describe('keeping its place when the column changes width', () => {
      const scrollBy = () => vi.spyOn(window, 'scrollBy').mockImplementation(() => {});

      it('puts the page that was at the top, and how far into it, back at the top', async () => {
        await open([['One'], ['Two']]);
        layout.pages = { 1: [-50, 150], 2: [150, 350] };
        scrollTo(100);
        layout.pages = { 1: [-10, 390], 2: [390, 790] };
        const by = scrollBy();
        layout.boxWidth = 200;
        act(() => resize(200));
        // A quarter of the way into a first page that is now 400 tall.
        expect(by).toHaveBeenCalledTimes(1);
        expect(by).toHaveBeenCalledWith(0, 90);
      });

      it.each([
        ['a page that ends at the top of the screen is the one above it', { 1: [-100, 0], 2: [0, 100] }, 1, 20],
        ['a page with no height is passed over', { 1: [5, 5], 2: [5, 105] }, 1, 20],
        ['a page below the top is at its start', { 1: [40, 140], 2: [140, 240] }, 0, 20],
      ] as const)('%s', async (_name, before, index, shown) => {
        await open([['One'], ['Two']]);
        layout.pages = before as unknown as typeof layout.pages;
        scrollTo(100);
        layout.pages = { [index + 1]: [shown, shown + 100] };
        const by = scrollBy();
        layout.boxWidth = 200;
        act(() => resize(200));
        expect(by).toHaveBeenCalledWith(0, shown);
      });

      it("remembers the place only while the pages are at the width they were drawn at, to the pixel's whole", async () => {
        await open([['One'], ['Two']]);
        layout.pages = { 1: [-50, 150], 2: [150, 350] };
        layout.boxWidth = 300.6;
        scrollTo(100);
        // The phone turning scrolls the page while it reflows: not the reader's.
        layout.pages = { 1: [-100, 100], 2: [100, 300] };
        layout.boxWidth = 299.9;
        scrollTo(150);
        layout.pages = { 1: [-10, 390], 2: [390, 790] };
        const by = scrollBy();
        layout.boxWidth = 200;
        act(() => resize(200.7));
        expect(by).toHaveBeenCalledWith(0, 90);
      });

      it('leaves the scroll alone at the top of the page, or with no place yet remembered', async () => {
        await open([['One'], ['Two']]);
        layout.pages = { 1: [-50, 150], 2: [150, 350] };
        const by = scrollBy();
        // Scrolled, but not a scroll event heard yet.
        Object.defineProperty(window, 'scrollY', { configurable: true, value: 100 });
        act(() => resize(250));
        expect(by).not.toHaveBeenCalled();
        scrollTo(100);
        scrollTo(0);
        layout.boxWidth = 200;
        act(() => resize(200));
        expect(by).not.toHaveBeenCalled();
      });

      it('stops listening to the scroll and the column when the reader closes', async () => {
        const removed = vi.spyOn(window, 'removeEventListener');
        const view = await open([['One']]);
        view.unmount();
        expect(removed.mock.calls.filter(([type]) => type === 'scroll')).toHaveLength(2);
      });
    });

    describe('the search bar and its field', () => {
      it('puts the cursor in the field as the search opens, and is back to the magnifier when closed', async () => {
        await open([['One']]);
        fireEvent.click(screen.getByRole('button', { name: 'Search the rulebook' }));
        expect(screen.getByRole('searchbox', { name: 'Search the rulebook' })).toHaveFocus();
        fireEvent.click(screen.getByRole('button', { name: 'Close search' }));
        expect(screen.queryByRole('search')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Search the rulebook' })).toBeEnabled();
        // Focus goes back to what opened the search (#780).
        expect(screen.getByRole('button', { name: 'Search the rulebook' })).toHaveFocus();
      });

      it.each([
        ['its ✕', () => fireEvent.click(screen.getByRole('button', { name: 'Close search' }))],
        ['Escape in the field', () => fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' })],
        [
          'Escape on a match arrow',
          () => fireEvent.keyDown(screen.getByRole('button', { name: 'Next match' }), { key: 'Escape' }),
        ],
      ])('is dismissed with its marks, count and arrows by %s', async (_, dismiss) => {
        await open([['tile tile']]);
        await search('tile');
        await flush();
        expect(marks()).toHaveLength(2);
        dismiss();
        await flush();
        expect(screen.queryByRole('search')).not.toBeInTheDocument();
        expect(marks()).toEqual([]);
        expect(screen.queryByRole('button', { name: 'Next match' })).not.toBeInTheDocument();
        expect(screen.getByRole('status')).toBeEmptyDOMElement();
        fireEvent.click(screen.getByRole('button', { name: 'Search the rulebook' }));
        expect(screen.getByRole('searchbox')).toHaveValue('');
      });

      it('takes its marks, count and arrows away as the field is emptied, and stays open', async () => {
        await open([['tile tile']]);
        await search('tile');
        await flush();
        fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
        await flush();
        expect(marks()).toEqual([]);
        expect(screen.queryByRole('button', { name: 'Next match' })).not.toBeInTheDocument();
        expect(screen.getByRole('search')).toBeInTheDocument();
      });

      it('holds the search button until the rulebook is open, and gives it to a reader with one', async () => {
        const view = await open([['One']]);
        expect(screen.getByRole('button', { name: 'Search the rulebook' })).toBeEnabled();
        fireEvent.click(screen.getByRole('button', { name: 'Search the rulebook' }));
        expect(screen.getByRole('button', { name: 'Search' })).toBeEnabled();
        let open2 = () => {};
        pdf.slowDoc = '/rules/y.pdf';
        pdf.docUntil = new Promise<void>((resolve) => {
          open2 = resolve;
        });
        view.rerender(<PdfReader key="y" src="/rules/y.pdf" title="Y rules" />);
        expect(screen.getByRole('button', { name: 'Search the rulebook' })).toBeDisabled();
        open2();
        await flush();
        expect(screen.getByRole('button', { name: 'Search the rulebook' })).toBeEnabled();
      });

      it('keeps the rulebook’s own controls for a rulebook that cannot be shown, and no row for none', async () => {
        pdf.fail = true;
        const view = render(
          <PdfReader src="/rules/x.pdf" title="X rules" actions={<a href="/rules/x.pdf">Download</a>} />,
        );
        await screen.findByText(/couldn’t be shown here/);
        expect(screen.getByRole('link', { name: 'Download' })).toBeInTheDocument();
        expect(view.container.querySelector('.justify-end')).not.toBeNull();
        view.rerender(<PdfReader src="/rules/x.pdf" title="X rules" />);
        expect(view.container.querySelector('.justify-end')).toBeNull();
      });

      it('draws the rulebook’s own controls at the bar’s right when it can be shown', async () => {
        pdf.pages = [['One']];
        render(<PdfReader src="/rules/x.pdf" title="X rules" actions={<a href="/rules/x.pdf">Download</a>} />);
        await screen.findAllByRole('group');
        expect(bar()).toContainElement(screen.getByRole('link', { name: 'Download' }));
      });
    });

    describe('searching', () => {
      it('keeps the page from being sent, says it is searching while the text is read, and clears the old search', async () => {
        let read = () => {};
        pdf.slowText = 2;
        pdf.textUntil = new Promise<void>((resolve) => {
          read = resolve;
        });
        await open([['An outbreak'], ['Another outbreak'], ['outbreak']]);
        fireEvent.click(screen.getByRole('button', { name: 'Search the rulebook' }));
        fireEvent.change(screen.getByRole('searchbox', { name: 'Search the rulebook' }), {
          target: { value: 'outbreak' },
        });
        expect(fireEvent.submit(screen.getByRole('search'))).toBe(false);
        await act(async () => {});
        expect(screen.getByRole('status')).toHaveTextContent('Searching…');
        read();
        await flush();
        expect(screen.getByRole('status')).toHaveTextContent('1 of 3 · page 1');
        fireEvent.click(screen.getByRole('button', { name: 'Next match' }));
        fireEvent.click(screen.getByRole('button', { name: 'Next match' }));
        expect(screen.getByRole('status')).toHaveTextContent('3 of 3 · page 3');
        // A new search starts again from the first match.
        await search('outbreak');
        expect(screen.getByRole('status')).toHaveTextContent('1 of 3 · page 1');
      });

      it('counts a rulebook of blank text as scanned', async () => {
        await open([['   '], ['\t']]);
        await search('werewolf');
        expect(screen.getByRole('status')).toHaveTextContent(/scanned image/);
      });

      it('says a rulebook with text has no matches rather than scanned', async () => {
        await open([['   '], ['Some words']]);
        await search('werewolf');
        expect(screen.getByRole('status')).toHaveTextContent('No matches for “werewolf”.');
      });
    });

    describe('drawing a page', () => {
      it('draws for the screen’s pixel ratio, up to twice, and sizes the canvas to it', async () => {
        vi.stubGlobal('devicePixelRatio', 2);
        await open([['One']]);
        expect(pdf.renderArgs).toEqual([{ n: 1, width: 600, height: 780, scale: 3, transform: [2, 0, 0, 2, 0, 0] }]);
      });

      it('draws at plain scale with no transform at a ratio of 1', async () => {
        vi.stubGlobal('devicePixelRatio', 1);
        await open([['One']]);
        expect(pdf.renderArgs).toEqual([{ n: 1, width: 300, height: 390, scale: 3, transform: undefined }]);
      });

      it('takes a ratio of 1 where the browser has none', async () => {
        vi.stubGlobal('devicePixelRatio', 0);
        await open([['One']]);
        expect(pdf.renderArgs[0]).toMatchObject({ width: 300, height: 390, transform: undefined });
      });

      it('keeps a very tall page’s canvas under the pixel cap', async () => {
        vi.stubGlobal('devicePixelRatio', 2);
        pdf.heights = [100000];
        await open([['One']]);
        const [args] = pdf.renderArgs;
        const dpr = Math.sqrt(4_000_000 / (300 * 300000));
        expect(args.width).toBe(Math.floor(300 * dpr));
        expect(args.height).toBe(Math.floor(300000 * dpr));
        expect(args.transform).toEqual([dpr, 0, 0, dpr, 0, 0]);
      });

      it('sizes a page before it is drawn like the first one, then like itself', async () => {
        pdf.heights = [200, 100];
        pdf.away = true;
        await open([['One'], ['Two']]);
        const ratios = () => [...document.querySelectorAll<HTMLElement>('.pdf-page')].map((el) => el.style.aspectRatio);
        const before = ratios();
        expect(before[0]).toBe(before[1]);
        expect(before[0]).toMatch(/^1 \/ 2$|^0\.5$|^1\s*\/\s*2$/);
        pdf.away = false;
        act(() => observers.forEach((cb) => cb([{ isIntersecting: true }])));
        await flush();
        await flush();
        const after = ratios();
        expect(after[0]).toBe(before[0]);
        expect(after[1]).not.toBe(after[0]);
      });

      it('lays the text over the page at the page’s scale, replacing what was there, and again after a turn', async () => {
        await open([['One']]);
        const layer = document.querySelector<HTMLElement>('.textLayer')!;
        expect(layer.style.getPropertyValue('--total-scale-factor')).toBe('3');
        expect(layer.querySelectorAll('span')).toHaveLength(1);
        act(() => resize(200));
        await flush();
        expect(layer.style.getPropertyValue('--total-scale-factor')).toBe('2');
        expect(layer.querySelectorAll('span')).toHaveLength(1);
      });

      it('watches each page from 1000px away, and lets go of them when it closes', async () => {
        const view = await open([['One'], ['Two']]);
        expect(watching.options).toEqual([{ rootMargin: '1000px 0px' }, { rootMargin: '1000px 0px' }]);
        expect(watching.disconnected).toBe(0);
        view.unmount();
        expect(watching.disconnected).toBe(2);
      });

      it('stops watching the screen’s ratio when it closes', async () => {
        const media = stubMatchMedia(false);
        const view = await open([['One']]);
        expect(media.listeners.size).toBe(1);
        view.unmount();
        expect(media.listeners.size).toBe(0);
      });

      it('scrolls to the page holding the match it is on, before its text is laid', async () => {
        const scrolled: unknown[] = [];
        Element.prototype.scrollIntoView = function (options?: unknown) {
          scrolled.push([(this as HTMLElement).className.split(' ')[0], options]);
        };
        try {
          pdf.away = true;
          await open([['One'], ['Two outbreak']]);
          await search('outbreak');
          expect(scrolled).toContainEqual(['pdf-page', { block: 'start' }]);
        } finally {
          delete (Element.prototype as Partial<Element>).scrollIntoView;
        }
      });
    });
  });

  // Last: it leaves the module on a second worker.
  it('says the rulebook cannot be shown when the worker fails to start, and starts another for the next reader', async () => {
    pdf.pages = [['x']];
    render(<PdfReader src="/rules/x.pdf" title="X rules" />);
    act(() => {
      ports[0].dispatchEvent(new Event('error'));
    });
    expect(await screen.findByText(/couldn’t be shown here/)).toBeInTheDocument();
    // A later reader (rules page, network back) doesn't inherit it;
    // only its worker can fail it.
    pdf.pages = [['Second worker']];
    render(<PdfReader key="again" src="/rules/z.pdf" title="Z rules" />);
    expect(await screen.findByText('Second worker')).toBeInTheDocument();
    expect(ports).toHaveLength(2);
    expect(pdf.workers).toHaveLength(2);
    expect(screen.getAllByText(/couldn’t be shown here/)).toHaveLength(1);
    act(() => {
      ports[1].dispatchEvent(new Event('error'));
    });
    expect(await screen.findAllByText(/couldn’t be shown here/)).toHaveLength(2);
  });
});
