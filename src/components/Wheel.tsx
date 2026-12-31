import { present } from '../../shared/must';
import { useEffect, useEffectEvent, useImperativeHandle, useRef, type Ref } from 'react';
import { playClack, unlockSound } from '../client/tableSound';
import { REDUCED_MOTION, useMediaQuery } from '../hooks/useMediaQuery';
import {
  brake,
  drumLines,
  easeOut,
  FACES,
  flickSpeed,
  flickStart,
  planSpin,
  spinAt,
  spinEnd,
  spinMs,
  wrap,
  type Spin,
  type Touch,
} from '../utils/wheel';

/** A line on the wheel: a game with its cover, or a player with a coloured mark. */
export interface WheelLine {
  key: string;
  name: string;
  img?: string;
  /** In the cover's place: a short text on a colour. */
  mark?: { text: string; tone: string };
}

export interface WheelHandle {
  spin: () => void;
  /** Brakes a spin early. */
  stop: () => void;
}

/** Degrees between two lines on the drum. */
const STEP = 20;
/** The little turn and back that shows the wheel moves, this long after it opens. */
const NUDGE_AFTER_MS = 700;
const NUDGE_MS = 900;

/** What the wheel is doing. */
type Motion =
  | { kind: 'rest' }
  | { kind: 'drag'; id: number; y: number; from: number; row: number; trail: Touch[] }
  | { kind: 'ease'; from: number; to: number; began: number }
  | { kind: 'nudge'; from: number; began: number }
  | { kind: 'spin'; spin: Spin; began: number; winner: number; instant: boolean };

const artClass = 'size-[calc(var(--row)-14px)] flex-none';
const markClass = `${artClass} flex items-center justify-center text-[22px] font-bold [[hidden]]:hidden`;

/** Writes a line onto one face of the drum. A line with neither cover nor mark gets a plain tile. */
function write(face: HTMLElement, { name, img, mark }: WheelLine) {
  const art = present(face.querySelector('img'));
  const tile = present(face.querySelector('b'));
  art.hidden = !img;
  if (img) art.src = img;
  tile.hidden = Boolean(img);
  tile.textContent = mark?.text ?? '';
  tile.className = `${markClass} ${mark ? `rounded-full ${mark.tone}` : 'rounded-xl bg-bg3'}`;
  present(face.querySelector('span')).textContent = name;
}

/**
 * A drum that clacks a peg past the pointers. Flick it or call `spin()`.
 * A slow drag only turns it. Its owner announces what it lands on.
 */
export default function Wheel({
  lines,
  pick,
  sound,
  onStart,
  onLand,
  ref,
  className = '',
}: {
  lines: readonly WheelLine[];
  /** Which line it lands on, asked as a spin starts. */
  pick: () => number;
  sound: boolean;
  onStart: () => void;
  /** It has landed, with the winning line's picture. `instant`: there was no spin. */
  onLand: (picture: HTMLElement, instant: boolean) => void;
  ref: Ref<WheelHandle>;
  /** Sets --row, a line's height. */
  className?: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const drumRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<WheelHandle>(null);
  useImperativeHandle(
    ref,
    () => ({ spin: () => present(handleRef.current).spin(), stop: () => present(handleRef.current).stop() }),
    [],
  );
  const reduced = useMediaQuery(REDUCED_MOTION);
  // With less motion asked for, or only one line to land on, there is no spin to watch.
  const isStill = useEffectEvent(() => reduced || lines.length === 1);
  const choose = useEffectEvent(() => pick());
  const audible = useEffectEvent(() => sound);
  const started = useEffectEvent(() => onStart());
  const landed = useEffectEvent((picture: HTMLElement, instant: boolean) => onLand(picture, instant));

  // Read as the drum is drawn, so a line renamed mid-spin keeps the drum where it is.
  const lineAt = useEffectEvent((i: number) => present(lines[i]));
  // Only the count rebuilds the drum: a rename redraws it where it is.
  const count = lines.length;
  const redrawRef = useRef<() => void>(null);
  // Only other lines, not other names for them, start the drum over.

  useEffect(() => {
    const box = present(boxRef.current);
    const faces = [...present(drumRef.current).children] as HTMLElement[];
    const flaps = box.querySelectorAll<SVGElement>('[data-flap]');
    const drum = drumLines(Array.from({ length: count }, (_, i) => i));
    const written: string[] = [];
    let motion: Motion = { kind: 'rest' };
    // Where the drum is, the peg last passed, and the pointers' kick, which dies away.
    let p = 0;
    let peg = 0;
    let kick = 0;
    let tilt = 1;
    // The roll is over, and the drum is settling back.
    let rolled = false;
    let was = performance.now();
    let frame: number | null = null;
    let landing: ReturnType<typeof setTimeout> | undefined;

    const draw = () => {
      const mid = Math.round(p);
      for (let place = mid - 5; place <= mid + 5; place++) {
        const k = wrap(place, FACES);
        const face = present(faces[k]);
        const line = lineAt(drum.at(place));
        const holds = `${place}:${line.key}:${line.name}`;
        if (written[k] !== holds) {
          written[k] = holds;
          write(face, line);
        }
        const angle = (place - p) * STEP;
        face.style.transform = `rotateX(${angle}deg) translateZ(var(--r))`;
        face.style.opacity = String(Math.max(0, Math.cos((angle * Math.PI) / 180) * 1.25 - 0.2));
      }
      for (const flap of flaps)
        flap.style.transform = `rotate(${(flap.dataset.flap === 'l' ? 1 : -1) * tilt * kick * 24}deg)`;
    };
    const clack = (speed: number) => {
      if (audible() && !isStill()) playClack(0.45 + 0.55 * Math.min(1, 4 / Math.max(speed, 1)));
    };

    const frameAt = () => {
      frame = null;
      const now = performance.now();
      let speed = 4;
      let settled = false;
      if (motion.kind === 'ease') {
        const u = Math.min(1, (now - motion.began) / 260);
        p = motion.from + (motion.to - motion.from) * easeOut(u);
        if (u >= 1) motion = { kind: 'rest' };
      } else if (motion.kind === 'nudge') {
        const u = Math.min(1, (now - motion.began) / NUDGE_MS);
        p = motion.from - (u < 1 ? 0.45 * Math.sin(u * Math.PI) : 0);
        if (u >= 1) motion = { kind: 'rest' };
      } else if (motion.kind === 'spin') {
        ({ p, settled, speed } = spinAt(motion.spin, now - motion.began));
      }
      const over = Math.round(p);
      kick *= Math.exp(-(now - was) / 70);
      was = now;
      if (over !== peg && !settled) {
        tilt = Math.sign(over - peg);
        kick = 1;
        clack(speed);
      }
      // The peg drops against the pointer as the roll ends.
      if (settled && !rolled) clack(1);
      rolled = settled;
      peg = over;
      draw();
      if (motion.kind !== 'rest' || kick > 0.01) wake();
    };
    const wake = () => {
      frame ??= requestAnimationFrame(frameAt);
    };

    const land = () => {
      if (motion.kind !== 'spin') return;
      const { spin, winner, instant } = motion;
      motion = { kind: 'rest' };
      p = spin.target;
      peg = p;
      kick = 0;
      draw();
      const art = lineAt(winner).img ? 'img' : 'b';
      landed(present(present(faces[wrap(spin.target, FACES)]).querySelector<HTMLElement>(art)), instant);
    };
    const landIn = (ms: number) => {
      clearTimeout(landing);
      landing = setTimeout(land, ms);
    };

    const begin = (velocity?: number) => {
      const winner = choose();
      const still = isStill();
      const spin = still
        ? { at: 0, ms: 1, from: p, target: Math.round(p), dir: 1 as const, pull: false }
        : planSpin(p, spinMs(Math.random), { winner, count }, velocity);
      started();
      drum.aim(p, spin.target, winner);
      motion = { kind: 'spin', spin, began: performance.now(), winner, instant: still };
      was = motion.began;
      landIn(still ? 0 : spinEnd(spin));
      if (!still) wake();
    };
    const idle = () => motion.kind === 'rest' || motion.kind === 'ease' || motion.kind === 'nudge';

    handleRef.current = {
      spin: () => {
        if (!idle()) return;
        clearTimeout(nudge);
        begin();
      },
      stop: () => {
        if (motion.kind !== 'spin') return;
        const { spin, winner } = motion;
        const t = performance.now() - motion.began;
        const from = spinAt(spin, t).p;
        const braked = brake(spin, t, { winner, count }, (target) => drum.allows(from, target, winner));
        if (!braked) return;
        drum.aim(from, braked.target, winner);
        motion = { ...motion, spin: braked };
        landIn(spinEnd(braked) - t);
      },
    };

    const down = (e: PointerEvent) => {
      // The main button alone: a menu would swallow another's release.
      if (e.button !== 0 || !idle()) return;
      clearTimeout(nudge);
      box.setPointerCapture(e.pointerId);
      const row = present(faces[0]).offsetHeight;
      motion = { kind: 'drag', id: e.pointerId, y: e.clientY, from: p, row, trail: [[e.timeStamp, e.clientY]] };
      was = performance.now();
      wake();
    };
    const move = (e: PointerEvent) => {
      if (motion.kind !== 'drag' || e.pointerId !== motion.id) return;
      p = motion.from + (e.clientY - motion.y) / motion.row;
      motion.trail.push([e.timeStamp, e.clientY]);
    };
    const up = (e: PointerEvent) => {
      if (motion.kind !== 'drag' || e.pointerId !== motion.id) return;
      if (audible()) unlockSound();
      const velocity =
        e.type === 'pointerup' ? flickStart(flickSpeed(motion.trail, [e.timeStamp, e.clientY], motion.row)) : null;
      if (velocity === null) {
        // The frames the drag started go on.
        motion = { kind: 'ease', from: p, to: Math.round(p), began: performance.now() };
      } else begin(velocity);
    };
    box.addEventListener('pointerdown', down);
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
    box.addEventListener('lostpointercapture', up);
    redrawRef.current = draw;
    draw();
    const nudge = setTimeout(() => {
      if (isStill()) return;
      motion = { kind: 'nudge', from: p, began: performance.now() };
      was = motion.began;
      wake();
    }, NUDGE_AFTER_MS);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      clearTimeout(landing);
      clearTimeout(nudge);
      box.removeEventListener('pointerdown', down);
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerup', up);
      box.removeEventListener('pointercancel', up);
      box.removeEventListener('lostpointercapture', up);
    };
  }, [count]);

  useEffect(() => {
    for (const { img } of lines) if (img) new Image().src = img;
    present(redrawRef.current)();
  }, [lines]);

  return (
    <div
      ref={boxRef}
      aria-hidden="true"
      className={`relative mx-auto w-full max-w-100 cursor-grab touch-none rounded-[28px] bg-linear-to-b from-gold-card via-gold-edge to-gold-card p-2.5 shadow-(--shadow-card-front) select-none [--r:calc(var(--row)*2.836)] active:cursor-grabbing ${className}`}
      data-lint-name="Wheel"
      data-testid="wheel"
    >
      <div className="relative h-[calc(var(--row)*5.6)] overflow-clip rounded-[20px] bg-surface perspective-[900px]">
        <div
          ref={drumRef}
          className="absolute inset-x-0 top-1/2 h-0 transform-[translateZ(calc(var(--r)*-1))] transform-3d"
        >
          {Array.from({ length: FACES }, (_, i) => (
            <div
              key={i}
              className="absolute inset-x-0 -top-[calc(var(--row)/2)] flex h-(--row) items-center gap-4 border-y border-border bg-surface pr-8 pl-9 text-left will-change-transform backface-hidden max-xs:gap-2 max-xs:pr-7 max-xs:pl-8"
            >
              <img
                alt=""
                decoding="sync"
                draggable={false}
                className={`${artClass} rounded-xl border border-border bg-art-matte object-cover filter-(--art-dim) [[hidden]]:hidden`}
              />
              <b className={markClass} />
              <span className="min-w-0 text-[16px] leading-tight font-semibold text-text max-xs:text-[14px]" />
            </div>
          ))}
        </div>
        {/* The drum's curve: dark at the top and bottom, a gloss a little above the middle. */}
        <span className="pointer-events-none absolute inset-0 bg-(image:--drum-curve) opacity-45 dark:opacity-100" />
        <span className="pointer-events-none absolute inset-0 rounded-[20px] opacity-50 shadow-(--shadow-drum) dark:opacity-100" />
        <span className="pointer-events-none absolute inset-x-0 top-1/2 h-(--row) -translate-y-1/2 border-y-2 border-gold bg-gold/12" />
      </div>
      {(['l', 'r'] as const).map((side) => (
        <svg
          key={side}
          data-flap={side}
          viewBox="0 0 28 28"
          className={`pointer-events-none absolute top-1/2 -mt-3.5 size-7 ${side === 'l' ? 'left-0.5 origin-left' : 'right-0.5 origin-right'}`}
        >
          <path
            d={side === 'l' ? 'M2 3 L26 14 L2 25 Z' : 'M26 3 L2 14 L26 25 Z'}
            className="fill-gold stroke-gold-edge"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </div>
  );
}
