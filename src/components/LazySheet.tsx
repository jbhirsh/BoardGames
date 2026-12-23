import { Component, Suspense, type ReactNode } from 'react';
import { isChunkLoadError } from '../utils/chunkReload';
import Notice from './Notice';
import SheetFrame from './SheetFrame';

/**
 * A sheet whose code failed to load (offline, or gone after a deploy) says so, rather than taking the
 * page with it. Any other error goes on to the route's error page, which reports it.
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

/**
 * The shell around a sheet whose code is fetched when it is first opened (React.lazy), so the pages every
 * visitor loads don't carry it. Nothing shows for the moment the code takes to arrive.
 */
export default function LazySheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <LoadBoundary onClose={onClose}>
      <Suspense fallback={null}>{children}</Suspense>
    </LoadBoundary>
  );
}
