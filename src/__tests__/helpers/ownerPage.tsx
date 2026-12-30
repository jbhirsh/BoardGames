import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { AuthContext } from '../../context/authContextValue';
import type { GamesData } from '../../context/gamesContextValue';
import { PlayLogContext, type PlayLog } from '../../context/playLogValue';
import type { ShownPlay } from '../../utils/playLog';
import { CollectionFixture } from './GamesFixture';
import { fakeLog } from './padLog';

interface Options {
  admin?: boolean;
  loaded?: boolean;
  log?: PlayLog;
  games?: Partial<GamesData>;
}

/** A page of the owner's play log, as the owner (or not), over the seed's collection. */
export function ownerPage(ui: ReactNode, { admin = true, loaded = true, log = fakeLog(), games }: Options = {}) {
  return (
    <AuthContext.Provider value={{ admin, loaded, refresh: async () => {} }}>
      <PlayLogContext.Provider value={log}>
        <CollectionFixture {...games}>
          <MemoryRouter>{ui}</MemoryRouter>
        </CollectionFixture>
      </PlayLogContext.Provider>
    </AuthContext.Provider>
  );
}

let made = 0;
/** A play of `who`, won by those of them in `won`. */
export const playOf = (playedOn: string, gameId: string, who: string[], won: string[] = [], part = ''): ShownPlay => {
  made += 1;
  return {
    id: `00000000-0000-4000-8000-${String(made).padStart(12, '0')}`,
    gameId,
    part,
    playedOn,
    createdAt: 1,
    houseRules: [],
    players: who.map((name) => ({ name, score: null, won: won.includes(name) })),
  };
};
