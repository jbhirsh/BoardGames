/**
 * Hero look for the home Hero and not-found page. Phones: left title, subtitle and covers below;
 * wider: centered, taller on desktop. Soft blue top glow.
 */
export const heroClass =
  "relative overflow-hidden bg-[linear-gradient(180deg,var(--color-hero-top)_0%,var(--color-bg)_100%)] px-gutter pt-3.5 pb-4 text-left before:pointer-events-none before:absolute before:inset-0 before:bg-[radial-gradient(ellipse_80%_60%_at_50%_0%,var(--color-hero-glow)_0%,transparent_70%)] before:content-[''] max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:items-center max-sm:gap-x-3 sm:pt-4 sm:pb-10 sm:text-center xl:pt-24 xl:pb-20";

/**
 * Hero heading: left on phones (22–30, scale sizes), then centered. Desktop 80px (`xl:`) is a
 * Jess-approved display override (`typeScale.test.ts`).
 */
export const heroTitleClass =
  'text-[clamp(22px,(100vw-146px)/8,30px)] leading-none font-black tracking-[-0.022em] text-dark max-sm:col-1 max-sm:row-1 sm:mb-3 sm:text-[30px] xl:text-[80px]';

/** The line under the hero's heading. */
export const heroSubClass =
  'mt-2 text-[14px] leading-normal font-normal text-text2 max-sm:col-span-full sm:mx-auto sm:mt-0 sm:mb-6 sm:max-w-110 sm:text-[16px]';

/**
 * The home page's hero: the title centred, with the subtitle and the covers under it.
 */
export const homeHeroClass =
  "relative grid grid-cols-[minmax(0,1fr)] items-start overflow-hidden bg-[linear-gradient(180deg,var(--color-hero-top)_0%,var(--color-bg)_100%)] px-gutter pt-3.5 pb-4 text-center before:pointer-events-none before:absolute before:inset-0 before:bg-[radial-gradient(ellipse_80%_60%_at_50%_0%,var(--color-hero-glow)_0%,transparent_70%)] before:content-[''] sm:pt-4 sm:pb-10 lg:text-center xl:pt-8 xl:pb-10";

/** Home hero title: 22–30px phone, 30 to 720px, then 40 (Jess-approved override), 80 from 1200px. */
export const homeHeroTitleClass =
  'col-1 row-1 text-[clamp(22px,(100vw-146px)/8,30px)] leading-none font-black tracking-[-0.022em] text-dark lg:col-span-full sm:mb-6 lg:text-[40px] min-[1200px]:text-[80px]';
