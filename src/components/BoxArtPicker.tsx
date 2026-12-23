import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { fetchCovers, type BoxArtCover, type BoxArtPick } from '../client/adminApi';
import {
  FILL_ZOOM,
  MOVE_STEP,
  ZOOM_STEP,
  canMove,
  maxZoom,
  moved,
  placement,
  tidy,
  zoomed,
  type Place,
} from '../utils/boxArtPlacement';
import Notice from './Notice';
import PickerSheet from './PickerSheet';
import { tapTargetClass } from './sharedClasses';

/**
 * The owner's choice of a game's box art (#408): a strip of the English
 * editions BoardGameGeek lists for it, then a square preview to frame the
 * chosen cover in, as the server will cut it (api/_lib/coverArt.ts, by the
 * rule in utils/boxArtPlacement.ts). Drag the preview to move the cover, or
 * use the arrow keys; − and + (or the +/- keys) zoom from the whole cover with
 * a border, through filling the square, to twice that. Nothing is picked until
 * the owner picks: without a pick the game keeps today's art, and `onChange`
 * says null. A cover that can't be listed (none, or BoardGameGeek not
 * answering) says so and leaves the form as it was.
 *
 * The border's colour is the cover's own outer ring, which the server reads
 * when it cuts (the browser can't read a cross-origin picture's pixels), so
 * the preview shows a neutral tone and says so.
 */

type Covers = { kind: 'loading' } | { kind: 'ready'; covers: BoxArtCover[] } | { kind: 'none' } | { kind: 'failed' };

/** Where a cover starts: filling the square, its top kept on a tall one so a title along it survives. */
const start = (width: number, height: number): Place => ({
  zoom: FILL_ZOOM,
  x: 0.5,
  y: height > width * 1.15 ? 0.2 : 0.5,
});

const label = (c: BoxArtCover) => (c.year === undefined ? c.name : `${c.name} (${c.year})`);

const roundButtonClass = `flex size-6 cursor-pointer items-center justify-center rounded-[50%] bg-scrim/70 text-[14px] leading-none text-on-fill hover:not-disabled:bg-scrim/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default disabled:opacity-40 ${tapTargetClass}`;

/** Small marks that stand in for words on the picker: the owner reads them at a glance. */
const markProps = { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, className: 'size-3.5' } as const;
const stroke = { stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const MoveMark = () => (
  <svg {...markProps}>
    <path
      d="M8 2v12M2 8h12M8 2L6.2 3.8M8 2l1.8 1.8M8 14l-1.8-1.8M8 14l1.8-1.8M2 8l1.8-1.8M2 8l1.8 1.8M14 8l-1.8-1.8M14 8l-1.8 1.8"
      {...stroke}
    />
  </svg>
);
const CloseMark = () => (
  <svg {...markProps}>
    <path d="M4 4l8 8M12 4l-8 8" {...stroke} />
  </svg>
);
const HomeMark = () => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-2.5">
    <path d="M2.5 7.5L8 3l5.5 4.5M4 6.7V13h8V6.7" {...stroke} />
  </svg>
);

interface Props {
  /** The game's BoardGameGeek entry; nothing renders without one. */
  bggId: number | undefined;
  name: string;
  /** The pick as it stands: null until a cover is picked, and again if it is cleared. */
  onChange: (pick: BoxArtPick | null) => void;
  /** Whether the sheet is showing; the pick outlives it, so closing the sheet keeps the choice. */
  open: boolean;
  onClose: () => void;
  /** The picked cover's picture, for the form's match card to show; null without a pick. */
  onCover?: (thumbnail: string | null) => void;
}

/** One game's picker, started over (its covers, its pick) whenever the game's entry changes. */
export default function BoxArtPicker(props: Props) {
  return props.bggId === undefined ? null : <Picker key={props.bggId} {...props} bggId={props.bggId} />;
}

function Picker({ bggId, name, onChange, open, onClose, onCover }: Props & { bggId: number }) {
  const [covers, setCovers] = useState<Covers>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<BoxArtCover | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [place, setPlace] = useState<Place>({ zoom: FILL_ZOOM, x: 0.5, y: 0.5 });
  const uid = useId();
  // Which cover the placement was last set for: reopening the sheet remounts the preview, whose
  // load must not put a framed cover back to its start.
  const placedFor = useRef<number | null>(null);
  const onCoverRef = useRef(onCover);
  useEffect(() => {
    onCoverRef.current = onCover;
  });
  const drag = useRef<{ x: number; y: number; place: Place } | null>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    const controller = new AbortController();
    void fetchCovers(bggId, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (!result.ok) setCovers({ kind: 'failed' });
      else if (result.data.outcome === 'found') setCovers({ kind: 'ready', covers: result.data.covers });
      else if (result.data.outcome === 'none') setCovers({ kind: 'none' });
      else setCovers({ kind: 'failed' });
    });
    return () => controller.abort();
  }, [bggId, attempt]);

  useEffect(() => {
    // Nothing is reported until the picture's size is known and the start placement is set: until
    // then the owner can't see the frame, so a save must not send one.
    onChangeRef.current(selected && size ? { imageId: selected.imageId, ...tidy(place) } : null);
  }, [selected, size, place]);

  useEffect(() => {
    onCoverRef.current?.(selected ? selected.thumbnail : null);
  }, [selected]);

  const choose = useCallback((cover: BoxArtCover) => {
    placedFor.current = null;
    setSelected(cover);
    setSize(null);
  }, []);

  const retry = () => {
    setCovers({ kind: 'loading' });
    setAttempt((n) => n + 1);
  };
  const frame = size ? placement(size.width, size.height, place, 1) : null;
  const zoomBy = (by: number) => size && setPlace((p) => zoomed(size.width, size.height, p, by));
  const moveBy = (dx: number, dy: number) => size && setPlace((p) => moved(size.width, size.height, p, dx, dy));

  const onKeyDown = (e: KeyboardEvent) => {
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-MOVE_STEP, 0],
      ArrowRight: [MOVE_STEP, 0],
      ArrowUp: [0, -MOVE_STEP],
      ArrowDown: [0, MOVE_STEP],
    };
    const arrow = arrows[e.key];
    if (arrow) moveBy(arrow[0], arrow[1]);
    else if (e.key === '+' || e.key === '=') zoomBy(ZOOM_STEP);
    else if (e.key === '-' || e.key === '_') zoomBy(-ZOOM_STEP);
    else return;
    e.preventDefault();
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!size) return;
    drag.current = { x: e.clientX, y: e.clientY, place };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const from = drag.current;
    if (!from || !size) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    setPlace(
      moved(size.width, size.height, from.place, (e.clientX - from.x) / box.width, (e.clientY - from.y) / box.height),
    );
  };
  const onPointerEnd = () => {
    drag.current = null;
  };

  // The scale as a share of filling the square, which is what the owner sees change.
  const percent =
    size && frame
      ? Math.round((frame.width / placement(size.width, size.height, { ...place, zoom: FILL_ZOOM }, 1).width) * 100)
      : 100;
  const movable = size ? canMove(size.width, size.height, place) : false;

  if (!open) return null;
  return (
    <PickerSheet title="Box art" onClose={onClose}>
      {covers.kind === 'loading' && (
        <div role="status">
          <div className="-mx-2 flex gap-2 overflow-hidden p-2" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-14 max-w-10.5 min-w-0 flex-1 animate-pulse rounded-md bg-bg3 motion-reduce:animate-none"
              />
            ))}
          </div>
          <span className="sr-only">Looking up the covers…</span>
        </div>
      )}
      {covers.kind === 'none' && (
        <Notice tone="info" live={false}>
          No English covers on BoardGameGeek, so {name} keeps its main image.
        </Notice>
      )}
      {covers.kind === 'failed' && (
        <Notice tone="warning" live={false} action={{ label: 'Try again', onClick: retry }}>
          BoardGameGeek didn&rsquo;t answer.
        </Notice>
      )}
      {covers.kind === 'ready' && (
        <>
          <div
            className="-mx-2 flex gap-2 overflow-x-auto p-2 pb-2.5"
            role="radiogroup"
            aria-label={`Box art for ${name}`}
          >
            {covers.covers.map((cover) => (
              <label key={cover.imageId} className="relative flex-none cursor-pointer" title={label(cover)}>
                <input
                  type="radio"
                  className="peer absolute top-0 left-[min(0px,calc(50%-22px))] z-1 m-0 h-full w-[max(100%,44px)] cursor-pointer opacity-0"
                  name={`${uid}-cover`}
                  checked={selected?.imageId === cover.imageId}
                  onChange={() => choose(cover)}
                  aria-label={cover.main ? `${label(cover)}, the main image` : label(cover)}
                />
                <img
                  className="pointer-events-none h-14 w-auto min-w-8 rounded-md border-2 border-transparent bg-art-matte object-contain filter-(--art-dim) peer-checked:border-blue peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue"
                  src={cover.thumbnail}
                  alt=""
                  height={56}
                  loading="lazy"
                />
                {cover.main && (
                  <span
                    className="pointer-events-none absolute bottom-1 left-1 flex size-4.5 items-center justify-center rounded-full bg-scrim/70 text-on-fill"
                    title="The game's main image"
                  >
                    <HomeMark />
                  </span>
                )}
              </label>
            ))}
          </div>
          {selected && (
            <div className="mt-1 flex justify-center">
              <div className="relative flex-none">
                <div
                  className="relative size-36 touch-none overflow-hidden rounded-lg bg-bg3 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-blue sm:size-40"
                  role="slider"
                  tabIndex={0}
                  aria-label={`Frame the box art for ${name}`}
                  aria-valuemin={0}
                  aria-valuemax={size ? Math.round(maxZoom(size.width, size.height) * 100) : 100}
                  aria-valuenow={Math.round(place.zoom * 100)}
                  aria-valuetext={`Zoom ${percent}% of filling the square${movable ? '; arrow keys move the cover' : ''}`}
                  onKeyDown={onKeyDown}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerEnd}
                  onPointerCancel={onPointerEnd}
                >
                  <img
                    key={selected.imageId}
                    className="pointer-events-none absolute max-w-none filter-(--art-dim) select-none"
                    style={
                      frame
                        ? {
                            width: `${frame.width * 100}%`,
                            height: `${frame.height * 100}%`,
                            left: `${frame.left * 100}%`,
                            top: `${frame.top * 100}%`,
                          }
                        : { visibility: 'hidden' }
                    }
                    src={selected.thumbnail}
                    alt=""
                    draggable={false}
                    data-lint-ok="buried: Jess 2026-12-22 accepted the framing buttons sitting on the picture; hidden-part: the frame cuts the picture on purpose, accepted the same day"
                    onLoad={(e) => {
                      const { naturalWidth: width, naturalHeight: height } = e.currentTarget;
                      if (width === 0 || height === 0) return;
                      setSize({ width, height });
                      if (placedFor.current === selected.imageId) return;
                      placedFor.current = selected.imageId;
                      setPlace(start(width, height));
                    }}
                  />
                </div>
                <span className="pointer-events-none absolute top-2 left-2 flex size-6 items-center justify-center rounded-full bg-scrim/55 text-on-fill">
                  <MoveMark />
                </span>
                <span className="absolute top-2 right-2">
                  <button
                    type="button"
                    className={roundButtonClass}
                    aria-label="Clear pick"
                    onClick={() => {
                      placedFor.current = null;
                      setSelected(null);
                    }}
                  >
                    <CloseMark />
                  </button>
                </span>
                <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-6">
                  <button
                    type="button"
                    className={`${roundButtonClass} pb-0.5`}
                    aria-label="Zoom out"
                    disabled={!size || place.zoom <= 0}
                    onClick={() => zoomBy(-ZOOM_STEP)}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className={`${roundButtonClass} pb-0.5`}
                    aria-label="Zoom in"
                    disabled={!size || place.zoom >= maxZoom(size.width, size.height)}
                    onClick={() => zoomBy(ZOOM_STEP)}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </PickerSheet>
  );
}
