// The Scoring Rules three score pads keep inside their component files (7 Wonders, Dominion, Ticket to
// Ride), read from the source text, so the pads stay as they are on main. The literals are plain data,
// plus the three map constants Ticket to Ride's use.

import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import type { RuleLine } from '../../src/data/scoreCalculators';
import { LONGEST_BONUS, STATION_POINTS, type TtrMap } from '../../src/utils/ticketToRide';

/** The value of the top-level `const name` in a component file, up to the line that closes it. */
function constant(file: string, name: string, uses: Record<string, unknown> = {}): unknown {
  const source = readFileSync(join(import.meta.dirname, '../../src/components', file), 'utf8');
  const lines = source.split('\n');
  const from = lines.findIndex((l) => l.startsWith(`const ${name}:`) || l.startsWith(`const ${name} `));
  const to = lines.findIndex((l, i) => i > from && ['];', '};'].includes(l.trim()));
  if (from < 0 || to < 0) throw new Error(`${file} has no const ${name}`);
  const js = stripTypeScriptTypes(lines.slice(from, to + 1).join('\n'));
  return new Function(...Object.keys(uses), `${js}\nreturn ${name};`)(...Object.values(uses));
}

export const WONDERS_RULES = constant('SevenWondersPad.tsx', 'SCORING_RULES') as RuleLine[];
export const DOMINION_RULES = constant('DominionPad.tsx', 'SCORING_RULES') as RuleLine[];
export const ticketRules = constant('TicketToRidePad.tsx', 'scoringRules', {
  MAPS: constant('TicketToRidePad.tsx', 'MAPS'),
  LONGEST_BONUS,
  STATION_POINTS,
}) as (map: TtrMap) => RuleLine[];
