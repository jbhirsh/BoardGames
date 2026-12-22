import { useState } from 'react';
import { createMemoryStorage } from '../client/safeStorage';
import { teamRulesOf, type PlayableCalculator } from '../data/gameCards';
import { StorageContext } from '../context/storageContextValue';
import CategoryPad from './CategoryPad';
import HandsPad from './HandsPad';
import ScoreboardPad from './ScoreboardPad';
import SheetPad from './SheetPad';
import TeamPad from './TeamPad';

/** The seats a preview offers: two players to start, up to four. */
const SEATS = { min: 2, max: 4 };

/**
 * A card's Score Calculator drawn live in the review sheet (#517): the real
 * pad for its type (a scoreboard, a score sheet, two teams, hands or categories), with sample
 * players. It plays in memory
 * (StorageContext), so it never reads or writes the game saved for the
 * page, and a team pad's `preview` leaves the table's sound and its own
 * Scoring Rules out. It has no Scoring Rules of its own: the review sheet
 * shows them in their own part.
 */
export default function CalculatorPreview({ card, name }: { card: PlayableCalculator; name: string }) {
  const [memory] = useState(createMemoryStorage);
  return (
    <StorageContext.Provider value={memory}>
      <div role="group" aria-label="Live preview" className="rounded-control border border-border bg-bg p-3">
        {card.type === 'scoreboard' && <ScoreboardPad slug="preview" rules={card} seats={SEATS} ruleLines={() => []} />}
        {card.type === 'sheet' && <SheetPad slug="preview" rules={card} seats={SEATS} ruleLines={() => []} />}
        {card.type === 'hands' && <HandsPad slug="preview" rules={card} ruleLines={() => []} />}
        {card.type === 'categories' && <CategoryPad game="preview" rules={{ ...card, name, rules: () => [] }} />}
        {card.type === 'teams' && <TeamPad game="preview" stored={teamRulesOf(card, name, () => [])} preview />}
      </div>
    </StorageContext.Provider>
  );
}
