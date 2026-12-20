import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { check, statusAlert, statusCheck, statusDiamond, statusDot } from '../components/editRowParts';
import StatusLine from '../components/StatusLine';

// The state line under an edit-sheet row's name: its icon is centred on the words (measured in WebKit at 4x).

describe('StatusLine', () => {
  it('is a status whose icon and words are centred on one line, the words wrapping when they must', () => {
    render(<StatusLine icon={statusCheck}>Created</StatusLine>);
    const line = screen.getByRole('status');
    expect(line).toHaveClass('flex', 'items-center', 'gap-2', 'text-[12px]', 'text-text2');
    expect(line.firstElementChild).toHaveClass('flex-none', 'text-ok-fg');
    expect(screen.getByText('Created')).toHaveClass('min-w-0', 'wrap-break-word');
  });

  it('has just its words when it has no icon', () => {
    render(<StatusLine icon={null}>Not drafted</StatusLine>);
    expect(screen.getByRole('status').children).toHaveLength(1);
  });
});

describe('StatusLine tone and role', () => {
  it.each([
    ['plain', 'text-text2'],
    ['ok', 'text-ok-fg'],
    ['warn', 'text-warn-fg'],
  ] as const)('colors the %s line %s', (tone, color) => {
    render(
      <StatusLine icon={null} tone={tone}>
        Words
      </StatusLine>,
    );
    expect(screen.getByRole('status')).toHaveClass(color);
  });

  it('is plain by default, and no live region where it sits in a button', () => {
    render(
      <StatusLine icon={statusAlert} live={false}>
        Not written
      </StatusLine>,
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('Not written').parentElement).toHaveClass('text-text2');
  });
});

describe('the status marks', () => {
  it('are hidden from screen readers and do not shrink', () => {
    const { container } = render(
      <>
        {statusAlert}
        {statusDiamond}
        {statusDot}
      </>,
    );
    const marks = [...container.children];
    expect(marks).toHaveLength(3);
    for (const mark of marks) {
      expect(mark).toHaveAttribute('aria-hidden', 'true');
      expect(mark).toHaveClass('flex-none');
    }
    expect(marks[0]).toHaveClass('text-warn-fg');
    expect(marks[2]).toHaveClass('bg-warn-fg', 'rounded-full');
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
