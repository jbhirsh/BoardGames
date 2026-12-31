import { useEffect, useState } from 'react';

/** How much of the screen the dock's helper covers when opened, and the gap left above it when dragged up. */
const HALF = 0.56;
const ABOVE_TALL = 60;
/** A visual viewport this much shorter than the window has a keyboard under it. */
const KEYBOARD = 120;

interface Size {
  height: number;
  /** The keyboard's height, which the dock sits above. */
  bottom: number;
}

function sizeOf(tall: boolean): Size {
  const view = window.visualViewport;
  if (view && window.innerHeight - view.height > KEYBOARD) {
    return { height: view.height, bottom: Math.max(0, window.innerHeight - view.height - view.offsetTop) };
  }
  return { height: tall ? window.innerHeight - ABOVE_TALL : Math.round(window.innerHeight * HALF), bottom: 0 };
}

/** The open dock's height, which follows the window, and the space the iPhone's keyboard leaves. */
export function useDockHeight(on: boolean, tall: boolean): Size {
  const [size, setSize] = useState<Size>(() => sizeOf(tall));
  useEffect(() => {
    if (!on) return;
    const measure = () => setSize(sizeOf(tall));
    measure();
    window.addEventListener('resize', measure);
    const view = window.visualViewport;
    view?.addEventListener('resize', measure);
    view?.addEventListener('scroll', measure);
    return () => {
      window.removeEventListener('resize', measure);
      view?.removeEventListener('resize', measure);
      view?.removeEventListener('scroll', measure);
    };
  }, [on, tall]);
  return size;
}
