import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import Confetti from '../components/firstPlayer/Confetti';

// The burst of confetti on a pick (components/firstPlayer/Confetti.tsx):
// its ring, its 56 pieces, and the numbers each piece's motion comes from.

const burst = (c: HTMLElement) => c.firstElementChild as HTMLElement;
const pieces = (c: HTMLElement) => Array.from(burst(c).children).slice(1) as HTMLElement[];
const prop = (el: HTMLElement, name: string) => el.style.getPropertyValue(name);

describe('the confetti burst', () => {
  it('is decoration only, sits at the centre unless told, and takes any CSS lengths', () => {
    const { container, rerender } = render(<Confetti />);
    const root = burst(container);
    expect(root).toHaveAttribute('aria-hidden', 'true');
    expect(root).toHaveClass('pointer-events-none', 'absolute', 'size-0');
    expect(root.style.left).toBe('50%');
    expect(root.style.top).toBe('50%');
    rerender(<Confetti x="25%" y="calc(50% - 40.75px)" />);
    expect(burst(container).style.left).toBe('25%');
    expect(burst(container).style.top).toBe('calc(50% - 40.75px)');
  });

  it('spreads a ring from the point, then exactly 56 pieces', () => {
    const { container } = render(<Confetti />);
    expect(burst(container).children).toHaveLength(57);
    const ring = burst(container).firstElementChild!;
    expect(ring.tagName).toBe('SPAN');
    expect(ring).toHaveClass(
      'absolute',
      '-top-5',
      '-left-5',
      'size-10',
      'animate-confetti-ring',
      'rounded-full',
      'border-4',
      'border-text',
    );
    expect(pieces(container)).toHaveLength(56);
  });

  it('shapes every fourth piece as a dot and the rest as strips, in the six team colours in turn', () => {
    const { container } = render(<Confetti />);
    pieces(container).forEach((p, i) => {
      expect(p.tagName).toBe('SPAN');
      expect(p).toHaveClass('absolute', 'top-0', 'left-0', 'block', 'animate-confetti');
      if (i % 4 === 0) {
        expect(p).toHaveClass('size-2.5', 'rounded-full');
        expect(p).not.toHaveClass('h-3');
        expect(p).not.toHaveClass('rounded-xs');
      } else {
        expect(p).toHaveClass('h-3', 'w-2', 'rounded-xs');
        expect(p).not.toHaveClass('size-2.5');
        expect(p).not.toHaveClass('rounded-full');
      }
      expect(p).toHaveClass(`bg-team-${(i % 6) + 1}`);
      expect(Array.from(p.classList).filter((c) => c.startsWith('bg-team-'))).toEqual([`bg-team-${(i % 6) + 1}`]);
    });
  });

  it('gives the first pieces their exact motion', () => {
    const { container } = render(<Confetti />);
    const [p0, p1, p2] = pieces(container);
    // Piece 0: -170 degrees, speed 110.
    expect(prop(p0!, '--dx')).toBe('-152px');
    expect(prop(p0!, '--up')).toBe('-19px');
    expect(prop(p0!, '--fall')).toBe('281px');
    expect(prop(p0!, '--turn')).toBe('180deg');
    expect(p0!.style.animationDelay).toBe('0ms');
    // Piece 1: 47 - 170 + 7 = -116 degrees, speed 171.
    expect(prop(p1!, '--dx')).toBe('-105px');
    expect(prop(p1!, '--up')).toBe('-154px');
    expect(prop(p1!, '--fall')).toBe('183px');
    expect(prop(p1!, '--turn')).toBe('251deg');
    expect(p1!.style.animationDelay).toBe('13ms');
    // Piece 2: 94 - 170 + 14 = -62 degrees, speed 232.
    expect(prop(p2!, '--dx')).toBe('152px');
    expect(prop(p2!, '--up')).toBe('-205px');
    expect(prop(p2!, '--fall')).toBe('169px');
    expect(prop(p2!, '--turn')).toBe('322deg');
    expect(p2!.style.animationDelay).toBe('26ms');
  });

  it('works every piece out from its number alone', () => {
    const { container } = render(<Confetti />);
    pieces(container).forEach((p, i) => {
      const degrees = -170 + ((i * 47) % 160) + (i % 3) * 7;
      const speed = 110 + ((i * 61) % 170);
      const up = Math.round(Math.sin((degrees * Math.PI) / 180) * speed);
      expect(prop(p, '--dx')).toBe(`${Math.round(Math.cos((degrees * Math.PI) / 180) * speed * 1.4)}px`);
      expect(prop(p, '--up')).toBe(`${up}px`);
      expect(prop(p, '--fall')).toBe(`${up + 300 + ((i * 37) % 160)}px`);
      expect(prop(p, '--turn')).toBe(`${180 + ((i * 71) % 540)}deg`);
      expect(p.style.animationDelay).toBe(`${(i * 13) % 120}ms`);
    });
  });

  it('is the same each time, with no chance in it', () => {
    const a = render(<Confetti />).container.innerHTML;
    expect(render(<Confetti />).container.innerHTML).toBe(a);
  });
});
