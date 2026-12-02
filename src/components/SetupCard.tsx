import type { Game } from '../data/types';
import type { SetupCardState } from '../hooks/useSetupCard';
import type { SetupLine } from '../data/setup';
import { rulebooks } from '../utils/rulebooks';
import { CheckIcon } from './Icons';
import { tapTargetClass } from './sharedClasses';

/**
 * The card under a game's header (#424): the setup lines for the player
 * count, each a checkbox, with the rulebook page it comes from; or, with no
 * count to go on (or when the button's count was tapped), the count to pick.
 * The page chip does what a rules chat citation does: opens that rulebook at
 * the page and marks the quote the line holds (`onOpen`), or, where the
 * reader can't show it (`readerFailed`), the PDF itself.
 */
export default function SetupCard({
  game,
  setup,
  readerFailed,
  onOpen,
}: {
  game: Game;
  setup: SetupCardState;
  readerFailed: boolean;
  onOpen: (line: SetupLine) => void;
}) {
  if (!setup.open) return null;
  const books = rulebooks(game);
  return (
    <section
      id="setup-card"
      aria-label={`Setup for ${game.name}`}
      className="mb-4 overflow-hidden rounded-control border border-border bg-surface"
    >
      {setup.picking ? (
        <div className="px-4 pt-3 pb-4">
          <p className="mb-2 text-[13px] text-text2">How many are playing?</p>
          <div role="group" aria-label="Players" className="flex gap-2">
            {setup.card.counts.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={n === setup.players}
                onClick={() => setup.choose(n)}
                className={`grid h-8 min-w-0 flex-1 cursor-pointer place-items-center rounded-control text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass} ${n === setup.players ? 'bg-blue-fill text-on-fill' : 'bg-bg3 text-text can-hover:hover:bg-blue-bg2'}`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          {setup.hasLevels && (
            <div
              role="group"
              aria-label="Setup for"
              className="mx-4 mt-3 mb-2 flex gap-0.5 rounded-control border border-border bg-bg3 p-0.5"
            >
              {[false, true].map((experienced) => (
                <button
                  key={String(experienced)}
                  type="button"
                  aria-pressed={setup.experienced === experienced}
                  onClick={() => setup.setExperienced(experienced)}
                  className={`relative grid h-7 min-w-0 flex-1 cursor-pointer place-items-center rounded-control text-[12px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass} ${setup.experienced === experienced ? 'bg-blue-fill text-on-fill' : 'text-text2 can-hover:hover:bg-blue-bg2'}`}
                >
                  {experienced ? 'Experienced' : 'New players'}
                </button>
              ))}
            </div>
          )}
          <ul>
            {setup.lines.map((l) => {
              const on = setup.ticked.has(l.id);
              const book = books.find((b) => b.part === l.part);
              const tag = l.part === undefined ? undefined : setup.card.tags[l.part];
              return (
                <li key={l.id} className="flex items-center border-t border-border py-2 first:border-t-0">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => setup.tick(l.id)}
                    className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 pr-2 pl-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
                  >
                    <span
                      aria-hidden="true"
                      className={`grid size-6 shrink-0 place-items-center rounded-control border-2 [transition:background_0.15s,border-color_0.15s] [&_svg]:size-2.75 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2 ${on ? 'border-blue-fill bg-blue-fill text-on-fill' : 'border-text3 bg-surface text-transparent'}`}
                    >
                      <CheckIcon />
                    </span>
                    <span className={`text-[13px] leading-[1.4] ${on ? 'text-text3 line-through' : 'text-text'}`}>
                      {l.text.map((part, i) =>
                        typeof part === 'string' ? (
                          part
                        ) : (
                          <b key={i} className="font-semibold text-blue">
                            {part.n}
                          </b>
                        ),
                      )}
                    </span>
                  </button>
                  {book && (
                    <a
                      href={`${book.pdf}#page=${l.page}`}
                      target={readerFailed ? '_blank' : undefined}
                      rel={readerFailed ? 'noopener noreferrer' : undefined}
                      onClick={(e) => {
                        if (readerFailed || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                        e.preventDefault();
                        onOpen(l);
                      }}
                      aria-label={`${book.label}, page ${l.page}`}
                      className="flex h-11 w-20 shrink-0 items-center justify-end pr-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
                    >
                      <span className="grid h-6 w-16 place-items-center rounded-control bg-blue-bg text-[11px] font-semibold text-blue">
                        {readerFailed ? 'PDF ↗' : tag ? `${tag} p.${l.page}` : `p.${l.page}`}
                      </span>
                    </a>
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
