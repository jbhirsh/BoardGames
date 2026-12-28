import type { CSSProperties } from 'react';
import { boxId, DEPTH, dustPile, puffs, specks, type PlacedBox } from '../../utils/shelfLayout';
import { WebLines } from './shelfArt';

// Each by how dusty, from gleaming to never logged. FILM lies over the art, COLOUR is the art's under it,
// and PILE is the dust on top.
const FILM = [0, 0.12, 0.3, 0.44, 0.54];
const COLOUR = [1.08, 0.96, 0.8, 0.66, 0.55];
const SPECKS = [0, 16, 42, 74, 104];
const FLECKS = [0, 3, 8, 15, 22];
const PILE = ['', 'opacity-50', 'opacity-80', 'opacity-90', 'opacity-95'];

const film = (dust: number) => {
  const at = (alpha: number) => `rgba(var(--shelf-dust-rgb), ${alpha})`;
  const a = FILM[dust];
  return `linear-gradient(172deg, ${at(a + 0.22)}, ${at(a)} 34%, ${at(a * 0.85)})`;
};

/** The cloud a tap blows off a box, away from the nearer end of the shelf. */
function DustCloud({ flip }: { flip: boolean }) {
  return (
    <span className={`pointer-events-none absolute inset-0 ${flip ? '-scale-x-100' : ''}`} aria-hidden="true">
      {puffs().map((p) => (
        <span
          key={`${p.x} ${p.y}`}
          className={`absolute animate-dust-puff rounded-full opacity-0 ${p.cloud ? 'bg-radial from-(--shelf-puff) to-transparent to-70%' : 'bg-(--shelf-puff)'}`}
          style={
            {
              left: p.x,
              top: p.y,
              width: p.size,
              height: p.size,
              '--dx': `${p.dx}px`,
              '--dy': `${p.dy}px`,
              animationDuration: `${p.seconds}s`,
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
}

interface Props {
  box: PlacedBox;
  /** "Never logged", "Last played 5 days ago". */
  when: string;
  /** Tapped: the dust is off and its card is open. */
  open: boolean;
  tonight: boolean;
  /** Someone has drawn a face in its dust. */
  smile: boolean;
  /** The dust blows left: the box stands near the shelf's right end. */
  flip: boolean;
  onTap: () => void;
}

/** A game's box standing on the shelf under its dust. A tap blows the dust off and opens its card. */
export default function ShelfBox({ box, when, open, tonight, smile, flip, onTap }: Props) {
  const { item, seed, side, lean } = box;
  const { game, dust } = item;
  const edge = { backgroundColor: game.imgEdge };
  // Off while the card is open; it settles again after.
  const dusting = `transition-opacity duration-800 ${open ? 'opacity-0' : ''}`;
  return (
    <span
      className={`absolute bottom-1.25 block ${open ? 'z-5' : 'z-1'}`}
      style={{ left: box.left + 9, width: side + DEPTH, height: side + DEPTH }}
    >
      <button
        id={boxId(game.slug)}
        type="button"
        aria-label={`${game.name}. ${when}.${tonight ? ' On for tonight.' : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={onTap}
        className={`absolute inset-0 cursor-pointer rounded-sm transition-transform duration-350 before:absolute before:-inset-x-1 before:-bottom-1 before:h-2.25 before:rounded-full before:bg-(--shelf-shade) before:blur-[4px] before:content-[''] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white ${open ? '-translate-y-0.75 scale-107' : ''} ${lean > 0 ? 'origin-bottom-right' : 'origin-bottom-left'}`}
        style={open ? undefined : { rotate: `${lean}deg` }}
      >
        <span
          className="absolute top-0 left-0 h-2 origin-bottom-left -skew-x-45 bg-(--shelf-brass-dark)"
          style={{ width: side, ...edge }}
        >
          <span className="absolute inset-0 bg-white/28" />
        </span>
        <span
          className="absolute top-2 w-2 origin-top-left -skew-y-45 bg-(--shelf-brass-dark)"
          style={{ left: side, height: side, ...edge }}
        >
          <span className="absolute inset-0 bg-(image:--shelf-side)" />
        </span>
        <span
          className="absolute top-2 left-0 overflow-hidden rounded-xs bg-art-matte shadow-(--shadow-shelf-box)"
          style={{ width: side, height: side }}
        >
          {game.img ? (
            <span className="block size-full filter-(--art-dim)">
              <img
                className="size-full object-cover transition-[filter] duration-800"
                src={game.img}
                alt=""
                style={{ filter: `saturate(${open ? COLOUR[0] : COLOUR[dust]})` }}
              />
            </span>
          ) : (
            <span className="block p-1 text-[12px] leading-tight font-bold wrap-anywhere text-black">{game.name}</span>
          )}
          {dust > 0 && (
            <span
              className={`absolute inset-0 ${dusting}`}
              style={{ background: film(dust) }}
              data-lint-ok="buried: Jess 2026-12-27 kept the dusty shelf’s wood, cobwebs and dust layered as built"
            >
              <svg className="absolute inset-0 size-full stroke-(--shelf-speck)" viewBox="0 0 100 100" fill="none">
                <path d={specks(seed, SPECKS[dust])} strokeWidth="1.1" strokeLinecap="round" />
                <path
                  className="opacity-75"
                  d={specks(seed + 40, FLECKS[dust])}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                {dust >= 3 && (
                  <g className="stroke-(--shelf-box-web)">
                    <WebLines size={dust === 4 ? 42 : 34} width={1.5} />
                  </g>
                )}
                {dust === 4 && (
                  <g className="stroke-(--shelf-box-web)" transform="rotate(180 50 50)">
                    <WebLines size={3400 / side} width={1.7} />
                  </g>
                )}
                {smile && (
                  <path
                    className="stroke-(--shelf-smear)"
                    d="M36 58v9M52 57v9M29 76c7 13 26 14 35-2"
                    strokeWidth="5"
                    strokeLinecap="round"
                  />
                )}
              </svg>
            </span>
          )}
          {(dust === 0 || open) && <span className="absolute inset-0 bg-(image:--shelf-sheen)" />}
          <span className="absolute inset-0 rounded-xs shadow-(--shadow-shelf-face)" />
        </span>
        {dust > 0 && (
          <span
            className={`absolute inset-0 ${dusting}`}
            data-lint-ok="buried: Jess 2026-12-27 kept the dusty shelf’s wood, cobwebs and dust layered as built"
          >
            <svg
              className={`absolute -top-0.75 left-0 h-4.25 w-full fill-(--shelf-dust) ${PILE[dust]}`}
              viewBox="0 0 100 17"
              preserveAspectRatio="none"
            >
              <path d={dustPile(seed, dust)} />
            </svg>
          </span>
        )}
        {(dust === 0 || open) && (
          <svg
            className="absolute -top-0.75 -right-px size-5.5 animate-twinkle fill-(--shelf-gleam) stroke-(--shelf-gleam-line)"
            viewBox="0 0 22 22"
            strokeWidth=".6"
            style={{ animationDelay: `${(seed % 5) * 0.9}s` }}
          >
            <path d="M11 0c.8 6.5 3 9.5 11 11-8 1.5-10.2 4.5-11 11C10.2 15.5 8 12.5 0 11 8 9.5 10.2 6.5 11 0z" />
          </svg>
        )}
        {tonight && (
          <svg className="absolute top-1.5 -left-0.5 h-7.5 w-4.5" viewBox="0 0 18 30">
            <path className="fill-blue-fill" d="M0 0h18v29l-9-6-9 6z" />
            <path
              className="fill-none stroke-on-fill"
              d="M5 11l3 3 5-6"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </button>
      {open && dust > 0 && <DustCloud flip={flip} />}
    </span>
  );
}
