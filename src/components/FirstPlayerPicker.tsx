import { useState } from 'react';
import { useSavedState } from '../hooks/useSavedState';
import { MAX_PLAYERS, MIN_PLAYERS, WAYS, clampPlayers, waysFor, type Random, type Way } from '../utils/firstPlayer';
import { MAX_TEAMS, MIN_TEAMS, clampTeams } from '../utils/turns';
import Dropdown from './Dropdown';
import CardsPanel from './firstPlayer/CardsPanel';
import FingersPanel from './firstPlayer/FingersPanel';
import PotatoPanel from './firstPlayer/PotatoPanel';
import WheelPanel from './firstPlayer/WheelPanel';
import Stepper from './Stepper';
import { CheckIcon, PeopleIcon, PersonIcon } from './TimerIcons';
import { menuRowClass } from './timerClasses';
import type { FirstPlayerRule } from '../data/firstPlayerRules';

const WAY_NAMES: Record<Way, string> = {
  wheel: 'Wheel',
  potato: 'Hot potato',
  cards: 'Cards',
  fingers: 'Fingers',
};

interface Settings {
  way: Way;
  team: boolean;
  players: number;
  teams: number;
}

const DEFAULTS: Settings = { way: 'wheel', team: false, players: 4, teams: 2 };

function readSettings(stored: unknown): Settings | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const s = stored as Record<string, unknown>;
  const way = WAYS.find((w) => w === s.way);
  if (!way || typeof s.team !== 'boolean') return null;
  if (typeof s.players !== 'number' || typeof s.teams !== 'number') return null;
  const players = clampPlayers(s.players);
  return {
    way: waysFor(players).includes(way) ? way : 'wheel',
    team: s.team,
    players,
    teams: clampTeams(s.teams),
  };
}

function Choice({ chosen, onClick, children }: { chosen: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" className={menuRowClass} onClick={onClick} aria-pressed={chosen}>
      {children}
      {chosen && (
        <span className="text-blue">
          <CheckIcon />
        </span>
      )}
    </button>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-8 items-center justify-between text-[14px]">
      <span>{label}</span>
      {children}
    </div>
  );
}

/**
 * Who goes first (#422): three dropdown buttons in a row (the way, individual
 * or team, and the players menu) over one panel and its button. The choices
 * are kept in localStorage. A game's own rule from its rulebook, when it has
 * one, sits above the panel with its page. Changing the players or the way
 * starts the panel afresh (it is keyed on them), so a result never outlives
 * what it was picked for.
 */
export default function FirstPlayerPicker({
  rule,
  timerHref,
  random = Math.random,
}: {
  rule?: FirstPlayerRule;
  /** The game's timer page, offered after a pick. */
  timerHref?: string;
  random?: Random;
}) {
  const [settings, setSettings] = useSavedState('first-player', DEFAULTS, readSettings);
  const [round, setRound] = useState(0);
  const { way, players, teams } = settings;
  // A rule that names the team leaves only a player of it to pick.
  const within = rule?.within;
  const team = within ? false : settings.team;
  const ways = waysFor(players);
  const set = (change: Partial<Settings>) => {
    const next = { ...settings, ...change };
    // Fingers only suits up to 5 players; more falls back to the wheel.
    if (!waysFor(next.players).includes(next.way)) next.way = 'wheel';
    setSettings(next);
    setRound(round + 1);
  };
  const teamCount = team ? teams : 0;
  const props = { players, teams: teamCount, sound: true, random, timerHref };
  const key = `${way}-${players}-${teamCount}-${round}`;
  return (
    <>
      <div className={`grid items-center gap-2 ${within ? 'grid-cols-2' : 'grid-cols-3'}`}>
        <Dropdown label={`Way to pick: ${WAY_NAMES[way]}`} trigger={WAY_NAMES[way]} width="w-full" fill>
          {(close) =>
            ways.map((w) => (
              <Choice
                key={w}
                chosen={w === way}
                onClick={() => {
                  set({ way: w });
                  close();
                }}
              >
                {WAY_NAMES[w]}
              </Choice>
            ))
          }
        </Dropdown>
        {!within && (
          <Dropdown
            label={`Who: ${team ? 'Team' : 'Individual'}`}
            trigger={team ? 'Team' : 'Individual'}
            width="w-full"
            fill
          >
            {(close) => (
              <>
                <Choice
                  chosen={!team}
                  onClick={() => {
                    set({ team: false });
                    close();
                  }}
                >
                  Individual
                </Choice>
                <Choice
                  chosen={team}
                  onClick={() => {
                    set({ team: true });
                    close();
                  }}
                >
                  Team
                </Choice>
              </>
            )}
          </Dropdown>
        )}
        <Dropdown
          label={`${players} players${within ? ' on the team' : ''}${team ? `, ${teams} teams` : ''}. Change`}
          trigger={
            <span className="inline-flex items-center gap-1.5">
              {team ? <PeopleIcon /> : <PersonIcon />}
              {players}
            </span>
          }
          align="right"
          width="w-64 gap-2 p-3"
          fill
        >
          {() => (
            <>
              <Row label={within ? 'Players on team' : 'Players'}>
                <Stepper
                  value={String(players)}
                  label="players"
                  onLess={
                    players > MIN_PLAYERS
                      ? () =>
                          set({
                            players: clampPlayers(players - 1),
                            way: waysFor(players - 1).includes(way) ? way : 'wheel',
                          })
                      : undefined
                  }
                  onMore={players < MAX_PLAYERS ? () => set({ players: clampPlayers(players + 1) }) : undefined}
                />
              </Row>
              {team && (
                <Row label="Teams">
                  <Stepper
                    value={String(teams)}
                    label="teams"
                    onLess={teams > MIN_TEAMS ? () => set({ teams: clampTeams(teams - 1) }) : undefined}
                    onMore={teams < MAX_TEAMS ? () => set({ teams: clampTeams(teams + 1) }) : undefined}
                  />
                </Row>
              )}
            </>
          )}
        </Dropdown>
      </div>
      {rule && (
        <div className="flex flex-col gap-1 rounded-xl border border-blue bg-surface px-4 py-3">
          <span className="text-[12px] text-text2">The rulebook says · p. {rule.page}</span>
          <b className="text-[16px]">{rule.rule}</b>
        </div>
      )}
      {way === 'wheel' && <WheelPanel key={key} {...props} />}
      {way === 'potato' && <PotatoPanel key={key} {...props} />}
      {way === 'cards' && <CardsPanel key={key} {...props} />}
      {way === 'fingers' && <FingersPanel key={key} {...props} />}
    </>
  );
}
