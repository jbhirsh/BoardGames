import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import PotatoPanel from '../components/firstPlayer/PotatoPanel';

vi.mock('../client/tableSound', () => ({
  playPotatoBeat: vi.fn(),
  playPotatoEnd: vi.fn(),
  unlockSound: vi.fn(() => true),
}));

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
afterEach(() => vi.useRealTimers());

describe('PotatoPanel disc', () => {
  it('is large and tappable until started, then smaller and disabled while it runs and after', () => {
    render(<PotatoPanel players={4} teams={0} sound={false} random={() => 0} />);
    const disc = () => screen.getByText(/^(Start|The potato is baking…|Boom!)$/);
    expect(disc()).toHaveClass('cursor-pointer', 'text-[30px]');
    expect(disc()).not.toHaveClass('text-[22px]');
    expect(disc()).toBeEnabled();
    fireEvent.click(disc());
    expect(disc()).toHaveClass('text-[22px]');
    expect(disc()).not.toHaveClass('text-[30px]', 'cursor-pointer');
    expect(disc()).toBeDisabled();
    act(() => {
      vi.advanceTimersByTime(11_000);
    });
    expect(disc()).toHaveClass('text-[22px]');
    expect(disc()).not.toHaveClass('text-[30px]', 'cursor-pointer');
    expect(disc()).toBeDisabled();
  });
});
