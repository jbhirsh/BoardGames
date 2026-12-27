import { useState, type CSSProperties } from 'react';
import { useSearchParams } from 'react-router';
import { useKingdomPicks } from '../hooks/useKingdomPicks';
import { useScoringLines } from '../hooks/useScoringLines';
import type { FinalPadId, ScoreGlyph } from '../data/scoreCalculators';
import {
  FINAL_PADS,
  textOf,
  ticketsOf,
  type FinalCount,
  type FinalIcon,
  type FinalInput,
  type FinalSpec,
  type FinalValues,
  type TicketText,
} from '../utils/finalPads';
import { KINGDOM_LIST } from '../utils/kingdomCards';
import { cleanInput, num } from '../utils/scoreInput';
import { ordinal } from '../utils/standings';
import { PadPicture, TrainCars } from './PadIcon';
import PlayerScorePad, { ScoreSheet, type PadPlayer } from './PlayerScorePad';
import { ScoreIcon } from './ScoreIcons';
import ScoreInput, { CountRow } from './ScoreInput';
import Stepper from './Stepper';
import {
  addRowClass,
  checkClass,
  checkboxClass,
  dividedClass,
  fieldClass,
  groupClass,
  groupTitleClass,
  hintClass,
  inputWrapClass,
  labelClass,
  labelTextClass,
  noteClass,
  removeClass,
  rowClass,
  sharedSegButtonClass,
  sheetSubClass,
  tieNoteClass,
  titleNoteClass,
} from './scorePadClasses';

type FinalPlayer = PadPlayer & Record<string, unknown>;
type Update = (patch: Record<string, unknown>) => void;

/** Box outline in category color, softened toward the field border: VP 60%, coins and science 40%. */
const mute = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, var(--color-field))`;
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

/**
 * A box's or a row's picture, or its drawing in its colour; coins draw smaller than the rest.
 * `inRow` sits it before a Results row's name.
 */
function Glyph({ icon, className, inRow = false }: { icon: FinalIcon; className?: string; inRow?: boolean }) {
  return (
    <span className={`inline-flex flex-none ${inRow ? 'mr-1.5 align-[-5px]' : ''}`} style={{ color: icon.color }}>
      {icon.picture ? (
        <PadPicture name={icon.picture} size={inRow ? 'line' : 'row'} />
      ) : (
        <ScoreIcon kind={icon.glyph} className={className} />
      )}
    </span>
  );
}

function Box({
  input,
  player,
  update,
  score,
}: {
  input: Extract<FinalInput, { kind: 'box' }>;
  player: FinalPlayer;
  update: Update;
  score: Readonly<Record<string, number>>;
}) {
  const { key, label, unit, icon, negative = false, worked } = input;
  return (
    <div className={`sc-row ${rowClass}`}>
      <label className={labelClass} htmlFor={`sc-${key}`}>
        <Glyph icon={icon} className={unit === 'coins' ? 'size-4' : undefined} />
        <span className={labelTextClass}>
          <span>{label}</span>
        </span>
      </label>
      <div className={inputWrapClass}>
        <ScoreInput
          id={`sc-${key}`}
          unit={unit}
          value={textOf(player, key)}
          color={mute(icon.color, unit === 'coins' ? ENTRY_OUTLINE : VP_OUTLINE)}
          negative={negative}
          describedBy={worked ? `sc-${key}-vp` : undefined}
          onChange={(e) => update({ [key]: cleanInput(e.target.value, negative) })}
        />
        {/* Treasury's coins make points: a worked-out box like other VP boxes, taking no input. */}
        {worked && <ComputedVP id={`sc-${key}-vp`} vp={score[worked]!} color={icon.color} />}
      </div>
    </div>
  );
}

function Symbols({
  input,
  player,
  update,
  score,
}: {
  input: Extract<FinalInput, { kind: 'symbols' }>;
  player: FinalPlayer;
  update: Update;
  score: Readonly<Record<string, number>>;
}) {
  const { label, keys, color, row } = input;
  return (
    <div
      role="group"
      aria-label={label}
      className="sc-science-section flex items-center gap-3 max-sm:gap-2 max-[380px]:flex-wrap"
    >
      <div className="flex min-w-0 gap-3 max-sm:flex-1 max-sm:gap-2 max-[380px]:basis-full">
        {keys.map((key: ScoreGlyph) => (
          <label
            key={key}
            className="flex min-w-0 items-center gap-1 max-sm:flex-1"
            htmlFor={`sc-${key}`}
            style={{ color }}
          >
            <ScoreIcon kind={key} className="size-5 shrink-0" />
            <ScoreInput
              id={`sc-${key}`}
              label={key}
              width="w-[5.5em] max-sm:w-full max-sm:min-w-0"
              value={textOf(player, key)}
              color={mute(color, ENTRY_OUTLINE)}
              describedBy={`sc-${row}-vp`}
              onChange={(e) => update({ [key]: cleanInput(e.target.value, false) })}
            />
          </label>
        ))}
      </div>
      {/* Points sit at the row's right in a worked-out box, boxes in thirds on phones. */}
      <span className="ml-auto flex-none">
        <ComputedVP id={`sc-${row}-vp`} vp={score[row]!} color={color} />
      </span>
    </div>
  );
}

function Counts({
  input,
  player,
  update,
  score,
  options,
  spec,
}: {
  input: Extract<FinalInput, { kind: 'counts' }>;
  player: FinalPlayer;
  update: Update;
  score: Readonly<Record<string, number>>;
  options: ReadonlySet<string>;
  spec: FinalSpec;
}) {
  const { title, under, counts } = input;
  const held = (under ? player[under] : player) as Readonly<Record<string, unknown>>;
  const rows = counts
    .filter((c) => c.when === undefined || options.has(c.when))
    .map((c: FinalCount) => {
      const id = `sc-${c.id}`;
      const value = textOf(held, c.key);
      const count = num(value);
      const set = (text: string) => update(under ? { [under]: { ...held, [c.key]: text } } : { [c.key]: text });
      return (
        <CountRow
          key={c.id}
          id={id}
          className={c.divided ? dividedClass : undefined}
          icon={
            c.icon && (
              // A drawing is narrower than a picture: one width, so the names line up.
              <span className="grid w-7 flex-none place-items-center">
                <Glyph icon={c.icon} />
              </span>
            )
          }
          label={c.label}
          drawn={c.cars && <TrainCars count={c.cars} />}
          worth={c.worth}
          points={c.text(player, options)}
          typed={c.unit !== undefined}
        >
          {c.unit ? (
            <ScoreInput
              id={id}
              unit={c.unit[count === 1 ? 0 : 1]}
              value={value}
              describedBy={`${id}-worth ${id}-pts`}
              onChange={(e) => set(cleanInput(e.target.value, false, c.max))}
            />
          ) : (
            <Stepper
              value={String(count)}
              label={c.label}
              onLess={count > 0 ? () => set(String(count - 1)) : undefined}
              onMore={count < c.max ? () => set(String(count + 1)) : undefined}
            />
          )}
        </CountRow>
      );
    });
  if (!title) return rows;
  return (
    <fieldset className={groupClass}>
      <legend className={groupTitleClass}>
        {title.text}{' '}
        <span className={titleNoteClass}>
          = {score[title.row]} {score[title.row] === 1 ? spec.unit.slice(0, -1) : spec.unit}
        </span>
      </legend>
      {rows}
    </fieldset>
  );
}

function Tickets({
  player,
  update,
  score,
}: {
  player: FinalPlayer;
  update: Update;
  score: Readonly<Record<string, number>>;
}) {
  const tickets = ticketsOf(player);
  const sum = score.made! + score.missed!;
  const set = (i: number, patch: Partial<TicketText>) =>
    update({ tickets: tickets.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  return (
    // The rule is above the group: a fieldset's top border runs through its legend.
    <div className={dividedClass}>
      <fieldset className={groupClass}>
        <legend className={groupTitleClass}>
          Destination tickets{' '}
          <span className={titleNoteClass}>
            = {sum} {Math.abs(sum) === 1 ? 'point' : 'points'}
          </span>
        </legend>
        {tickets.length === 0 && <p className={hintClass}>Add each ticket you kept, with the points printed on it.</p>}
        {tickets.map((t, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <ScoreInput
              id={`sc-ticket-${i}`}
              label={`Ticket ${i + 1} points`}
              unit="pts"
              value={t.points}
              onChange={(e) => set(i, { points: cleanInput(e.target.value, false, 99) })}
            />
            <div
              className="grid flex-1 grid-cols-2 gap-2 min-[600px]:flex-none"
              role="group"
              aria-label={`Ticket ${i + 1}`}
            >
              <button
                type="button"
                className={sharedSegButtonClass}
                aria-pressed={t.made}
                onClick={() => set(i, { made: true })}
              >
                <span className="flex items-center gap-1">
                  <PadPicture name="ticket-made" size="chip" />
                  Made
                </span>
              </button>
              <button
                type="button"
                className={sharedSegButtonClass}
                aria-pressed={!t.made}
                onClick={() => set(i, { made: false })}
              >
                <span className="flex items-center gap-1">
                  <PadPicture name="ticket-missed" size="chip" />
                  Missed
                </span>
              </button>
            </div>
            <button
              type="button"
              className={removeClass}
              aria-label={`Remove ticket ${i + 1}`}
              onClick={() => update({ tickets: tickets.filter((_, j) => j !== i) })}
            >
              &times;
            </button>
          </div>
        ))}
        <button
          type="button"
          className={addRowClass}
          onClick={() => update({ tickets: [...tickets, { points: '', made: true }] })}
        >
          + Add ticket
        </button>
      </fieldset>
    </div>
  );
}

/** A player's boxes, as the pad's description lists them. */
function Form({
  spec,
  options,
  player,
  update,
}: {
  spec: FinalSpec;
  options: ReadonlySet<string>;
  player: FinalPlayer;
  update: Update;
}) {
  const score = spec.score(player, options);
  return spec.inputs.map((input, i) => {
    const props = { player, update, score };
    if (input.kind === 'box') return <Box key={input.key} input={input} {...props} />;
    if (input.kind === 'symbols') return <Symbols key={input.row} input={input} {...props} />;
    if (input.kind === 'counts') return <Counts key={i} input={input} options={options} spec={spec} {...props} />;
    if (input.kind === 'tickets') return <Tickets key="tickets" {...props} />;
    return (
      <label key={input.key} className={`${checkClass} ${dividedClass}`}>
        <input
          type="checkbox"
          className={checkboxClass}
          checked={player[input.key] === true}
          onChange={(e) => update({ [input.key]: e.target.checked })}
        />
        <PadPicture name="longest-path" />
        <span>
          {Object.entries(input.label).find(([option]) => options.has(option))![1]}
          <span className={noteClass}>{input.note}</span>
        </span>
      </label>
    );
  });
}

function Results({
  spec,
  options,
  players,
}: {
  spec: FinalSpec;
  options: ReadonlySet<string>;
  players: FinalPlayer[];
}) {
  const sheet = players.map((p) => spec.score(p, options));
  const totals = sheet.map((s) => s.total!);
  const scored = players.some((p: FinalValues) => spec.hasScores(p));
  const { placed, notes } = spec.rank(
    players.map((p) => p.name),
    players,
    options,
  );
  return (
    <>
      <ScoreSheet
        players={players}
        rows={spec.rows
          .filter((row) => row.when === undefined || options.has(row.when))
          .map((row) => ({
            key: row.id,
            label: (
              <>
                <Glyph icon={row.icon} inRow />
                {typeof row.label === 'string'
                  ? row.label
                  : Object.entries(row.label).find(([option]) => options.has(option))![1]}
              </>
            ),
            cells: players.map((p, i) => {
              const from = row.from?.(p);
              return (
                <>
                  {spec.show(sheet[i]![row.id]!)}
                  {from && (
                    <span className={sheetSubClass}>
                      <span className="sr-only">{from.said}</span>
                      {from.text}
                    </span>
                  )}
                </>
              );
            }),
          }))}
        totals={totals.map((t) => spec.show(t))}
        scores={totals}
        places={placed.map((p) => (scored ? ordinal(p) : '–'))}
        won={placed.map((p) => scored && p === 1)}
        unit={spec.unit}
      />
      {notes.map((note) => (
        <p key={note} className={tieNoteClass}>
          {note}
        </p>
      ))}
    </>
  );
}

/**
 * The one pad for 7 Wonders, Ticket to Ride and Dominion, each a description (utils/finalPads.ts).
 * Ticket to Ride's map is the address's (`?map=europe`). Dominion's Kingdom is the one picked on
 * setup, which New game clears.
 */
export default function FinalPad({ id }: { id: FinalPadId }) {
  const spec = FINAL_PADS[id];
  const [search] = useSearchParams();
  const [map] = useState(() => (search.get('map') === 'europe' ? 'europe' : 'usa'));
  const [picked, setPicked] = useKingdomPicks();
  const part = spec.options === 'map' && map === 'europe' ? 'europe' : undefined;
  const lines = useScoringLines(id, part);
  const options: ReadonlySet<string> = new Set(
    spec.options === 'map'
      ? [map]
      : spec.options === 'kingdom'
        ? KINGDOM_LIST.flatMap((c) => (c.scores && picked.includes(c.name) ? [c.scores] : []))
        : [],
  );
  return (
    <PlayerScorePad<FinalPlayer>
      storageKey={`gameroom:score:${id}`}
      minPlayers={spec.seats.min}
      maxPlayers={spec.seats.max}
      blank={spec.blank}
      valid={(r) => spec.valid(r)}
      hasScores={(p) => spec.hasScores(p)}
      onNewGame={spec.options === 'kingdom' ? () => setPicked([]) : undefined}
      form={(player, update) => <Form spec={spec} options={options} player={player} update={update} />}
      total={(p) => spec.score(p, options).total!}
      unit={spec.unit}
      results={(players) => <Results spec={spec} options={options} players={players} />}
      rules={{ lines, slug: id, part }}
    />
  );
}
