import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import TokenHearts from '../components/TokenHearts';

// components/TokenHearts.tsx: a row of hearts a player, tapped to set their tokens.

const show = (over: Partial<Parameters<typeof TokenHearts>[0]> = {}) => {
  const onSet = vi.fn();
  render(<TokenHearts names={['Ann', 'Bo']} tokens={[2, 0]} target={4} winners={[]} onSet={onSet} {...over} />);
  return onSet;
};
const hearts = (who: string) =>
  within(screen.getByRole('group', { name: (n) => n.startsWith(`${who} has`) })).getAllByRole('button');

describe('TokenHearts', () => {
  it('is a row of hearts a player, named with their tokens of the target', () => {
    show();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('group', { name: 'Ann has 2 of 4 tokens' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Bo has 0 of 4 tokens' })).toBeInTheDocument();
    expect(hearts('Ann')).toHaveLength(4);
    expect(hearts('Bo').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Set Bo to 1 token',
      'Set Bo to 2 tokens',
      'Set Bo to 3 tokens',
      'Set Bo to 4 tokens',
    ]);
  });

  it('presses the hearts a player has, and fills them', () => {
    show();
    expect(hearts('Ann').map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'true', 'false', 'false']);
    expect(hearts('Bo').map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'false']);
    const paint = (who: string) =>
      hearts(who).map((b) => [
        b.querySelector('svg')!.getAttribute('fill'),
        b.querySelector('svg')!.getAttribute('class'),
      ]);
    expect(paint('Ann').map(([f]) => f)).toEqual(['currentColor', 'currentColor', 'none', 'none']);
    expect(paint('Ann').map(([, c]) => c!.includes('text-vote'))).toEqual([true, true, false, false]);
    expect(paint('Ann').map(([, c]) => c!.includes('text-text3'))).toEqual([false, false, true, true]);
  });

  it('sets a player to the heart tapped, to one fewer for the last filled one, and says which player', () => {
    const onSet = show();
    fireEvent.click(hearts('Ann')[3]!);
    expect(onSet).toHaveBeenLastCalledWith(0, 4);
    fireEvent.click(hearts('Ann')[2]!);
    expect(onSet).toHaveBeenLastCalledWith(0, 3);
    fireEvent.click(hearts('Ann')[1]!);
    expect(onSet).toHaveBeenLastCalledWith(0, 1);
    fireEvent.click(hearts('Ann')[0]!);
    expect(onSet).toHaveBeenLastCalledWith(0, 1);
    fireEvent.click(hearts('Bo')[0]!);
    expect(onSet).toHaveBeenLastCalledWith(1, 1);
    fireEvent.click(hearts('Bo')[3]!);
    expect(onSet).toHaveBeenLastCalledWith(1, 4);
    expect(onSet).toHaveBeenCalledTimes(6);
  });

  it('takes the only filled heart off to none', () => {
    const onSet = show({ tokens: [1, 0] });
    fireEvent.click(hearts('Ann')[0]!);
    expect(onSet).toHaveBeenCalledWith(0, 0);
  });

  it('crowns the winners only', () => {
    const crowns = () => document.querySelectorAll('svg.text-award-fg');
    const { unmount } = render(
      <TokenHearts names={['Ann', 'Bo']} tokens={[4, 0]} target={4} winners={[]} onSet={() => undefined} />,
    );
    expect(crowns()).toHaveLength(0);
    unmount();
    const second = render(
      <TokenHearts
        names={['Ann', 'Bo', 'Cy']}
        tokens={[4, 0, 4]}
        target={4}
        winners={[0, 2]}
        onSet={() => undefined}
      />,
    );
    const items = within(second.container).getAllByRole('listitem');
    expect(items[0]!.querySelector('svg.text-award-fg')).not.toBeNull();
    expect(items[1]!.querySelector('svg.text-award-fg')).toBeNull();
    expect(items[2]!.querySelector('svg.text-award-fg')).not.toBeNull();
  });

  it('keeps a crown slot before every name once someone has won, and none before that', () => {
    const slot = (name: string) => screen.getByText(name).previousElementSibling;
    show();
    expect([slot('Ann'), slot('Bo')]).toEqual([null, null]);
    cleanup();
    show({ tokens: [4, 0], winners: [0] });
    expect(slot('Ann')!.querySelector('svg')).not.toBeNull();
    expect(slot('Bo')).toBeEmptyDOMElement();
  });

  it('colours each name by its place, round again after six', () => {
    const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
    render(<TokenHearts names={names} tokens={names.map(() => 0)} target={1} winners={[]} onSet={() => undefined} />);
    const tone = (n: string) => screen.getByText(n).className.match(/text-team-text-\d/)![0];
    expect(names.map(tone)).toEqual([1, 2, 3, 4, 5, 6, 1].map((n) => `text-team-text-${n}`));
  });

  it('draws nothing for no players', () => {
    show({ names: [], tokens: [] });
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });
});
