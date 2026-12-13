import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { CollectionFixture } from './helpers/GamesFixture';
import PageHeader from '../components/PageHeader';
import { renderRouted } from './routed';

const CATAN = { img: '/images/catan.webp', name: 'Catan' };
const observers: { cb: () => void; target?: Element; disconnect: Mock<() => void> }[] = [];
let infoHeight = 161.4;

function stub() {
  observers.length = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      rec: (typeof observers)[number];
      constructor(cb: () => void) {
        this.rec = { cb, disconnect: vi.fn() };
        observers.push(this.rec);
      }
      observe(target: Element) {
        this.rec.target = target;
      }
      unobserve() {}
      disconnect() {
        this.rec.disconnect();
      }
    },
  );
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('rules-title-info') ? infoHeight : 0;
  });
}
const artBox = () => screen.getByAltText('Catan box art').parentElement as HTMLElement;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a game header’s box art', () => {
  it('is a square as tall as the text beside it, rounded to the pixel', () => {
    stub();
    infoHeight = 161.4;
    renderRouted(<PageHeader title="Arkham Horror" desc="d" art={CATAN} pills={<span>2–4</span>} />);
    expect(artBox().style.getPropertyValue('--art')).toBe('161px');
    expect(observers).toHaveLength(1);
    expect(observers[0]!.target).toBe(document.querySelector('.rules-title-info'));
  });

  it('is never smaller than 128px', () => {
    stub();
    infoHeight = 100;
    renderRouted(<PageHeader title="Catan" desc="d" art={CATAN} pills={<span>2–4</span>} />);
    expect(artBox().style.getPropertyValue('--art')).toBe('128px');
  });

  it('follows the text as it changes height, and stops watching with the header', () => {
    stub();
    infoHeight = 130;
    renderRouted(<PageHeader title="Catan" desc="d" art={CATAN} pills={<span>2–4</span>} />);
    expect(artBox().style.getPropertyValue('--art')).toBe('130px');
    infoHeight = 150;
    act(() => observers[0]!.cb());
    expect(artBox().style.getPropertyValue('--art')).toBe('150px');
    cleanup();
    expect(observers[0]!.disconnect).toHaveBeenCalledTimes(1);
  });

  it('is left to its own size on a header that is not a game’s', () => {
    stub();
    infoHeight = 161;
    renderRouted(<PageHeader title="Score Calculator" desc="Catan" art={CATAN} />);
    expect(artBox().getAttribute('style')).toBeNull();
    expect(observers).toHaveLength(0);
  });

  it('starts to follow the text when a header turns into a game’s', () => {
    stub();
    infoHeight = 150;
    const header = (pills?: React.ReactNode) => (
      <MemoryRouter>
        <CollectionFixture>
          <PageHeader title="Catan" desc="d" art={CATAN} pills={pills} />
        </CollectionFixture>
      </MemoryRouter>
    );
    const { rerender } = render(header());
    expect(observers).toHaveLength(0);
    rerender(header(<span>2–4</span>));
    expect(observers).toHaveLength(1);
    expect(artBox().style.getPropertyValue('--art')).toBe('150px');
  });
});
