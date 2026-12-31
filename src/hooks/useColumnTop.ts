import { useLayoutEffect, useState } from 'react';

/** The gap kept above the column once the page has scrolled past its header. */
const MARGIN = 16;

/** Where the desktop column starts: level with the page's header at the top of the page, then held near the top. */
export function useColumnTop(on: boolean): number {
  const [top, setTop] = useState(MARGIN);
  useLayoutEffect(() => {
    if (!on) return;
    const place = () => {
      const beside = document.querySelector('.rules-header');
      setTop(Math.max(MARGIN, beside?.getBoundingClientRect().top ?? MARGIN));
    };
    place();
    window.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    };
  }, [on]);
  return top;
}
