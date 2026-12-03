import { TEAM_COLOURS } from '../timerClasses';

const PIECES = 56;

/**
 * A burst of confetti from one point of the panel it sits in (the panel is
 * `relative overflow-hidden`), for a pick that has landed: the winner's
 * slice, finger, card or the potato. A ring spreads out from the point,
 * and the pieces fan upward and outward, then fall. Its pieces take the
 * team colours, and their directions, speeds and spin come from their
 * number alone, so it is the same each time and needs no chance. `x` and
 * `y` are CSS lengths from the top left of the nearest positioned
 * ancestor. Decoration only: the result is in words beside it. With
 * reduced motion the global rule ends every animation at once, with the
 * burst invisible.
 */
export default function Confetti({ x = '50%', y = '50%' }: { x?: string; y?: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute size-0" style={{ left: x, top: y }}>
      <span className="absolute -top-5 -left-5 size-10 animate-confetti-ring rounded-full border-4 border-text" />
      {Array.from({ length: PIECES }, (_, i) => {
        // Spread over the upper half-circle, with a few thrown sideways and down.
        const angle = ((-170 + ((i * 47) % 160) + (i % 3) * 7) * Math.PI) / 180;
        const speed = 110 + ((i * 61) % 170);
        const dx = Math.round(Math.cos(angle) * speed * 1.4);
        const up = Math.round(Math.sin(angle) * speed);
        return (
          <span
            key={i}
            className={`absolute top-0 left-0 block animate-confetti ${i % 4 === 0 ? 'size-2.5 rounded-full' : 'h-3 w-2 rounded-xs'} ${TEAM_COLOURS[i % TEAM_COLOURS.length]}`}
            style={
              {
                animationDelay: `${(i * 13) % 120}ms`,
                '--dx': `${dx}px`,
                '--up': `${up}px`,
                '--fall': `${up + 300 + ((i * 37) % 160)}px`,
                '--turn': `${180 + ((i * 71) % 540)}deg`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </div>
  );
}
