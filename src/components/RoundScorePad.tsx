import { useEffect, useId, useRef, useState } from 'react';
import { useConfirm } from './ConfirmSheet';
import { CARD_GAMES, ruleLines, type CardGameId, type CardGameRules } from '../data/scoreCalculators';
import {
  EUCHRE_TRICKS,
  HEARTS_HAND,
  SPADES_TRICKS,
  isRound,
  outcome,
  roundIssue,
  scoreRounds,
  type Round,
} from '../utils/cardGameScores';
import { cleanInput, num, showScore } from '../utils/scoreInput';
import { safeStorage } from '../client/safeStorage';
import { unlockSound } from '../client/tableSound';
import ScoreInput, { SignButton } from './ScoreInput';
import Notice from './Notice';
import PlayerNames from './PlayerNames';
import ScoreCards from './ScoreCards';
import ScoringRules from './ScoringRules';
import WinBanner from './WinBanner';
import { useJustWon } from '../hooks/useWin';
import { TEAM_TEXT } from './timerClasses';
import {
  checkClass,
  checkboxClass,
  formClass,
  finishedNewGameClass,
  hintClass,
  inputWrapClass,
  labelClass,
  playerLabelClass,
  nextClass,
  wideNextClass,
  panelClass,
  quietButtonClass,
  rowClass,
  segButtonClass,
  segClass,
  sheetCellClass,
  sheetClass,
  sheetCornerClass,
  sheetEditCellClass,
  sheetEditRowHeadClass,
  sheetHeadClass,
  sheetRowHeadClass,
  sheetSubClass,
  sheetTotalCellClass,
  sheetTotalHeadClass,
  sheetWrapClass,
} from './scorePadClasses';

// Spades' rows: the player, then their bid and tricks under the column heads.
const spadesRowClass = 'grid grid-cols-[minmax(0,1fr)_80px_80px] items-center gap-2';
const colHeadClass = 'text-center text-[12px] font-semibold text-text2';

/** The game in progress: who plays (for Euchre, the two partnerships' names) and the rounds so far. */
interface Saved {
  names: string[];
  rounds: Round[];
  /** Whether Start has locked the names in. */
  started: boolean;
}

/** A round being entered, as typed. */
interface Draft {
  /** Uno and Rummy: who went out. */
  out: number | null;
  /** Hearts: who shot the moon, if anyone. */
  moon: number | null;
  /** A box a player: the points left in their hand, taken, or their hole's score. */
  boxes: string[];
  /** Spades: each player's bid and tricks. */
  bids: string[];
  tricks: string[];
  /** Euchre: who chose trump, the tricks they took, and whether one went alone. */
  makers: 0 | 1 | null;
  taken: number | null;
  alone: boolean;
}

// Euchre is scored by partnership alone, so its pad names the two
// partnerships; Spades scores each player's bid, so it names all four.
function startingNames(game: CardGameId, rules: CardGameRules): string[] {
  if (game === 'euchre') return ['Team 1', 'Team 2'];
  return Array.from({ length: rules.minPlayers }, (_, i) => `Player ${i + 1}`);
}

function emptyDraft(players: number): Draft {
  const boxes = Array<string>(players).fill('');
  return {
    out: null,
    moon: null,
    boxes,
    bids: ['', '', '', ''],
    tricks: ['', '', '', ''],
    makers: null,
    taken: null,
    alone: false,
  };
}

function draftOf(round: Round, players: number): Draft {
  const draft = emptyDraft(players);
  const text = (list: readonly number[]) => list.map(String);
  switch (round.game) {
    case 'uno':
    case 'rummy':
      return { ...draft, out: round.out, boxes: text(round.hands).map((h, i) => (i === round.out ? '' : h)) };
    case 'hearts':
      return { ...draft, moon: round.moon, boxes: round.moon === null ? text(round.taken) : draft.boxes };
    case 'golf':
      return { ...draft, boxes: text(round.scores) };
    case 'spades':
      return { ...draft, bids: text(round.bids), tricks: text(round.tricks) };
    case 'euchre':
      return { ...draft, makers: round.makers, taken: round.tricks, alone: round.alone };
  }
}

/** The round a draft makes, or what's still missing before it makes one. */
function roundOf(game: CardGameId, d: Draft): Round | string {
  const nums = (list: string[]) => list.map(num);
  switch (game) {
    case 'uno':
    case 'rummy':
      return d.out === null
        ? 'Choose who went out.'
        : { game, out: d.out, hands: nums(d.boxes).map((h, i) => (i === d.out ? 0 : h)) };
    case 'hearts':
      if (d.moon !== null) return { game, moon: d.moon, taken: d.boxes.map(() => 0) };
      return d.boxes.every((b) => b === '') ? '' : { game, moon: null, taken: nums(d.boxes) };
    case 'golf':
      return d.boxes.some((b) => b === '')
        ? "Enter every player's score, 0 included."
        : { game, scores: nums(d.boxes) };
    case 'spades':
      return [...d.bids, ...d.tricks].some((b) => b === '')
        ? "Enter every bid (0 for nil) and every player's tricks."
        : { game, bids: nums(d.bids), tricks: nums(d.tricks) };
    case 'euchre':
      if (d.makers === null) return 'Choose who chose trump.';
      return d.taken === null
        ? 'Choose how many tricks they took.'
        : { game, makers: d.makers, tricks: d.taken, alone: d.alone };
  }
}

function loadGame(game: CardGameId, rules: CardGameRules): Saved {
  const fresh = { names: startingNames(game, rules), rounds: [], started: false };
  try {
    const saved: unknown = JSON.parse(safeStorage.get(`gameroom:score:${game}`) ?? 'null');
    const { names, rounds, started } = saved as Record<string, unknown>;
    const counts = game === 'euchre' ? [2, 2] : [rules.minPlayers, rules.maxPlayers];
    if (
      !Array.isArray(names) ||
      names.length < counts[0] ||
      names.length > counts[1] ||
      !names.every((n: unknown): n is string => typeof n === 'string')
    )
      return fresh;
    if (!Array.isArray(rounds) || !rounds.every((r: unknown): r is Round => isRound(game, names.length, r)))
      return fresh;
    // A game saved before Start existed is in play once it has a round.
    return { names, rounds, started: typeof started === 'boolean' ? started : rounds.length > 0 };
  } catch {
    return fresh;
  }
}

const signed = (n: number) => (n > 0 ? `+${n}` : showScore(n));

/** Two-way or many-way choice buttons, one pressed at a time. */
/** A player's colour: the one their score card has. */
const toneOf = (i: number) => TEAM_TEXT[i % TEAM_TEXT.length];

function Choice<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; name: string; tone?: string }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <span className={labelClass} id={id}>
        {label}
      </span>
      <div className={segClass} role="group" aria-labelledby={id}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            className={`${segButtonClass} flex-[1_0_auto]`}
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
          >
            <span className={o.tone}>{o.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The round-by-round pad the card games share (CARD_GAMES in
 * data/scoreCalculators.ts says how each is won; utils/cardGameScores.ts
 * scores it). Top to bottom, as a phone held at the table wants it:
 *   - Who's playing: names, and players added or taken away until the
 *     first round is in (a round holds a score for each). Spades names the
 *     four players, partners sitting opposite; Euchre names the two
 *     partnerships, since it scores only them.
 *   - The standings: each player's or partnership's total (and Spades'
 *     bags), the leader crowned, and how the game ends, or who won.
 *   - The next round's entry, its form the game's own: who went out and
 *     the points left in each hand (Uno, Rummy); the points each player
 *     took, or who shot the moon (Hearts); each player's hole (Golf, its
 *     minus from a ± button); each player's bid and tricks (Spades); who
 *     chose trump, their tricks, and whether one went alone (Euchre).
 *     What's missing is said under the button; what doesn't add up once
 *     it's all in (a Hearts hand that isn't 26, a Spades hand that isn't
 *     13 tricks) is said too, but doesn't stop the round going in. A Hearts
 *     hand part-way in says how far it's come instead.
 *   - Every round so far, each one's name a button that loads it back into
 *     the form to fix or delete.
 *   - How the game is scored, as the pad applies it.
 * New game keeps the players and clears the rounds, asking first. The game
 * in progress is kept in localStorage.
 */
export default function RoundScorePad({ game }: { game: CardGameId }) {
  const { ask, dialog } = useConfirm();
  const rules = CARD_GAMES[game];
  const [initial] = useState(() => loadGame(game, rules));
  const [names, setNames] = useState(initial.names);
  const [rounds, setRounds] = useState(initial.rounds);
  const [started, setStarted] = useState(initial.started);
  // A box a player, or for Spades the four players' bids and tricks.
  const players = names.length;
  const [draft, setDraft] = useState(() => emptyDraft(players));
  // The round being fixed, or null when the form enters the next.
  const [editing, setEditing] = useState<number | null>(null);
  const [said, setSaid] = useState('');
  const formId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    safeStorage.set(`gameroom:score:${game}`, JSON.stringify({ names, rounds, started }));
  }, [game, names, rounds, started]);

  // A round to fix opens in the form, which may be a screen away from the
  // sheet it was chosen from (or, the game over, only now shown): take the
  // reader there, focus at its heading.
  useEffect(() => {
    if (editing === null) return;
    titleRef.current!.scrollIntoView?.({ block: 'start' });
    titleRef.current!.focus({ preventScroll: true });
  }, [editing]);

  // A name cleared in its box still needs one wherever it labels a box or
  // a button: its seat's.
  const shown = names.map((n, i) => n.trim() || (game === 'euchre' ? `Team ${i + 1}` : `Player ${i + 1}`));
  const columns = rules.teams ? 2 : names.length;
  const columnNames = game === 'spades' ? [`${shown[0]} & ${shown[2]}`, `${shown[1]} & ${shown[3]}`] : shown;
  const { points, totals, bags } = scoreRounds(rounds, columns);
  const result = outcome(rules.goal, totals, rounds.length);
  const roundName = (i: number) => `${rules.round} ${i + 1}`;
  const made = roundOf(game, draft);
  // A Hearts hand being typed in falls short of 26 until its last box is
  // in: that's progress, said plainly. Only a hand with every box filled,
  // or one already past 26, that doesn't add up gets the warning.
  const heartsSoFar =
    game === 'hearts' && draft.moon === null && draft.boxes.some((b) => b === '')
      ? draft.boxes.reduce((sum, b) => sum + num(b), 0)
      : null;
  const issue =
    typeof made === 'string' || (heartsSoFar !== null && heartsSoFar < HEARTS_HAND) ? null : roundIssue(made);
  const preview = typeof made === 'string' ? null : scoreRounds([made], columns).points[0];

  const setBox = (field: 'boxes' | 'bids' | 'tricks', i: number, text: string) =>
    setDraft((d) => ({ ...d, [field]: d[field].map((b, j) => (j === i ? text : b)) }));

  function rename(i: number, name: string) {
    setNames((prev) => prev.map((n, j) => (j === i ? name : n)));
  }

  function addPlayer() {
    setNames((prev) => [...prev, `Player ${prev.length + 1}`]);
    setDraft(emptyDraft(players + 1));
  }

  function removePlayer(i: number) {
    setNames((prev) => prev.filter((_, j) => j !== i));
    setDraft(emptyDraft(players - 1));
  }

  function save() {
    if (typeof made === 'string') return;
    unlockSound();
    const index = editing ?? rounds.length;
    setRounds((prev) => (editing === null ? [...prev, made] : prev.map((r, i) => (i === editing ? made : r))));
    setDraft(emptyDraft(players));
    setEditing(null);
    setSaid(`${roundName(index)} ${editing === null ? 'added' : 'saved'}.`);
  }

  function edit(i: number) {
    setEditing(i);
    setDraft(draftOf(rounds[i], players));
    setSaid(`Editing ${roundName(i).toLowerCase()}.`);
  }

  function cancel() {
    setEditing(null);
    setDraft(emptyDraft(players));
    setSaid('');
  }

  function remove() {
    if (editing === null) return;
    const at = editing;
    ask({
      title: `Delete ${roundName(at).toLowerCase()}?`,
      yes: 'Delete',
      run: () => {
        setRounds((prev) => prev.filter((_, i) => i !== at));
        setSaid(`${roundName(at)} deleted.`);
        setEditing(null);
        setDraft(emptyDraft(players));
      },
    });
  }

  /** New game keeps the names, clears the rounds and asks for the names again. */
  function newGame() {
    const start = () => {
      setRounds([]);
      setEditing(null);
      setDraft(emptyDraft(players));
      setStarted(false);
      setSaid('');
    };
    if (rounds.length === 0) start();
    else
      ask({
        title: 'Start a new game?',
        body: 'Every round is cleared. The players stay.',
        yes: 'Start over',
        run: start,
      });
  }

  /** Takes the last round back into the form, to change and add again. */
  function undoRound() {
    if (rounds.length === 0) return;
    setDraft(draftOf(rounds[rounds.length - 1], players));
    setRounds((prev) => prev.slice(0, -1));
    setSaid(`${roundName(rounds.length - 1)} taken back.`);
  }

  const winners = result.leaders.map((i) => columnNames[i]);
  const celebrate = useJustWon(result.over && editing === null);
  // How far a game of set rounds has got; how it's won is in the scoring rules.
  // A won game whose round is being fixed has no banner: its winner is said in words, on the total.
  const status = result.over
    ? `${winners.join(' and ')} ${winners.length > 1 ? 'tie for the win' : 'wins'} on ${showScore(totals[result.leaders[0]])}.`
    : 'rounds' in rules.goal && rounds.length > 0
      ? `${rounds.length} of ${rules.goal.rounds} played.`
      : '';

  if (!started) {
    return (
      <>
        {dialog}
        <section className="flex flex-col gap-2" aria-label={game === 'euchre' ? 'Partnerships' : 'Players'}>
          {game === 'spades' && <p className={hintClass}>Partners sit opposite: players 1 and 3 against 2 and 4.</p>}
          <PlayerNames
            names={names}
            placeholder={(i) => (game === 'euchre' ? `Team ${i + 1}` : `Player ${i + 1}`)}
            label={(i) => (game === 'euchre' ? `Partnership ${i + 1}` : `Player ${i + 1}`)}
            onRename={rename}
            onAdd={!rules.teams && names.length < rules.maxPlayers ? addPlayer : undefined}
            onRemove={!rules.teams && names.length > rules.minPlayers ? removePlayer : undefined}
          />
          <button type="button" className={wideNextClass} onClick={() => setStarted(true)}>
            Start
          </button>
        </section>
        <ScoringRules lines={ruleLines(rules.rule)} />
      </>
    );
  }

  return (
    <>
      {dialog}
      <section aria-label="Standings">
        <ScoreCards
          label="Standings"
          cards={columnNames.map((name, i) => ({
            name,
            score: showScore(totals[i]),
            leads: result.over && result.leaders.includes(i),
            note: bags && (
              <span className={sheetSubClass}>
                {bags[i]} {bags[i] === 1 ? 'bag' : 'bags'}
              </span>
            ),
          }))}
        />
        {result.over && editing === null ? (
          <div className="mb-3">
            <WinBanner
              celebrate={celebrate}
              headline={`${winners.join(' and ')} ${winners.length > 1 ? 'tie for the win' : 'wins'}.`}
              detail={showScore(totals[result.leaders[0]])}
            />
          </div>
        ) : (
          status && (
            <p className="mb-3 text-[16px] text-text" role="status">
              {status}
            </p>
          )
        )}
      </section>

      {(!result.over || editing !== null) && (
        <section className={`${panelClass} mt-3`} id={formId} aria-labelledby={`${formId}-title`}>
          <h2 className="mb-3 text-[16px] font-bold text-text" id={`${formId}-title`} ref={titleRef} tabIndex={-1}>
            {editing === null ? roundName(rounds.length) : `Fix ${roundName(editing).toLowerCase()}`}
          </h2>
          <div className={formClass}>
            {(game === 'uno' || game === 'rummy') && (
              <>
                <Choice
                  label="Who went out?"
                  options={shown.map((n, i) => ({ value: i, name: n, tone: toneOf(i) }))}
                  value={draft.out}
                  onChange={(out) => setDraft((d) => ({ ...d, out }))}
                />
                {draft.out !== null && (
                  <>
                    <p className={hintClass}>
                      Points left in each hand:{' '}
                      {game === 'uno'
                        ? 'number cards their face value, Draw Two, Reverse and Skip 20, Wilds 50.'
                        : 'face cards 10, aces 1, the rest their face value.'}
                    </p>
                    {shown.map(
                      (n, i) =>
                        i !== draft.out && (
                          <div key={i} className={rowClass}>
                            <label className={`${playerLabelClass} ${toneOf(i)}`} htmlFor={`rp-box-${i}`}>
                              {n}
                            </label>
                            <ScoreInput
                              id={`rp-box-${i}`}
                              unit="pts"
                              value={draft.boxes[i]}
                              onChange={(e) => setBox('boxes', i, cleanInput(e.target.value, false, 999))}
                            />
                          </div>
                        ),
                    )}
                  </>
                )}
              </>
            )}

            {game === 'hearts' && (
              <>
                <Choice
                  label="Did anyone shoot the moon?"
                  options={[
                    { value: -1, name: 'No' },
                    ...shown.map((n, i) => ({ value: i, name: n, tone: toneOf(i) })),
                  ]}
                  value={draft.moon ?? -1}
                  onChange={(m) => setDraft((d) => ({ ...d, moon: m === -1 ? null : m }))}
                />
                {draft.moon === null ? (
                  shown.map((n, i) => (
                    <div key={i} className={rowClass}>
                      <label className={`${playerLabelClass} ${toneOf(i)}`} htmlFor={`rp-box-${i}`}>
                        {n}
                      </label>
                      <ScoreInput
                        id={`rp-box-${i}`}
                        unit="pts"
                        value={draft.boxes[i]}
                        onChange={(e) => setBox('boxes', i, cleanInput(e.target.value, false, HEARTS_HAND))}
                      />
                    </div>
                  ))
                ) : (
                  <p className={hintClass}>
                    {shown[draft.moon]} scores 0 and everyone else {HEARTS_HAND}.
                  </p>
                )}
              </>
            )}

            {game === 'golf' &&
              shown.map((n, i) => (
                <div key={i} className={rowClass}>
                  <label className={`${playerLabelClass} ${toneOf(i)}`} htmlFor={`rp-box-${i}`}>
                    {n}
                  </label>
                  <div className={inputWrapClass}>
                    <SignButton
                      label={`± Switch ${n}'s sign`}
                      value={num(draft.boxes[i])}
                      onFlip={() => setBox('boxes', i, String(-num(draft.boxes[i])))}
                    />
                    <ScoreInput
                      id={`rp-box-${i}`}
                      unit="pts"
                      negative
                      value={draft.boxes[i]}
                      onChange={(e) => setBox('boxes', i, cleanInput(e.target.value, true, 99))}
                    />
                  </div>
                </div>
              ))}

            {game === 'spades' && (
              <>
                <p className={hintClass}>Bid 0 for nil.</p>
                <div className="flex flex-col gap-2">
                  <div className={spadesRowClass} aria-hidden="true">
                    <span />
                    <span className={colHeadClass}>Bid</span>
                    <span className={colHeadClass}>Tricks</span>
                  </div>
                  {shown.map((n, i) => (
                    <div key={i} className={spadesRowClass}>
                      <span className={`${labelClass} wrap-anywhere`}>{n}</span>
                      <ScoreInput
                        id={`rp-bid-${i}`}
                        label={`${n} bid`}
                        value={draft.bids[i]}
                        onChange={(e) => setBox('bids', i, cleanInput(e.target.value, false, SPADES_TRICKS))}
                      />
                      <ScoreInput
                        id={`rp-tricks-${i}`}
                        label={`${n} tricks`}
                        value={draft.tricks[i]}
                        onChange={(e) => setBox('tricks', i, cleanInput(e.target.value, false, SPADES_TRICKS))}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}

            {game === 'euchre' && (
              <>
                <Choice
                  label="Who chose trump?"
                  options={shown.map((n, i) => ({ value: i as 0 | 1, name: n, tone: toneOf(i) }))}
                  value={draft.makers}
                  onChange={(makers) => setDraft((d) => ({ ...d, makers }))}
                />
                <Choice
                  label="Tricks they took"
                  options={Array.from({ length: EUCHRE_TRICKS + 1 }, (_, t) => ({ value: t, name: String(t) }))}
                  value={draft.taken}
                  onChange={(taken) => setDraft((d) => ({ ...d, taken }))}
                />
                <label className={checkClass}>
                  <input
                    type="checkbox"
                    className={checkboxClass}
                    checked={draft.alone}
                    onChange={(e) => setDraft((d) => ({ ...d, alone: e.target.checked }))}
                  />
                  <span>One of them went alone</span>
                </label>
              </>
            )}

            {preview && (
              <p className="text-[14px] font-semibold text-blue tabular-nums">
                {columnNames.map((n, i) => `${n} ${signed(preview[i])}`).join(' · ')}
              </p>
            )}
            {heartsSoFar !== null && heartsSoFar > 0 && heartsSoFar < HEARTS_HAND && (
              <p className={hintClass}>
                {heartsSoFar} of the hand&apos;s {HEARTS_HAND} points so far.
              </p>
            )}
            {issue && <Notice tone="warning">{issue}</Notice>}

            <div className="flex flex-wrap items-center justify-end gap-2">
              {editing !== null && (
                <>
                  <button type="button" className={quietButtonClass} onClick={remove}>
                    Delete
                  </button>
                  <button type="button" className={quietButtonClass} onClick={cancel}>
                    Cancel
                  </button>
                </>
              )}
              <button
                type="button"
                className={`${nextClass} min-h-12 flex-[1_1_100%] disabled:cursor-default disabled:opacity-50 min-[600px]:flex-none`}
                onClick={save}
                disabled={typeof made === 'string'}
                aria-describedby={typeof made === 'string' && made ? `${formId}-missing` : undefined}
              >
                {editing === null ? `Add ${roundName(rounds.length).toLowerCase()}` : 'Save'}
              </button>
            </div>
            {typeof made === 'string' && made && (
              <p className={`${hintClass} text-right`} id={`${formId}-missing`}>
                {made}
              </p>
            )}
          </div>
        </section>
      )}
      <p className="sr-only" aria-live="polite">
        {said}
      </p>

      {rounds.length > 0 && (
        // Its own gap: the live region before it keeps it from following a panel.
        <div className={`${panelClass} mt-3`}>
          <div className={sheetWrapClass}>
            <table className={sheetClass}>
              <caption className="sr-only">Scores by {rules.round.toLowerCase()}</caption>
              <thead>
                <tr>
                  <th scope="col" className={sheetCornerClass}>
                    <span className="sr-only">{rules.round}</span>
                  </th>
                  {columnNames.map((n, i) => (
                    <th key={i} scope="col" className={sheetHeadClass}>
                      {n}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {points.map((row, r) => (
                  <tr key={r}>
                    <th scope="row" className={editing === r ? sheetEditRowHeadClass : sheetRowHeadClass}>
                      <button
                        type="button"
                        className="min-h-11 min-w-11 cursor-pointer rounded-lg border border-border bg-transparent font-semibold text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
                        aria-label={`Fix ${roundName(r).toLowerCase()}`}
                        onClick={() => edit(r)}
                      >
                        {r + 1}
                      </button>
                    </th>
                    {row.map((p, i) => (
                      <td key={i} className={editing === r ? sheetEditCellClass : sheetCellClass}>
                        {showScore(p)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" className={sheetTotalHeadClass}>
                    Total
                  </th>
                  {totals.map((t, i) => (
                    <td key={i} className={sheetTotalCellClass}>
                      {showScore(t)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {!(result.over && editing === null) && <ScoringRules lines={ruleLines(rules.rule)} />}
      <div className="mt-3 flex gap-3 max-sm:mt-6 max-sm:pb-[env(safe-area-inset-bottom,0px)]">
        {rounds.length > 0 && editing === null && (
          <button type="button" className={`${quietButtonClass} flex-1`} onClick={undoRound}>
            Undo last {rules.round.toLowerCase()}
          </button>
        )}
        <button
          type="button"
          className={result.over && editing === null ? finishedNewGameClass : `${quietButtonClass} flex-1`}
          onClick={newGame}
        >
          New game
        </button>
      </div>
    </>
  );
}
