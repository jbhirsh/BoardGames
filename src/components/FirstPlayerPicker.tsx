import { useState } from 'react';
import { Link } from 'react-router';
import { TOUCH_FIRST, useMediaQuery } from '../hooks/useMediaQuery';
import { useSavedState } from '../hooks/useSavedState';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  WAYS,
  clampPlayers,
  offeredWays,
  waysFor,
  type Random,
  type Way,
} from '../utils/firstPlayer';
import { teamName, playerName, teamClass, teamInkClass } from './firstPlayer/panelTypes';
import { MAX_TEAMS, MIN_TEAMS, clampTeams } from '../utils/turns';
import Dropdown from './Dropdown';
import CardsPanel from './firstPlayer/CardsPanel';
import FingersPanel from './firstPlayer/FingersPanel';
import PotatoPanel from './firstPlayer/PotatoPanel';
import WheelPanel from './firstPlayer/WheelPanel';
import PlayerNames from './PlayerNames';
import { useRememberedNames } from '../hooks/useRememberedNames';
import { namesToRemember } from '../utils/playerNames';
import Stepper from './Stepper';
import { CheckIcon, PeopleIcon, PersonIcon } from './TimerIcons';
import { menuRowClass } from './timerClasses';
import Clearable from './Clearable';

/** Who the rules say starts, when that still leaves a player to pick. */
export interface FirstPlayerRule {
  rule: string;
  /** The rulebook page; none for the owner's own words. */
  page?: number;
  /** The starting team: pick among its players, not teams. */
  within?: string;
}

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
  /** What the players and teams are called, by seat; a blank one reads "Player 3". */
  names: string[];
  teamNames: string[];
}

const DEFAULTS: Settings = { way: 'wheel', team: false, players: 4, teams: 2, names: [], teamNames: [] };

const NAME_MAX = 24;
const readNames = (stored: unknown): string[] =>
  Array.isArray(stored) ? (stored as unknown[]).map((n) => (typeof n === 'string' ? n.slice(0, NAME_MAX) : '')) : [];

function readSettings(stored: unknown): Settings | null {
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
    names: readNames(s.names),
    teamNames: readNames(s.teamNames),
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
    <div className="flex min-h-8 items-center justify-between gap-10 text-[14px]">
      <span>{label}</span>
      {children}
    </div>
  );
}

/**
 * Who goes first (#422): way, individual/team and players menus over one
 * panel, kept in localStorage. The game's rulebook rule shows with its page.
 * Changes remount the panel, clearing results.
 */
export default function FirstPlayerPicker({
  rule,
  rulebookHref,
  timerHref,
  teamPlay = true,
  random = Math.random,
}: {
  rule?: FirstPlayerRule;
  /** The rulebook at the rule's page, which the page chip opens. */
  rulebookHref?: string;
  /** False for a game only ever played one by one: the Team choice is then not offered. */
  teamPlay?: boolean;
  /** The game's timer page, offered after a pick. */
  timerHref?: string;
  random?: Random;
}) {
  const [settings, setSettings] = useSavedState('first-player', DEFAULTS, readSettings);
  const [round, setRound] = useState(0);
  const { way, players, teams, names, teamNames } = settings;
  // A rule that names the team leaves only a player of it to pick.
  const within = rule?.within;
  const individualOnly = Boolean(within) || !teamPlay;
  const team = individualOnly ? false : settings.team;
  // A team game picks a team, so nobody is counted or named: the choices are the teams alone.
  const { ways, shownWay } = offeredWays(settings.way, players, team, useMediaQuery(TOUCH_FIRST));
  const set = (change: Partial<Settings>) => {
    const next = { ...settings, ...change };
    // Fingers only suits up to 5 players; more falls back to the wheel.
    if (!waysFor(next.players).includes(next.way)) next.way = 'wheel';
    setSettings(next);
    setRound(round + 1);
  };
  // A name is typed into a panel that keeps running: it never restarts one, as a count does.
  const rename = (list: 'names' | 'teamNames', i: number, value: string) => {
    const next = Array.from({ length: Math.max(i + 1, settings[list].length) }, (_, j) => settings[list][j] ?? '');
    next[i] = value;
    setSettings({ ...settings, [list]: next });
  };
  const teamCount = team ? teams : 0;
  // In a team game the panels pick among the teams: a seat is a team, named as the team is.
  const seats = team ? teams : players;
  const seatNames = team ? Array.from({ length: teams }, (_, t) => teamName(teamNames, t)) : names;
  const remembered = useRememberedNames();
  // A pick remembers the players' names (#626); a team game's are the teams', which aren't people.
  const onPicked = team
    ? undefined
    : () =>
        remembered.remember(
          namesToRemember(
            Array.from({ length: players }, (_, i) => names[i] ?? ''),
            (i) => playerName([], i),
          ),
        );
  const props = {
    players: seats,
    teams: teamCount,
    sound: true,
    random,
    timerHref,
    names: seatNames,
    teamNames,
    onPicked,
  };
  const key = `${shownWay}-${seats}-${teamCount}-${round}`;
  return (
    <>
      {/* Equal widths in a row; words too long (large text) push a button down. */}
      <div className="flex flex-wrap items-center gap-2 *:min-w-fit *:flex-1 *:basis-0">
        <Dropdown label={`Way to pick: ${WAY_NAMES[shownWay]}`} trigger={WAY_NAMES[shownWay]} width="w-full" fill>
          {(close) =>
            ways.map((w) => (
              <Choice
                key={w}
                chosen={w === shownWay}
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
        {!individualOnly && (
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
          label={team ? `${teams} teams. Change` : `${players} players${within ? ' on the team' : ''}. Change`}
          trigger={
            <span className="inline-flex items-center gap-2">
              {team ? <PeopleIcon /> : <PersonIcon />}
              {team ? teams : players}
            </span>
          }
          align="right"
          // A team menu is as wide as its Teams row; the names' boxes take that width.
          width={team ? 'w-max gap-2 p-3' : 'w-72 gap-2 p-3 sm:w-full'}
          fill
        >
          {() => (
            <>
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
              <ul
                className={`flex flex-col overflow-y-auto ${team ? '-mx-1 max-h-66 px-1' : 'max-h-60 gap-2'}`}
                aria-label="Names"
              >
                {team &&
                  Array.from({ length: teams }, (_, t) => (
                    <li key={`t${t}`} className="flex">
                      {/* A 32px pill in a 44px tap. */}
                      <Clearable
                        className="w-full"
                        value={teamNames[t] ?? ''}
                        onClear={() => rename('teamNames', t, '')}
                      >
                        <label className="flex py-1.5">
                          <input
                            size={1}
                            className={`h-8 w-full min-w-0 rounded-full px-3.5 text-center text-[16px] font-semibold shadow-(--shadow-sm) outline-none placeholder:text-current placeholder:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue focus-visible:outline-solid ${teamClass(t)} ${teamInkClass(t, 'text')}`}
                            type="text"
                            aria-label={`Team ${'ABCDEF'[t]} name`}
                            placeholder={teamName([], t)}
                            value={teamNames[t] ?? ''}
                            maxLength={NAME_MAX}
                            onChange={(e) => rename('teamNames', t, e.target.value)}
                          />
                        </label>
                      </Clearable>
                    </li>
                  ))}
              </ul>
              {!team && (
                <PlayerNames
                  names={Array.from({ length: players }, (_, i) => names[i] ?? '')}
                  placeholder={(i) => playerName([], i)}
                  onRename={(i, value) => rename('names', i, value)}
                  onRemove={
                    players > MIN_PLAYERS
                      ? (i) => {
                          // Taking a player out takes their name with them.
                          const kept = Array.from({ length: players }, (_, j) => names[j] ?? '').filter(
                            (_, j) => j !== i,
                          );
                          setSettings({
                            ...settings,
                            players: clampPlayers(players - 1),
                            names: kept,
                            way: waysFor(players - 1).includes(way) ? way : 'wheel',
                          });
                        }
                      : undefined
                  }
                  onAdd={players < MAX_PLAYERS ? () => set({ players: clampPlayers(players + 1) }) : undefined}
                  remembered={remembered}
                />
              )}
            </>
          )}
        </Dropdown>
      </div>
      {rule && (
        <div className="flex items-center rounded-xl border border-blue bg-surface pl-4" data-rule>
          <b className="min-w-0 flex-1 py-3 text-[16px]">{rule.rule}</b>
          {/* The page chip of a setup line: blue, at the right, and it opens the rulebook there. */}
          {rule.page !== undefined &&
            (rulebookHref ? (
              <Link
                to={rulebookHref}
                className="flex h-11 w-20 shrink-0 items-center justify-end pr-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
              >
                <span className="sr-only">Rulebook,</span>{' '}
                <span className="grid h-6 w-16 place-items-center rounded-control bg-blue-bg text-[12px] font-semibold text-blue">
                  p.{rule.page}
                </span>
              </Link>
            ) : (
              <span className="mr-2 grid h-6 w-16 shrink-0 place-items-center rounded-control bg-blue-bg text-[12px] font-semibold text-blue">
                p.{rule.page}
              </span>
            ))}
        </div>
      )}
      {shownWay === 'wheel' && <WheelPanel key={key} {...props} />}
      {shownWay === 'potato' && <PotatoPanel key={key} {...props} />}
      {shownWay === 'cards' && <CardsPanel key={key} {...props} />}
      {shownWay === 'fingers' && <FingersPanel key={key} {...props} />}
    </>
  );
}
