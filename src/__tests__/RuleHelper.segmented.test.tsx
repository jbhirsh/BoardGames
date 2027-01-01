// How the helper asks the tab bar to fit (#886): tighter past three tabs. Past four, the dock's tabs
// are each sized by their words, and the column's stay equal with shorter names.
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import RuleHelper from '../components/RuleHelper';

const seen = vi.hoisted(() => vi.fn());
vi.mock('../components/Segmented', () => ({
  default: (props: { tall?: boolean; tight?: boolean; natural?: boolean; fill?: boolean }) => {
    seen(props);
    return null;
  },
}));

const card = <p>Card</p>;
const all = { howto: card, setup: card, end: card, timer: card, ask: card };

const barFor = (count: number, column: boolean) => {
  seen.mockClear();
  const tabs = Object.fromEntries(Object.entries(all).slice(0, count));
  render(
    <RuleHelper column={column} open onOpen={() => {}} onClose={() => {}} tabs={tabs} tab="howto" onTab={() => {}} />,
  ).unmount();
  return seen.mock.lastCall![0] as {
    tall: boolean;
    tight: boolean;
    natural: boolean;
    fill: boolean;
    items: { key: string; label: unknown; name?: string }[];
  };
};

describe('the tab bar', () => {
  it.each([
    { count: 3, tight: false, natural: false },
    { count: 4, tight: true, natural: false },
    { count: 5, tight: true, natural: true },
  ])('is tight $tight and natural $natural with $count tabs', ({ count, tight, natural }) => {
    expect(barFor(count, false)).toMatchObject({ tight, natural, fill: true });
    // The column has room for tabs of one width.
    expect(barFor(count, true)).toMatchObject({ tight, natural: false });
  });

  it('shortens How to play to Play in a column of five, keeping its spoken name', () => {
    const howto = (count: number, column: boolean) => {
      const { label, name } = barFor(count, column).items.find((item) => item.key === 'howto')!;
      return [label, name];
    };
    expect(howto(5, true)).toEqual(['Play', 'How to play']);
    expect(howto(5, false)).toEqual(['How to play', 'How to play']);
    expect(howto(4, true)).toEqual(['How to play', 'How to play']);
  });

  it('is tall only on the dock', () => {
    expect(barFor(3, true).tall).toBe(false);
    expect(barFor(3, false).tall).toBe(true);
  });
});
