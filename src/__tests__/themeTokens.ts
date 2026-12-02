import { readFileSync } from 'fs';
import { join } from 'path';

// index.css's theme blocks, for the token tests: the light theme (Tailwind's
// @theme and the :root after it), the system dark theme and the toggle's dark
// theme, which ends where the duplicate-code audit's skip does. A colour is
// `--color-<name>` there; the r,g,b triples and shadows keep their own names,
// so `name` is either.
const css = readFileSync(join(process.cwd(), 'src/index.css'), 'utf8');
export const BLOCKS = {
  light: css.slice(0, css.indexOf('/* ══ DARK THEME')),
  'system dark': css.slice(css.indexOf('@media (prefers-color-scheme: dark)'), css.indexOf(':root[data-theme="dark"]')),
  'toggled dark': css.slice(css.indexOf(':root[data-theme="dark"]'), css.indexOf('/* jscpd:ignore-end */')),
};

/** What follows the first of these properties' declarations in the block that `value` reads, or null. */
function declared(block: string, properties: string[], value: RegExp): RegExpExecArray | null {
  for (const property of properties) {
    for (let at = block.indexOf(`${property}:`); at !== -1; at = block.indexOf(`${property}:`, at + 1)) {
      const found = value.exec(block.slice(at + property.length + 1).trimStart());
      if (found) return found;
    }
  }
  return null;
}

/** The six-digit hex a block gives `--color-name` (or `--name`). */
export function token(block: string, name: string): string {
  const hex = declared(block, [`--color-${name}`, `--${name}`], /^(#[0-9A-Fa-f]{6})/);
  if (!hex) throw new Error(`--${name} not set`);
  return hex[1];
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG contrast ratio of two hex colours. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The `r,g,b` triple a block gives `--name` (e.g. --blue-rgb). */
export function rgbToken(block: string, name: string): [number, number, number] {
  const m = declared(block, [`--${name}`], /^(\d+),\s*(\d+),\s*(\d+)/);
  if (!m) throw new Error(`--${name} not set`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** The hex an `rgba(rgb, alpha)` tint composites to over the hex `base`. */
export function mix(rgb: readonly [number, number, number], alpha: number, base: string): string {
  return (
    '#' +
    [1, 3, 5]
      .map((i, k) =>
        Math.round(rgb[k] * alpha + parseInt(base.slice(i, i + 2), 16) * (1 - alpha))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

/** Every custom property a block declares, name (without `color-`) to value. */
export function declarations(block: string): Map<string, string> {
  return new Map(
    [...block.matchAll(/--(?:color-)?([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()] as [string, string]),
  );
}
