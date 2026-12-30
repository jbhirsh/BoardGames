// The owner's play log, made up, for the GIFs of what it adds up to.
import type { Page } from '@playwright/test';
import { asOwner } from './gif-shots.ts';

/** The day `ago` days before today, as the log keeps it. */
export function daysAgo(ago: number): string {
  const day = new Date();
  day.setDate(day.getDate() - ago);
  return day.toLocaleDateString('en-CA');
}

/** The `at`th play of a log listed newest first, as the server answers it. */
export function loggedPlay(at: number, gameId: string, ago: number, players: string[], won: string[]) {
  return {
    id: `00000000-0000-4000-8000-${String(at).padStart(12, '0')}`,
    gameId,
    part: '',
    playedOn: daysAgo(ago),
    createdAt: 100 - at,
    houseRules: [],
    players: players.map((name) => ({ name, score: null as number | null, won: won.includes(name) })),
  };
}

/** Signs in as the owner in a browser that was hers before (useAuth's flag), with `answers` stubbed. */
export async function asReturningOwner(page: Page, answers: Parameters<typeof asOwner>[1]): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('gameroom:owner', '1'));
  await asOwner(page, answers);
}
