import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Component, lazy, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LazySheet from '../components/LazySheet';
import { loaded } from './helpers/loaded';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('LazySheet', () => {
  it('shows the sheet once its code arrives', async () => {
    const Sheet = lazy(() => Promise.resolve({ default: () => <p>Sheet</p> }));
    render(
      <LazySheet onClose={vi.fn()}>
        <Sheet />
      </LazySheet>,
    );
    await loaded(Promise.resolve());
    expect(screen.getByText('Sheet')).toBeInTheDocument();
  });

  it('says so, and can be closed, when the code fails to load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onClose = vi.fn();
    const Sheet = lazy<() => null>(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')));
    render(
      <LazySheet onClose={onClose}>
        <Sheet />
      </LazySheet>,
    );
    await loaded(Promise.resolve());
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load');
    fireEvent.click(screen.getByRole('button', { name: 'Close Edit' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('leaves any other error to the page’s own error handling', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const caught = vi.fn();
    class Outer extends Component<{ children: ReactNode }, { failed: boolean }> {
      state = { failed: false };
      static getDerivedStateFromError() {
        return { failed: true };
      }
      componentDidCatch(error: Error) {
        caught(error.message);
      }
      render() {
        return this.state.failed ? <p>Outer</p> : this.props.children;
      }
    }
    const Sheet = lazy<() => null>(() => Promise.reject(new Error('a bug')));
    render(
      <Outer>
        <LazySheet onClose={vi.fn()}>
          <Sheet />
        </LazySheet>
      </Outer>,
    );
    await loaded(Promise.resolve());
    expect(screen.getByText('Outer')).toBeInTheDocument();
    expect(caught).toHaveBeenCalledWith('a bug');
  });
});
