import ChipColumn from './ChipColumn';
import HelperPicker, { REOPEN_PICK } from './HelperPicker';
import { useReopened } from '../hooks/useReopened';
import LineText from './LineText';
import { TimerRow } from './TimerWords';
import { useHelperTimer } from '../context/helperTimerValue';
import { namesTimer } from '../utils/markTimer';
import { useNamesPiece } from '../context/rulePiecesValue';
import PageChip from './PageChip';
import { setupToText, spoken } from '../data/lineMarks';
import { onBackgroundTap } from '../utils/backgroundTap';
import type { Game } from '../data/types';
import type { SetupCardState } from '../hooks/useSetupCard';
import { countMatters } from '../data/setupLines';
import { citesIn } from '../data/setupTypes';
import { onePerPage, type PageCite } from '../utils/pageCites';
import { rulebooks } from '../utils/rulebooks';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { CheckIcon } from './Icons';
import { ResetIcon } from './TimerIcons';
import Segmented from './Segmented';
import { choiceChipClass, tapTargetClass } from './sharedClasses';
import { present } from '../../shared/must.ts';

const boxClass = (on: boolean) =>
  `grid size-6 shrink-0 place-items-center rounded-control border-2 [transition:background_0.15s,border-color_0.15s] [&_svg]:size-2.75 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2 ${on ? 'border-blue-fill bg-blue-fill text-on-fill' : 'border-text3 bg-surface text-transparent'}`;
const textClass = (on: boolean) =>
  `relative top-[-0.5px] min-w-0 text-[14px] leading-[1.4] wrap-break-word ${on ? 'text-text3 line-through' : 'text-text'}`;

/** The row of player counts, one chip each: the card's own, or a Card Deck game's. */
export function CountChips({
  counts,
  players,
  onChoose,
  lintOk,
}: {
  counts: readonly number[];
  players: number | null;
  onChoose: (n: number) => void;
  /** The layout lint's approved exception, as its `data-lint-ok` mark. */
  lintOk?: string;
}) {
  return (
    <Segmented
      fill
      label="Players"
      value={String(players)}
      onChange={(k) => onChoose(Number(k))}
      items={counts.map((n) => ({ key: String(n), label: n, lintOk }))}
    />
  );
}

/**
 * The card under a game's header (#424): checkable setup lines for the player count. Page chips act like chat
 * citations (`onOpen`), or open the PDF where the reader can't (`readerFailed`).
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
  /** The count is set elsewhere, at the rules page's table or by its picker: no count row here. */
  fixedCount?: boolean;
  /** A Card Deck game's counts and choice: the usual count row, first, setting the table's count. */
  deckCount?: { counts: readonly number[]; players: number | null; onChoose: (n: number) => void };
  /**
   * Where Pick a player lives, for a game that has it: the words in that step open it below.
   */
  whoStarts?: { to: string; state: unknown };
  /** A game that plays on box after box asks which one, and the rulebook below follows. */
  bookChoice?: {
    ask: string;
    items: readonly { part?: string | undefined; label: string }[];
    current: string | undefined;
    onPick: (part: string | undefined) => void;
  };
  /** A step that hands the choice to a pop-up (Dominion's Kingdom cards): the step's id, the button's words and tap. */
  chooseCards?: { lineId: string | undefined; label: string; onOpen: () => void };
  /** A step naming a ready-made choice (Dominion's first game): step id and the button's action. */
  firstGame?: { lineId: string | undefined; onUse: () => void };
  /** The Setup done button's destination (How to play), if any. */
  onNext?: () => void;
  onOpen: (cite: PageCite) => void;
}) {
  const books = rulebooks(game);
  const [showSteps, setShowSteps] = useState(false);
  const namesPiece = useNamesPiece();
  const helper = useHelperTimer();
  const folded = setup.done && !showSteps;
  // The step whose Pick a player is open under it, asked for again by Back from the full page.
  const reopened = useReopened(REOPEN_PICK);
  const [picking, setPicking] = useState(reopened);
  const list = useRef<HTMLUListElement>(null);
  /** Unticks the card for the next game. The tapped button goes away, so the first step takes focus. */
  const restart = () => {
    flushSync(setup.restart);
    present(present(list.current).querySelector<HTMLElement>('[role="checkbox"]')).focus();
  };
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
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={restart}
                  className="flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-surface text-[14px] font-semibold text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
                >
                  <ResetIcon />
                  Set up again
                </button>
                {onNext && (
                  <button
                    type="button"
                    onClick={onNext}
                    className="flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-control border border-blue/35 bg-blue/10 text-[14px] font-semibold text-blue"
                  >
                    Go to How to play
                  </button>
                )}
              </div>
            </div>
          )}
          <ul ref={list} hidden={folded}>
            {setup.lines.map((l) => {
              const on = setup.ticked.has(l.id);
              const choose = chooseCards?.lineId === l.id;
              const use = firstGame?.lineId === l.id;
              const text = setupToText(l.text);
              // A link, a button or a list can't sit inside the checkbox button.
              const holds =
                choose ||
                use ||
                text.includes('\n') ||
                (whoStarts !== undefined && text.includes('{pick')) ||
                // Before its picture is in too, or the box would lose a keyboard's focus as it loads.
                namesPiece(text) ||
                (helper !== null && namesTimer(text));
              const cites = onePerPage(citesIn(l));
              return (
                <TimerRow
                  key={l.id}
                  className="border-t border-border first:border-t-0"
                  inner="flex items-center py-2"
                  below={
                    picking &&
                    whoStarts &&
                    text.includes('{pick') && <HelperPicker to={whoStarts.to} state={whoStarts.state} />
                  }
                >
                  {holds ? (
                    // The box is its own button, and a tap on the words ticks it too.
                    <div
                      role="presentation"
                      onClick={onBackgroundTap(() => setup.tick(l.id))}
                      className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 pr-2 pl-4"
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        aria-label={spoken(text)}
                        onClick={() => setup.tick(l.id)}
                        className={`${boxClass(on)} relative cursor-pointer after:absolute after:-inset-3 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue`}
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
                            {chooseCards.label}
                          </button>
                        </span>
                      ) : (
                        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                          <div className={`${textClass(on)} w-full`}>
                            <LineText
                              text={text}
                              dim={on}
                              pick={
                                whoStarts &&
                                ((words) => (
                                  <button
                                    type="button"
                                    aria-expanded={picking}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPicking(!picking);
                                    }}
                                    className="relative cursor-pointer font-semibold text-blue underline underline-offset-2 before:absolute before:inset-x-0 before:-inset-y-3 before:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
                                  >
                                    {words}
                                  </button>
                                ))
                              }
                            />
                          </div>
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
                        <LineText text={text} dim={on} />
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
                </TimerRow>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
