import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FortuneRays, FortuneSky, FortuneSparkles } from '../components/FortuneArt';

describe('the fortune draw’s scenery', () => {
  it('draws each sparkle as a four-pointed star that fills its box, one after another', () => {
    const { container } = render(<FortuneSparkles />);
    const sparkles = [...container.querySelectorAll('svg')];
    expect(sparkles).toHaveLength(10);
    expect(sparkles[0]!.querySelector('path')).toHaveAttribute(
      'd',
      'M10 0Q11.6 8.4 20 10Q11.6 11.6 10 20Q8.4 11.6 0 10Q8.4 8.4 10 0Z',
    );
    const places = sparkles.map((s) => s.parentElement!.style);
    expect(places[0]!.animationDelay).toBe('1s');
    expect(places[2]!.animationDelay).toBe('1.1s');
    expect([places[0]!.width, places[1]!.width, places[1]!.height]).toEqual(['18px', '10px', '10px']);
    // Four down the left, five down the right, and one at the left's foot, all off the card's sides.
    expect(places.map(({ left, right, top }) => [left, right, top])).toEqual([
      ['-33px', '', '6%'],
      ['-16px', '', '23%'],
      ['-35px', '', '53%'],
      ['-26px', '', '77%'],
      ['', '-28px', '3%'],
      ['', '-36px', '18%'],
      ['', '-19px', '41%'],
      ['', '-36px', '63%'],
      ['', '-24px', '90%'],
      ['-25px', '', '94%'],
    ]);
  });

  it('is only for the eye', () => {
    const { container } = render(
      <>
        <FortuneSky />
        <FortuneRays />
        <FortuneSparkles />
      </>,
    );
    // Twenty stars behind it all, and no more.
    expect(
      decodeURIComponent(container.querySelector<HTMLElement>('.mask-cover')!.style.maskImage).match(/Z/g),
    ).toHaveLength(20);
    expect(container.children).toHaveLength(3);
    for (const el of container.children) expect(el).toHaveAttribute('aria-hidden', 'true');
  });
});
