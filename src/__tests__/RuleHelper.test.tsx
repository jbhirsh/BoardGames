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

describe('RuleHelper with Ask AI', () => {
  const ask = { ...tabs, timer: <p>Turns</p>, ask: <p>Chat</p> };
  const group = () => screen.getByRole('group', { name: 'Rule Helper' });
  const names = () =>
    within(group())
      .getAllByRole('button')
      .map((b) => b.textContent);

  it('cuts the last name short only with five tabs, and keeps its spoken name', () => {
    const { rerender } = render(<Helper tabs={ask} tab="setup" />);
    // Beside the rulebook, as here, How to play is also shortened, so five equal tabs fit.
    expect(names()).toEqual(['Setup', 'Play', 'Timer', 'Game end', 'Ask AIAI']);
    expect(within(group()).getByRole('button', { name: 'How to play' })).toHaveTextContent('Play');
    expect(within(group()).getByRole('button', { name: 'Ask AI' })).toBeInTheDocument();
    rerender(<Helper tabs={{ ...tabs, ask: <p>Chat</p> }} tab="setup" />);
    expect(names()).toEqual(['Setup', 'How to play', 'Game end', 'Ask AI']);
  });

  it('is a heading, not tabs, when Ask AI is all there is, with a close button only on the dock', () => {
    const only = { ask: <p>Chat</p> };
    const { rerender } = render(<Helper tabs={only} tab="ask" />);
    expect(screen.getByRole('heading', { name: 'Ask AI' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Rule Helper' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close Ask AI' })).toBeNull();
    const onClose = vi.fn();
    rerender(<Helper tabs={only} tab="ask" column={false} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close Ask AI' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('keeps tabs for a lone card that is not Ask AI', () => {
    render(<Helper tabs={{ howto: <p>Play it</p> }} tab="howto" />);
    expect(group()).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Ask AI' })).toBeNull();
  });

  it('presses a tab open when closed, and only switches when open', () => {
    const onOpen = vi.fn();
    const onTab = vi.fn();
    const { rerender } = render(<Helper open={false} column={false} onOpen={onOpen} onTab={onTab} />);
    fireEvent.click(within(group()).getByRole('button', { name: 'How to play' }));
    expect(onTab).toHaveBeenLastCalledWith('howto');
    expect(onOpen).toHaveBeenCalledOnce();
    rerender(<Helper open column={false} onOpen={onOpen} onTab={onTab} />);
    fireEvent.click(within(group()).getByRole('button', { name: 'Game end' }));
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('draws nothing under the tabs until it is opened, then keeps what was shown', () => {
    const extra = { note: <p>About the book</p>, tutorial: 'https://youtu.be/x' };
    const { rerender } = render(<Helper open={false} column={false} {...extra} />);
    expect(screen.queryByText('Lay it out')).toBeNull();
    expect(screen.queryByText('About the book')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Tutorial', hidden: true })).toBeNull();
    rerender(<Helper column={false} {...extra} />);
    expect(screen.getByText('Lay it out')).toBeInTheDocument();
    expect(screen.getByText('About the book')).toBeInTheDocument();
    expect(screen.queryByText('It ends')).toBeNull();
    rerender(<Helper column={false} tab="end" {...extra} />);
    expect(screen.getByText('It ends')).toBeVisible();
    expect(screen.getByText('Lay it out')).not.toBeVisible();
  });

  it('leaves the note and the tutorial off Ask AI, and lays its panel out to fill', () => {
    render(<Helper tabs={ask} tab="ask" note={<p>About the book</p>} tutorial="https://youtu.be/x" />);
    expect(screen.queryByText('About the book')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Tutorial' })).toBeNull();
    expect(screen.getByText('Chat').parentElement).toHaveClass('flex-col');
    expect(screen.getByText('Chat').parentElement).not.toHaveClass('overflow-y-auto');
  });

  it('puts each tab back where it was scrolled to, once open', () => {
    const { rerender } = render(<Helper tab="setup" />);
    const box = () => screen.getByText('Lay it out').parentElement!;
    box().scrollTop = 40;
    fireEvent.scroll(box());
    rerender(<Helper tab="end" />);
    expect(screen.getByText('It ends').parentElement!.scrollTop).toBe(0);
    box().scrollTop = 0;
    rerender(<Helper tab="setup" />);
    expect(box().scrollTop).toBe(40);
    box().scrollTop = 0;
    rerender(<Helper tab="setup" open={false} />);
    expect(box().scrollTop).toBe(0);
    rerender(<Helper tab="setup" />);
    expect(box().scrollTop).toBe(40);
  });
});
