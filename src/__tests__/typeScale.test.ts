// @vitest-environment node
/**
 * Holds the app's type scale: every font size in `src/` is 12 (subtext), 14 (body), 16 (emphasis
 * and inputs), 22 (H2 and sheet titles) or 30 (H1), the scale Jess approved. A new size means a
 * decision about the scale, not a one-off class.
 *
 * It reads source text, so it sees `text-[Npx]` classes (with any variant prefix), the px sizes
 * inside an arbitrary `text-[clamp(...)]`, `font-size:` declarations and SVG/JSX `fontSize`
 * values. A `clamp()` title may use only scale sizes, so its smallest and largest are 22 and 30.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SCALE = [12, 14, 16, 22, 30];

/** The display overrides Jess approved: a size outside the scale, in one named file only. */
const DISPLAY_OVERRIDES = [
  {
    file: 'src/components/heroClasses.ts',
    size: 80,
    reason: "the desktop home hero's heading (phone keeps its 22 to 30 clamp)",
  },
  {
    file: 'src/components/heroClasses.ts',
    size: 40,
    reason: "the home hero's heading from 721px to 1199px, where 80 would meet the theme picker",
  },
  { file: 'src/components/TableTimer.tsx', size: 96, reason: "the table timer's digits, read across a table" },
];

const SRC = join(__dirname, '..');
const ROOT = join(SRC, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return ['__tests__', 'gql'].includes(e.name) ? [] : sourceFiles(path);
    return /\.(ts|tsx)$/.test(e.name) ? [path] : [];
  });
}

/** Every font size (in px) a source text sets, with the text that set it. */
function fontSizesIn(source: string): { size: number; text: string }[] {
  const found: { size: number; text: string }[] = [];
  const px = /(\d+(?:\.\d+)?)px/g;
  // text-[...] whose content starts with a digit or a function is a size, not a colour.
  for (const m of source.matchAll(/text-\[((?:\d|clamp\(|calc\(|min\(|max\()[^\]]*)\]/g)) {
    // A parenthesised term (the 146px of `(100vw-146px)/8`) is a width, not a font size.
    const inner = m[1]!.replace(/(?<![a-z])\([^()]*\)/g, '');
    const sizes = [...inner.matchAll(px)].map((p) => Number(p[1]));
    // A size in any other unit (rem, em, vw alone) has no px to check: report it as unknown.
    if (sizes.length === 0) found.push({ size: Number.NaN, text: m[0] });
    for (const size of sizes) found.push({ size, text: m[0] });
  }
  for (const m of source.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) found.push({ size: Number(m[1]), text: m[0] });
  for (const m of source.matchAll(/fontSize(?:=\{([^}]*)\}|=["'](\d+(?:\.\d+)?)["']|:\s*([^,}\n]*))/g)) {
    for (const n of (m[1] ?? m[2] ?? m[3] ?? '').matchAll(/\d+(?:\.\d+)?/g))
      found.push({ size: Number(n[0]), text: m[0] });
  }
  return found;
}

describe('the type scale', () => {
  const files = sourceFiles(SRC).map((path) => ({ path: relative(ROOT, path), source: readFileSync(path, 'utf8') }));
  const all = files.flatMap((f) => fontSizesIn(f.source).map((s) => ({ ...s, file: f.path })));

  it('reads font sizes the ways the app sets them', () => {
    expect(fontSizesIn('<p className="text-[14px] sm:text-[30px]">')).toEqual([
      { size: 14, text: 'text-[14px]' },
      { size: 30, text: 'text-[30px]' },
    ]);
    expect(fontSizesIn('text-[clamp(22px,(100vw-146px)/8,30px)]').map((s) => s.size)).toEqual([22, 30]);
    expect(fontSizesIn('a;font-size:16px;b').map((s) => s.size)).toEqual([16]);
    expect(fontSizesIn('<text fontSize={small ? 22 : 30} />').map((s) => s.size)).toEqual([22, 30]);
    expect(fontSizesIn('text-[1.2rem] text-(--color-x) text-[#fff]').map((s) => s.size)).toEqual([Number.NaN]);
  });

  it('finds every size of the scale in use, so the scan is not reading nothing', () => {
    for (const size of SCALE)
      expect(
        all.some((s) => s.size === size),
        `${size}`,
      ).toBe(true);
    expect(all.length).toBeGreaterThan(200);
  });

  it('sets no font size outside 12, 14, 16, 22 and 30, bar the two approved display overrides', () => {
    const stray = all.filter(
      (s) => !SCALE.includes(s.size) && !DISPLAY_OVERRIDES.some((o) => o.file === s.file && o.size === s.size),
    );
    expect(stray.map((s) => `${s.file}: ${s.text}`)).toEqual([]);
  });

  it('keeps each display override in its own file, so an allowance is never left behind', () => {
    for (const o of DISPLAY_OVERRIDES) {
      expect(
        all.some((s) => s.file === o.file && s.size === o.size),
        `${o.file}: ${o.reason}`,
      ).toBe(true);
    }
  });

  it('keeps a clamp() title to the scale: 22 at the least and 30 at the most', () => {
    const clamps = files.flatMap((f) => [...f.source.matchAll(/text-\[clamp\(([^\]]*)\)\]/g)].map((m) => m[1]!));
    expect(clamps.length).toBeGreaterThan(0);
    for (const c of clamps) {
      const [min, , max] = c.split(',');
      expect([min, max]).toEqual(['22px', '30px']);
    }
  });
});
