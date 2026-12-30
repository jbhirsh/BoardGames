import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { startTransition } from 'react';
import { createRoot } from 'react-dom/client';
import { waitForHook } from './helpers/waitForHook';

// A stand-in for pdf.js (which needs a real browser): text items, one span
// each in the text layer.
const pdf = vi.hoisted(() => ({
  pages: [] as string[][],
  fail: false,
  failPage: 0,
  destroyed: 0,
  options: null as unknown,
  workers: [] as unknown[],
  renders: 0,
  // The pages asked to render, in order, and one whose render fails.
  rendered: [] as number[],
  failRender: 0,
  // A page that takes until the test says so to load.
  slowPage: 0,
  slowUntil: Promise.resolve(),
  // Page heights at width 100 (default 130); renders finish on the test's
  // cue.
  heights: [] as number[],
  paint: null as Promise<void> | null,
  // Whether pages start away from the screen, as all but the first few do.
  away: false,
  // Renders that each finish only when the test steps them, in turn.
  stepwise: false,
  steps: [] as (() => void)[],
  // A page whose text comes only when the test says so.
  slowText: 0,
  textUntil: Promise.resolve(),
  // What was asked of the pages, in order: "render 2", "text 2".
  calls: [] as string[],
  // The pages drawn, by rulebook: "/rules/y.pdf 2".
  drawn: [] as string[],
  // A rulebook whose drawings never finish, and one whose next opening fails.
  hangFrom: '',
  failNext: '',
  // The rulebooks opened, in order, and one that opens only when the test says so.
  opened: [] as string[],
  slowDoc: '',
  docUntil: Promise.resolve(),
  // What each page's render was asked: the canvas's size and the transform.
  textCancels: 0,
  textLayers: 0,
  // Text layers whose render finishes only when the test says so, one for each layer made, in turn.
  layerHolds: [] as Promise<void>[],
  // Every page asked of the document, in order.
  pageAsks: [] as number[],
  renderArgs: [] as { n: number; width: number; height: number; scale: number; transform: unknown }[],
}));

vi.mock('pdfjs-dist', () => {
  const page = (n: number, strs: string[], url: string) => ({
    getViewport: ({ scale }: { scale: number }) => ({
      width: 100 * scale,
      height: (pdf.heights[n - 1] ?? 130) * scale,
      scale,
    }),
    render: (args: { canvas: HTMLCanvasElement; viewport: { scale: number }; transform?: unknown }) => {
      pdf.renderArgs.push({
        n,
        width: args.canvas.width,
        height: args.canvas.height,
        scale: args.viewport.scale,
        transform: args.transform,
      });
      pdf.calls.push(`render ${n}`);
      pdf.drawn.push(`${url} ${n}`);
      pdf.renders++;
      pdf.rendered.push(n);
      if (n === pdf.failRender) return { promise: Promise.reject(new Error('render failed')), cancel: () => {} };
      // A cancelled render rejects, as pdf.js's does.
      let cancel = () => {};
      const cancelled = new Promise<never>((_, reject) => {
        cancel = () => reject(new Error('cancelled'));
      });
      const step =
        url === pdf.hangFrom
          ? new Promise<void>(() => {})
          : pdf.stepwise
            ? new Promise<void>((resolve) => pdf.steps.push(resolve))
            : null;
      return { promise: Promise.race([step ?? pdf.paint ?? Promise.resolve(), cancelled]), cancel };
    },
    getTextContent: async () => {
      pdf.calls.push(`text ${n}`);
      if (n === pdf.slowText) await pdf.textUntil;
      if (n === pdf.failPage) throw new Error('page failed');
      return { items: strs.map((str) => ({ str, hasEOL: true })), styles: {} };
    },
  });
  class PDFWorker {
    constructor(options: unknown) {
      pdf.workers.push(options);
    }
  }
  class TextLayer {
    #items: { str: string }[];
    #container: HTMLElement;
    textDivs: HTMLElement[] = [];
    constructor({
      textContentSource,
      container,
    }: {
      textContentSource: { items: { str: string }[] };
      container: HTMLElement;
    }) {
      pdf.textLayers++;
      this.#items = textContentSource.items;
      this.#container = container;
    }
    async render() {
      await pdf.layerHolds.shift();
      // A layer called off draws nothing, as pdf.js's.
      if (this.#cancelled) return;
      for (const item of this.#items) {
        const span = document.createElement('span');
        span.textContent = item.str;
        this.textDivs.push(span);
        this.#container.append(span);
      }
    }
    #cancelled = false;
    cancel() {
      this.#cancelled = true;
      pdf.textCancels++;
    }
  }
  return {
    PDFWorker,
    TextLayer,
    getDocument: (options: unknown) => {
      pdf.options = options;
      // The rulebook as it is named, without a warm's mark.
      const url = (options as { url: string }).url.replace(/\?warm=1$/, '');
      pdf.opened.push(url);
      const failing = url === pdf.failNext;
      if (failing) pdf.failNext = '';
      return {
        promise: pdf.fail
          ? Promise.reject(new Error('bad pdf'))
          : (url === pdf.slowDoc ? pdf.docUntil : Promise.resolve()).then(() => {
              if (failing) throw new Error('network gave out');
              return {
                numPages: pdf.pages.length,
                getPage: async (n: number) => {
                  pdf.pageAsks.push(n);
                  if (n === pdf.slowPage) await pdf.slowUntil;
                  return page(n, pdf.pages[n - 1], url);
                },
                cleanup: async () => {},
              };
            }),
        destroy: () => {
          pdf.destroyed++;

          return Promise.resolve();
        },
      };
    },
  };
});

import PdfReader from '../components/PdfReader';
import { WARM_TURN_MS } from '../pdfjs/documents';
import { stubMatchMedia } from './helpers/stubMatchMedia';

// The worker's port: one for the whole module, as in the app.
const ports: EventTarget[] = [];
// Each page's visibility callback, so a test can scroll a page away.
const observers: ((e: { isIntersecting: boolean }[]) => void)[] = [];
// What each page's observer was made with, and how many have let go.
const watching = { options: [] as unknown[], disconnected: 0, resizeDisconnected: 0 };
// The column's size callback, so a test can turn the phone.
let resize: (width: number) => void = () => {};

beforeEach(() => {
  pdf.pages = [];
  pdf.fail = false;
  pdf.failPage = 0;
  pdf.destroyed = 0;
  pdf.renders = 0;
  pdf.rendered = [];
  pdf.failRender = 0;
  pdf.slowPage = 0;
  pdf.heights = [];
  pdf.paint = null;
  pdf.away = false;
  pdf.stepwise = false;
  pdf.steps = [];
  pdf.slowText = 0;
  pdf.opened = [];
  pdf.calls = [];
  pdf.drawn = [];
  pdf.hangFrom = '';
  pdf.failNext = '';
  pdf.slowDoc = '';
  pdf.renderArgs = [];
  pdf.textCancels = 0;
  pdf.textLayers = 0;
  pdf.layerHolds = [];
  pdf.pageAsks = [];
  watching.resizeDisconnected = 0;
  observers.length = 0;
  watching.options.length = 0;
  watching.disconnected = 0;
  vi.stubGlobal(
    'Worker',
    class extends EventTarget {
      constructor() {
        super();
        ports.push(this);
      }
    },
  );
  // Every page starts on screen, and the column is 300px wide.
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      cb: (e: { isIntersecting: boolean }[]) => void;
      constructor(cb: (e: { isIntersecting: boolean }[]) => void, options?: unknown) {
        this.cb = cb;
        watching.options.push(options);
      }
      observe() {
        observers.push(this.cb);
        this.cb([{ isIntersecting: !pdf.away }]);
      }
      disconnect() {
        watching.disconnected++;
      }
    },
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      cb: (e: { contentRect: { width: number } }[]) => void;
      constructor(cb: (e: { contentRect: { width: number } }[]) => void) {
        this.cb = cb;
      }
      observe() {
        resize = (width) => this.cb([{ contentRect: { width } }]);
        resize(300);
      }
      disconnect() {
        watching.resizeDisconnected++;
      }
    },
  );
});

afterEach(() => vi.unstubAllGlobals());

async function open(pages: string[][]) {
  pdf.pages = pages;
  const view = render(<PdfReader src="/rules/x.pdf" title="X rules" />);
  // Once loaded, drawing and text follow as promises; a flush settles them,
  // even textless or failed pages.
  await screen.findAllByRole('group');
  await flush();
  return view;
}

async function search(text: string) {
  if (!screen.queryByRole('search')) fireEvent.click(screen.getByRole('button', { name: 'Search the rulebook' }));
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search the rulebook' }), { target: { value: text } });
  fireEvent.submit(screen.getByRole('search'));
  await act(async () => {});
}

/** Lets every promise in flight settle, the reader's queue included. */
const flush = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

const marks = () => [...document.querySelectorAll('mark.pdf-hit')].map((m) => m.textContent);
const currentMark = () => document.querySelector('mark.pdf-hit--current')?.textContent;

/** Runs the animation frames asked for so far. */
const runDue = (frames: Map<number, FrameRequestCallback>) =>
  act(() => {
    const due = [...frames.values()];
    frames.clear();
    for (const cb of due) cb(0);
  });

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

  describe('jumping to a cited page', () => {
    const scrolled: { page: string | undefined; options: unknown; above?: string }[] = [];
    const page = (n: number) => screen.getByRole('group', { name: (label) => label.startsWith(`Page ${n} of`) });
    const ringed = () =>
      [...document.querySelectorAll('.pdf-page--cited')].map((el) => (el as HTMLElement).dataset.page);
    // Jumps a reader has made are remembered for the session, so each test's keys are its own.
    let n = 0;
    const key = () => `test-${++n}`;
    // Where a page's top is on screen: 0, where a jump puts it, unless a test moves it.
    let top: (page: string | undefined) => number = () => 0;

    beforeEach(() => {
      scrolled.length = 0;
      top = vi.fn<(page?: string) => number>(() => 0);
      Element.prototype.scrollIntoView = function (this: Element, options?: unknown) {
        const above = document.querySelector<HTMLElement>('[data-page="2"]')?.style.aspectRatio;
        scrolled.push({ page: (this as HTMLElement).dataset.page, options, above });
      };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        return { top: top((this as HTMLElement).dataset.page), bottom: 0, height: 0 } as DOMRect;
      });
    });
    afterEach(() => {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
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
        window.dispatchEvent(new Event('scrollend'));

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
        window.dispatchEvent(new Event('scrollend'));

        return Promise.resolve();
      });
      expect(scrolled).toHaveLength(1);
      expect(ringed()).toEqual(['2']);
    });

    it('counts a page that sits at its scroll margin, give or take a pixel, as there already', async () => {
      vi.spyOn(window, 'getComputedStyle').mockReturnValue({ scrollMarginTop: '130px' } as CSSStyleDeclaration);
      top = (p) => (p === '2' ? 131 : 0);
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      // No wait for a scroll that has nowhere to go, and nothing to put right.
      expect(scrolled).toHaveLength(1);
      expect(ringed()).toEqual(['2']);
    });

    it('waits for a page two pixels off its scroll margin', async () => {
      vi.spyOn(window, 'getComputedStyle').mockReturnValue({ scrollMarginTop: '130px' } as CSSStyleDeclaration);
      top = (p) => (p === '2' ? 132 : 0);
      await openAt([['One'], ['Two']], { page: 2, key: key() });
      expect(ringed()).toEqual([]);
      await act(() => {
        window.dispatchEvent(new Event('scrollend'));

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
          const y = this.tagName === 'MARK' ? at : top((this as HTMLElement).dataset.page);
          return { top: y, bottom: y + 20, height: 20 } as DOMRect;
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

      it('brings up a passage under the search bar, on a page already laid out', async () => {
        vi.spyOn(window, 'getComputedStyle').mockReturnValue({ scrollMarginTop: '130px' } as CSSStyleDeclaration);
        top = () => 130;
        const view = await openAt(ROBBER, { page: 1, key: key() });
        marksAt(100);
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
        ['top at the scroll margin', 0],
        ['bottom at the foot of the screen', 748],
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
          vi.stubGlobal('scrollBy', by);
          vi.spyOn(window, 'getComputedStyle').mockReturnValue({ scrollMarginTop: '100px' } as CSSStyleDeclaration);
          vi.stubGlobal('innerHeight', 800);
          top = () => 100;
        });
        /** Page 1's mark at `first` pixels down the screen and page 2's at `second`, each 20px tall. */
        const halvesAt = (first: number, second: number) =>
          vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
            const own = this.tagName === 'MARK' ? this.closest<HTMLElement>('[data-page]')!.dataset.page : null;
            const y = own === null ? 100 : own === '1' ? first : second;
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
          // From 700 to 1020 is 320px, in the 700px under the bar: 190px above it.
          expect(by).toHaveBeenCalledExactlyOnceWith({ top: 410, behavior: 'smooth' });
          await waitForHook(() =>
            expect(said()).toHaveTextContent(
              'Page 1. Highlighted across pages 1 and 2: Every mounted knight guards one village…',
            ),
          );
        });

        it('puts the first half under the bar when both cannot fit', async () => {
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

    it('listens to the scroll without blocking it', async () => {
      const added = vi.spyOn(window, 'addEventListener');
      await open([['One']]);
      const scrolls = added.mock.calls.filter(([type]) => type === 'scroll');
      expect(scrolls).toHaveLength(2);
      for (const call of scrolls) expect(call[2]).toEqual({ passive: true });
    });

    it('marks hits, the current one and the cited passage each in its own colour, and scrolls to the current', async () => {
      const centred: string[] = [];
      Element.prototype.scrollIntoView = function (this: Element, options?: unknown) {
        if ((options as { block?: string } | undefined)?.block === 'center') centred.push(this.textContent ?? '');
      };
      try {
        await open([['An outbreak, then an outbreak']]);
        await search('outbreak');
        const hits = [...document.querySelectorAll('mark.pdf-hit')];
        expect(hits[0].className).toContain('bg-search-current');
        expect(hits[1].className).toContain('bg-search-hit');
        expect(hits[1].className).not.toContain('undefined');
        expect(centred).toEqual(['outbreak']);
      } finally {
        delete (Element.prototype as Partial<Element>).scrollIntoView;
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
      view.unmount();
      await act(() => {
        window.dispatchEvent(new Event('scrollend'));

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
        window.dispatchEvent(new Event('scrollend'));

        return Promise.resolve();
      });
      for (const type of ['scrollend', 'wheel', 'touchstart', 'pointerdown', 'keydown']) {
        const was = added.mock.calls.find(([t]) => t === type)!;
        expect(removed.mock.calls).toContainEqual([type, was[1]]);
      }
      expect(cleared.mock.calls.some(([timer]) => timer !== undefined)).toBe(true);
    });

    it('stops listening when the reader closes while it waits for the scroll', async () => {
      top = (p) => (p === '2' ? 400 : 0);
      const removed = vi.spyOn(window, 'removeEventListener');
      const view = await openAt([['One'], ['Two']], { page: 2, key: key() });
      removed.mockClear();
      view.unmount();
      for (const type of ['scrollend', 'wheel', 'touchstart', 'pointerdown', 'keydown']) {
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
