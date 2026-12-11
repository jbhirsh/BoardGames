import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { INK } from './sharedClasses';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { bandColor, bandFade, bandInk } from '../utils/tint';

const DARK = '(prefers-color-scheme: dark)';

/**
 * A game's header band: a gradient from its box art's edge colour (complemented, softened toward white or the dark
 * surface) down into the sheet's own surface, with dark writing in the light theme and light writing in the dark.
 * Holds the art, name, facts and keywords on the pop-up and the game's pages alike. With no edge colour it is the
 * art-matte grey, as before.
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
  /** What the band fades into at its foot: the sheet's surface by default, a page's background when it sits on the page. */
  fadeInto?: string;
  /** The pop-up's swipe-down handle sits in this band. */
  grab?: boolean;
}) {
  const dark = useMediaQuery(DARK);
  // Without an edge colour the band is the art matte, light in both themes: dark ink.
  const ink = edge ? bandInk(dark) : matte ? 'dark' : null;
  const band = edge ? bandColor(edge, dark) : 'var(--color-art-matte)';
  // The cut-outs of an icon (the assistant's lines) show what the button is filled with: the band under the ink's wash.
  const cut = ink === 'dark' ? `color-mix(in srgb, ${band} 40%, white)` : `color-mix(in srgb, ${band} 78%, black)`;
  const style = (
    ink ? { ...(edge ? { backgroundImage: bandFade(band, fadeInto) } : {}), ...INK[ink], '--icon-cut': cut } : undefined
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
