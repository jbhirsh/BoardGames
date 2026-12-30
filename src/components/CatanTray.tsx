import type { LiveAward, LivePiece, LiveSpec, PieceShape } from '../data/pads';
import { blocked, canTakeBack, liveTotal, step, toggle, type LiveGame } from '../utils/livePad';
import { seatStyle } from './catanLook';
import { ScoreIcon } from './ScoreIcons';
import { must } from '../../shared/must.ts';

/** Each model's outline, its shaded side and the mark on it, in a 48 by 48 box. */
const SHAPES: Readonly<Record<PieceShape, { body: string; shade: string; mark: string }>> = {
  house: { body: 'M8 42V22L24 7l16 15v20z', shade: 'M24 7l16 15v20H31V22z', mark: 'M17 42V31h7v11z' },
  city: { body: 'M5 42V17L15 6l10 11v8h18v17z', shade: 'M15 6l10 11v25h-5V17z', mark: 'M10 23h5v6h-5zm20 8h5v5h-5z' },
  card: {
    body: 'M12 4h24a3 3 0 0 1 3 3v34a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z',
    shade: 'M9 38h30v3a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3z',
    mark: 'm24 12 3.2 6.6 7.3 1-5.3 5.1 1.3 7.2-6.5-3.4-6.5 3.4 1.3-7.2-5.3-5.1 7.3-1z',
  },
  tower: {
    body: 'M10 42V12h6v5h5v-5h6v5h5v-5h6v30z',
    shade: 'M27 12h0v30h11V12h-6v5h-5z',
    mark: 'M20 42V30a4 4 0 0 1 8 0v12z',
  },
  shield: {
    body: 'M24 4l17 6v12c0 11-7 18-17 22C14 40 7 33 7 22V10z',
    shade: 'M24 4l17 6v12c0 11-7 18-17 22z',
    mark: 'M22 14h4v7h7v4h-7v10h-4V25h-7v-4h7z',
  },
  scroll: {
    body: 'M10 7h24a5 5 0 0 1 5 5v29H15a5 5 0 0 1-5-5z',
    shade: 'M34 7a5 5 0 0 1 5 5v29h-6z',
    mark: 'M16 15h14v3H16zm0 8h14v3H16zm0 8h9v3h-9z',
  },
};

const roundClass =
  'grid h-11 w-12 flex-none cursor-pointer place-items-center text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue disabled:cursor-default disabled:text-text3/40';

function Sign({ d }: { d: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

/** One piece: its model, which adds one, with the player's count and a way to take one back. */
function Tile({
  piece,
  name,
  count,
  why,
  onAdd,
  onRemove,
}: {
  piece: LivePiece;
  name: string;
  count: number;
  why: string | null;
  onAdd: () => void;
  onRemove?: () => void;
}) {
  const shape = SHAPES[piece.shape];
  return (
    <div className="flex flex-col overflow-hidden rounded-panel bg-bg2">
      <button
        type="button"
        className="relative min-h-28 flex-1 cursor-pointer px-1 pt-2 pb-1 text-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue disabled:cursor-default"
        disabled={why !== null}
        onClick={onAdd}
      >
        <svg
          viewBox="0 0 48 48"
          className={`mx-auto mb-1 size-11.5 ${why === null ? '' : 'opacity-45'}`}
          aria-hidden="true"
        >
          <path d={shape.body} className="fill-(--pc) stroke-(--pc-edge)" strokeWidth="2" strokeLinejoin="round" />
          <path d={shape.shade} className="fill-scrim/22" />
          <path d={shape.mark} className="fill-(--pc-ink)" />
        </svg>
        {why === null && (
          <span className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-blue-fill text-on-fill">
            <Sign d="M8 2v12M2 8h12" />
          </span>
        )}
        <span className="block text-[14px] font-semibold text-text">{piece.label}</span>{' '}
        <span className="block text-[12px] leading-4 text-text2">{why ?? piece.note}</span>{' '}
        {/* Read after what's on the button, so its name still starts with the words you see. */}
        <span className="sr-only">
          Add a {piece.one} for {name}
        </span>
      </button>
      <div className="flex items-center border-t border-border">
        <button
          type="button"
          className={roundClass}
          aria-label={`Remove a ${piece.one} from ${name}`}
          disabled={!onRemove}
          onClick={onRemove}
        >
          <Sign d="M2 8h12" />
        </button>
        <span className="flex-1 pr-3 text-right text-[14px] text-text2 tabular-nums">
          <b className="text-[16px] text-text">{count}</b> of {piece.max}
        </span>
      </div>
    </div>
  );
}

/** The chosen player's tray: what they can build or claim, each step named for Undo. */
export default function CatanTray({
  spec,
  game,
  names,
  colors,
  player,
  onChange,
  undo,
}: {
  spec: LiveSpec;
  game: LiveGame;
  names: readonly string[];
  colors: readonly number[];
  player: number;
  onChange: (next: LiveGame, did: string) => void;
  /** The last step, and the way back. */
  undo: { text: string; run: () => void } | null;
}) {
  const name = names[player];
  const claim = (award: LiveAward) => {
    const holder = game.held[award.id];
    let did = `${name} claimed ${award.label}`;
    if (holder === player) did = `${name} lost ${award.label}`;
    else if (holder !== undefined) did = `${name} took ${award.label} from ${names[holder]}`;
    onChange(toggle(game, player, award), did);
  };
  return (
    <section
      className="mt-3 overflow-hidden rounded-panel border border-border bg-surface"
      style={seatStyle(must(colors[player]))}
      aria-label={`${name}’s points`}
    >
      <div className="flex min-h-10.5 items-center justify-between gap-3 border-b border-(--pc-edge) bg-(--pc) px-4 py-2 text-(--pc-ink)">
        <h2 className="min-w-0 text-[16px] font-bold wrap-anywhere">{name} just…</h2>
        <span className="flex-none text-[14px] font-semibold">
          {liveTotal(spec, game, player)} of {spec.target}
        </span>
      </div>
      <div className="flex flex-col gap-2 px-4 pt-2.5 pb-3.5">
        <div className="grid grid-cols-3 gap-2">
          {spec.pieces.map((piece) => (
            <Tile
              key={piece.id}
              piece={piece}
              name={must(name)}
              count={must(must(game.hands[player])[piece.id])}
              why={blocked(spec, game, player, piece)}
              onAdd={() => onChange(step(game, player, piece, 1), `${name} ${piece.added}`)}
              onRemove={
                canTakeBack(spec, game, player, piece)
                  ? () => onChange(step(game, player, piece, -1), `${name} ${piece.removed}`)
                  : undefined
              }
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {spec.awards.map((award) => {
            const holder = game.held[award.id];
            const mine = holder === player;
            let sub = `${award.note}, ${award.points}`;
            if (mine) sub = `Held, ${award.points}`;
            else if (holder !== undefined) sub = `Take from ${names[holder]}`;
            return (
              <button
                key={award.id}
                type="button"
                className={`flex min-h-15 cursor-pointer items-center gap-2 rounded-panel border px-2.5 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${mine ? 'active border-(--pc-edge) bg-(--pc) text-(--pc-ink)' : 'border-border2 bg-surface text-text'}`}
                aria-pressed={mine}
                onClick={() => claim(award)}
              >
                <ScoreIcon kind={award.icon} className="size-6 flex-none" />
                <span className="min-w-0">
                  <span className="block text-[14px] font-semibold">{award.label}</span>
                  <span className={`block text-[12px] ${mine ? '' : 'text-text2'}`}>{sub}</span>
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className={`flex min-h-11 w-full cursor-pointer items-center justify-center rounded-control px-3 py-2 text-[14px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default ${undo ? 'bg-blue-tint/8 text-blue' : 'text-text2'}`}
          disabled={!undo}
          onClick={undo?.run}
        >
          <span aria-live="polite" className="min-w-0 wrap-anywhere">
            {undo ? `Undo: ${undo.text}` : 'Nothing to undo yet'}
          </span>
        </button>
      </div>
    </section>
  );
}
