import {
  breakdown,
  ordinal,
  scienceScore,
  standings,
  tieBreaks,
  treasuryScore,
  type Breakdown,
  type Tally,
} from '../utils/sevenWonders';
import { cleanInput, isBoxText, num } from '../utils/scoreInput';
import ScoringRules from './ScoringRules';
import PlayerScorePad, { ScoreSheet, type PadPlayer } from './PlayerScorePad';
import ScoreInput from './ScoreInput';
import { ScoreIcon, type ScoreIconKind } from './ScoreIcons';
import type { CSSProperties } from 'react';
import {
  fieldClass,
  inputWrapClass,
  labelClass,
  labelTextClass,
  rowClass,
  sheetSubClass,
  tieNoteClass,
} from './scorePadClasses';

const SCORE_FIELDS = [
  'military',
  'coins',
  'wonder',
  'civilian',
  'tablets',
  'compasses',
  'gears',
  'commercial',
  'guilds',
] as const;
type ScoreField = (typeof SCORE_FIELDS)[number];

// Each field keeps the text as typed (utils/scoreInput.ts).
type PlayerScores = PadPlayer & Record<ScoreField, string>;

function blank(): Record<ScoreField, string> {
  return Object.fromEntries(SCORE_FIELDS.map((f) => [f, ''])) as Record<ScoreField, string>;
}

function hasScores(p: PlayerScores): boolean {
  return SCORE_FIELDS.some((f) => num(p[f]) !== 0);
}

function tally(p: PlayerScores): Tally {
  return {
    military: num(p.military),
    coins: num(p.coins),
    wonder: num(p.wonder),
    civilian: num(p.civilian),
    commercial: num(p.commercial),
    guilds: num(p.guilds),
    symbols: { tablets: num(p.tablets), compasses: num(p.compasses), gears: num(p.gears) },
  };
}

// Each category's colour, the same on the form and the Results sheet.
const COLORS: Record<keyof Omit<Breakdown, 'total'>, string> = {
  military: '#d44',
  treasury: '#c90',
  wonder: '#a87b4f',
  civilian: '#3b82f6',
  science: '#22c55e',
  commercial: '#ca8a04',
  guilds: '#8b5cf6',
};

// Each box says what it takes: points as the pad scores them, or the coins
// the page converts. Wonder is the pad's points for the stages built, not
// how many were built.
const CATEGORIES = [
  { key: 'military', label: 'Military', unit: 'VP', color: COLORS.military },
  { key: 'coins', label: 'Treasury', unit: 'coins', color: COLORS.treasury },
  { key: 'wonder', label: 'Wonder', unit: 'VP', color: COLORS.wonder },
  { key: 'civilian', label: 'Civilian (Blue)', unit: 'VP', color: COLORS.civilian },
  { key: 'commercial', label: 'Commercial (Yellow)', unit: 'VP', color: COLORS.commercial },
  { key: 'guilds', label: 'Guilds (Purple)', unit: 'VP', color: COLORS.guilds },
] as const;

// The Results sheet's rows, in the printed pad's order.
const SHEET_ROWS: { key: keyof Omit<Breakdown, 'total'>; label: string; icon: ScoreIconKind }[] = [
  { key: 'military', label: 'Military', icon: 'military' },
  { key: 'treasury', label: 'Treasury', icon: 'treasury' },
  { key: 'wonder', label: 'Wonder', icon: 'wonder' },
  { key: 'civilian', label: 'Civilian', icon: 'civilian' },
  { key: 'science', label: 'Science', icon: 'science' },
  { key: 'commercial', label: 'Commercial', icon: 'commercial' },
  { key: 'guilds', label: 'Guilds', icon: 'guilds' },
];

const ICON_FOR: Record<(typeof CATEGORIES)[number]['key'], ScoreIconKind> = {
  military: 'military',
  coins: 'treasury',
  wonder: 'wonder',
  civilian: 'civilian',
  commercial: 'commercial',
  guilds: 'guilds',
};

/** A box's outline in its category's colour, softened toward the plain border: VP boxes at 60%, the coins and science entry boxes at 40%. */
const mute = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, var(--color-border))`;
const VP_OUTLINE = 60;
const ENTRY_OUTLINE = 40;

/** A VP box the pad works out (Treasury's, Science's): drawn as the typed ones, but not a field. */
function ComputedVP({ id, vp, color }: { id: string; vp: number; color: string }) {
  return (
    <span id={id} className={fieldClass} style={{ '--box-color': mute(color, VP_OUTLINE) } as CSSProperties}>
      <span className="grid min-h-10 place-items-center tabular-nums">{vp} VP</span>
    </span>
  );
}

function Form({
  player,
  update,
}: {
  player: PlayerScores;
  update: (patch: Partial<Record<ScoreField, string>>) => void;
}) {
  const t = tally(player);
  const scienceVP = scienceScore(t.symbols);
  const treasuryVP = treasuryScore(t.coins);
  return (
    <>
      {CATEGORIES.map(({ key, label, unit, color }) => (
        <div key={key} className={`sc-row ${rowClass}`}>
          <label className={labelClass} htmlFor={`sc-${key}`}>
            <span className="inline-flex" style={{ color }}>
              <ScoreIcon kind={ICON_FOR[key]} className={key === 'coins' ? 'size-4' : undefined} />
            </span>
            <span className={labelTextClass}>
              <span>{label}</span>
            </span>
          </label>
          <div className={inputWrapClass}>
            <ScoreInput
              id={`sc-${key}`}
              unit={unit}
              value={player[key]}
              color={mute(color, key === 'coins' ? ENTRY_OUTLINE : VP_OUTLINE)}
              negative={key === 'military'}
              describedBy={key === 'coins' ? 'sc-coins-vp' : undefined}
              onChange={(e) => update({ [key]: cleanInput(e.target.value, key === 'military') })}
            />
            {/* Treasury's coins come to points: a box of its own, the same as every VP box but worked out, so it takes no typing. */}
            {key === 'coins' && <ComputedVP id="sc-coins-vp" vp={treasuryVP} color={color} />}
          </div>
        </div>
      ))}

      <div
        role="group"
        aria-label="Science (Green)"
        className="sc-science-section flex items-center gap-3 max-sm:gap-2 max-[380px]:flex-wrap"
      >
        <div className="flex min-w-0 gap-3 max-sm:flex-1 max-sm:gap-2 max-[380px]:basis-full">
          {(['tablets', 'compasses', 'gears'] as const).map((field) => (
            <label
              key={field}
              className="flex min-w-0 items-center gap-1 max-sm:flex-1"
              htmlFor={`sc-${field}`}
              style={{ color: COLORS.science }}
            >
              <ScoreIcon kind={field} className="size-5 shrink-0" />
              <ScoreInput
                id={`sc-${field}`}
                label={field}
                width="w-[5.5em] max-sm:w-full max-sm:min-w-0"
                value={player[field]}
                color={mute(COLORS.science, ENTRY_OUTLINE)}
                describedBy="sc-science-vp"
                onChange={(e) => update({ [field]: cleanInput(e.target.value, false) })}
              />
            </label>
          ))}
        </div>
        {/* The points sit at the right edge of the row in a worked-out box, the boxes in thirds on a phone. */}
        <span className="ml-auto flex-none">
          <ComputedVP id="sc-science-vp" vp={scienceVP} color={COLORS.science} />
        </span>
      </div>
    </>
  );
}

function Results({ players }: { players: PlayerScores[] }) {
  const sheet = players.map((p) => breakdown(tally(p)));
  const places = standings(players.map((p, i) => ({ total: sheet[i].total, coins: num(p.coins) })));
  const placeOf = new Map(places.map((s) => [s.player, s.place]));
  // Before anyone has scored, everyone ties on 0: crown nobody yet.
  const scored = players.some(hasScores);
  const notes = !scored
    ? []
    : tieBreaks(
        places.map((s) => ({
          name: players[s.player].name,
          total: sheet[s.player].total,
          coins: num(players[s.player].coins),
          place: s.place,
        })),
      );
  return (
    <>
      <ScoreSheet
        players={players}
        rows={SHEET_ROWS.map((row) => ({
          key: row.key,
          label: (
            <>
              <span className="mr-2 inline-flex align-[-5px]" style={{ color: COLORS[row.key] }}>
                <ScoreIcon kind={row.icon} />
              </span>
              {row.label}
            </>
          ),
          cells: players.map((p, i) => (
            <>
              {sheet[i][row.key]}
              {row.key === 'treasury' && num(p.coins) > 0 && (
                <span className={sheetSubClass}>
                  <span className="sr-only">, from </span>
                  {num(p.coins)} coins
                </span>
              )}
            </>
          )),
        }))}
        totals={sheet.map((s) => s.total)}
        places={players.map((_, i) => (scored ? ordinal(placeOf.get(i)!) : '–'))}
        won={players.map((_, i) => scored && placeOf.get(i) === 1)}
        unit="VP"
      />
      {notes.map((note) => (
        <p key={note} className={tieNoteClass}>
          {note}
        </p>
      ))}
      <ScoringRules slug="7-wonders" lines={SCORING_RULES} />
    </>
  );
}

/** How the game is scored, from the rulebook's "Totalling the points" and "End of the Game" (p. 6). */
const SCORING_RULES = [
  {
    text: 'Military: add up your Victory and Defeat tokens (the total can be negative)',
    page: 6,
    quote: 'Each player adds their Victory and Defeat tokens (this total can be negative !).',
  },
  {
    text: 'Treasury: 1 point for every 3 coins; leftover coins score nothing',
    page: 6,
    quote:
      'For every 3 coins in their possession at the end of the game, players score 1 victory point. Leftover coins score no points.',
  },
  {
    text: 'Wonder: the points on each stage you built',
    page: 6,
    quote: 'Each player then adds to their score the victory points from their wonder.',
  },
  {
    text: 'Civilian: the points printed on each blue card',
    page: 6,
    quote:
      'Each player adds the victory points of their Civilian structures. This amount is indicated on each Civilian structure.',
  },
  {
    text: 'Science: each symbol scores its count squared, plus 7 for every set of 3 different symbols',
    page: 6,
    quote: 'the number of points gained is equal to the number of symbols squared.',
  },
  {
    text: 'Commercial: some Age III yellow cards score points',
    page: 6,
    quote: 'Some commercial structures from Age III grant victory points.',
  },
  {
    text: 'Guilds: points depend on your city and your two neighbours',
    page: 6,
    quote: 'Each Guild is worth a number of victory points depending on the',
  },
  {
    text: 'A tie on points goes to the player with more coins',
    page: 6,
    quote: 'In case of a tie, the player with the most coins in his or her treasury is the winner.',
  },
];

/**
 * 7 Wonders' pad: a box for each category, VP for the pad's points and
 * coins for Treasury, the science boxes showing none, since their icons
 * say which symbol: the Science line says "symbols" once beside its
 * "= N VP", as Treasury's line does its own, both always shown, "= 0 VP"
 * included. The boxes open a phone's number pad, but military's asks for the
 * keyboard with a minus key. Results is a sheet like the printed pad, a tie on
 * points going to the player with more coins.
 */
export default function SevenWondersPad() {
  return (
    <PlayerScorePad<PlayerScores>
      storageKey="gameroom:score:7-wonders"
      minPlayers={2}
      maxPlayers={7}
      blank={blank}
      valid={(r) => SCORE_FIELDS.every((f) => isBoxText(r[f]))}
      hasScores={hasScores}
      form={(player, update) => <Form player={player} update={update} />}
      total={(p) => breakdown(tally(p)).total}
      unit="VP"
      results={(players) => <Results players={players} />}
    />
  );
}
