import { useState } from 'react';
import { fireEvent, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import KingdomPicker from '../components/KingdomPicker';
import { kingdomCard } from './helpers/kingdom';

const drawn = vi.hoisted(() => ({ cards: 0 }));
vi.mock('../components/KingdomCard', async (importOriginal) => {
  const real = await importOriginal<typeof import('../components/KingdomCard')>();
  return {
    ...real,
    default: (props: Parameters<typeof real.default>[0]) => {
      drawn.cards += 1;
      return real.default(props);
    },
  };
});

function Harness() {
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <KingdomPicker
      picked={picked}
      pictures={null}
      sort="name"
      expansion={false}
      onSort={() => {}}
      onChange={setPicked}
      onToggle={(name) => setPicked([...picked, name])}
    />
  );
}

it('draws again only the card that was tapped', () => {
  render(<Harness />);
  drawn.cards = 0;
  fireEvent.click(kingdomCard('Smithy'));
  expect(kingdomCard('Smithy')).toHaveAttribute('aria-pressed', 'true');
  expect(drawn.cards).toBe(1);
});
