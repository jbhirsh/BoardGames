// Every state visual.spec.ts shoots, in WebKit, in both themes on desktop and iPhone. CI shoots into
// /visual-shots and visual review compares with main's; merging accepts. Each area declares its own
// states in a file beside this one; this list puts them in order. Add a new area's array here.
import { CORE, GRID, PAGES } from './pages';
import { BOX_ART_PICKER } from './boxArt';
import { TOOLS } from './tableTools';
import { POLL } from './polls';
import { LINKS, SIGN_IN } from './signIn';
import { GAMES_STATES } from './gamesStates';
import { SETUP } from './setup';
import { MORE } from './more';
import { PICK_FOR_US } from './pickForUs';
import { CARDS } from './cards';
import { PLAY_LOG } from './playLog';
import { PLAY_STATS } from './playStats';
import { CAMPAIGN } from './campaign';
import { HERO_TURN } from './heroTurn';
import { HELPER } from './helper';
import type { Scenario } from './kit';

export { prepare, settle, shoot, whyOf, type Scenario } from './kit';
export { collectionIn } from './kit';
export { REGISTER_OPTIONS } from './signIn';

const registered = new Map<string, string>();
const ALL: Scenario[] = [];

/**
 * Declares a group of scenarios, which visual.spec.ts shoots, on both viewports. A repeated name
 * throws, as its shots would overwrite.
 */
function group(label: string, scenarios: Scenario[]): void {
  for (const { name } of scenarios) {
    const first = registered.get(name);
    if (first !== undefined)
      throw new Error(`Scenario "${name}" is in both ${first} and ${label}: names are shot file names.`);
    registered.set(name, label);
  }
  ALL.push(...scenarios);
}

group('CORE', CORE);
group('GRID', GRID);
group('BOX_ART_PICKER', BOX_ART_PICKER);
group('TOOLS', TOOLS);
group('POLL', POLL);
group('LINKS', LINKS);
group('SIGN_IN', SIGN_IN);
group('GAMES_STATES', GAMES_STATES);
group('SETUP', SETUP);
group('MORE', MORE);
group('PICK_FOR_US', PICK_FOR_US);
group('CARDS', CARDS);
group('PLAY_LOG', PLAY_LOG);
group('PLAY_STATS', PLAY_STATS);
group('CAMPAIGN', CAMPAIGN);
group('HERO_TURN', HERO_TURN);
group('HELPER', HELPER);
group('PAGES', PAGES);

/** Every state to shoot, from every group above, in the order they are listed. */
export const SCENARIOS: readonly Scenario[] = ALL;

/**
 * Screens whose long list another screen tabs through whole, so their keyboard walk takes only a
 * few items alike (keys-check.ts). Tabbing through every card was 6% of this run.
 */
const WALKED_IN: Readonly<Record<string, string>> = {
  'card-awards-open': 'home-grid',
  'card-pager-addon': 'home-grid',
  'coming-soon-moved': 'home-grid',
  'home-grid-foot': 'home-grid',
  'wishlist-foot': 'wishlist',
  'wishlist-votes': 'wishlist',
};

/** The screen that walks `name`'s list whole, if `name` is one of those above. */
export const walkedIn = (name: string): string | undefined => WALKED_IN[name];

// A renamed or removed screen must not leave a list that no walk covers.
for (const [name, whole] of Object.entries(WALKED_IN))
  if (!registered.has(name) || !registered.has(whole) || whole in WALKED_IN)
    throw new Error(`visual/index.ts: ${name} is walked in ${whole}, so both must exist and ${whole} must walk whole.`);
