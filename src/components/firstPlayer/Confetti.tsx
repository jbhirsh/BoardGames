import { TEAM_COLOURS } from '../timerClasses';

const PIECES = 56;

/**
 * Confetti from a point of its `relative overflow-hidden` panel when a pick lands. Team colors;
 * motion derives from piece number, needing no randomness. `x`, `y`: CSS lengths from the nearest
 * positioned ancestor. Decorative; reduced motion ends animations invisibly.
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
