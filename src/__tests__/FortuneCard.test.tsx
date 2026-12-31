import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as tableSound from '../client/tableSound';
import FortuneCard from '../components/FortuneCard';
import FortuneHand from '../components/FortuneHand';
import { rulesButtonClass } from '../components/fortuneClasses';
import SpinStage from '../components/SpinStage';
import { SHELF } from './helpers/collection';

const from = { left: 100, top: 200, width: 50, height: 80, turn: '3deg', fall: '0px' };
const card = (props: Partial<Parameters<typeof FortuneCard>[0]> = {}) => (
  <FortuneCard
    pick={{ game: SHELF[0] }}
    name="Catan"
    why="Because"
    from={from}
    fallen={[]}
    rules={null}
    again="Again"
    onDeal={() => {}}
    {...props}
  />
);
const backs = (container: HTMLElement) => container.querySelectorAll('img[src*="card-back"]');

afterEach(() => vi.restoreAllMocks());

describe('the card that lands', () => {
  it('turns over from a card back, unless it grows from a spin', () => {
    const turning = render(card());
    expect(backs(turning.container)).toHaveLength(1);
    expect(turning.container.querySelector('.pick-card')).toHaveClass('motion-safe:animate-fortune-front');
    turning.unmount();
    const flat = render(card({ flat: true }));
    expect(backs(flat.container)).toHaveLength(0);
    expect(flat.container.querySelector('.pick-card')).not.toHaveClass('motion-safe:animate-fortune-front');
  });

  it('flies from wherever it was last told', () => {
    const view = render(card());
    const flying = () => view.container.querySelector<HTMLElement>('.motion-safe\\:animate-fortune-fly')!;
    expect(flying().style.getPropertyValue('--fly-x')).toBe('125px');
    view.rerender(card({ from: { ...from, left: 300 } }));
    expect(flying().style.getPropertyValue('--fly-x')).toBe('325px');
  });
});

describe('the first stage', () => {
  const action = { label: 'Spin', onPress: () => {} };

  it('says to flip a card only where there are cards, and keeps a place only for a spin', () => {
    const { container } = render(<FortuneHand title="t" line="l" action={action} />);
    expect(screen.queryByText(/Flip a card/)).toBeNull();
    expect(container.querySelector('[class*="--rest"]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Spin' })).not.toHaveAttribute('aria-disabled');
  });

  it('says to flip a card where there are cards', () => {
    render(<FortuneHand title="t" line="l" action={action} cards={{ round: 1, dealt: 1, onFlip: () => {} }} />);
    expect(screen.getByText(/Flip a card/)).toBeInTheDocument();
  });

  it('deals in silence where no sound switch is given', () => {
    const deal = vi.spyOn(tableSound, 'playDeal').mockImplementation(() => undefined);
    render(<FortuneHand title="t" line="l" action={action} cards={{ round: 1, dealt: 3, onFlip: () => {} }} />);
    expect(deal).not.toHaveBeenCalled();
  });

  it('paints a button that starts something in blue', () => {
    const [first] = rulesButtonClass.split(' ');
    const view = render(<FortuneHand title="t" line="l" action={{ ...action, primary: true }} />);
    expect(screen.getByRole('button', { name: 'Spin' })).toHaveClass(first);
    view.rerender(<FortuneHand title="t" line="l" action={action} />);
    expect(screen.getByRole('button', { name: 'Spin' })).not.toHaveClass('bg-blue-fill');
  });
});

describe('the slot machine at rest', () => {
  it('has a blue Spin button', () => {
    render(
      <SpinStage
        play={{ way: 'slot', games: SHELF.slice(0, 3), lines: [{ key: 'a', name: 'A' }] }}
        title="t"
        line="l"
        sound={false}
        onToggleSound={() => {}}
        draw={() => SHELF[0]}
        onLand={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: 'Spin' })).toHaveClass(rulesButtonClass.split(' ').at(-1)!);
  });
});
