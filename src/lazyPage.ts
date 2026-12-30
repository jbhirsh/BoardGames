import { lazy, type ComponentType } from 'react';
import { chunkLoaded } from './utils/chunkReload';

/** A part of the app loaded when first shown. One whose code fails to load reaches the error page (lazyPages.ts). */
export function lazyPage<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  return lazy(() =>
    load().then((module) => {
      chunkLoaded(() => window.sessionStorage);
      return module;
    }),
  );
}
