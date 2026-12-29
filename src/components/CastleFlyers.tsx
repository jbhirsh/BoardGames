/** The owl's wing at the top, level and bottom of its beat. */
const UP = 'M7-2C6-16 1-28-7-37L-11-33L-13-35L-14-29C-16-19-12-8-9 0Z';
const LEVEL = 'M7-2C1-8-13-13-31-11L-27-8L-31-6L-24-5C-18-2-13 0-9 0Z';
const DOWN = 'M7-2C8 8 4 19-4 28L-7 23L-10 25L-10 19C-13 12-11 6-9 0Z';
/** Four beats, then a glide. */
const BEAT = [UP, DOWN, UP, DOWN, UP, LEVEL, LEVEL, UP].join(';');
const EASE = '.45 0 .55 1';
const CAPE = 'M9-15C1-18-8-12-16-14C-23-16-28-11-37-13C-32-10-33-7-37-4C-28-5-25-2-19-2C-12-3-7 0-1 0L5-6Z';
const CAPE_LIFTED = 'M9-15C1-20-8-17-15-20C-22-23-29-17-36-21C-32-16-34-13-38-11C-29-10-27-7-21-6C-14-5-8 0-1 0L5-6Z';

/** One of the owl's wings, beating by changing shape. */
function Wing({ className, shift }: { className: string; shift: number }) {
  return (
    <path className={className} transform={`translate(${shift} 0)`} d={UP}>
      <animate
        attributeName="d"
        dur="4.5s"
        repeatCount="indefinite"
        keyTimes="0;.09;.18;.27;.36;.48;.9;1"
        calcMode="spline"
        keySplines={Array(7).fill(EASE).join(';')}
        values={BEAT}
      />
    </path>
  );
}

/**
 * A barn owl with a letter and a witch on a broom, in front of everything. The owl is nearly always up. Their motion
 * is SVG's own, past the reduced-motion styles, so the castle leaves them out then.
 */
export default function CastleFlyers() {
  return (
    <g className="pointer-events-none">
      <g>
        <g transform="scale(.75)">
          <Wing className="fill-castle-owl-far" shift={5} />
          <path
            className="fill-castle-owl-body"
            d="M17-3C17-9 9-10 5-6C-2-6-11-3-17 0L-27 0L-26 3L-28 6L-16 5C-8 8 3 8 10 4C14 3 17 1 17-3Z"
          />
          <ellipse className="fill-castle-owl-face" cx="12.5" cy="-3.5" rx="3.8" ry="4.2" />
          <circle className="fill-castle-owl-eye" cx="13.5" cy="-4" r="1" />
          <path className="fill-castle-owl-beak" d="M16-3l2.5 2-3 .5z" />
          <path className="stroke-castle-owl-beak" d="M0 7l-1 5M4 7v5" strokeWidth=".8" />
          <g transform="rotate(-8 2 16)">
            <rect className="fill-castle-letter" x="-5" y="12" width="13" height="8" rx=".8" />
            <path className="fill-none stroke-castle-letter-fold" d="M-5 12.5l6.5 4.5 6.5-4.5" strokeWidth=".6" />
            <circle className="fill-castle-stamp stroke-castle-stamp-edge" cx="1.5" cy="17" r="3" strokeWidth=".7" />
            <path className="stroke-castle-stamp-mark" d="M.4 15.5v3M2.6 15.5v3M.4 17h2.2" strokeWidth=".6" />
          </g>
          <Wing className="fill-castle-owl-near" shift={0} />
        </g>
        <animateMotion
          dur="19s"
          begin="-5s"
          repeatCount="indefinite"
          calcMode="linear"
          keyPoints="0;1;1"
          keyTimes="0;.93;1"
          path="M-44 132C60 66 190 124 414 56"
        />
      </g>
      <g>
        <g
          className="fill-castle-rider stroke-castle-rim"
          strokeWidth=".45"
          strokeLinejoin="round"
          transform="scale(.6)"
        >
          <path d={CAPE}>
            <animate
              attributeName="d"
              dur="1.8s"
              repeatCount="indefinite"
              calcMode="spline"
              keyTimes="0;.5;1"
              keySplines={`${EASE};${EASE}`}
              values={`${CAPE};${CAPE_LIFTED};${CAPE}`}
            />
          </path>
          {/* The broom: its twigs, handle and binding. */}
          <path
            className="fill-castle-twigs stroke-castle-timber"
            d="M-21 2C-29-3-37-4-50-6L-43-1L-52 1L-43 3L-50 9L-41 7L-45 13C-35 12-27 8-21 6Z"
          />
          <path
            className="fill-none stroke-castle-timber"
            d="M-22 4.5L22-2C28-3 31-6 34-8"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path className="fill-none stroke-castle-slit" d="M-23 1.5l1 6M-19.5 1l1 6" strokeWidth=".9" />
          {/* A boot, the robe, hair, a face in profile and the arm on the handle. */}
          <path d="M-5 1C0 0 6 0 10 3L11 9C14 10 17 10 20 8C20 12 17 13.5 13 13.5L7 13L6 7C2 6-2 6-6 5Z" />
          <path d="M-8 4C-7-6-1-13 6-16C10-18 14-15 13-11C11-7 9-3 8 1C3 2-3 3-8 4Z" />
          <path d="M10-21C4-22 0-18-7-20C-3-18-3-15-8-14C-1-14 3-15 9-15Z" />
          <path d="M9-21C12-23 16-22 16.5-20L19.5-18.5L16.5-17.5C17-16 16-14.5 14-14.5C11-14.5 9-17 9-21Z" />
          <path d="M7-13C11-12 14-8 17-5C19-5.5 21-4 20-2C18-.5 16-1 15-2C12-4 8-7 5-9Z" />
          {/* The hat: its brim, crooked crown and band. */}
          <path d="M5-21C10-24 17-25.5 22-24C18-21.5 10-20 5-21Z" />
          <path d="M8.5-22.5C9.5-27 10-30 9-33C6-34 2-33-1-30C2-36 7-39 12-37C14-33 15.5-28 17.5-24.5Z" />
          <path className="fill-none stroke-castle-red" d="M9-24.5c2.5-.3 5-.8 7.5-1.7" strokeWidth="1.6" />
        </g>
        <animateMotion
          dur="34s"
          begin="-17s"
          repeatCount="indefinite"
          rotate="auto"
          calcMode="linear"
          keyPoints="0;1;1"
          keyTimes="0;.4;1"
          path="M-60 104C60 40 230 22 440 62"
        />
      </g>
    </g>
  );
}
