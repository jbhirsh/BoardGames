import { vi } from 'vitest';

// A stand-in for pdf.js (which needs a real browser): text items, one span
// each in the text layer.
export const pdf = {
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
};

/** What `vi.mock('pdfjs-dist')` answers with. */
export const pdfjsFake = (() => {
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
  const PDFWorker = vi.fn(function (options: unknown) {
    pdf.workers.push(options);
  });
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
})();
