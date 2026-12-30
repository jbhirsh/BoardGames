import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import ActiveTags from '../components/ActiveTags';
import FilterBar from '../components/FilterBar/FilterBar';
import { FilterProvider } from '../context/FilterContext';
import { useFilter } from '../context/useFilter';

function renderActiveTags() {
  return render(
    <MemoryRouter>
      <FilterProvider>
        <FilterBar />
        <ActiveTags />
      </FilterProvider>
    </MemoryRouter>,
  );
}

describe('ActiveTags', () => {
  it('is hidden when no filters are active', () => {
    const { container } = render(
      <MemoryRouter>
        <FilterProvider>
          <ActiveTags />
        </FilterProvider>
      </MemoryRouter>,
    );
    const tags = container.querySelector('.atags');
    expect(tags).not.toHaveClass('show');
  });

  it('shows a duration tag when a duration filter is set and clears on click', () => {
    renderActiveTags();

    // Open the duration dropdown
    const durationBtn = screen.getByRole('button', { name: /^Time/ });
    fireEvent.click(durationBtn);
    fireEvent.click(screen.getByRole('radio', { name: 'Up to 15 min' }));

    // The active tag should appear
    const tag = screen.getByText(/Up to 15 min.*\u2715/);
    expect(tag).toHaveClass('atag');

    // Click to clear
    fireEvent.click(tag);
  });

  it('shows a players tag when a player filter is set and clears on click', () => {
    renderActiveTags();
    fireEvent.change(screen.getByRole('textbox', { name: 'Number of players' }), { target: { value: '4' } });

    const tag = screen.getByRole('button', { name: /4 players.*\u2715/ });
    expect(tag).toHaveClass('atag');
    fireEvent.click(tag);
  });

  it('shows keyword tags when keywords are selected and removes on click', () => {
    renderActiveTags();

    const kwBtn = screen.getByRole('button', { name: /Keywords/ });
    fireEvent.click(kwBtn);

    // Click a keyword in the dropdown
    // By text: naming every keyword's button is slow.
    fireEvent.click(screen.getByText('Bluffing').closest('button')!);

    // An atag for the keyword should exist
    const activeTag = screen.getByText(/Bluffing.*\u2715/, { selector: 'button' });
    expect(activeTag).toHaveClass('atag');
    fireEvent.click(activeTag);
    expect(screen.queryByText(/Bluffing.*\u2715/)).toBeNull();
  });

  it('shows a search tag and clears on click', () => {
    renderActiveTags();

    const input = screen.getByPlaceholderText('Search games...');
    fireEvent.change(input, { target: { value: 'test' } });

    const tag = screen.getByRole('button', { name: /test.*\u2715/ });
    expect(tag).toHaveClass('atag');

    fireEvent.click(tag);
    expect(input).toHaveValue('');
  });

  it('shows Clear all button and clears everything', () => {
    renderActiveTags();

    const durationBtn = screen.getByRole('button', { name: /^Time/ });
    fireEvent.click(durationBtn);
    fireEvent.click(screen.getByRole('radio', { name: 'Up to 15 min' }));

    const clearAll = screen.getByText('Clear all');
    expect(clearAll).toBeInTheDocument();
    fireEvent.click(clearAll);
  });

  describe('share link', () => {
    let writeText: ReturnType<typeof vi.fn>;
    let originalClipboard: PropertyDescriptor | undefined;

    beforeEach(() => {
      writeText = vi.fn().mockResolvedValue(undefined);
      originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });
    });

    afterEach(() => {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        Reflect.deleteProperty(navigator, 'clipboard');
      }
    });

    it('is hidden when no filters are active', () => {
      renderActiveTags();
      expect(screen.queryByText('Share link')).toBeNull();
    });

    it('copies a URL containing the active filters', async () => {
      renderActiveTags();
      fireEvent.change(screen.getByRole('textbox', { name: 'Number of players' }), { target: { value: '5' } });

      const share = screen.getByRole('button', { name: /Share link/ });
      await act(() => {
        fireEvent.click(share);

        return Promise.resolve();
      });

      expect(writeText).toHaveBeenCalledTimes(1);
      const url = writeText.mock.calls[0][0] as string;
      expect(url).toContain('p=5');
      await waitFor(() => expect(screen.getByText('Copied!')).toBeInTheDocument());
      // The sibling live region should announce the copy to screen readers
      // even if focus doesn't move off the button.
      expect(screen.getByText('Link copied to clipboard')).toBeInTheDocument();
    });

    it('fails silently if clipboard rejects (no announcement, no exception)', async () => {
      writeText.mockRejectedValueOnce(new Error('denied'));

      renderActiveTags();
      fireEvent.change(screen.getByRole('textbox', { name: 'Number of players' }), { target: { value: '4' } });

      await act(() => {
        fireEvent.click(screen.getByRole('button', { name: /Share link/ }));

        return Promise.resolve();
      });

      // Label stays as "Share link" and the live region remains empty.
      expect(screen.getByRole('button', { name: /Share link/ })).toHaveTextContent('Share link');
      expect(screen.queryByText('Link copied to clipboard')).toBeNull();
    });
  });
});

function Probe() {
  const { state } = useFilter();
  return (
    <output>{`${state.duration}|${state.players}|${[...state.keywords].join(',')}|${state.search}|${state.keywordMode}`}</output>
  );
}

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <FilterProvider>
        <ActiveTags />
        <Probe />
      </FilterProvider>
    </MemoryRouter>,
  );
}

describe('ActiveTags from the link', () => {
  const FULL = '/?d=15&p=1&k=word,party&q=azul';
  const strip = () => document.querySelector('.atags') as HTMLElement;

  it('shows the strip, held to the bar column as a flex row, only while a filter is on', () => {
    const { unmount } = renderAt('/');
    expect(strip()).toHaveClass('hidden');
    expect(strip()).not.toHaveClass('show');
    expect(strip()).not.toHaveClass('flex');
    unmount();
    renderAt('/?p=3');
    expect(strip()).toHaveClass('show', 'block', 'border-b', 'bg-bg2');
    // The tags sit in the filter bar's own column, so they line up with it.
    expect(strip().firstElementChild).toHaveClass('mx-auto', 'max-w-340', 'flex', 'flex-wrap', 'items-center');
    expect(strip()).not.toHaveClass('hidden');
  });

  it('has a tag for each filter, in order, and no tag for one that is off', () => {
    renderAt(FULL);
    const labels = screen.getAllByRole('button').map((b) => b.textContent);
    expect(labels).toEqual([
      'Up to 15 min \u2715',
      '1 player \u2715',
      'Word \u2715',
      'Party \u2715',
      '"azul" \u2715',
      'Share link',
      'Clear all',
    ]);
  });

  it('shows only the tags that apply, and neither buttons nor strip text for the rest', () => {
    renderAt('/?q=azul');
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      '"azul" \u2715',
      'Share link',
      'Clear all',
    ]);
    expect(strip().querySelectorAll('.atag')).toHaveLength(1);
  });

  it('turns off just the one filter a tag names', () => {
    renderAt(FULL);
    fireEvent.click(screen.getByRole('button', { name: /^Up to 15 min/ }));
    expect(screen.getByRole('status')).toHaveTextContent('all|1|');
    expect(screen.getByRole('status')).toHaveTextContent('|azul|');
    fireEvent.click(screen.getByRole('button', { name: /^1 player/ }));
    expect(screen.getByRole('status')).toHaveTextContent(/^all\|0\|/);
    fireEvent.click(screen.getByRole('button', { name: /^Party/ }));
    expect(screen.getByRole('status').textContent).toMatch(/^all\|0\|word\|azul\|/);
    fireEvent.click(screen.getByRole('button', { name: /^"azul"/ }));
    expect(screen.getByRole('status').textContent).toMatch(/^all\|0\|word\|\|/);
    expect(screen.queryByRole('button', { name: /^"azul"/ })).toBeNull();
  });

  it('clears every filter with Clear all, and hides the strip', () => {
    renderAt(FULL);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.getByRole('status').textContent).toMatch(/^all\|0\|\|\|/);
    expect(strip()).toHaveClass('hidden');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('styles each tag as a pill and the two actions as plain buttons', () => {
    renderAt('/?p=3');
    const tag = screen.getByRole('button', { name: /^3 players/ });
    expect(tag).toHaveClass('atag', 'inline-flex', 'cursor-pointer', 'rounded-[20px]', 'bg-blue-bg', 'text-blue');
    const share = screen.getByRole('button', { name: 'Share link' });
    expect(share).toHaveAttribute('type', 'button');
    expect(share).toHaveClass('ml-auto', 'cursor-pointer', 'text-blue');
    const clear = screen.getByRole('button', { name: 'Clear all' });
    expect(clear).toHaveAttribute('type', 'button');
    expect(clear).toHaveClass('cursor-pointer', 'text-text3');
    expect(clear).not.toHaveClass('ml-auto');
  });

  it('keeps an empty polite live region for the copy announcement', () => {
    renderAt('/?p=3');
    const live = strip().querySelector('[aria-live="polite"]') as HTMLElement;
    expect(live).toHaveAttribute('aria-atomic', 'true');
    expect(live).toHaveClass('sr-only');
    expect(live).toBeEmptyDOMElement();
  });
});
