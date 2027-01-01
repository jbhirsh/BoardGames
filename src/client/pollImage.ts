// A new poll's link preview, drawn by the owner's browser as the poll is made: the poll's name over its games' box art,
// lettered as the home page's heading is. Drawn here as the browser has the fonts and already has the art; the server
// only keeps the picture (api/_resolvers/pollPreview.ts).

const WIDTH = 1200;
const HEIGHT = 630;
/** The most covers in the row, and each one's tile. */
const COVERS = 7;
const TILE = 120;
const GAP = 22;
/** The room the title has, and the sizes it steps down through to fit it. */
const TITLE_ROOM = 1080;
const TITLE_SIZES = [104, 88, 72, 60];
/** How long a cover has to load before the picture goes on without it. */
const LOAD_MS = 4000;

/** The site's font, as its stylesheet has it now. */
const siteFont = (): string =>
  getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim() ||
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", sans-serif';

/** The home heading's weight and tracking. */
function headingFont(ctx: CanvasRenderingContext2D, size: number) {
  ctx.font = `900 ${size}px ${siteFont()}`;
  ctx.letterSpacing = `${(-0.022 * size).toFixed(2)}px`;
}

/** A title's words, with the one the site's heading would colour: "Our *Game* Room". */
export function titleWords(title: string): { text: string; accent: boolean }[] {
  const words = title.split(/\s+/).filter(Boolean);
  const accent = words.length > 1 ? Math.floor(words.length / 2) : -1;
  return words.map((text, i) => ({ text, accent: i === accent }));
}

function loadArt(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    // The art is on the store's host: without this the canvas couldn't be read back.
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), LOAD_MS);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawTitle(ctx: CanvasRenderingContext2D, title: string, y: number) {
  const words = titleWords(title);
  const width = (size: number) =>
    words.reduce((sum, w, i) => {
      headingFont(ctx, size);
      return sum + ctx.measureText(i ? ` ${w.text}` : w.text).width;
    }, 0);
  // A name too long at every size is squeezed into the room.
  const size = TITLE_SIZES.find((s) => width(s) <= TITLE_ROOM) ?? 60;
  const total = width(size);
  const squeeze = Math.min(1, TITLE_ROOM / total);
  ctx.save();
  ctx.translate((WIDTH - total * squeeze) / 2, y);
  ctx.scale(squeeze, 1);
  let x = 0;
  words.forEach((w, i) => {
    headingFont(ctx, size);
    ctx.fillStyle = w.accent ? '#0071e3' : '#1d1d1f';
    const text = i ? ` ${w.text}` : w.text;
    ctx.fillText(text, x, 0);
    x += ctx.measureText(text).width;
  });
  ctx.restore();
}

function drawCovers(ctx: CanvasRenderingContext2D, covers: HTMLImageElement[], top: number) {
  const left = (WIDTH - covers.length * TILE - (covers.length - 1) * GAP) / 2;
  covers.forEach((img, i) => {
    const x = left + i * (TILE + GAP);
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.12)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(x, top, TILE, TILE, 20);
    ctx.fill();
    ctx.restore();
    // Whole, centred in its tile, as a card shows it.
    const scale = Math.min((TILE - 8) / img.width, (TILE - 8) / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, x + (TILE - w) / 2, top + (TILE - h) / 2, w, h);
  });
}

/** The preview as a base64 JPEG, or null where the browser can't draw it: the poll then shows the site's picture. */
export async function pollImage(title: string, arts: readonly (string | undefined)[]): Promise<string | null> {
  if (typeof CanvasRenderingContext2D === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const loaded = await Promise.all(
    arts
      .filter((a): a is string => !!a)
      .slice(0, COVERS)
      .map(loadArt),
  );
  const covers = loaded.filter((img): img is HTMLImageElement => img !== null);
  const wash = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  wash.addColorStop(0, '#eaf0f8');
  wash.addColorStop(0.45, '#f5f5f7');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.textBaseline = 'alphabetic';
  drawTitle(ctx, title.trim() || 'Game night', 245);
  ctx.font = `400 30px ${siteFont()}`;
  ctx.letterSpacing = '0px';
  ctx.fillStyle = '#6e6e73';
  ctx.textAlign = 'center';
  ctx.fillText('Vote on which games to play tonight.', WIDTH / 2, 310);
  drawCovers(ctx, covers, 361);
  try {
    return canvas.toDataURL('image/jpeg', 0.85).split(',')[1] ?? null;
  } catch {
    // A cover the store sent without CORS taints the canvas.
    return null;
  }
}
