import { WishlistFixture } from './helpers/WishlistFixture';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FilterBar from '../components/FilterBar/FilterBar';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';

function renderFilterBar(url = '/') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <CollectionFixture>
        <FilterProvider>
          <WishlistFixture>
            <FilterBar />
          </WishlistFixture>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

function getDDButton(label: string) {
  return screen.getByRole('button', { name: (name) => name.includes(label) });
}

describe('FilterBar', () => {
  it('has the search on the left and the four pills, Sort first, on the right', () => {
    renderFilterBar();
    const search = screen.getByPlaceholderText('Search games...');
    const pills = ['Sort', 'Time', 'Keywords'].map(getDDButton);
    for (const pill of pills) {
      expect(search.compareDocumentPosition(pill) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(pills[0].textContent).toContain('A\u2192Z');
    const players = screen.getByRole('textbox', { name: 'Number of players' });
    expect(search.compareDocumentPosition(players) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('opts the search field out of iOS autocorrect', () => {
    renderFilterBar();
    const input = screen.getByPlaceholderText('Search games...');
    expect(input).toHaveAttribute('autocapitalize', 'off');
    expect(input).toHaveAttribute('autocorrect', 'off');
    expect(input).toHaveAttribute('spellcheck', 'false');
    expect(input).toHaveAttribute('enterkeyhint', 'search');
  });

  it('opening one menu closes another', () => {
    renderFilterBar();
    fireEvent.click(getDDButton('Time'));
    expect(screen.getByText('Up to 15 min')).toBeInTheDocument();
    fireEvent.click(getDDButton('Keywords'));
    expect(screen.queryByText('Up to 15 min')).not.toBeInTheDocument();
  });
});

describe('the chips under the search', () => {
  it('show what a typed search was understood as, and nothing for plain names', () => {
    renderFilterBar();
    const search = screen.getByPlaceholderText('Search games...');
    fireEvent.change(search, { target: { value: 'catan' } });
    expect(screen.queryByRole('list', { name: 'Search understood as' })).toBeNull();
    fireEvent.change(search, { target: { value: 'party 4 players' } });
    const chips = within(screen.getByRole('list', { name: 'Search understood as' })).getAllByRole('listitem');
    expect(chips.map((c) => c.textContent)).toEqual(['Party', '4 players']);
  });
});

describe('Time menu', () => {
  it('offers the budgets as one choice, picks one and shows it on the pill', () => {
    renderFilterBar();
    fireEvent.click(getDDButton('Time'));
    const group = screen.getByRole('radiogroup', { name: 'Time available' });
    expect(
      within(group)
        .getAllByRole('radio')
        .map((r) => r.textContent),
    ).toEqual(['Any', 'Up to 15 min', 'Up to 30 min', 'Up to 1 hr']);
    expect(within(group).getByRole('radio', { name: 'Any' })).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(within(group).getByRole('radio', { name: 'Up to 1 hr' }));
    // The pick closes the menu and the pill names it.
    expect(screen.queryByRole('radiogroup')).toBeNull();
    fireEvent.click(getDDButton('Time'));
    expect(screen.getByRole('radio', { name: 'Up to 1 hr' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('radio', { name: 'Any' }));
    expect(getDDButton('Time')).toBeInTheDocument();
  });

  it('is one Tab stop, and the arrow keys move between options without picking', () => {
    renderFilterBar();
    fireEvent.click(getDDButton('Time'));
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1, -1]);
    radios[0].focus();
    fireEvent.keyDown(radios[0], { key: 'ArrowDown' });
    expect(radios[1]).toHaveFocus();
    fireEvent.keyDown(radios[1], { key: 'End' });
    expect(radios[3]).toHaveFocus();
    expect(screen.getAllByRole('radio')).toHaveLength(4);
  });
});

describe('Players box', () => {
  it('hides its grey Any while focused, so the cursor is not drawn over it, and keeps the system keypad away, for the pad of its own', () => {
    renderFilterBar();
    const box = screen.getByRole('textbox', { name: 'Number of players' });
    expect(box.className).toContain('focus:placeholder:text-transparent');
    expect(box).toHaveAttribute('inputmode', 'none');
  });

  it('takes a typed count too, keeps it to numbers and 99, and clears to Any', () => {
    renderFilterBar();
    const box = screen.getByRole('textbox', { name: 'Number of players' });
    expect(box).toHaveValue('');
    fireEvent.change(box, { target: { value: '4' } });
    expect(box).toHaveValue('4');
    expect(screen.getByRole('textbox', { name: 'Number of players' })).toHaveValue('4');
    fireEvent.change(box, { target: { value: '4x' } });
    expect(box).toHaveValue('4');
    fireEvent.change(box, { target: { value: '30' } });
    expect(box).toHaveValue('30');
    fireEvent.change(box, { target: { value: '60' } });
    expect(box).toHaveValue('60');
    fireEvent.change(box, { target: { value: '150' } });
    expect(box).toHaveValue('99');
    fireEvent.change(box, { target: { value: '' } });
    expect(box).toHaveValue('');
  });
});

describe('Keywords panel', () => {
  it('shows every keyword once, in its labelled group', () => {
    renderFilterBar();
    fireEvent.click(getDDButton('Keywords'));
    for (const title of ['Play style', 'Game type', 'Good for']) {
      expect(screen.getByRole('group', { name: title })).toBeInTheDocument();
    }
    const how = screen.getByRole('group', { name: 'Play style' });
    expect(within(how).getByRole('button', { name: 'Bluffing' })).toBeInTheDocument();
    const kind = screen.getByRole('group', { name: 'Game type' });
    expect(within(kind).getByRole('button', { name: 'Social' })).toBeInTheDocument();
    expect(within(how).getByRole('button', { name: 'Hidden Roles' })).toBeInTheDocument();
    expect(within(how).queryByRole('button', { name: 'Social' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Portable' })).not.toBeInTheDocument();
    for (const name of ['Strategy', 'Bluffing', 'Active', 'Cards']) {
      expect(screen.getAllByRole('button', { name })).toHaveLength(1);
    }
  });

  it('toggles a keyword, pressed while chosen, and counts them on the pill', () => {
    renderFilterBar();
    fireEvent.click(getDDButton('Keywords'));
    const tile = screen.getByRole('button', { name: 'Bluffing' });
    expect(tile).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(tile);
    expect(tile).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Deduction' }));
    expect(getDDButton('Keywords').textContent).toContain('2');
    fireEvent.click(tile);
    expect(tile).toHaveAttribute('aria-pressed', 'false');
  });

  it('switches between matching any and matching all', () => {
    renderFilterBar();
    fireEvent.click(getDDButton('Keywords'));
    const sw = screen.getByRole('switch', { name: 'Match all filters' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw);
    expect(sw).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(sw);
    expect(sw).toHaveAttribute('aria-checked', 'false');
  });
});

describe('Sort menu', () => {
  it('selects a sort option and shows it on the pill', () => {
    renderFilterBar();
    fireEvent.click(getDDButton('Sort'));
    fireEvent.click(screen.getByText('Quickest First'));
    expect(getDDButton('Sort').textContent).toContain('Quickest');
  });

  it('offers Most votes on the wishlist only, which has votes', () => {
    renderFilterBar();
    fireEvent.click(getDDButton('Sort'));
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual([
      'Group by Type',
      'A\u2192Z',
      'Quickest First',
      'Longest First',
    ]);
    cleanup();
    renderFilterBar('/?c=want');
    fireEvent.click(getDDButton('Sort'));
    fireEvent.click(screen.getByRole('radio', { name: 'Most votes' }));
    expect(getDDButton('Votes')).toBeInTheDocument();
  });
});

describe('SearchInput', () => {
  it('updates search value on input change', () => {
    renderFilterBar();
    const input = screen.getByPlaceholderText('Search games...');
    fireEvent.change(input, { target: { value: 'catan' } });
    expect(input).toHaveValue('catan');
  });
});

describe('Dropdown', () => {
  it('closes when clicking outside', () => {
    renderFilterBar();
    fireEvent.click(getDDButton('Time'));
    expect(screen.getByText('Up to 15 min')).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByText('Up to 15 min')).not.toBeInTheDocument();
  });

  it('says whether its panel is open and which element it is', () => {
    renderFilterBar();
    const pill = getDDButton('Time');
    expect(pill).toHaveAttribute('aria-expanded', 'false');
    expect(pill).not.toHaveAttribute('aria-controls');
    fireEvent.click(pill);
    expect(pill).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(pill.getAttribute('aria-controls')!)).toHaveAttribute('data-dd', 'duration');
  });

  it('closes on Escape and hands focus back to its pill', () => {
    renderFilterBar();
    const pill = getDDButton('Time');
    fireEvent.click(pill);
    expect(document.querySelector('[data-dd="duration"]')).not.toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('[data-dd="duration"]')).toBeNull();
    expect(pill).toHaveFocus();
  });

  it('shuts when focus moves outside it, but not within it', () => {
    renderFilterBar();
    const pill = getDDButton('Time');
    fireEvent.click(pill);
    const inside = screen.getByRole('radio', { name: 'Up to 15 min' });
    fireEvent.blur(pill, { relatedTarget: inside });
    expect(document.querySelector('[data-dd="duration"]')).not.toBeNull();
    fireEvent.blur(pill, { relatedTarget: getDDButton('Keywords') });
    expect(document.querySelector('[data-dd="duration"]')).toBeNull();
  });

  it('ignores other keys while open', () => {
    renderFilterBar();
    fireEvent.click(getDDButton('Time'));
    fireEvent.keyDown(document, { key: 'a' });
    expect(document.querySelector('[data-dd="duration"]')).not.toBeNull();
  });
});
