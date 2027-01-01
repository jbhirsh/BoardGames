// The Hogwarts campaign's castle, all original line art. By the owner's decision, none of it is a character, crest or emblem
// of the books. The drawing's box is 370 by 384, and it is night in both themes.

/** An arched window's outline, `w` wide and `h` tall, its top at `top`. */
export const arch = (cx: number, top: number, w: number, h: number): string =>
  `M${cx - w / 2} ${top + h}V${top + w / 2}A${w / 2} ${w / 2} 0 0 1 ${cx + w / 2} ${top + w / 2}V${top + h}Z`;

/** Where each game's window stands, Game 1 to Game 7: its middle and its top. */
export const GAME_WINDOWS: readonly { cx: number; top: number }[] = [
  { cx: 55, top: 262 },
  { cx: 99, top: 226 },
  { cx: 143, top: 190 },
  { cx: 203, top: 258 },
  { cx: 266, top: 218 },
  { cx: 311, top: 248 },
  { cx: 204, top: 134 },
];

/** The pinpoint stars: x, y, radius, tint (white, blue, warm), opacity, and its twinkle's pace, or -1 for none. */
export const STARS: readonly (readonly [number, number, number, number, number, number])[] = [
  [120.9, 13.5, 0.45, 0, 0.74, 0],
  [37.3, 107.6, 0.75, 0, 0.27, -1],
  [160.8, 5.8, 0.28, 1, 0.29, -1],
  [208.8, 242, 0.44, 2, 0.82, -1],
  [213.1, 57.4, 0.86, 0, 0.58, -1],
  [51.5, 62.7, 0.38, 2, 0.44, -1],
  [300.1, 17.3, 0.4, 0, 0.47, 1],
  [202.4, 5.4, 0.28, 0, 0.55, -1],
  [196.5, 173.7, 0.34, 1, 0.47, -1],
  [93.4, 17.2, 0.57, 0, 0.59, -1],
  [194.2, 211.8, 0.52, 0, 0.62, -1],
  [29.6, 86.9, 0.28, 0, 0.34, -1],
  [181, 4.1, 0.46, 2, 0.59, 2],
  [256.1, 111.2, 0.4, 1, 0.29, -1],
  [37.1, 31.3, 0.49, 0, 0.29, -1],
  [258.3, 128, 0.89, 1, 0.42, -1],
  [143.4, 135.2, 0.28, 1, 0.46, -1],
  [225.4, 81.9, 0.29, 0, 0.33, 3],
  [93.1, 56.1, 0.69, 0, 0.35, -1],
  [149.2, 32.7, 0.28, 1, 0.77, -1],
  [104.3, 61.8, 0.31, 1, 0.82, -1],
  [57.9, 16.7, 0.29, 0, 0.26, -1],
  [105.6, 12.9, 0.37, 2, 0.59, 4],
  [349.9, 142.6, 0.36, 2, 0.64, -1],
  [272.3, 72.1, 0.69, 2, 0.49, -1],
  [148.2, 8.5, 0.44, 0, 0.36, -1],
  [361.4, 68, 0.28, 2, 0.28, -1],
  [3.1, 13.6, 0.28, 0, 0.62, -1],
  [28.6, 21.1, 0.31, 0, 0.82, 0],
  [222.2, 76.7, 0.28, 1, 0.85, -1],
  [172.6, 79.3, 0.28, 0, 0.7, -1],
  [272.5, 77.9, 0.49, 2, 0.26, -1],
  [349.2, 91.5, 0.28, 2, 0.8, -1],
  [279, 36.5, 0.44, 0, 0.67, -1],
  [98, 50.6, 0.28, 0, 0.57, 1],
  [84.2, 186.7, 0.87, 0, 0.73, -1],
  [300.9, 160, 0.29, 2, 0.55, -1],
  [269.1, 260.4, 0.59, 1, 0.41, -1],
  [255.1, 245.9, 0.34, 0, 0.82, -1],
  [135.7, 23, 0.29, 0, 0.45, 2],
  [178.7, 258.5, 0.42, 0, 0.54, -1],
  [240.7, 182.2, 0.28, 0, 0.8, -1],
  [287.8, 163.7, 0.35, 0, 0.51, -1],
  [234.4, 7.1, 0.81, 1, 0.53, -1],
  [273.6, 7, 0.28, 0, 0.27, -1],
  [218.1, 74.4, 0.45, 2, 0.75, 3],
  [359.8, 131.4, 0.31, 2, 0.58, -1],
  [10.8, 182, 0.52, 0, 0.57, -1],
  [320.3, 192.4, 0.29, 0, 0.38, -1],
  [185.4, 168.7, 0.3, 2, 0.5, -1],
  [50.7, 226.2, 0.31, 1, 0.65, 4],
  [299.7, 88.3, 0.63, 2, 0.33, -1],
  [58.3, 86.6, 0.69, 0, 0.62, -1],
  [285.5, 13.4, 0.28, 2, 0.69, -1],
  [205.6, 42, 0.37, 2, 0.54, -1],
  [285.6, 215.1, 0.28, 0, 0.42, -1],
  [284.1, 85.8, 0.39, 0, 0.52, 0],
  [226, 85.2, 0.36, 0, 0.52, -1],
  [197.1, 77.7, 0.8, 2, 0.78, -1],
  [346, 29.5, 0.39, 0, 0.75, -1],
  [52.9, 10.3, 0.33, 0, 0.65, -1],
  [158.9, 21.9, 0.3, 0, 0.79, -1],
  [59.2, 151.5, 0.46, 0, 0.4, 1],
  [53, 75, 0.54, 0, 0.49, -1],
  [180.4, 260.5, 0.64, 0, 0.67, -1],
  [364.8, 59.1, 0.33, 0, 0.44, -1],
  [265.9, 3.3, 0.39, 1, 0.67, -1],
  [142.9, 88.5, 0.3, 0, 0.32, -1],
  [337.4, 24.3, 0.7, 0, 0.41, 2],
  [17.4, 174.4, 0.29, 0, 0.74, -1],
  [312.2, 137.6, 0.8, 1, 0.34, -1],
  [337.6, 103.9, 0.49, 0, 0.42, -1],
  [294, 17.7, 0.72, 0, 0.81, -1],
  [233.9, 182.9, 0.28, 0, 0.29, -1],
  [126.5, 98.7, 0.77, 0, 0.62, -1],
  [18.7, 149.2, 0.79, 0, 0.41, -1],
  [68.9, 235.5, 0.43, 2, 0.71, -1],
  [108.5, 83.7, 0.28, 0, 0.73, -1],
  [365, 4, 0.28, 2, 0.58, -1],
  [72, 76.8, 0.79, 0, 0.64, 4],
  [239.6, 131.1, 0.38, 1, 0.83, -1],
  [115, 22.2, 0.29, 0, 0.75, -1],
  [260.2, 124.4, 0.32, 0, 0.84, -1],
  [307.7, 3.2, 0.43, 0, 0.51, -1],
  [23.2, 134, 0.31, 2, 0.65, -1],
  [105.6, 26.5, 0.3, 1, 0.36, 0],
  [100.9, 3, 0.31, 0, 0.83, -1],
  [202.1, 26.9, 0.84, 0, 0.38, -1],
  [69.6, 43.9, 0.28, 0, 0.55, -1],
  [76.2, 84.9, 0.28, 0, 0.74, -1],
  [55.4, 108.9, 0.32, 0, 0.43, -1],
  [87.7, 108.5, 0.37, 0, 0.64, 1],
  [263.6, 213.5, 0.32, 0, 0.68, -1],
  [182.9, 33.9, 0.43, 0, 0.28, -1],
  [307, 218.7, 0.43, 2, 0.33, -1],
  [193.6, 84.8, 0.64, 0, 0.75, -1],
  [215.6, 219.1, 0.48, 0, 0.3, -1],
  [18.2, 124.8, 0.83, 1, 0.75, 2],
  [206.3, 121.7, 0.43, 0, 0.54, -1],
  [4.2, 181.4, 0.54, 2, 0.79, -1],
  [36.5, 90.9, 0.54, 1, 0.4, -1],
  [30.1, 30.5, 0.52, 0, 0.39, -1],
  [239.6, 73.1, 0.65, 0, 0.54, -1],
  [251.9, 169.9, 0.43, 0, 0.3, 3],
  [56.7, 28.5, 0.53, 0, 0.62, -1],
  [51.6, 78.9, 0.35, 0, 0.67, -1],
  [249, 35.1, 0.37, 1, 0.53, -1],
  [282.2, 262, 0.38, 0, 0.84, -1],
  [343.8, 3.3, 0.34, 2, 0.83, -1],
  [166.6, 31.1, 0.29, 0, 0.29, 4],
  [35.9, 162.7, 0.29, 0, 0.33, -1],
  [301.6, 86.1, 0.71, 0, 0.39, -1],
  [12, 3, 0.35, 1, 0.49, -1],
  [267.7, 62, 0.31, 0, 0.75, -1],
  [3.6, 163.9, 0.65, 0, 0.81, 0],
  [74.2, 3.1, 0.53, 0, 0.47, -1],
  [146, 264.5, 0.41, 0, 0.81, -1],
  [278.1, 203.4, 0.29, 0, 0.75, -1],
  [107, 237, 0.29, 0, 0.51, -1],
  [117.9, 172.2, 0.58, 1, 0.78, -1],
  [298.6, 122.7, 0.75, 2, 0.58, 1],
  [264.9, 4.6, 0.52, 1, 0.62, -1],
  [53.4, 209.6, 0.35, 2, 0.33, -1],
  [174.9, 45.6, 0.3, 0, 0.49, -1],
];

/** The larger stars, each with a soft glow. */
export const BRIGHT_STARS: readonly (readonly [number, number])[] = [
  [38, 30],
  [108, 22],
  [232, 26],
  [176, 66],
  [352, 118],
  [20, 176],
];

/** The floating candles: where each one's wax starts, and its size. Spread clear of the towers and flags. */
export const CANDLES: readonly (readonly [number, number, number])[] = [
  [22, 118, 0.85],
  [70, 48, 0.75],
  [142, 30, 0.6],
  [252, 28, 0.65],
  [350, 130, 0.85],
];

/** The small lit windows on the walls and towers. */
export const SLITS: readonly (readonly [number, number])[] = [
  [51, 298],
  [96, 270],
  [96, 298],
  [138, 228],
  [148, 228],
  [138, 270],
  [200, 162],
  [208, 162],
  [263, 258],
  [263, 292],
  [306, 280],
];

/** How one pennant flies: the waves along it in one loop, their size, and its own gusts, pace and start. */
export interface Wave {
  frames: number;
  waves: number;
  size: number;
  gust: number;
  gustAt: number;
  seconds: number;
  begin: number;
}

/** One wave for each tower's pennant, in the order the towers are drawn. No two keep time. */
export const WAVES: readonly Wave[] = [
  { frames: 32, waves: 4, size: 1.76, gust: 0.44, gustAt: 0.46, seconds: 16.4, begin: -1.4 },
  { frames: 32, waves: 4, size: 1.35, gust: 0.5, gustAt: 2.02, seconds: 16.6, begin: -9.6 },
  { frames: 32, waves: 4, size: 1.14, gust: 0.36, gustAt: 3.36, seconds: 17, begin: -11.6 },
  { frames: 24, waves: 3, size: 1.7, gust: 0.13, gustAt: -1.25, seconds: 10.9, begin: -2.3 },
  { frames: 32, waves: 4, size: 1.89, gust: 0.2, gustAt: 0.05, seconds: 15.4, begin: -4.6 },
  { frames: 32, waves: 4, size: 2.06, gust: 0.24, gustAt: 0.41, seconds: 15.7, begin: -7.7 },
];

/**
 * A swallow-tailed pennant's outline at one frame of its wave, its pole's top at `x`, `y`. The cloth droops and ripples
 * more the further it is from the pole.
 */
export function pennant(x: number, y: number, { frames, waves, size, gust, gustAt }: Wave, frame: number): string {
  const turn = (2 * Math.PI * frame) / frames;
  const swell = size * (1 + gust * Math.cos(turn + gustAt));
  const drop = (i: number) => 0.3 * i + swell * (i / 10) ** 1.1 * Math.cos(waves * turn + 1.54 - 0.81 * i);
  const point = (dx: number, dy: number) => `${(x + dx).toFixed(1)} ${(y + dy).toFixed(1)}`;
  const steps = Array.from({ length: 11 }, (_, i) => i);
  const notch = 15 / 2.2;
  return `M${[
    ...steps.map((i) => point(2.2 * i, drop(i))),
    point(15, 5 - 0.2 * notch + drop(notch)),
    ...steps.reverse().map((i) => point(2.2 * i, 10 - 0.4 * i + drop(i))),
  ].join('L')}Z`;
}

export type Hair = 'brown' | 'auburn' | 'black' | 'fair';

/** One walker past the great hall: which window, which way, how long a crossing takes and when it starts. */
export interface Walk {
  hall: number;
  left: boolean;
  woman: boolean;
  hair: Hair;
  seconds: number;
  delay: number;
}

export const WALKERS: readonly Walk[] = [
  { hall: 170, left: false, woman: false, hair: 'brown', seconds: 23, delay: -3 },
  { hall: 170, left: true, woman: true, hair: 'auburn', seconds: 37, delay: -21 },
  { hall: 236, left: true, woman: true, hair: 'black', seconds: 29, delay: -9 },
  { hall: 236, left: false, woman: false, hair: 'fair', seconds: 41, delay: -30 },
];
