// The Rule Helper campaign picker's state: the mode, the floor or heroes picked, and each game's record. Dungeon
// Crawler Carl's record is its campaign sheet; Hogwarts Battle's is the owner's play log, read where it is drawn.
import { useCallback, useState } from 'react';
import { useSavedState } from './useSavedState';
import { loadSheet, saveSheet } from '../client/campaignStore';
import { CAMPAIGN_GAME } from '../data/hogwartsCampaign';
import type { GameCards } from '../data/gameCards';
import type { SetupCardState } from './useSetupCard';
import { nextFloor, recordFloor, type Campaign } from '../utils/campaignSheet';
import { DCC, FLOOR_COUNT, crewLines, floorCards, type Hero, type Mode, type Who } from '../utils/campaignPicker';
import { must } from '../../shared/must.ts';

function sheetView(sheet: Campaign) {
  const next = nextFloor(sheet);
  const cleared = next < 0 ? FLOOR_COUNT : next;
  const upcoming = Math.min(FLOOR_COUNT, cleared + 1);
  const tries = must(sheet.floors[upcoming - 1]).defeats;
  return { cleared, next: upcoming, tries };
}

const readWho = (stored: unknown): Who | null =>
  stored === 'carl' || stored === 'donut' || stored === 'both' ? stored : null;

export function useCampaignPicker(slug: string | undefined) {
  const [sheet, setSheet] = useState(() => loadSheet(DCC));
  const [mode, setMode] = useState<Mode>('campaign');
  const [look, setLook] = useState<number | null>(null);
  const [arcade, setArcade] = useState(1);
  // The crawlers last tapped, on this phone. Until one is, both play.
  const [tapped, setWho] = useSavedState<Who | null>(slug === DCC ? `gameroom:crew:${DCC}` : null, null, readWho);
  const who = tapped ?? 'both';
  const [heroes, setHeroes] = useState<readonly Hero[]>(['harry', 'hermione']);

  const record = sheetView(sheet);
  const floor = mode === 'campaign' ? (look ?? record.next) : arcade;
  const fresh = floor === 1 && record.tries === 0 && record.cleared === 0;

  const shape = useCallback(
    (cards: GameCards | undefined) => {
      if (!cards) return cards;
      return slug === DCC ? floorCards(cards, { mode, floor, fresh }) : cards;
    },
    [slug, mode, floor, fresh],
  );

  /** Names the picked heroes, unless the reader's table is known to be another size. */
  const crew = (setup: SetupCardState | null) =>
    setup && slug === CAMPAIGN_GAME && (setup.seated ?? heroes.length) === heroes.length
      ? { ...setup, lines: crewLines(setup.lines, heroes) }
      : setup;

  return {
    shape,
    crew,
    mode,
    floor,
    who,
    /** How many the dungeon's crawlers make, which is Dungeon Crawler Carl's player count. */
    seats: slug === DCC ? (who === 'both' ? 2 : 1) : null,
    /** No crawler tapped yet and no floor tried: the dungeon is also drawn on the page. */
    untouched: tapped === null && record.cleared === 0 && record.tries === 0,
    heroes,
    ...record,
    setMode: (m: Mode) => {
      if (m === 'arcade') setArcade(floor);
      setLook(null);
      setMode(m);
    },
    /** Looking at a floor never changes the record. */
    pickFloor: (n: number) => {
      if (mode === 'arcade') return setArcade(n);
      setLook(n === record.next ? null : n);
    },
    setWho,
    setHeroes,
    /** How the looked-at floor ended. A campaign's Game end alone records it. */
    recordEnd: (cleared: boolean) => {
      // Re-read, as the score pad may have changed it since this page opened.
      const now = loadSheet(DCC);
      const at = must(now.floors[floor - 1]);
      const saved = recordFloor(now, floor - 1, { cleared, ticks: at.ticks, bosses: at.bosses });
      saveSheet(DCC, saved);
      setSheet(saved);
      setLook(null);
    },
  };
}
export type CampaignPickerState = ReturnType<typeof useCampaignPicker>;
