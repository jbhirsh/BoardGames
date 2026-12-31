// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { GameCards } from '../data/gameCards';
import { gameOfPart, partOfGame } from '../utils/campaignGames';
import { crewCards, crewLine, floorCards, floorStatus, hiddenLines } from '../utils/campaignPicker';

const line = (id: string) => ({ id, text: [id], counts: null, level: null, starts: false, sources: [] });
const cards: GameCards = {
  setup: { counts: [1, 2], levels: false, lines: ['s4', 's7', 's11', 'floor-mat', 'gold'].map(line) },
  howto: { lines: ['h1', 'h36', 'h69', 'h71'].map((id) => ({ ...line(id), section: 'goal', text: id, phase: null })) },
  scoring: { rules: ['r6', 'r8'].map((id) => ({ ...line(id), text: id })) },
};
const ids = (lines: readonly { id: string }[] | undefined) => lines?.map((l) => l.id);

describe('the floor picked', () => {
  it('starts a campaign on Floor 1', () => {
    const cut = floorCards(cards, { mode: 'campaign', floor: 1, fresh: true });
    expect(ids(cut.setup?.lines)).toEqual(['s7', 'floor-mat', 'gold']);
    expect(cut.setup?.lines[1]?.text).toEqual([
      "Find Floor 1's setup mat, labeled for Arcade/Campaign Mode, and place it on the table.",
    ]);
    expect(ids(cut.howto?.lines)).toEqual(['h1', 'h71']);
    expect(ids(cut.scoring?.rules)).toEqual(['r8']);
  });

  it('packs up before a later floor, and cuts Arcade its own lines', () => {
    expect(ids(floorCards(cards, { mode: 'campaign', floor: 3, fresh: false }).setup?.lines)).toEqual([
      's4',
      'floor-mat',
    ]);
    const arcade = floorCards(cards, { mode: 'arcade', floor: 1, fresh: false });
    expect(ids(arcade.setup?.lines)).toEqual(['s11', 'floor-mat']);
    expect(ids(arcade.howto?.lines)).toEqual(['h1', 'h36']);
    expect(ids(arcade.scoring?.rules)).toEqual(['r6']);
    expect(hiddenLines({ mode: 'arcade', floor: 3, fresh: false }, 'howto').has('h69')).toBe(false);
  });

  it('leaves a game with no cards alone', () => {
    expect(floorCards({}, { mode: 'campaign', floor: 2, fresh: false })).toEqual({});
  });

  it('says how each floor stands', () => {
    const at = { mode: 'campaign', cleared: 1, next: 2, tries: 0 } as const;
    expect([1, 2, 3].map((n) => floorStatus(at, n))).toEqual(['Cleared', 'Next', 'Later']);
    expect(floorStatus({ ...at, tries: 1 }, 2)).toBe('Try again');
    expect(floorStatus({ ...at, mode: 'arcade' }, 2)).toBe('');
  });
});

describe('the heroes picked', () => {
  it('names them in the setup lines', () => {
    expect(crewLine('Choose a Hero to go first.', ['ron', 'harry'])).toBe('Choose who goes first: Harry or Ron.');
    expect(crewLine("Choose a Hero and take that Hero's deck of 10 starting cards.", ['harry', 'ron', 'neville'])).toBe(
      'Take Harry’s, Ron’s, and Neville’s decks of 10 starting cards.',
    );
  });

  it('changes only the setup card', () => {
    const crewed = crewCards(
      { setup: { counts: [2], levels: false, lines: [{ ...line('a'), text: ['Choose a Hero to go first.'] }] } },
      ['harry', 'ron'],
    );
    expect(crewed.setup?.lines[0]?.text).toEqual(['Choose who goes first: Harry or Ron.']);
    expect(crewCards({}, ['harry'])).toEqual({});
  });

  it('matches each game to its rulebook', () => {
    expect([undefined, 'game-7', 'game-9', 'monster-box-2'].map(gameOfPart)).toEqual([1, 7, null, null]);
    expect([1, 4].map(partOfGame)).toEqual([undefined, 'game-4']);
  });
});
