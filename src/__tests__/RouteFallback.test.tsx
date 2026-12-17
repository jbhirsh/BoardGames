import { describe, it, expect } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import RouteFallback, { RulesFallback } from '../components/RouteFallback';
import { SHELF } from './helpers/collection';
import { renderRouted } from './routed';

/** The fallback's bars, the header's text laid out unseen: heading first, then the line under it. */
const bars = (container: HTMLElement) =>
  [...container.querySelectorAll('.skeleton-text')].map((bar) => bar.textContent);

describe('RouteFallback', () => {
  it('says the page is loading', () => {
    renderRouted(<RouteFallback title="Word Checker" />, ['/word-checker'], '/word-checker');
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(document.querySelector('header') as HTMLElement).toHaveAttribute('aria-busy', 'true');
  });

  it("lays out the page's heading as a hidden bar, with room for its box art", () => {
    renderRouted(<RouteFallback title="Score Calculator" />, ['/score/7-wonders'], '/score/:slug');
    const header = document.querySelector('header') as HTMLElement;
    expect(bars(header)).toEqual(['Score Calculator', 'Loading']);
    expect(header.querySelector('.rules-title-row')).toHaveAttribute('aria-hidden', 'true');
    expect(header.querySelector('.rules-box-art')).not.toBeNull();
    // Nothing a screen reader would read as the page's title: its one heading says Loading.
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Loading…']);
  });

  it('leaves out the box art for a page without it', () => {
    renderRouted(<RouteFallback title="Owner sign-in" art={false} />, ['/sign-in'], '/sign-in');
    expect((document.querySelector('header') as HTMLElement).querySelector('.rules-box-art')).toBeNull();
  });
});

describe('RulesFallback', () => {
  const render = (path: string) => renderRouted(<RulesFallback />, [path], '/rules/:slug/:part?');
  const buttons = () =>
    [...(document.querySelector('header') as HTMLElement).querySelectorAll('.rules-chat-toggle')].map(
      (b) => b.textContent,
    );

  it("sizes the header by the game's name and its rulebook's line, beside the assistant's button", () => {
    const catan = SHELF.find((g) => g.slug === 'catan')!;
    render('/rules/catan');
    expect(bars(document.querySelector('header') as HTMLElement)).toEqual(['Catan', catan.short]);
    expect(buttons()).toEqual([' Tutorial', 'Rule Helper']);
  });

  it('takes the line of the rulebook the tab shows', () => {
    const extension = SHELF.find((g) => g.slug === 'catan')!.subgames!.find((s) => s.slug === '5-6-player-extension')!;
    render('/rules/catan/5-6-player-extension');
    expect(bars(document.querySelector('header') as HTMLElement)).toEqual(['Catan', extension.short]);
  });

  it("holds room for the score calculator's link and the word checker's button where the page has them", () => {
    render('/rules/7-wonders');
    expect(buttons()).toEqual([' Tutorial', ' Score', 'Rule Helper']);
  });

  it("holds room for the score calculator's link on a deck's game with a pad of its own", () => {
    render('/rules/card-deck/hearts');
    expect(buttons()).toEqual([' Tutorial', ' Score', 'Rule Helper']);
  });

  it("holds room for the word checker's button on Bananagrams", () => {
    render('/rules/bananagrams');
    expect(buttons()).toEqual([' Tutorial', 'Word Checker', 'Rule Helper']);
  });

  it.each(['/rules/no-such-game', '/rules/catan/no-such-rulebook'])(
    "falls back to the plain header for a game or rulebook that isn't there (%s)",
    (path) => {
      render(path);
      expect(bars(document.querySelector('header') as HTMLElement)).toEqual(['The Game Room', 'Loading']);
      expect(buttons()).toEqual([]);
    },
  );
  it('is as wide as the page, unless the page it stands in for is narrow', () => {
    renderRouted(<RouteFallback title="Poll" />, ['/poll'], '/poll');
    const row = () => (document.querySelector('header') as HTMLElement).querySelector('.rules-title-row')!;
    expect(row()).not.toHaveClass('max-w-110');
    cleanup();
    renderRouted(<RouteFallback title="Poll" narrow />, ['/poll'], '/poll');
    expect(row()).toHaveClass('mx-auto', 'max-w-110');
  });
});
