import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { check, statusCheck } from '../components/editRowParts';
import StatusLine from '../components/StatusLine';

// The state line under an edit-sheet row's name: its icon is centred on the words (measured in WebKit at 4x).

describe('StatusLine', () => {
  it('is a status whose icon and words are centred on one line, the words truncating', () => {
    render(<StatusLine icon={statusCheck}>Created</StatusLine>);
    const line = screen.getByRole('status');
    expect(line).toHaveClass('flex', 'items-center', 'gap-1.5', 'text-[12px]', 'text-text2');
    expect(line.firstElementChild).toHaveClass('flex-none', 'text-ok-fg');
    expect(screen.getByText('Created')).toHaveClass('min-w-0', 'truncate');
  });

  it('has just its words when it has no icon', () => {
    render(<StatusLine icon={null}>Not drafted</StatusLine>);
    expect(screen.getByRole('status').children).toHaveLength(1);
  });
});

describe('the green checks', () => {
  it('are one mark, hidden from screen readers, as a flex item and inline in words', () => {
    const { container } = render(
      <>
        {check}
        {statusCheck}
      </>,
    );
    const [inline, flex] = [...container.querySelectorAll('svg')];
    expect(inline.innerHTML).toBe(flex.innerHTML);
    expect(inline).toHaveAttribute('aria-hidden', 'true');
    expect(inline).toHaveClass('inline', '-top-[1.25px]');
    expect(flex).toHaveClass('flex-none');
    expect(flex).not.toHaveClass('inline');
  });
});
