import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import VoteNotices from '../components/VoteNotices';

afterEach(cleanup);

const notices = (props: { failed: boolean; floating?: boolean }) =>
  render(<VoteNotices loadFailed={false} onReload={vi.fn()} onRetry={vi.fn()} onDismiss={vi.fn()} {...props} />);

describe('VoteNotices', () => {
  it('says nothing when nothing failed, inline or floating', () => {
    notices({ failed: false });
    notices({ failed: false, floating: true });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says a failed vote inline, with nothing to dismiss, unless asked to float', () => {
    notices({ failed: true });
    expect(screen.getByRole('alert')).toHaveTextContent("That vote didn't save");
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });

  it('floats a failed vote with a way to put it away', () => {
    notices({ failed: true, floating: true });
    expect(screen.getByRole('alert')).toHaveTextContent("That vote didn't save");
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
  });
});
