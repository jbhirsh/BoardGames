import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import WriteUpSheet from '../components/WriteUpSheet';
import type { DraftSection } from '../client/writeUpApi';
import { stubGraphql } from './helpers/graphqlFetch';

// The write-up sheet's look (#405), where it touches
// what is read: the game's art in the sheet's header, only when it shows; the
// title named in one line; each section's name read once, from its legend,
// though a header row shows it.

const DRAFT: DraftSection[] = [
  { heading: 'The Idea', body: 'You are a jewel thief at a masquerade.', unsourced: [] },
  { heading: 'How It Plays', body: 'Move guests, pick up gems, in 7 rounds.', unsourced: [] },
];
const ART = '/art/suspicion-0123456789ab.webp';

function renderSheet(img?: string) {
  stubGraphql({ ToolIdeas: () => ({ toolIdeas: [] }) });
  render(
    <WriteUpSheet
      gameId="suspicion"
      name="Suspicion"
      img={img}
      draft={DRAFT}
      toolsNote={null}
      onPublished={vi.fn()}
      onRedrafted={vi.fn()}
      onDiscarded={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  const dialog = screen.getByRole('dialog', { name: 'Write-up: Suspicion' });
  // The header with the art and the one Close is the editor's; the sheet opens as the text.
  fireEvent.click(within(dialog).getByRole('button', { name: 'Edit' }));
  return dialog;
}

describe('the write-up sheet’s look', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the game’s art in its header, as decoration, only when the game has some', () => {
    const sheet = renderSheet(ART);
    const art = sheet.querySelector('img');
    expect(art).toHaveAttribute('src', ART);
    expect(art).toHaveAttribute('alt', '');
    expect(within(sheet).queryByRole('img')).toBeNull();
  });

  it('shows no picture for a game with no art', () => {
    expect(renderSheet().querySelector('img')).toBeNull();
  });

  it('drops the picture when the art fails to load, keeping the title', () => {
    const sheet = renderSheet(ART);
    fireEvent.error(sheet.querySelector('img')!);
    expect(sheet.querySelector('img')).toBeNull();
    expect(within(sheet).getByRole('heading', { level: 3, name: 'Write-up: Suspicion' })).toBeInTheDocument();
  });

  it('names its title in one line, "Write-up: <game>", though it shows in two', () => {
    const sheet = renderSheet();
    const title = within(sheet).getByRole('heading', { level: 3, name: 'Write-up: Suspicion' });
    expect(within(title).getByText('Write-up')).toBeInTheDocument();
    expect(within(title).getByText('Suspicion')).toBeInTheDocument();
  });

  it('reads each section’s name from its legend, which only a screen reader sees', () => {
    const sheet = renderSheet();
    const legends = within(sheet)
      .getAllByRole('group')
      .map((group) => group.querySelector(':scope > legend')!);
    expect(legends.map((legend) => legend.textContent)).toEqual(['Section 1', 'Section 2']);
    for (const legend of legends) {
      expect(legend.parentElement!.firstElementChild).toBe(legend);
      expect(legend).toHaveClass('sr-only');
    }
  });

  it('reads a section’s name once: the name it shows is hidden, Remove section kept in its group', () => {
    const sheet = renderSheet();
    const group = within(sheet).getByRole('group', { name: 'Section 2' });
    const shown = within(group).getAllByText(/^Section 2$/);
    const read = shown.filter((node) => node.closest('[aria-hidden="true"]') === null);
    expect(read).toEqual([group.querySelector('legend')]);
    expect(within(group).getByRole('button', { name: 'Remove section 2' })).toBeInTheDocument();
  });
});
