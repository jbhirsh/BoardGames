import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NameWithTag } from '../components/KindTag';

describe('NameWithTag', () => {
  it('is the bare name with no tag', () => {
    const { container } = render(<NameWithTag name="Azul Duel" />);
    expect(container.innerHTML).toBe('Azul Duel');
  });

  it('keeps the tag with the last word, which can not wrap away from it, and leaves the rest to wrap', () => {
    const { container } = render(<NameWithTag name="Dungeon Crawler Carl" tag="Tag" />);
    const keep = container.querySelector('.whitespace-nowrap')!;
    expect(keep.firstChild).toHaveTextContent('Carl');
    expect(keep).toHaveTextContent('CarlTag');
    expect(container.firstChild?.textContent).toBe('Dungeon Crawler ');
  });

  it('holds a one-word name whole beside its tag', () => {
    const { container } = render(<NameWithTag name="Azul" tag="Tag" />);
    expect(container.querySelector('.whitespace-nowrap')).toHaveTextContent('AzulTag');
    expect(container.firstChild).toBe(container.querySelector('.whitespace-nowrap'));
  });
});
