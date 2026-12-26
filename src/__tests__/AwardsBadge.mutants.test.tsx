import { describe, it, expect, vi, afterEach, type Mock } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import AwardsBadge, { AwardsSection, ListBadge } from '../components/AwardsBadge';
import type { Award } from '../data/types';

const win = (name: string, year?: number): Award => ({ name, year, result: 'Winner' });
const nom = (name: string, year?: number): Award => ({ name, year, result: 'Nominee' });

const observers: { cb: () => void; target?: Element; disconnect: Mock<() => void> }[] = [];
function stubObserver() {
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
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('AwardsBadge tooltip', () => {
  const open = (awards: Award[]) => {
    render(<AwardsBadge itemName="G" awards={awards} />);
    fireEvent.click(screen.getByRole('button'));
    return screen.getByRole('group');
  };

  it('says one win and one nomination in the singular', () => {
    const tip = open([win('A', 2020), nom('B', 2019)]);
    expect(tip).toHaveTextContent('1 win');
    expect(tip).not.toHaveTextContent('1 wins');
    expect(tip).toHaveTextContent('1 nomination');
    expect(tip).not.toHaveTextContent('1 nominations');
  });

  it('says several in the plural', () => {
    const tip = open([win('A', 2020), win('B', 2021), nom('C', 2019), nom('D', 2018)]);
    expect(tip).toHaveTextContent('2 wins');
    expect(tip).toHaveTextContent('2 nominations');
  });

  it('leaves out the line of whichever there are none of', () => {
    const wins = open([win('A', 2020)]);
    expect(wins.textContent).not.toContain('nomination');
    cleanup();
    const others = open([nom('B', 2019)]);
    expect(others.textContent).not.toContain('win');
    expect(others).toHaveTextContent('1 nomination');
  });
});

describe('AwardsBadge shapes', () => {
  const two = [win('A', 2020)];
  it('is a round icon only on a card’s art with its count dropped', () => {
    render(<AwardsBadge itemName="G" awards={two} sticker iconOnly />);
    expect(screen.getByRole('button').className).toContain('size-6');
    cleanup();
    render(<AwardsBadge itemName="G" awards={two} sticker />);
    expect(screen.getByRole('button').className).not.toContain('size-6');
    cleanup();
    render(<AwardsBadge itemName="G" awards={two} iconOnly />);
    expect(screen.getByRole('button').className).not.toContain('size-6');
  });
});

describe('ListBadge', () => {
  it('renders nothing without awards', () => {
    const { container } = render(<ListBadge itemName="G" onOpen={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('names what it marks: wins or honours, one or several', () => {
    const cases: [Award[], string][] = [
      [[win('A', 2020)], 'G: 1 win'],
      [[win('A', 2020), win('B', 2021)], 'G: 2 wins'],
      [[nom('A', 2020)], 'G: 1 honor'],
      [[nom('A', 2020), nom('B', 2021)], 'G: 2 honors'],
    ];
    for (const [awards, name] of cases) {
      render(<ListBadge itemName="G" awards={awards} onOpen={() => {}} />);
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
      cleanup();
    }
  });

  it('is a small round badge, gold for wins and grey for honours only, and opens the row on a click', () => {
    const onOpen = vi.fn();
    render(<ListBadge itemName="G" awards={[win('A', 2020)]} onOpen={onOpen} />);
    const gold = screen.getByRole('button');
    expect(gold.className).toContain('size-6');
    expect(gold.className).toContain('border-gold/60');
    fireEvent.click(gold);
    expect(onOpen).toHaveBeenCalledTimes(1);
    cleanup();
    render(<ListBadge itemName="G" awards={[nom('A', 2020)]} onOpen={onOpen} />);
    expect(screen.getByRole('button').className).toContain('border-border-hover');
    expect(screen.getByRole('button').className).not.toContain('border-gold/60');
  });
});

describe('AwardsSection tiles', () => {
  it('shows a year on a pill only where there is one, splitting a leading season off the name', () => {
    const { container } = render(
      <AwardsSection
        awards={[
          win('Plain name'),
          win('2011/2012 Season name'),
          win('2011/12 Short season'),
          win('Best of 2011/2012 Cup'),
        ]}
      />,
    );
    const text = (n: string) => screen.getByText(n).closest('li') as HTMLElement;
    expect(text('Plain name').querySelector('.rounded-full.border')).toBeNull();
    expect(text('Season name')).toHaveTextContent('2011/12');
    expect(text('Short season')).toHaveTextContent('2011/12');
    expect(text('Best of 2011/2012 Cup').querySelector('.rounded-full.border')).toBeNull();
    expect(container.querySelectorAll('.rounded-full.border')).toHaveLength(2);
  });

  it('splits a season off after any run of spaces, and not over a line break', () => {
    render(<AwardsSection awards={[win('2011/2012   Wide gap'), win('2013/2014 One\nTwo')]} />);
    expect(screen.getByText('Wide gap')).toBeInTheDocument();
    expect(screen.getByText(/2013\/2014 One/)).toBeInTheDocument();
  });

  it('gives the honour’s own year over a season in the name', () => {
    render(<AwardsSection awards={[win('2011/2012 Cup', 2013)]} />);
    const li = screen.getByText('2011/2012 Cup').closest('li') as HTMLElement;
    expect(li).toHaveTextContent('2013');
  });

  it('writes the result under what is not a win, and nothing under a win', () => {
    render(<AwardsSection awards={[win('Gold cup', 2020), { name: 'Silver cup', year: 2019, result: 'Finalist' }]} />);
    expect(screen.getByText('Finalist')).toBeInTheDocument();
    expect(screen.queryByText('Winner')).toBeNull();
    const li = screen.getByText('Silver cup').closest('li') as HTMLElement;
    expect(li.className).toContain('bg-bg2');
    expect((screen.getByText('Gold cup').closest('li') as HTMLElement).className).toContain('bg-gold/12');
  });

  it('opens the rest of a long list from its +N tile, for nominations too', () => {
    const many = Array.from({ length: 5 }, (_, i) => nom(`Nom ${i}`, 2000 + i));
    render(<AwardsSection awards={many} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: '+2 more' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
  });
});

describe('AwardsSection fitting a name on its line', () => {
  const metrics = (sizes: { '14': number; '12': number }, client = 160) => {
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
      if (this.classList.contains('text-[14px]')) return sizes['14'];
      if (this.classList.contains('text-[12px]')) return sizes['12'];
      return 0;
    });
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
      return this.tagName === 'SPAN' ? client : 0;
    });
  };
  const nameEl = () => screen.getByText('Long name');
  const section = () => render(<AwardsSection awards={[win('Long name', 2020)]} />);

  it('keeps the full size when the name fits, to the pixel', () => {
    stubObserver();
    metrics({ '14': 160, '12': 100 });
    section();
    expect(nameEl().className).toContain('text-[14px]');
    expect(nameEl().className).not.toContain('text-[12px]');
    expect(nameEl().className).toContain('whitespace-nowrap');
  });

  it('steps down to the smaller size when it does not', () => {
    stubObserver();
    metrics({ '14': 161, '12': 160 });
    section();
    expect(nameEl().className).toContain('text-[12px]');
    expect(nameEl().className).not.toContain('text-[14px]');
    expect(nameEl().className).toContain('whitespace-nowrap');
    expect(nameEl().className).not.toContain('whitespace-normal');
  });

  it('wraps at the smaller size when even that does not fit', () => {
    stubObserver();
    metrics({ '14': 300, '12': 200 });
    section();
    expect(nameEl().className).toContain('text-[12px]');
    expect(nameEl().className).not.toContain('text-[14px]');
    expect(nameEl().className).toContain('whitespace-normal');
    expect(nameEl().className).not.toContain('whitespace-nowrap');
  });

  it('measures again from scratch, a frame after the list resizes', async () => {
    stubObserver();
    metrics({ '14': 300, '12': 200 });
    section();
    expect(nameEl().className).toContain('whitespace-normal');
    metrics({ '14': 100, '12': 100 });
    act(() => observers.forEach((o) => o.cb()));
    // Not inside the observer's callback, where resizing the list again is a browser error.
    expect(nameEl().className).toContain('whitespace-normal');
    await act(() => new Promise((done) => requestAnimationFrame(done)));
    expect(nameEl().className).toContain('text-[14px]');
    expect(nameEl().className).not.toContain('text-[12px]');
    expect(nameEl().className).toContain('whitespace-nowrap');
    expect(nameEl().className).not.toContain('whitespace-normal');
  });

  it('watches the list the tile is in, and stops when it goes', () => {
    stubObserver();
    metrics({ '14': 100, '12': 100 });
    const { unmount } = section();
    expect(observers[0]?.target).toBe(screen.getByRole('list'));
    unmount();
    expect(observers[0]?.disconnect).toHaveBeenCalled();
  });

  it('fits once for several resizes in a frame, and not after it goes', () => {
    stubObserver();
    metrics({ '14': 100, '12': 100 });
    let id = 0;
    const waiting = new Set<number>();
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => {
      waiting.add(++id);
      return id;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((frame) => {
      waiting.delete(frame);
    });
    const { unmount } = section();
    observers[0]?.cb();
    observers[0]?.cb();
    expect(waiting.size).toBe(1);
    unmount();
    expect(waiting.size).toBe(0);
  });
});
