import { pillShapeClass } from '../components/sharedClasses';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AwardsBadge, { AwardsSection } from '../components/AwardsBadge';

const awards = [
  { name: 'Spiel des Jahres', year: 2024, result: 'Winner' },
  { name: 'Golden Geek Best Two-Player Game', year: 2023, result: 'Winner' },
];

describe('AwardsBadge', () => {
  afterEach(() => vi.restoreAllMocks());

  it('renders nothing at all for an entry with no wins', () => {
    const { container } = render(<AwardsBadge itemName="Nothing Yet" awards={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows just the trophy and the count, with the full wording for assistive tech', () => {
    render(<AwardsBadge itemName="One Win" awards={[awards[0]]} />);
    const btn = screen.getByRole('button', { name: 'One Win: 1 award, show which' });
    expect(btn).toHaveTextContent(/🏆\s*1$/);
    expect(btn).not.toHaveTextContent('award');
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });

  describe("on a card's art (sticker)", () => {
    const nominated = [
      { name: 'Golden Geek Best Party Game', year: 2022, result: 'Nominee' },
      { name: 'Spiel des Jahres', year: 2023, result: 'Recommended' },
    ];

    it('shows honours without wins as a rosette and their count, its name saying both', () => {
      render(<AwardsBadge itemName="Clocktower" awards={nominated} sticker />);
      const btn = screen.getByRole('button', {
        name: 'Clocktower: 2 honours (Nominated once · Recommended once), show which',
      });
      expect(btn.querySelector('svg')).not.toBeNull();
      expect(btn).toHaveTextContent(/^2$/);
      fireEvent.click(btn);
      // The list's heading keeps the words.
      expect(screen.getByRole('group', { name: 'Clocktower: Nominated once · Recommended once' })).toBeInTheDocument();
    });

    it('keeps the trophy for wins', () => {
      render(<AwardsBadge itemName="One Win" awards={[awards[0]]} sticker />);
      expect(screen.getByRole('button', { name: 'One Win: 1 award, show which' })).toHaveTextContent(/🏆\s*1$/);
    });

    it("takes a 44px tap on a phone and the pills' own area from sm: up", () => {
      render(<AwardsBadge itemName="Clocktower" awards={nominated} sticker />);
      const btn = screen.getByRole('button', { name: /Clocktower/ });
      expect(btn.className).toContain('max-sm:after:inset-[min(0px,calc(50%-22px))]');
      expect(btn.className).toContain('sm:after:-inset-y-0.75');
    });

    it("is the same rosette on a list row, without the sticker's tap area, so a row's badges stay short", () => {
      render(<AwardsBadge itemName="Clocktower" awards={nominated} />);
      const btn = screen.getByRole('button', {
        name: 'Clocktower: 2 honours (Nominated once · Recommended once), show which',
      });
      expect(btn).toHaveTextContent(/^2$/);
      expect(btn.className).not.toContain('max-sm:after:inset-[min(0px,calc(50%-22px))]');
    });
  });

  it('opens a floating list on click, positioned from the pill, and closes on a second click', () => {
    render(<AwardsBadge itemName="Sky Team" awards={awards} />);
    const btn = screen.getByRole('button', { name: /Sky Team/ });
    vi.spyOn(btn, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      bottom: 120,
      left: 40,
      right: 90,
      width: 50,
      height: 20,
      x: 40,
      y: 100,
      toJSON: () => ({}),
    } as DOMRect);
    fireEvent.click(btn);
    const pop = screen.getByRole('group');
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    expect(btn).toHaveAttribute('aria-controls', pop.id);
    expect(pop).toHaveStyle({ position: 'fixed', top: '126px', left: '40px' });
    expect(pop).toHaveTextContent('Sky Team: 2 awards');
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Spiel des Jahres');
    expect(items[0]).toHaveTextContent('2024');
    expect(items[1]).toHaveTextContent('Golden Geek Best Two-Player Game');

    fireEvent.click(btn);
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(btn).not.toHaveAttribute('aria-controls');
  });

  it('keeps the list on screen when the pill sits near the right edge', () => {
    render(<AwardsBadge itemName="Sky Team" awards={awards} />);
    const btn = screen.getByRole('button', { name: /Sky Team/ });
    vi.spyOn(btn, 'getBoundingClientRect').mockReturnValue({
      top: 10,
      bottom: 30,
      left: window.innerWidth - 30,
      right: window.innerWidth,
      width: 30,
      height: 20,
      x: 0,
      y: 10,
      toJSON: () => ({}),
    } as DOMRect);
    fireEvent.click(btn);
    const pop = screen.getByRole('group');
    expect(pop.style.left).toBe(`${window.innerWidth - 260 - 8}px`);
    expect(pop.style.width).toBe('260px');
  });

  it('opens above the pill when the list would run off the bottom of the screen', () => {
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 200 });
    try {
      render(<AwardsBadge itemName="Azul" awards={awards} />);
      const btn = screen.getByRole('button');
      const near = window.innerHeight - 40;
      vi.spyOn(btn, 'getBoundingClientRect').mockReturnValue({
        top: near,
        bottom: near + 20,
        left: 40,
        right: 90,
        width: 50,
        height: 20,
        x: 40,
        y: near,
        toJSON: () => ({}),
      } as DOMRect);
      fireEvent.click(btn);
      expect(screen.getByRole('group').style.top).toBe(`${near - 6 - 200}px`);
    } finally {
      if (desc) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', desc);
    }
  });

  it('shows on hover and hides when the pointer leaves, unless it was clicked open', () => {
    render(<AwardsBadge itemName="Sky Team" awards={awards} />);
    const btn = screen.getByRole('button', { name: /Sky Team/ });
    fireEvent.mouseEnter(btn);
    expect(screen.getByRole('group')).toBeInTheDocument();
    fireEvent.mouseLeave(btn);
    expect(screen.queryByRole('group')).not.toBeInTheDocument();

    fireEvent.mouseEnter(btn);
    fireEvent.click(btn);
    fireEvent.mouseLeave(btn);
    expect(screen.getByRole('group')).toBeInTheDocument();
  });

  it('closes on Escape, on a click elsewhere, and when the page scrolls', () => {
    render(
      <div>
        <AwardsBadge itemName="Sky Team" awards={awards} />
        <p>elsewhere</p>
      </div>,
    );
    const btn = screen.getByRole('button', { name: /Sky Team/ });
    fireEvent.click(btn);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('group')).not.toBeInTheDocument();

    fireEvent.click(btn);
    fireEvent.mouseDown(screen.getByText('elsewhere'));
    expect(screen.queryByRole('group')).not.toBeInTheDocument();

    fireEvent.click(btn);
    fireEvent.mouseDown(btn);
    expect(screen.getByRole('group')).toBeInTheDocument();
    fireEvent.scroll(window);
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });

  it('does not let the click reach a row behind it', () => {
    const onRow = vi.fn();
    render(
      <button type="button" onClick={onRow}>
        <AwardsBadge itemName="Sky Team" awards={awards} />
      </button>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Sky Team/ }));
    expect(onRow).not.toHaveBeenCalled();
  });

  it('closes on a second tap even though touch never sends mouseleave', () => {
    render(<AwardsBadge itemName="Sky Team" awards={awards} />);
    const btn = screen.getByRole('button', { name: /Sky Team/ });
    fireEvent.mouseEnter(btn);
    fireEvent.click(btn);
    expect(screen.getByRole('group')).toBeInTheDocument();
    fireEvent.mouseEnter(btn);
    fireEvent.click(btn);
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });
});

describe('AwardsBadge with honours other than wins', () => {
  const nominee = (year: number) => ({ name: 'Golden Geek Best Game', year, result: 'Nominee' });

  it('counts only the wins on the trophy, the rest one quiet line in its list', () => {
    render(
      <AwardsBadge
        itemName="Spirit Island"
        awards={[...awards, nominee(2017), nominee(2018), { name: 'SdJ', year: 2018, result: 'Recommended' }]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Spirit Island: 2 awards, show which' }));
    expect(screen.getByText('Nominated twice · Recommended once')).toBeInTheDocument();
  });

  it('shows a grey rosette and the count for a game with honours but no wins, named with what they are', () => {
    render(<AwardsBadge itemName="Clocktower" awards={[nominee(2020), nominee(2021), nominee(2022)]} />);
    const pill = screen.getByRole('button', { name: 'Clocktower: 3 honours (Nominated 3 times), show which' });
    expect(pill).toHaveTextContent(/^3$/);
    expect(pill).not.toHaveTextContent('🏆');
  });

  it("shares the keyword pill's shape", () => {
    render(<AwardsBadge itemName="Clocktower" awards={[nominee(2020)]} />);
    for (const c of pillShapeClass.split(' ')) {
      expect(screen.getByRole('button', { name: /Clocktower/ })).toHaveClass(c);
    }
  });
});

describe('AwardsSection', () => {
  it('lists every win, with its year, under an Awards heading', () => {
    const { container } = render(<AwardsSection awards={awards} />);
    const section = container.firstElementChild!;
    expect(section).toHaveClass('detail-section', 'row-awards');
    expect(screen.getByRole('heading', { level: 3, name: 'Awards' })).toBeInTheDocument();
    const items = screen.getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      'Spiel des Jahres, 2024',
      'Golden Geek Best Two-Player Game, 2023',
    ]);
  });

  it('lists the other honours after the wins, three at first and the rest behind a button', () => {
    const others = [2016, 2017, 2018, 2019, 2020].map((year) => ({
      name: 'Golden Geek Best Game',
      year,
      result: 'Nominee',
    }));
    render(<AwardsSection awards={[...awards, ...others]} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Other honours · 5' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText('Golden Geek Best Game, 2020 · Nominee')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '2 more' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(7);
    expect(screen.queryByRole('button', { name: /more$/ })).not.toBeInTheDocument();
  });

  it('renders nothing for an entry with no wins', () => {
    const { container } = render(<AwardsSection awards={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('AwardsBadge: defaults, wording and classes', () => {
  const nominee = (n: number) => ({ name: `Prize ${n}`, year: 2020 + n, result: 'Nominee' });

  it('renders nothing when no awards are given at all', () => {
    const badge = render(<AwardsBadge itemName="Bare" />);
    expect(badge.container).toBeEmptyDOMElement();
    const section = render(<AwardsSection />);
    expect(section.container).toBeEmptyDOMElement();
  });

  it('counts one honour in the singular, in the rosette pill', () => {
    render(<AwardsBadge itemName="Solo" awards={[nominee(1)]} />);
    expect(screen.getByRole('button', { name: 'Solo: 1 honour (Nominated once), show which' })).toBeInTheDocument();
  });

  it('colours the gold pill deeper while open, and the grey one lighter', () => {
    render(<AwardsBadge itemName="Gold" awards={[awards[0]]} />);
    const gold = screen.getByRole('button', { name: /Gold/ });
    expect(gold).toHaveClass('border-gold/40', 'bg-gold/12');
    expect(gold).not.toHaveClass('bg-gold/24');
    fireEvent.click(gold);
    expect(gold).toHaveClass('border-gold/65', 'bg-gold/24');
    expect(gold).not.toHaveClass('bg-gold/12');

    render(<AwardsBadge itemName="Grey" awards={[nominee(1)]} />);
    const grey = screen.getByRole('button', { name: /Grey/ });
    expect(grey).toHaveClass('border-border', 'bg-bg2');
    fireEvent.click(grey);
    expect(grey).toHaveClass('border-border-hover', 'bg-surface');
    expect(grey).not.toHaveClass('bg-bg2');
  });

  it("lists a pill's honours in a plain row, and says nothing under a win-only list", () => {
    render(<AwardsBadge itemName="One Win" awards={[awards[0]]} />);
    fireEvent.click(screen.getByRole('button', { name: /One Win/ }));
    const list = screen.getByRole('list');
    expect(list).toHaveClass('flex', 'gap-0.75');
    expect(list).not.toHaveClass('grid');
    expect(screen.getByRole('group', { name: 'One Win: 1 award' }).querySelector('p')).toBeNull();
  });

  it('says what the rest come to under the wins, when there are any', () => {
    render(<AwardsBadge itemName="Mixed" awards={[awards[0], nominee(1)]} />);
    fireEvent.click(screen.getByRole('button', { name: /Mixed/ }));
    expect(screen.getByRole('group', { name: 'Mixed: 1 award' }).querySelector('p')).toHaveTextContent(
      'Nominated once',
    );
  });

  it('heads the wins and the other honours of an open card only when there are some', () => {
    const { unmount } = render(<AwardsSection awards={[awards[0]]} />);
    expect(screen.getByRole('heading', { name: 'Awards' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Other honours/ })).not.toBeInTheDocument();
    expect(screen.getByRole('list')).toHaveClass('grid');
    unmount();

    render(<AwardsSection awards={[nominee(1), nominee(2)]} />);
    expect(screen.queryByRole('heading', { name: 'Awards' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Other honours · 2' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /more$/ })).not.toBeInTheDocument();
  });

  it('shows three other honours and a button for the rest, which shows them all', () => {
    render(<AwardsSection awards={[1, 2, 3, 4, 5].map(nominee)} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: '2 more' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.queryByRole('button', { name: /more$/ })).not.toBeInTheDocument();
  });
});
