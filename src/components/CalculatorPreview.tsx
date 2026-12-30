import { useState } from 'react';
import { createMemoryStorage } from '../client/safeStorage';
import { teamRulesOf, type PlayableCalculator } from '../data/gameCards';
import { specFromScoreboard } from '../data/sheetPads';
import { StorageContext } from '../context/storageContextValue';
import CategoryPad from './CategoryPad';
import HandsPad from './HandsPad';
import ScoreboardPad from './ScoreboardPad';
import SheetPad from './SheetPad';
import TeamPad from './TeamPad';

/** The seats a preview offers: two players to start, up to four. */
const SEATS = { min: 2, max: 4 };

/**
 * The review sheet's live calculator (#517) with sample players, in memory (StorageContext),
 * never touching saved games. A team pad's `preview` drops table sound and Scoring
 * Rules, shown separately.
 */
export default function CalculatorPreview({
  card,
  name,
  cardKey = '',
}: {
  card: PlayableCalculator;
  name: string;
  /** The card's game, and its part after a dot, so the preview asks what the game's pad asks. */
  cardKey?: string;
}) {
  const [memory] = useState(createMemoryStorage);
  return (
    <StorageContext.Provider value={memory}>
      <div role="group" aria-label="Live preview" className="rounded-control border border-border bg-bg p-3">
        {card.type === 'scoreboard' && (
          <ScoreboardPad slug="preview" rules={specFromScoreboard(card, cardKey)} seats={SEATS} ruleLines={() => []} />
        )}
        {card.type === 'sheet' && <SheetPad slug="preview" rules={card} seats={SEATS} ruleLines={() => []} preview />}
        {card.type === 'hands' && <HandsPad slug="preview" rules={card} ruleLines={() => []} />}
        {card.type === 'categories' && <CategoryPad game="preview" rules={{ ...card, name, rules: () => [] }} />}
        {card.type === 'teams' && <TeamPad game="preview" rules={teamRulesOf(card, name, () => [])} preview />}
      </div>
    </StorageContext.Provider>
  );
}
