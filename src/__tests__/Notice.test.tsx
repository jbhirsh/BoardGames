import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Notice from '../components/Notice';

describe('Notice', () => {
  it('says its message politely, with an icon, in its tone', () => {
    const { container } = render(<Notice tone="info">The assistant is resting for today.</Notice>);
    const notice = screen.getByRole('status');
    expect(notice).toHaveTextContent('The assistant is resting for today.');
    expect(notice).toHaveClass('notice', 'notice-info');
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('interrupts for an error', () => {
    render(<Notice tone="error">Something broke.</Notice>);
    expect(screen.getByRole('alert')).toHaveClass('notice-error');
  });

  it('leaves the announcing to a live region around it when told to', () => {
    const { container } = render(
      <>
        <Notice tone="info" live={false}>
          The assistant is resting for today.
        </Notice>
        <Notice tone="error" live={false}>
          Something broke.
        </Notice>
      </>,
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(container.querySelector('.notice-info')).toHaveTextContent('The assistant is resting for today.');
    expect(container.querySelector('.notice-error')).not.toHaveAttribute('role');
  });

  it('offers its action as a button', () => {
    const onClick = vi.fn();
    render(
      <Notice tone="warning" action={{ label: 'Try again', onClick }}>
        Couldn't double-check.
      </Notice>,
    );
    expect(screen.getByRole('status')).toHaveClass('notice-warning');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['info', 'border-info-border', 'bg-info-bg', 'text-info-fg'],
    ['warning', 'border-warn-border', 'bg-warn-bg', 'text-warn-fg'],
    ['error', 'border-danger-border', 'bg-danger-bg', 'text-danger-fg'],
  ] as const)('colours a %s notice with its own tokens and no other', (tone, border, bg, fg) => {
    const { container } = render(<Notice tone={tone}>Said.</Notice>);
    const notice = container.firstElementChild!;
    expect(notice).toHaveClass(border, bg, fg);
    expect(notice.className).not.toContain('undefined');
    for (const other of ['border-info-border', 'border-warn-border', 'border-danger-border']) {
      if (other !== border) expect(notice).not.toHaveClass(other);
    }
  });
  it('centres the words and spreads the action across a line of its own when narrow, and only with an action', () => {
    const { container, rerender } = render(
      <Notice tone="warning" action={{ label: 'Try again', onClick: () => undefined }}>
        Said.
      </Notice>,
    );
    expect(container.querySelector('.notice-text')).toHaveClass('@max-[28rem]:text-center');
    expect(container.querySelector('.notice-text')?.parentElement).toHaveClass('@max-[28rem]:justify-center');
    expect(screen.getByRole('button', { name: 'Try again' })).toHaveClass(
      '@max-[28rem]:basis-full',
      '@max-[28rem]:grow',
    );
    rerender(<Notice tone="warning">Said.</Notice>);
    expect(container.querySelector('.notice-text')).not.toHaveClass('@max-[28rem]:text-center');
    expect(container.querySelector('.notice-text')?.parentElement).not.toHaveClass('@max-[28rem]:justify-center');
  });
});
