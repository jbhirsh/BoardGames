import { useKingdomPicks } from '../hooks/useKingdomPicks';
import { BASE_CARDS, KINGDOM_CARDS, dominionBreakdown, type DominionTally, type KingdomCard } from '../utils/dominion';
import { KINGDOM_LIST } from '../utils/kingdomCards';
import { cleanInput, isBoxText, num, showScore } from '../utils/scoreInput';
import { ordinal, places, tieNotes } from '../utils/standings';
import type { RuleLine } from '../data/scoreCalculators';
import PlayerScorePad, { ScoreSheet, type PadPlayer } from './PlayerScorePad';
import { CountRow } from './ScoreInput';
import { tieNoteClass } from './scorePadClasses';

const FIELDS = [
  'estates',
  'duchies',
  'provinces',
  'curses',
  'gardens',
  'deck',
  'duke',
  'harem',
  'mill',
  'nobles',
] as const;
type Field = (typeof FIELDS)[number];

/** A player's boxes, as typed. */
type DominionPlayer = PadPlayer & Record<Field, string>;

function blank(): Record<Field, string> {
  return Object.fromEntries(FIELDS.map((f) => [f, ''])) as Record<Field, string>;
}

function tally(p: DominionPlayer): DominionTally {
  return Object.fromEntries(FIELDS.map((f) => [f, num(p[f])])) as DominionTally;
}

function hasScores(p: DominionPlayer): boolean {
  return FIELDS.some((f) => num(p[f]) > 0);
}

const vp = (n: number) => `${showScore(n)} VP`;

function Form({
  kingdom,
  player,
  update,
}: {
  kingdom: ReadonlySet<KingdomCard>;
  player: DominionPlayer;
  update: (patch: Partial<Record<Field, string>>) => void;
}) {
  const b = dominionBreakdown(tally(player), kingdom);
  const row = (key: Exclude<Field, 'deck'>, label: string, worth: string) => (
    <CountRow
      key={key}
      id={`sc-${key}`}
      label={label}
      worth={worth}
      unit={num(player[key]) === 1 ? 'card' : 'cards'}
      value={player[key]}
      points={`= ${vp(b[key])}`}
      onChange={(text) => update({ [key]: cleanInput(text, false, 99) })}
    />
  );
  return (
    <>
      {BASE_CARDS.map((c) => row(c.key, c.name, `${showScore(c.vp)} VP each`))}
      {KINGDOM_CARDS.filter((c) => kingdom.has(c.key)).map((c) => row(c.key, c.name, c.worth))}
      {kingdom.has('gardens') && (
        <CountRow
          id="sc-deck"
          label="Cards in your deck"
          worth="Every card you have, for Gardens"
          unit={num(player.deck) === 1 ? 'card' : 'cards'}
          value={player.deck}
          points={`${Math.floor(num(player.deck) / 10)} VP a Gardens`}
          onChange={(text) => update({ deck: cleanInput(text, false, 999) })}
        />
      )}
    </>
  );
}

function Results({ kingdom, players }: { kingdom: ReadonlySet<KingdomCard>; players: DominionPlayer[] }) {
  const sheet = players.map((p) => dominionBreakdown(tally(p), kingdom));
  const totals = sheet.map((s) => s.total);
  const placed = places(totals);
  const scored = players.some(hasScores);
  const rows = [
    ...BASE_CARDS.map((c) => ({ key: c.key, label: c.name })),
    ...KINGDOM_CARDS.filter((c) => kingdom.has(c.key)).map((c) => ({ key: c.key, label: c.name })),
  ];
  return (
    <>
      <ScoreSheet
        players={players}
        rows={rows.map((r) => ({ key: r.key, label: r.label, cells: sheet.map((s) => showScore(s[r.key])) }))}
        totals={totals.map(showScore)}
        scores={totals}
        places={placed.map((p) => (scored ? ordinal(p) : '–'))}
        won={placed.map((p) => scored && p === 1)}
        unit="VP"
      />
      {scored &&
        tieNotes(
          players.map((p) => p.name),
          totals.map(vp),
          totals,
          [],
          (place) => `so they share ${place} place, unless one of them had fewer turns`,
        ).map((note) => (
          <p key={note} className={tieNoteClass}>
            {note}
          </p>
        ))}
    </>
  );
}

/** How the game is scored, from the rulebook (pp. 6 and 12): the victory cards' points are printed on them. */
const SCORING_RULES: RuleLine[] = [
  { text: 'Estate 1 point, Duchy 3, Province 6' },
  { text: 'Each Curse costs 1 point', page: 6, quote: 'Curse: These are bad cards worth -1' },
  {
    text: 'Gardens: 1 point for every 10 cards in your deck, rounded down',
    page: 12,
    quote: 'Worth 1 per 10 cards you have (round down).',
  },
  {
    text: 'A tie on points goes to the player who had fewer turns; tied on turns too, they share the win',
    page: 6,
    quote: 'a player who tied but had fewer turns wins',
  },
];

/**
 * Dominion's pad. The ten Kingdom cards in the table's Supply are picked
 * on the setup card (Choose Kingdom cards) and kept with the game; the ones
 * that score (Gardens from the base game; Duke, Harem, Mill and Nobles
 * from Intrigue) get a box. Each player then counts their Estates,
 * Duchies, Provinces and Curses and those Kingdom cards, with the size of
 * their deck where Gardens is in play; the pad does the arithmetic, Dukes
 * counting the player's Duchies. Turns aren't counted, so a tie on points
 * is left to the table, as the rulebook settles it on turns taken.
 */
export default function DominionPad() {
  const [picked, setPicked] = useKingdomPicks();
  const inPlay = new Set<KingdomCard>(
    KINGDOM_LIST.flatMap((c) => (c.scores && picked.includes(c.name) ? [c.scores] : [])),
  );
  return (
    <PlayerScorePad<DominionPlayer>
      storageKey="gameroom:score:dominion"
      minPlayers={2}
      maxPlayers={6}
      blank={blank}
      valid={(r) => FIELDS.every((f) => isBoxText(r[f]))}
      hasScores={hasScores}
      onNewGame={() => setPicked([])}
      form={(player, update) => <Form kingdom={inPlay} player={player} update={update} />}
      total={(p) => dominionBreakdown(tally(p), inPlay).total}
      unit="VP"
      results={(players) => <Results kingdom={inPlay} players={players} />}
      rules={{ lines: SCORING_RULES, slug: 'dominion' }}
    />
  );
}
