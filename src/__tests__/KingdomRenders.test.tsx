import { useState } from 'react';
import { fireEvent, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import KingdomPicker from '../components/KingdomPicker';
import { kingdomCard } from './helpers/kingdom';

// Each card draws one cost coin, so counting them counts cards drawn.
const seen = vi.hoisted(() => ({ coins: 0 }));
vi.mock('../components/KingdomPills', async (importOriginal) => {
  const real = await importOriginal<typeof import('../components/KingdomPills')>();
  return {
    ...real,
    CostCoin: (props: Parameters<typeof real.CostCoin>[0]) => {
      seen.coins += 1;
      return <real.CostCoin {...props} />;
    },
  };
});

function Harness() {
  const [picked, setPicked] = useState<string[]>([]);
  return <KingdomPicker picked={picked} onChange={setPicked} />;
}

it('draws again only the card that was tapped', () => {
  render(<Harness />);
  seen.coins = 0;
  fireEvent.click(kingdomCard('Smithy'));
  expect(kingdomCard('Smithy')).toHaveAttribute('aria-pressed', 'true');
  expect(seen.coins).toBe(1);
});
