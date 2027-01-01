import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CampaignCastle from '../components/CampaignCastle';
import { GAMES, type Attempt } from '../utils/hogwartsCampaign';
import { stubMatchMedia } from './helpers/stubMatchMedia';

// The castle is one large drawing, so these hold it shape for shape. A change to it shows in the snapshot.

afterEach(() => vi.unstubAllGlobals());

const won = (games: number): Attempt[] =>
  GAMES.slice(0, games).map((chapter) => ({
    id: chapter.id,
    chapter,
    box: 0,
    won: true,
    playedOn: '2026-12-20',
    players: ['Ana', 'Ben'],
    rules: [],
  }));

const draw = (games: number, stamped: string | null, reduced: boolean) => {
  stubMatchMedia(reduced);
  const next = GAMES[games]?.id ?? null;
  return render(<CampaignCastle attempts={won(games)} selected={next} stamped={stamped} onPick={() => {}} />).container
    .firstChild;
};

describe('the castle', () => {
  it('draws three games won, the third just now, with everything moving', () => {
    expect(draw(3, 'game-3', false)).toMatchSnapshot();
  });

  it('draws all seven won, people in the hall, and holds still when less motion is asked for', () => {
    expect(draw(7, null, true)).toMatchSnapshot();
  });

  it('keeps the next window shut in the picker, ringed only if picked', () => {
    stubMatchMedia(false);
    const next = (darkNext: boolean) =>
      render(
        <CampaignCastle darkNext={darkNext} attempts={won(1)} selected={null} stamped={null} onPick={() => {}} />,
      ).container.querySelector('[data-next="true"] path');
    expect(next(false)).toHaveClass('fill-castle-next');
    expect(next(true)).toHaveClass('fill-castle-shut');
  });
});
