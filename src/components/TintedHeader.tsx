import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { INK } from './sharedClasses';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { bandColor, bandFade, bandInk } from '../utils/tint';

const DARK = '(prefers-color-scheme: dark)';

/**
 * A game's header band: the box art's edge color, complemented and softened, fading into the sheet surface. Used
 * by pop-up and game pages. Without an edge color, art-matte grey.
 */
export default function TintedHeader({
  edge,
  className = '',
  children,
  grab,
  matte = true,
  fadeInto,
  ...rest
}: Omit<HTMLAttributes<HTMLDivElement>, 'style'> & {
  edge?: string;
  className?: string;
  children: ReactNode;
  /** Without an edge colour, the art-matte grey (the pop-up's band), or nothing (a page's header). */
  matte?: boolean;
  /** What the band's foot fades into: the sheet surface, or a page's background. */
  fadeInto?: string;
  /** The pop-up's swipe-down handle sits in this band. */
  grab?: boolean;
}) {
  const dark = useMediaQuery(DARK);
  // Without an edge colour the band is the art matte, light in both themes: dark ink.
  const ink = edge ? bandInk(dark) : matte ? 'dark' : null;
  const band = edge ? bandColor(edge, dark) : 'var(--color-art-matte)';
  // Icon cut-outs show the button's fill: the band under the ink wash.
  const cut = ink === 'dark' ? `color-mix(in srgb, ${band} 40%, white)` : `color-mix(in srgb, ${band} 78%, black)`;
  const style = (
    ink
      ? {
          ...(edge ? { backgroundImage: bandFade(band, fadeInto) } : {}),
          ...INK[ink],
          '--icon-cut': cut,
          '--band': band,
        }
      : undefined
  ) as CSSProperties | undefined;
  return (
    <div
      {...rest}
      data-sheet-grab={grab || undefined}
      style={style}
      className={`${matte ? 'bg-art-matte' : ''} transition-colors ${className}`}
    >
      {children}
    </div>
  );
}
