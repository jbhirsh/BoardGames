import { useSearchParams } from 'react-router';
import { useState } from 'react';
import {
  LONGEST_BONUS,
  ROUTE_LENGTHS,
  ROUTE_POINTS,
  STATION_POINTS,
  STATIONS,
  ttrBreakdown,
  ttrTieBreaks,
  type TtrBreakdown,
  type TtrMap,
  type TtrTally,
} from '../utils/ticketToRide';
import { cleanInput, isBoxText, num, showScore } from '../utils/scoreInput';
import { ordinal, places, tieNotes } from '../utils/standings';
import type { RuleLine } from '../data/scoreCalculators';
import PlayerScorePad, { ScoreSheet, type PadPlayer } from './PlayerScorePad';
import ScoreInput, { CountRow } from './ScoreInput';
import {
  addRowClass,
  checkClass,
  checkboxClass,
  dividedClass,
  groupClass,
  groupTitleClass,
  hintClass,
  noteClass,
  removeClass,
  sharedSegButtonClass,
  tieNoteClass,
  titleNoteClass,
} from './scorePadClasses';

// Every length either map has, so a player's routes survive a change of map.
const LENGTHS = [...new Set([...ROUTE_LENGTHS.usa, ...ROUTE_LENGTHS.europe])];

interface TicketText {
  points: string;
  made: boolean;
}

/** A player's boxes, as typed. */
interface TtrPlayer extends PadPlayer {
  routes: Record<string, string>;
  tickets: TicketText[];
  longest: boolean;
  stations: string;
}

const MAPS: Record<TtrMap, { longest: string }> = {
  usa: { longest: 'Longest Continuous Path' },
  europe: { longest: 'European Express' },
};

function blank() {
  // Every player starts with all three stations, and most build few.
  return {
    routes: Object.fromEntries(LENGTHS.map((l) => [l, ''])),
    tickets: [],
    longest: false,
    stations: String(STATIONS),
  };
}

function valid(r: Record<string, unknown>): boolean {
  const routes = r.routes as Record<string, unknown> | null;
  return (
    typeof routes === 'object' &&
    routes !== null &&
    LENGTHS.every((l) => isBoxText(routes[l])) &&
    Array.isArray(r.tickets) &&
    r.tickets.every(
      (t: unknown) =>
        typeof t === 'object' &&
        t !== null &&
        isBoxText((t as TicketText).points) &&
        typeof (t as TicketText).made === 'boolean',
    ) &&
    typeof r.longest === 'boolean' &&
    isBoxText(r.stations)
  );
}

function tally(p: TtrPlayer): TtrTally {
  return {
    routes: Object.fromEntries(LENGTHS.map((l) => [l, num(p.routes[l])])),
    tickets: p.tickets.map((t) => ({ points: num(t.points), made: t.made })),
    longest: p.longest,
    stationsLeft: num(p.stations),
  };
}

function hasScores(p: TtrPlayer): boolean {
  return (
    LENGTHS.some((l) => num(p.routes[l]) > 0) ||
    p.tickets.some((t) => num(t.points) > 0) ||
    p.longest ||
    p.stations !== String(STATIONS)
  );
}

const pts = (n: number) => `${n} ${Math.abs(n) === 1 ? 'point' : 'points'}`;

function Form({
  map,
  player,
  update,
}: {
  map: TtrMap;
  player: TtrPlayer;
  update: (patch: Partial<Omit<TtrPlayer, keyof PadPlayer>>) => void;
}) {
  const b = ttrBreakdown(map, tally(player));
  const setTicket = (i: number, patch: Partial<TicketText>) =>
    update({ tickets: player.tickets.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  return (
    <>
      <fieldset className={groupClass}>
        <legend className={groupTitleClass}>
          Routes <span className={titleNoteClass}>= {pts(b.routes)}</span>
        </legend>
        {ROUTE_LENGTHS[map].map((len) => (
          <CountRow
            key={len}
            id={`sc-route-${len}`}
            label={`${len}-train ${len === 1 ? 'route' : 'routes'}`}
            worth={`${pts(ROUTE_POINTS[len])} each`}
            unit={num(player.routes[len]) === 1 ? 'route' : 'routes'}
            value={player.routes[len]}
            points={`= ${pts(num(player.routes[len]) * ROUTE_POINTS[len])}`}
            onChange={(text) => update({ routes: { ...player.routes, [len]: cleanInput(text, false, 99) } })}
          />
        ))}
      </fieldset>

      {/* The rule is above the group, not its border: a fieldset draws its
          top border through the middle of its legend, so the line ran only
          beside the heading. */}
      <div className={dividedClass}>
        <fieldset className={groupClass}>
          <legend className={groupTitleClass}>
            Destination tickets <span className={titleNoteClass}>= {pts(b.made + b.missed)}</span>
          </legend>
          {player.tickets.length === 0 && (
            <p className={hintClass}>Add each ticket you kept, with the points printed on it.</p>
          )}
          {player.tickets.map((t, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <ScoreInput
                id={`sc-ticket-${i}`}
                label={`Ticket ${i + 1} points`}
                unit="pts"
                value={t.points}
                onChange={(e) => setTicket(i, { points: cleanInput(e.target.value, false, 99) })}
              />
              <div
                className="flex flex-1 flex-nowrap gap-2 min-[600px]:flex-[0_1_auto]"
                role="group"
                aria-label={`Ticket ${i + 1}`}
              >
                <button
                  type="button"
                  className={sharedSegButtonClass}
                  aria-pressed={t.made}
                  onClick={() => setTicket(i, { made: true })}
                >
                  Made
                </button>
                <button
                  type="button"
                  className={sharedSegButtonClass}
                  aria-pressed={!t.made}
                  onClick={() => setTicket(i, { made: false })}
                >
                  Missed
                </button>
              </div>
              <button
                type="button"
                className={removeClass}
                aria-label={`Remove ticket ${i + 1}`}
                onClick={() => update({ tickets: player.tickets.filter((_, j) => j !== i) })}
              >
                &times;
              </button>
            </div>
          ))}
          <button
            type="button"
            className={addRowClass}
            onClick={() => update({ tickets: [...player.tickets, { points: '', made: true }] })}
          >
            + Add ticket
          </button>
        </fieldset>
      </div>

      <label className={`${checkClass} ${dividedClass}`}>
        <input
          type="checkbox"
          className={checkboxClass}
          checked={player.longest}
          onChange={(e) => update({ longest: e.target.checked })}
        />
        <span>
          {MAPS[map].longest}
          <span className={noteClass}>+{LONGEST_BONUS}; every player tied for the longest scores it</span>
        </span>
      </label>

      {map === 'europe' && (
        <CountRow
          id="sc-stations"
          className={dividedClass}
          label="Stations kept"
          worth={`${pts(STATION_POINTS)} each, of ${STATIONS}`}
          unit="kept"
          value={player.stations}
          points={`= ${pts(b.stations)}`}
          onChange={(text) => update({ stations: cleanInput(text, false, STATIONS) })}
        />
      )}
    </>
  );
}

const SHEET_ROWS: { key: keyof TtrBreakdown; label: string; europe?: boolean }[] = [
  { key: 'routes', label: 'Routes' },
  { key: 'made', label: 'Tickets completed' },
  { key: 'missed', label: 'Tickets missed' },
  { key: 'longest', label: 'Longest path' },
  { key: 'stations', label: 'Stations', europe: true },
];

function Results({ map, players }: { map: TtrMap; players: TtrPlayer[] }) {
  const tallies = players.map(tally);
  const sheet = tallies.map((t) => ttrBreakdown(map, t));
  const totals = sheet.map((s) => s.total);
  const breaks = ttrTieBreaks(map, tallies);
  const placed = places(totals, breaks);
  const scored = players.some(hasScores);
  const names = players.map((p) => p.name);
  return (
    <>
      <ScoreSheet
        players={players}
        rows={SHEET_ROWS.filter((r) => !r.europe || map === 'europe').map((row) => ({
          key: row.key,
          label: row.key === 'longest' ? MAPS[map].longest : row.label,
          cells: sheet.map((s) => showScore(s[row.key])),
        }))}
        totals={totals.map(showScore)}
        scores={totals}
        places={placed.map((p) => (scored ? ordinal(p) : '–'))}
        won={placed.map((p) => scored && p === 1)}
        unit="points"
      />
      {scored &&
        tieNotes(names, totals.map(pts), totals, breaks).map((note) => (
          <p key={note} className={tieNoteClass}>
            {note}
          </p>
        ))}
    </>
  );
}

/** How the game is scored: the US rulebook's "Calculating Scores" (p. 4), Europe's own book (p. 4). */
const scoringRules = (map: TtrMap): RuleLine[] =>
  map === 'europe'
    ? [
        { text: 'Routes: points by length, from the Route Scoring Table' },
        {
          text: 'Destination tickets: add a completed ticket, deduct a missed one',
          page: 4,
          quote: 'he deducts the Point Value on the Ticket from his total score.',
        },
        {
          text: `${MAPS[map].longest}: +${LONGEST_BONUS}, for every player tied for it`,
          page: 4,
          quote: 'they each receive the 10 point bonus from the European Express card.',
        },
        {
          text: `Stations: ${STATION_POINTS} points for each one you never built`,
          page: 4,
          quote: 'For each Station a player has not used, four points are added to his score at the end of the game.',
        },
        {
          text: `A tie on points goes to the player who completed more tickets, then to the one who built fewer stations, then to the holder of the ${MAPS[map].longest} card`,
          page: 4,
          quote:
            'If two or more players are tied with the most points, the player who has completed the most Destination Tickets is the winner.',
        },
      ]
    : [
        {
          text: 'Routes: points by length, from the Route Scoring Table',
          page: 4,
          quote: 'When a player claims a route, he records the points he receives',
        },
        {
          text: 'Destination tickets: add a completed ticket, deduct a missed one',
          page: 4,
          quote: 'add (or subtract) the value of their Destination Tickets still in hand',
        },
        {
          text: `${MAPS[map].longest}: +${LONGEST_BONUS}, for every player tied for it`,
          page: 4,
          quote: 'In the case of a tie for the longest path, all tied players score the 10 point bonus.',
        },
        {
          text: `A tie on points goes to the player who completed more tickets, then to the holder of the ${MAPS[map].longest} card`,
          page: 4,
          quote:
            'If two or more players are tied for the most points, the player who has completed the most Destination',
        },
      ];

/**
 * Ticket to Ride's pad, for the map the table played (the US or Europe,
 * kept with the game; ?map=europe opens on Europe's). Each player counts their routes by length, the pad
 * turning them into points by the Route Scoring Table, adds each ticket
 * they kept as completed or missed, ticks the longest path bonus (every
 * player tied for it does), and in Europe counts the stations they never
 * built. Results ranks the table with the rulebook's tie-breaks.
 */
export default function TicketToRidePad() {
  // The US map, or Europe's with ?map=europe (from Europe's rulebook page).
  const [search] = useSearchParams();
  const [map] = useState<TtrMap>(() => (search.get('map') === 'europe' ? 'europe' : 'usa'));
  return (
    <PlayerScorePad<TtrPlayer>
      storageKey="gameroom:score:ticket-to-ride"
      minPlayers={2}
      maxPlayers={5}
      blank={blank}
      valid={valid}
      hasScores={hasScores}
      form={(player, update) => <Form map={map} player={player} update={update} />}
      total={(p) => ttrBreakdown(map, tally(p)).total}
      unit="points"
      results={(players) => <Results map={map} players={players} />}
      rules={{ lines: scoringRules(map), slug: 'ticket-to-ride', part: map === 'europe' ? 'europe' : undefined }}
    />
  );
}
