import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PadIcon, { TrainCars } from '../components/PadIcon';
import { CollectionFixture } from './helpers/GamesFixture';

const drawn = (ui: React.ReactNode, pictures = new Map([['a', { src: 'data:a', framed: false }]])) =>
  render(<CollectionFixture pictures={pictures}>{ui}</CollectionFixture>).container;

describe('a row’s picture', () => {
  it('is the library’s, with no border', () => {
    const img = drawn(<PadIcon icon={{ picture: 'a' }} />).querySelector('img')!;
    expect(img).toHaveAttribute('src', 'data:a');
    expect(img).not.toHaveClass('border');
    expect(document.querySelector('source')).toBeNull();
  });

  it('has its dark page’s version, and a border when it’s painted', () => {
    const pictures = new Map([['a', { src: 'data:a', dark: 'data:b', framed: true }]]);
    const box = drawn(<PadIcon icon={{ picture: 'a' }} />, pictures);
    expect(box.querySelector('source')).toHaveAttribute('srcset', 'data:b');
    expect(box.querySelector('img')).toHaveClass('border');
  });

  it('is only its space when the library has none, never a broken image', () => {
    const box = drawn(<PadIcon icon={{ picture: 'gone' }} />);
    expect(box.querySelector('img')).toBeNull();
    expect(box.firstElementChild).toHaveClass('size-7');
  });
});

describe('a route’s cars', () => {
  const cars = (pictures?: Parameters<typeof drawn>[1]) =>
    drawn(<TrainCars count={3} />, pictures).querySelector<HTMLElement>('[data-cars] > span')!.style;

  it('are the library’s car, end to end', () => {
    const style = cars(new Map([['train-car', { src: 'data:car', framed: false }]]));
    expect(style.getPropertyValue('--car')).toBe('url("data:car")');
    expect(style.width).toBe('36px');
  });

  it('are only their space without it', () => {
    expect(cars().getPropertyValue('--car')).toBe('');
  });
});
