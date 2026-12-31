// What the frame asks of its hooks (#886), as the column and as the dock.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import HelperFrame from '../components/HelperFrame';

const calls = vi.hoisted(() => ({ height: vi.fn(), top: vi.fn(), away: vi.fn() }));
vi.mock('../hooks/useDockHeight', () => ({
  useDockHeight: (on: boolean, tall: boolean) => {
    calls.height(on, tall);
    return { height: 400, bottom: 0 };
  },
}));
vi.mock('../hooks/useColumnTop', () => ({
  useColumnTop: (on: boolean) => {
    calls.top(on);
    return 123;
  },
}));
vi.mock('../hooks/useScrollAway', () => ({
  useScrollAway: (on: boolean) => {
    calls.away(on);
  },
}));

const draw = (column: boolean, open: boolean) => {
  calls.height.mockClear();
  calls.top.mockClear();
  calls.away.mockClear();
  return render(
    <HelperFrame column={column} open={open} peek onOpen={() => {}} onClose={() => {}} header={<span>Tabs</span>}>
      <p>Steps</p>
    </HelperFrame>,
  );
};

describe('HelperFrame', () => {
  it.each([
    { column: true, open: true, height: false, top: true, away: false },
    { column: true, open: false, height: false, top: false, away: false },
    { column: false, open: true, height: true, top: false, away: true },
    { column: false, open: false, height: true, top: false, away: false },
  ])('asks its hooks for column $column, open $open', ({ column, open, height, top, away }) => {
    draw(column, open).unmount();
    expect(calls.height).toHaveBeenLastCalledWith(height, false);
    expect(calls.top).toHaveBeenLastCalledWith(top);
    expect(calls.away).toHaveBeenLastCalledWith(away);
  });

  it('puts the column at the top its hook gives', () => {
    draw(true, true);
    expect(screen.getByRole('region', { name: 'Rule Helper' }).style.top).toBe('123px');
  });
});
