import type { CSSProperties, ReactNode } from 'react';
import bandCopper from '../assets/dominion/band-copper.png';
import bandCurse from '../assets/dominion/band-curse.png';
import bandDuchy from '../assets/dominion/band-duchy.png';
import bandEstate from '../assets/dominion/band-estate.png';
import bandGold from '../assets/dominion/band-gold.png';
import bandSilver from '../assets/dominion/band-silver.png';
import cardBack from '../assets/dominion/card-back.png';
import coin1 from '../assets/dominion/coin-1.png';
import coin2 from '../assets/dominion/coin-2.png';
import coin3 from '../assets/dominion/coin-3.png';
import coin4 from '../assets/dominion/coin-4.png';
import coin5 from '../assets/dominion/coin-5.png';
import coin6 from '../assets/dominion/coin-6.png';
import vpShield from '../assets/dominion/vp-shield.png';
import type { Band, IconName, Pill, Row, Token } from '../utils/kingdomCards';

/**
 * The little pictures of a Dominion card's Kingdom row: the game's own
 * art where there is some (the card back, numbered coins, the banner each
 * kind of card wears, the Victory shield) and line icons drawn to match
 * where there is not. A pill is one bonus or effect; a row of them says
 * what a card does in a glance.
 */

const COINS = { 1: coin1, 2: coin2, 3: coin3, 4: coin4, 5: coin5, 6: coin6 } as const;
const BANDS: Record<Band, { src: string; ratio: number }> = {
  copper: { src: bandCopper, ratio: 74 / 24 },
  silver: { src: bandSilver, ratio: 67 / 24 },
  gold: { src: bandGold, ratio: 60 / 24 },
  duchy: { src: bandDuchy, ratio: 127 / 24 },
  curse: { src: bandCurse, ratio: 79 / 24 },
  estate: { src: bandEstate, ratio: 127 / 24 },
};

const line = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function Svg({ size, view = 16, children }: { size: number; view?: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox={`0 0 ${view} ${view}`} aria-hidden="true" className="block flex-none">
      {children}
    </svg>
  );
}

/** A drawn icon at `size` px. */
function Icon({ name, size }: { name: Exclude<IconName, 'card' | 'vp'>; size: number }) {
  switch (name) {
    case 'action':
      return (
        <Svg size={12} view={24}>
          <path d="M13 2L4 14h7l-1 8 9-12h-7z" {...line} strokeWidth="2" />
        </Svg>
      );
    case 'buy':
      return (
        <Svg size={12} view={24}>
          <path d="M3 4h3l2.2 10.5a1 1 0 0 0 1 .8h8.2a1 1 0 0 0 1-.8L20 8H7" {...line} strokeWidth="2" />
          <circle cx="10" cy="20" r="1.3" fill="currentColor" />
          <circle cx="17" cy="20" r="1.3" fill="currentColor" />
        </Svg>
      );
    case 'trash':
      return (
        <Svg size={size}>
          <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5M7 7v4M9 7v4" {...line} strokeWidth="1.3" />
        </Svg>
      );
    case 'people':
      return (
        <svg width="18" height="12" viewBox="0 0 24 16" aria-hidden="true" className="block flex-none text-text2">
          <circle cx="8" cy="5" r="3" fill="currentColor" />
          <path d="M2 15c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5z" fill="currentColor" />
          <circle cx="17" cy="5.5" r="2.5" fill="currentColor" opacity=".7" />
          <path
            d="M15 10.2c.6-.2 1.3-.3 2-.3 3 0 5 1.9 5 5.1h-6.2c0-1.9-.3-3.4-.8-4.8z"
            fill="currentColor"
            opacity=".7"
          />
        </svg>
      );
    case 'eye':
      return (
        <Svg size={size}>
          <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" {...line} strokeWidth="1.3" />
          <circle cx="8" cy="8" r="2" fill="currentColor" />
        </Svg>
      );
    case 'check':
      return (
        <Svg size={size}>
          <path d="M3 8.5l3.2 3L13 4.5" {...line} strokeWidth="1.8" />
        </Svg>
      );
    case 'block':
      return (
        <Svg size={size}>
          <path d="M8 1.8l5 1.8v4c0 3-2.2 5.2-5 6.4-2.8-1.2-5-3.4-5-6.4v-4z" {...line} strokeWidth="1.4" />
        </Svg>
      );
    case 'sword':
      return (
        <Svg size={size} view={24}>
          <path d="M19.5 4.5L9 15M8 11l5 5M7 17l-3 3" {...line} strokeWidth="2.4" />
        </Svg>
      );
  }
}

/** The sword of an attack card, in the danger colour. */
export function AttackIcon() {
  return (
    <span role="img" aria-label="Attack" className="ml-1.5 inline-block align-[-2px] text-danger-fg">
      <Icon name="sword" size={14} />
    </span>
  );
}

/** A Dominion cost coin: the game's own numbered coin. */
export function CostCoin({ cost, size = 18 }: { cost: number; size?: number }) {
  return (
    <img
      src={COINS[cost as keyof typeof COINS]}
      alt={`Costs ${cost} coins`}
      width={size}
      height={size}
      className="block flex-none"
    />
  );
}

/** The game's art as a background, so it sizes like the text beside it. */
function Art({ src, width, height }: { src: string; width: number; height: number }) {
  return (
    <span
      aria-hidden="true"
      className="block flex-none"
      style={{ width, height, background: `url(${src}) center / 100% 100%` }}
    />
  );
}

function TokenView({ token, icon, height }: { token: Token; icon: number; height: number }) {
  if (typeof token === 'string') return <span>{token}</span>;
  if ('muted' in token) return <span className="text-text2">{token.muted}</span>;
  if ('fixed' in token)
    return <span className="inline-block w-7.5 flex-none text-center whitespace-nowrap">{token.fixed}</span>;
  if ('coin' in token) return <Art src={COINS[token.coin]} width={icon} height={icon} />;
  if ('band' in token) {
    const b = BANDS[token.band];
    const h = token.height ?? height;
    const w = token.width ?? Math.round(h * b.ratio);
    // A banner under 10px tall is a decoration, not an icon.
    if (h < 10) return <Art src={b.src} width={w} height={h} />;
    return (
      <span className="flex">
        <svg width={w} height={h} aria-hidden="true" className="block flex-none">
          <image href={b.src} width={w} height={h} preserveAspectRatio="none" />
        </svg>
      </span>
    );
  }
  if (token.icon === 'card') return <Art src={cardBack} width={Math.round((icon * 25) / 40)} height={icon} />;
  if (token.icon === 'vp') return <Art src={vpShield} width={14} height={16} />;
  return (
    <span className="flex">
      <Icon name={token.icon} size={icon} />
    </span>
  );
}

/**
 * One pill: the label is its name to a screen reader. `merge` lets it share
 * a line (it shrinks to fit), `long` sizes it to its words and `bare` is
 * the icons alone, as in a note's words.
 */
export function KingdomPill({
  pill,
  merge = false,
  long = false,
  bare = false,
}: {
  pill: Pill;
  merge?: boolean;
  long?: boolean;
  bare?: boolean;
}) {
  const icon = pill.format?.icon ?? 14;
  const style: CSSProperties = {
    gap: pill.format?.gap ?? 4,
    paddingInline: pill.count ? 0 : (pill.format?.padding ?? 6),
    ...(pill.count ? { width: 44 } : pill.width && !long && !merge ? { width: pill.width } : {}),
  };
  const sizing = pill.count ? '' : long ? '' : merge ? 'min-w-0 flex-1 basis-0' : pill.full ? 'w-full' : '';
  if (bare)
    return (
      <>
        {pill.tokens.map((t, i) => (
          <TokenView key={i} token={t} icon={icon} height={14} />
        ))}
      </>
    );
  return (
    <span
      role="img"
      aria-label={pill.label}
      style={style}
      className={`box-border inline-flex h-5 items-center justify-center rounded-full border border-border bg-bg text-[12px] leading-4 whitespace-nowrap text-text ${merge ? '' : 'flex-none'} ${sizing}`}
    >
      {pill.tokens.map((t, i) => (
        <TokenView key={i} token={t} icon={icon} height={14} />
      ))}
    </span>
  );
}

/** A row's pills, with its muted words ("or", "/") between them. */
export function PillRow({ row, merge = false }: { row: Row; merge?: boolean }) {
  return row.map((item, i) =>
    typeof item === 'string' ? (
      <span key={i} className="text-[12px] text-text2">
        {item}
      </span>
    ) : (
      <KingdomPill key={i} pill={item} merge={merge} />
    ),
  );
}
