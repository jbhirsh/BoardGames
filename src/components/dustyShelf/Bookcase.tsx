import { Fragment, useEffect, useRef, useState } from 'react';
import { lastPlayed } from '../../utils/playLog';
import { plateWords, type ShelfGame, type ShelfSort } from '../../utils/playStats';
import { boxId, grainAcross, grainDown, packShelves, type Shelf } from '../../utils/shelfLayout';
import { CaseFoot, CaseLight, CaseTop, OrnamentArt, Web } from './shelfArt';
import ShelfBox from './ShelfBox';
import ShelfCard from './ShelfCard';

/** What the posts and the shelf's ends take from the bookcase's width, in px. */
const SIDES = 44;
/** The dust along a shelf by its boxes' mean, 0 to 4. */
const SHELF_DUST = ['opacity-0', 'opacity-10', 'opacity-35', 'opacity-55', 'opacity-70'];

const whenWords = (item: ShelfGame, today: string) =>
  item.last === null ? 'Never logged' : lastPlayed(item.last, today);

/** A board's grain, drawn across it. */
function Grain({ seed, height, lines }: { seed: number; height: number; lines: number }) {
  return (
    <svg
      className="absolute inset-0 size-full"
      viewBox={`0 0 386 ${height}`}
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
      data-lint-ok="buried: Jess 2026-12-27 kept the dusty shelf’s wood, cobwebs and dust layered as built"
    >
      <path
        className="stroke-(--shelf-grain)"
        d={grainAcross(seed, 386, height, lines)}
        strokeWidth=".9"
        strokeLinecap="round"
      />
      <path className="stroke-(--shelf-edge)" d="M0 .7h386" strokeWidth="1.4" />
    </svg>
  );
}

/** The back of a bay: its boards, the light on them, and cobwebs in the corners of a dusty one. */
function BayBack({ shelf, seed }: { shelf: Shelf; seed: number }) {
  return (
    <span
      className="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
      data-lint-ok="buried: Jess 2026-12-27 kept the dusty shelf’s wood, cobwebs and dust layered as built"
    >
      <svg
        className="absolute inset-0 size-full"
        viewBox="0 0 358 170"
        preserveAspectRatio="xMidYMin slice"
        fill="none"
      >
        <path className="stroke-(--shelf-back-grain)" d={grainDown(seed, 358, 170, 34)} />
        <path className="stroke-(--shelf-groove)" d="M89 0v170M179 0v170M269 0v170" strokeWidth="1.6" />
        <path className="stroke-(--shelf-ridge)" d="M90.5 0v170M180.5 0v170M270.5 0v170" />
      </svg>
      <span
        className={`absolute inset-0 ${shelf.ornament?.kind === 'candle' ? 'bg-(image:--shelf-candle-glow)' : 'bg-(image:--shelf-glow)'}`}
      />
      <span className="absolute inset-0 shadow-(--shadow-shelf-bay)" />
      {shelf.dust >= 2.5 && <Web className="top-0 left-0 size-18.5 stroke-(--shelf-web)" />}
      {shelf.dust > 3.5 && seed % 2 === 0 && (
        <Web className="top-0 right-0 size-15.5 -scale-x-100 stroke-(--shelf-web)" />
      )}
      <span className="absolute inset-x-0 bottom-0 h-3.25 bg-(image:--shelf-top)">
        <span className={`absolute inset-0 bg-(--shelf-dust) ${SHELF_DUST[Math.round(shelf.dust)]}`} />
      </span>
    </span>
  );
}

const rivetClass = 'size-1 flex-none rounded-full bg-(--shelf-brass-dark)';

interface Props {
  games: readonly ShelfGame[];
  sort: ShelfSort;
  today: string;
  /** The log's first day, if it has one. */
  since: string | undefined;
  /** The game marked for tonight, kept only while the page is open. */
  tonight: string | null;
  onTonight: (slug: string | null) => void;
}

/** The dusty shelf's bookcase: the games in rows, a brass plate under each, and the tapped box's card. */
export default function Bookcase({ games, sort, today, since, tonight, onTonight }: Props) {
  const caseRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(386);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(caseRef.current!);
    return () => ro.disconnect();
  }, []);

  const inner = width - SIDES;
  const close = (slug: string) => {
    setOpen(null);
    document.getElementById(boxId(slug))?.focus();
  };

  return (
    <div className="relative -mx-2 mt-4 sm:mx-0">
      <CaseTop />
      <div ref={caseRef} className="relative rounded-t-md rounded-b-[3px] shadow-(--shadow-shelf-case)">
        <div className="relative z-3 -mx-1 h-5.5 overflow-hidden rounded-t-md bg-(image:--shelf-cornice) shadow-(--shadow-shelf-lip)">
          <Grain seed={3} height={22} lines={9} />
        </div>
        <div className="relative bg-(image:--shelf-post) px-3.5">
          {packShelves(games, inner, sort).map((shelf, at) => {
            const items = shelf.boxes.map((b) => b.item);
            const shown = shelf.boxes.find((b) => b.item.game.slug === open);
            return (
              <Fragment key={items[0].game.slug}>
                <div className="relative bg-(image:--shelf-back)" style={{ height: shelf.tallest + 24 }}>
                  <BayBack shelf={shelf} seed={at + 5} />
                  {shelf.boxes.map((box, i) => {
                    const { slug } = box.item.game;
                    return (
                      <ShelfBox
                        key={slug}
                        box={box}
                        when={whenWords(box.item, today)}
                        open={box === shown}
                        tonight={slug === tonight}
                        // Someone's finger got to the second box of the first shelf.
                        smile={at === 0 && i === 1 && box.item.dust === 4}
                        flip={box.left > inner / 2}
                        onTap={() => setOpen(box === shown ? null : slug)}
                      />
                    );
                  })}
                  {shelf.ornament && (
                    <span className="absolute bottom-1.25" aria-hidden="true" style={{ left: shelf.ornament.left + 9 }}>
                      <OrnamentArt kind={shelf.ornament.kind} drop={shelf.tallest + 19} />
                    </span>
                  )}
                </div>
                <div className="relative z-2 -mx-3.5 flex min-h-6.75 items-center justify-center bg-(image:--shelf-lip) px-4 py-0.75 shadow-(--shadow-shelf-lip)">
                  <Grain seed={at + 21} height={27} lines={11} />
                  <h2 className="relative flex min-h-5 items-center gap-2 rounded-[3px] bg-(image:--shelf-plate) px-1.75 text-[12px] font-semibold tracking-[0.2px] text-(--shelf-plate-ink) shadow-(--shadow-shelf-plate)">
                    <span className={rivetClass} />
                    {plateWords(items, sort)}
                    <span className={rivetClass} />
                  </h2>
                </div>
                {shown && (
                  <>
                    <ShelfCard
                      key={open}
                      item={shown.item}
                      when={whenWords(shown.item, today)}
                      since={since}
                      arrow={shown.left + shown.side / 2 - 12}
                      tonight={open === tonight}
                      onTonight={() => onTonight(open === tonight ? null : open)}
                      onClose={() => close(shown.item.game.slug)}
                    />
                    <div className="relative z-2 -mx-3.5 h-2.5 bg-(image:--shelf-lip) shadow-(--shadow-shelf-lip)" />
                  </>
                )}
              </Fragment>
            );
          })}
        </div>
        <CaseLight />
        <div className="relative -mx-1 h-6 rounded-b-[3px] bg-(image:--shelf-cornice)" />
      </div>
      <CaseFoot />
    </div>
  );
}
