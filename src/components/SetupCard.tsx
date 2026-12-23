import ChipColumn from './ChipColumn';
import PageChip from './PageChip';
import { onBackgroundTap } from '../utils/backgroundTap';
import { Link } from 'react-router';
import type { Game } from '../data/types';
import type { SetupCardState } from '../hooks/useSetupCard';
import { countMatters } from '../data/setupLines';
import { citesIn, type Cite } from '../data/setupTypes';
import { rulebooks } from '../utils/rulebooks';
import { useState } from 'react';
import { CheckIcon } from './Icons';
import Segmented from './Segmented';
import { choiceChipClass, tapTargetClass } from './sharedClasses';

const boxClass = (on: boolean) =>
  `grid size-6 shrink-0 place-items-center rounded-control border-2 [transition:background_0.15s,border-color_0.15s] [&_svg]:size-2.75 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2 ${on ? 'border-blue-fill bg-blue-fill text-on-fill' : 'border-text3 bg-surface text-transparent'}`;
const textClass = (on: boolean) => `text-[14px] leading-[1.4] ${on ? 'text-text3 line-through' : 'text-text'}`;

/** The row of player counts, one chip each: the card's own, or a Card Deck game's. */
export function CountChips({
  counts,
  players,
  onChoose,
}: {
  counts: readonly number[];
  players: number | null;
  onChoose: (n: number) => void;
}) {
  return (
    <Segmented
      fill
      label="Players"
      value={String(players)}
      onChange={(k) => onChoose(Number(k))}
      items={counts.map((n) => ({ key: String(n), label: n }))}
    />
  );
}

/**
 * The card under a game's header (#424): the setup lines for the player
 * count, each a checkbox, with the rulebook page it comes from; with the count to pick in a row above them (and alone, with no
 * count to go on).
 * The page chip does what a rules chat citation does: opens that rulebook at
 * the page and marks the quote the line holds (`onOpen`), or, where the
 * reader can't show it (`readerFailed`), the PDF itself.
 */
export default function SetupCard({
  game,
  setup,
  readerFailed,
  fixedCount = false,
  deckCount,
  whoStarts,
  bookChoice,
  chooseCards,
  firstGame,
  onNext,
  onOpen,
}: {
  game: Game;
  setup: SetupCardState;
  readerFailed: boolean;
  /** The count is the rules page's own table, set there: no count row here. */
  fixedCount?: boolean;
  /** A Card Deck game's own counts and the one chosen: the same row of counts as any card's, the first thing in it, setting the table's count. */
  deckCount?: { counts: readonly number[]; players: number | null; onChoose: (n: number) => void };
  /**
   * Where Pick a player goes, for a game that has the page: the link inside the step that says so.
   */
  whoStarts?: { to: string; state: unknown };
  /** A game that plays on box after box asks which one, and the rulebook below follows. */
  bookChoice?: {
    ask: string;
    items: readonly { part?: string | undefined; label: string }[];
    current: string | undefined;
    onPick: (part: string | undefined) => void;
  };
  /** A step that hands the choice to a pop-up (Dominion's Kingdom cards): the step's id and the button's tap. */
  chooseCards?: { lineId: string | undefined; onOpen: () => void };
  /** A step that names a ready-made choice (Dominion's first game): the step's id and what the button under its words does. */
  firstGame?: { lineId: string | undefined; onUse: () => void };
  /** Where to go once every step is ticked (the How to play tab), when there is one: the button on the Setup done card. */
  onNext?: () => void;
  onOpen: (cite: Cite) => void;
}) {
  const books = rulebooks(game);
  const [showSteps, setShowSteps] = useState(false);
  const folded = setup.done && !showSteps;
  return (
    <section id="setup-card" aria-label={`Setup for ${game.name}`}>
      {bookChoice && bookChoice.items.length > 1 && (
        <div className="px-4 pt-3 pb-2">
          <p className="mb-2 text-[14px] text-text2">{bookChoice.ask}</p>
          <div role="group" aria-label={bookChoice.ask} className="flex gap-2">
            {bookChoice.items.map((b, i) => (
              <button
                key={b.part ?? ''}
                type="button"
                aria-pressed={b.part === bookChoice.current}
                aria-label={b.label}
                onClick={() => bookChoice.onPick(b.part)}
                className={`flex-1 ${choiceChipClass}`}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </div>
      )}
      {deckCount && (
        <div className="px-4 pt-3 pb-2">
          <CountChips counts={deckCount.counts} players={deckCount.players} onChoose={deckCount.onChoose} />
        </div>
      )}
      {!fixedCount && countMatters(setup.card) && (
        <div className="px-4 pt-3 pb-2">
          {setup.players === null && <p className="mb-2 text-[14px] text-text2">How many are playing?</p>}
          <CountChips counts={setup.card.counts} players={setup.players} onChoose={setup.choose} />
        </div>
      )}
      {setup.players !== null && (
        <>
          {setup.hasLevels && (
            <div className="mx-4 mt-3 mb-2">
              <Segmented
                fill
                label="Setup for"
                value={setup.experienced ? 'experienced' : 'new'}
                onChange={(v) => setup.setExperienced(v === 'experienced')}
                items={[
                  { key: 'new', label: 'New players' },
                  { key: 'experienced', label: 'Experienced' },
                ]}
              />
            </div>
          )}
          {folded && (
            <div aria-label="Setup done" role="group" className="flex flex-col gap-3 border-t border-border p-4">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="grid size-6 shrink-0 place-items-center rounded-full bg-ok-tint/20 text-ok-fg [&_svg]:size-3 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2"
                >
                  <CheckIcon />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] font-semibold text-text">Setup done</p>
                  <p className="text-[14px] text-text2">All {setup.lines.length} steps ticked</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSteps(true)}
                  className={`${tapTargetClass} text-[14px] font-semibold text-blue`}
                >
                  Show steps
                </button>
              </div>
              {onNext && (
                <button
                  type="button"
                  onClick={onNext}
                  className="flex min-h-11 items-center justify-center rounded-control border border-blue/35 bg-blue/10 text-[14px] font-semibold text-blue"
                >
                  Go to How to play
                </button>
              )}
            </div>
          )}
          <ul hidden={folded}>
            {setup.lines.map((l) => {
              const on = setup.ticked.has(l.id);
              const choose = chooseCards?.lineId === l.id;
              const use = firstGame?.lineId === l.id;
              const picks =
                choose || use || (whoStarts !== undefined && l.text.some((t) => typeof t !== 'string' && 'pick' in t));
              const said = l.text.map((t) => (typeof t === 'string' ? t : 'n' in t ? t.n : t.pick)).join('');
              const cites = citesIn(l);
              return (
                <li key={l.id} className="flex items-center border-t border-border py-2 first:border-t-0">
                  {picks ? (
                    // A line with Pick a player in its words: the link can't sit inside the checkbox button, so the
                    // box is its own button and a tap on the words ticks it too.
                    <div
                      role="presentation"
                      onClick={onBackgroundTap(() => setup.tick(l.id))}
                      className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 pr-2 pl-4"
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        aria-label={said}
                        onClick={() => setup.tick(l.id)}
                        className={`${boxClass(on)} relative cursor-pointer after:absolute after:-inset-2.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue`}
                      >
                        <CheckIcon />
                      </button>
                      {choose ? (
                        <span
                          className={`flex min-w-0 flex-1 flex-wrap gap-x-1 text-[14px] leading-[1.4] ${on ? 'text-text3 line-through' : 'text-text'}`}
                        >
                          <button
                            type="button"
                            onClick={chooseCards.onOpen}
                            className={`relative cursor-pointer font-semibold underline underline-offset-2 before:absolute before:-inset-x-1 before:-inset-y-3 before:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${on ? 'line-through' : 'text-blue'}`}
                          >
                            Choose Kingdom cards
                          </button>
                        </span>
                      ) : (
                        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                          <span className={textClass(on)}>
                            {l.text.map((part, i) =>
                              typeof part === 'string' ? (
                                part
                              ) : 'n' in part ? (
                                <b key={i} className="font-semibold text-blue">
                                  {part.n}
                                </b>
                              ) : (
                                <Link
                                  key={i}
                                  to={whoStarts!.to}
                                  state={whoStarts!.state}
                                  onClick={(e) => e.stopPropagation()}
                                  className="relative font-semibold text-blue underline underline-offset-2 before:absolute before:inset-x-0 before:-inset-y-3 before:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
                                >
                                  {part.pick}
                                </Link>
                              ),
                            )}
                          </span>
                          {use && (
                            <button
                              type="button"
                              onClick={firstGame.onUse}
                              className="relative cursor-pointer text-[12px] font-semibold text-blue before:absolute before:-inset-x-2 before:-inset-y-3 before:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
                            >
                              Use these cards
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => setup.tick(l.id)}
                      className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 pr-2 pl-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
                    >
                      <span aria-hidden="true" className={boxClass(on)}>
                        <CheckIcon />
                      </span>
                      <span className={textClass(on)}>
                        {l.text.map((part, i) =>
                          typeof part === 'string' ? (
                            part
                          ) : 'n' in part ? (
                            <b key={i} className="font-semibold text-blue">
                              {part.n}
                            </b>
                          ) : (
                            part.pick
                          ),
                        )}
                      </span>
                    </button>
                  )}
                  {cites.length > 0 && (
                    <ChipColumn>
                      {cites.map((c, i) => {
                        const book = books.find((b) => b.part === c.part);
                        return (
                          book && (
                            <PageChip
                              key={`${i} ${c.page}`}
                              pdf={book.pdf}
                              label={book.label}
                              page={c.page}
                              endPage={c.endPage}
                              tag={c.part === undefined ? undefined : setup.card.tags[c.part]}
                              stacked={cites.length > 1}
                              readerFailed={readerFailed}
                              onOpen={() => onOpen(c)}
                            />
                          )
                        );
                      })}
                    </ChipColumn>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
