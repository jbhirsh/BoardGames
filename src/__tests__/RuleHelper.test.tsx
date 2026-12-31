import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import RuleHelper, { RuleHelperToggle } from '../components/RuleHelper';
import type { ComponentProps } from 'react';

const tabs = { howto: <p>Play it</p>, setup: <p>Lay it out</p>, end: <p>It ends</p> };

/** The helper, open in the column unless told otherwise. */
function Helper(props: Partial<ComponentProps<typeof RuleHelper>>) {
  return (
    <RuleHelper column open onOpen={() => {}} onClose={() => {}} tabs={tabs} tab="setup" onTab={() => {}} {...props} />
  );
}

describe('RuleHelperToggle', () => {
  it('says whether the helper is open, and goes while it is', () => {
    const onClick = vi.fn();
    const { rerender } = render(<RuleHelperToggle open={false} onClick={onClick} />);
    const button = screen.getByRole('button', { name: 'Rule Helper' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
    rerender(<RuleHelperToggle open onClick={onClick} />);
    // Open, it goes: the helper has its own close button.
    expect(screen.getByRole('button', { name: 'Rule Helper' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Rule Helper' })).toHaveAttribute('inert');
  });
});

describe('RuleHelper', () => {
  it('lists Setup first, and marks it with a check once every step is ticked', () => {
    const { rerender } = render(<Helper tabs={tabs} tab="setup" onTab={vi.fn()} />);
    const names = () =>
      within(screen.getByRole('group', { name: 'Rule Helper' }))
        .getAllByRole('button')
        .map((b) => b.textContent);
    expect(names()).toEqual(['Setup', 'How to play', 'Game end']);
    expect(screen.getByRole('group', { name: 'Rule Helper' }).querySelector('svg')).toBeNull();
    rerender(<Helper tabs={tabs} tab="setup" onTab={vi.fn()} setupDone />);
    expect(screen.getByRole('button', { name: 'Setup' }).querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'How to play' }).querySelector('svg')).toBeNull();
    expect(screen.getByRole('button', { name: 'Game end' }).querySelector('svg')).toBeNull();
  });

  it('shows the tutorial link under the tabs only when it is given one', () => {
    const { rerender } = render(<Helper tabs={tabs} tab="setup" onTab={vi.fn()} />);
    expect(screen.queryByRole('link', { name: 'Tutorial' })).toBeNull();
    rerender(<Helper tabs={tabs} tab="setup" onTab={vi.fn()} tutorial="https://youtu.be/x" />);
    expect(screen.getByRole('link', { name: 'Tutorial' })).toHaveAttribute('href', 'https://youtu.be/x');
  });

  it('shows a tab for each card the game has and the content of the chosen one', () => {
    const onTab = vi.fn();
    render(<Helper tabs={{ ...tabs, setup: null }} tab="end" onTab={onTab} />);
    const group = screen.getByRole('group', { name: 'Rule Helper' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['How to play', 'Game end']);
    expect(within(group).getByRole('button', { name: 'Game end' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('It ends')).toBeInTheDocument();
    fireEvent.click(within(group).getByRole('button', { name: 'How to play' }));
    expect(onTab).toHaveBeenCalledWith('howto');
  });

  it('marks the Setup tab as where focus goes when the helper opens on it, and no other', () => {
    render(<Helper tabs={tabs} tab="howto" onTab={vi.fn()} />);
    const group = screen.getByRole('group', { name: 'Rule Helper' });
    expect(within(group).getByRole('button', { name: 'Setup' })).toHaveAttribute('data-focus-target', 'setup');
    expect(within(group).getByRole('button', { name: 'How to play' })).not.toHaveAttribute('data-focus-target');
    expect(within(group).getByRole('button', { name: 'Game end' })).not.toHaveAttribute('data-focus-target');
  });
});
