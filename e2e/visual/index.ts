// Every state visual.spec.ts shoots. Each area declares its own in a file beside this one; this list
// puts them in order. Add a new area's array here.
import { CORE, GRID, PAGES } from './pages';
import { BOX_ART_PICKER } from './boxArt';
import { TOOLS } from './tableTools';
import { POLL } from './polls';
import { LINKS, SIGN_IN } from './signIn';
import { GAMES_STATES } from './gamesStates';
import { SETUP } from './setup';
import { MORE } from './more';
import { CARDS } from './cards';
import { PLAY_LOG } from './playLog';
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
group('CARDS', CARDS);
group('PLAY_LOG', PLAY_LOG);
group('PAGES', PAGES);

/** Every state to shoot, from every group above, in the order they are listed. */
export const SCENARIOS: readonly Scenario[] = ALL;
