import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { KeywordIcon, TimeOptionIcon } from '../components/KeywordIcon';
import { KEYWORD_ICON_PATHS, TIME_ICON_PATHS } from '../components/keywordIconPaths';

/** The markup as the DOM serializes it, which is how an icon's own reads back. */
const parsed = (markup: string) => {
  const ref = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  ref.innerHTML = markup;
  return ref.innerHTML;
};

/** A keyword's shapes, each as long as 1, which the drawing counts on. */
const unit = (markup: string) => parsed(markup.replace(/<(path|circle|rect) /g, '<$1 pathLength="1" '));

const svgOf = (ui: React.ReactElement) => render(ui).container.querySelector('svg') as SVGElement;

describe('KeywordIcon', () => {
  it("draws the keyword's own paths as a decorative stroked icon", () => {
    const svg = svgOf(<KeywordIcon keyword="party" />);
    expect(svg.innerHTML).toBe(unit(KEYWORD_ICON_PATHS.party));
    expect(svg.innerHTML).not.toBe('');
    expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
    expect(svg).toHaveAttribute('fill', 'none');
    expect(svg).toHaveAttribute('stroke', 'currentColor');
    expect(svg).toHaveAttribute('stroke-width', '2');
    expect(svg).toHaveAttribute('stroke-linecap', 'round');
    expect(svg).toHaveAttribute('stroke-linejoin', 'round');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('is 18px and fixed by default, and takes a class of its own instead', () => {
    expect(svgOf(<KeywordIcon keyword="party" />)).toHaveAttribute('class', 'size-4.5 shrink-0');
    expect(svgOf(<KeywordIcon keyword="party" className="size-3" />)).toHaveAttribute('class', 'size-3');
  });

  it('draws a different icon for each keyword', () => {
    const drawn = (Object.keys(KEYWORD_ICON_PATHS) as (keyof typeof KEYWORD_ICON_PATHS)[]).map(
      (k) => svgOf(<KeywordIcon keyword={k} />).innerHTML,
    );
    expect(drawn).toEqual(Object.values(KEYWORD_ICON_PATHS).map(unit));
  });
});

describe('TimeOptionIcon', () => {
  it('draws an infinity for any length and a pie for each budget', () => {
    expect(svgOf(<TimeOptionIcon value="all" />).innerHTML).toBe(parsed(TIME_ICON_PATHS.infinity));
    expect(svgOf(<TimeOptionIcon value={15} />).innerHTML).toBe(parsed(TIME_ICON_PATHS['pie-15']));
    expect(svgOf(<TimeOptionIcon value={30} />).innerHTML).toBe(parsed(TIME_ICON_PATHS['pie-30']));
    expect(svgOf(<TimeOptionIcon value={60} />).innerHTML).toBe(parsed(TIME_ICON_PATHS['pie-60']));
  });

  it('is decorative, 18px by default and takes its own class', () => {
    expect(svgOf(<TimeOptionIcon value={15} />)).toHaveAttribute('aria-hidden', 'true');
    expect(svgOf(<TimeOptionIcon value={15} />)).toHaveAttribute('class', 'size-4.5 shrink-0');
    expect(svgOf(<TimeOptionIcon value={15} className="size-3" />)).toHaveAttribute('class', 'size-3');
  });
});
