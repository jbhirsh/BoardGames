/** A game's box art, square; its matte alone where the game has none. */
export function BoxArt({ src, className }: { src: string | undefined; className: string }) {
  return (
    <span className={`block flex-none overflow-hidden bg-art-matte ${className}`}>
      {src && <img className="size-full object-cover filter-(--art-dim)" src={src} alt="" />}
    </span>
  );
}

/** A game's box art under a heavy blur, filling the panel it glows in, dark enough for white text. */
export function ArtGlow({ src }: { src: string | undefined }) {
  return (
    <span className="absolute inset-0 overflow-hidden rounded-panel bg-(--stats-ground)" aria-hidden="true">
      {src && (
        <span
          className="absolute -inset-15 bg-cover bg-center blur-[38px] saturate-170"
          style={{ backgroundImage: `url(${JSON.stringify(src)})` }}
        />
      )}
      <span className="absolute inset-0 bg-(image:--stats-scrim)" />
    </span>
  );
}

/** The stats page's panels. */
export const panelClass = 'relative rounded-panel border border-border bg-surface';
/** A panel's heading. */
export const panelTitleClass = 'text-[22px] leading-[1.2] font-bold tracking-[-0.3px] text-dark';
