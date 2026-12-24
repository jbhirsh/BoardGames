import { Component, Suspense, type ReactNode } from 'react';
import { isChunkLoadError } from '../utils/chunkReload';
import Notice from './Notice';
import SheetFrame from './SheetFrame';

/**
 * A sheet whose code won't load (offline, redeployed) says so; other errors reach the route's error
 * page.
 */
class LoadBoundary extends Component<{ children: ReactNode; onClose: () => void }, { error: unknown }> {
  state: { error: unknown } = { error: null };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    if (!isChunkLoadError(error)) throw error;
    return (
      <SheetFrame title="Edit" onClose={this.props.onClose}>
        <Notice tone="error">Couldn’t load. Check your connection, then reload the page.</Notice>
      </SheetFrame>
    );
  }
}

/** A shell for lazy sheets (React.lazy), keeping them off visitor pages. Nothing shows while loading. */
export default function LazySheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <LoadBoundary onClose={onClose}>
      <Suspense fallback={null}>{children}</Suspense>
    </LoadBoundary>
  );
}
