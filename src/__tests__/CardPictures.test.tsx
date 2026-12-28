import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import CardPictures from '../components/CardPictures';
import LineText from '../components/LineText';
import ScoringRules from '../components/ScoringRules';
import { stubGraphql } from './helpers/graphqlFetch';

const ART = 'data:image/webp;base64,UklGRAAAAABXRUJQ';
const CREDIT = 'Unofficial fan site, not affiliated with Rio Grande Games. Dominion © Rio Grande Games';
const pictured = (...names: string[]) => ({ kingdomPictures: names.map((name) => ({ name, image: ART })) });
/** Every picture or space for one, by its address. */
const pictures = (at: ParentNode = document) =>
  [...at.querySelectorAll<HTMLElement>('span[aria-hidden="true"].bg-cover')].map((p) => p.style.backgroundImage);
const COINS = 'Treasures give coins:\n- Copper: one\n- Silver: two';

// In this order: the pictures are kept for the visit once they load.
describe("Dominion's card pictures", () => {
  it('leave the words alone when they cannot be loaded', async () => {
    stubGraphql({});
    render(
      <CardPictures game="dominion" long>
        <LineText text={COINS} />
      </CardPictures>,
    );
    expect(pictures()).toEqual(['', '']);
    await waitFor(() => expect(pictures()).toEqual([]));
    expect(screen.getByText('Copper')).toBeInTheDocument();
  });

  it('hold their space, then stand beside each card a scoring line or a list is about, with the credit', async () => {
    const spy = stubGraphql({
      // The small ones: a whole card is far heavier.
      KingdomPictures: ({ whole }) =>
        whole ? pictured() : pictured('Estate', 'Harem (Farm)', 'Copper', 'Silver', 'Curse'),
    });
    const rules = ['Each Estate is worth 1 victory point.', 'Each Harem is worth 2.', 'Each Garden is a place.'];
    render(
      <MemoryRouter>
        <ScoringRules slug="dominion" lines={rules.map((text) => ({ text }))} />
      </MemoryRouter>,
    );
    expect(spy).not.toHaveBeenCalled();
    screen.getByRole('button', { name: 'Scoring Rules' }).click();
    await waitFor(() => expect(pictures()).toEqual([`url("${ART}")`, `url("${ART}")`]));
    expect(screen.getAllByText(CREDIT)).toHaveLength(1);
  });

  it('are kept for the visit, and stand in a list only when every row is a card', () => {
    const spy = stubGraphql({ KingdomPictures: () => pictured() });
    const lines = [COINS, '| Card | Coins |\n| Copper | 1 |\n| Silver | 2 |', 'Types:\n- Action: played\n- Curse: bad'];
    render(
      <CardPictures game="dominion" long>
        {lines.map((text) => (
          <section key={text} aria-label={text.slice(0, 5)}>
            <LineText text={text} />
          </section>
        ))}
      </CardPictures>,
    );
    const at = (name: string) => within(screen.getByRole('region', { name }));
    expect(lines.map((l) => pictures(screen.getByRole('region', { name: l.slice(0, 5) })).length)).toEqual([2, 2, 0]);
    expect(at('Treas').getByText(CREDIT)).toBeInTheDocument();
    expect(at('Types').queryByText(CREDIT)).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it("are not in another game's rules", () => {
    render(
      <CardPictures game="catan">
        <LineText text={COINS} />
      </CardPictures>,
    );
    expect(pictures()).toEqual([]);
    expect(screen.queryByText(CREDIT)).toBeNull();
  });
});
