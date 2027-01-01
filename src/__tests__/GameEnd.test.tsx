import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import GameEnd from '../components/GameEnd';
import type { RuleLine } from '../data/scoreCalculators';

const lines: RuleLine[] = [
  { text: 'Cure all **4** diseases.', outcome: 'win', page: 5 },
  { text: 'A player cannot draw a card.', outcome: 'lose', page: 6, more: [{ page: 7 }] },
  { text: 'The last round is played.', outcome: 'neither' },
  { text: 'Each city is worth **2** points.' },
];

function renderEnd(props: Partial<React.ComponentProps<typeof GameEnd>> = {}) {
  const onOpen = vi.fn();
  render(
    <MemoryRouter>
      <GameEnd lines={lines} pdf="/rules/x.pdf" label="Base game" readerFailed={false} onOpen={onOpen} {...props} />
    </MemoryRouter>,
  );
  return onOpen;
}

describe('GameEnd', () => {
  it('opens with a calculator card when the game has a score pad, and has none otherwise', () => {
    const { unmount } = render(
      <MemoryRouter>
        <GameEnd
          lines={lines}
          score={{ to: '/score/x', state: null }}
          pdf="/rules/x.pdf"
          label="Base game"
          readerFailed={false}
          onOpen={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: 'Calculator' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('link', { name: 'Open the full score page' })).toHaveAttribute('href', '/score/x');
    unmount();
    renderEnd();
    expect(screen.queryByRole('button', { name: 'Calculator' })).toBeNull();
  });

  it('sorts the ways the game ends into a card for each outcome, and the point lines into Scoring Rules', () => {
    renderEnd();
    expect(within(screen.getByRole('region', { name: 'You win when' })).getByText(/Cure all/)).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'You lose when' })).getByText(/cannot draw/)).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'The game ends when' })).getByText(/last round/),
    ).toBeInTheDocument();
    const scoring = screen.getByRole('region', { name: 'Scoring rules' });
    expect(within(scoring).getByText(/worth/)).toBeInTheDocument();
    expect(within(scoring).queryByText(/Cure all/)).toBeNull();
  });

  it('leaves out a card with no lines and the Scoring Rules when there are no point lines', () => {
    renderEnd({ lines: [lines[0]] });
    expect(screen.queryByRole('region', { name: 'You lose when' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'The game ends when' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).toBeNull();
  });

  it('puts the intro first in Scoring Rules, so a game with no points says so', () => {
    renderEnd({ lines: [lines[0]], intro: 'No points are kept. You win or lose together.' });
    const items = within(screen.getByRole('region', { name: 'Scoring rules' })).getAllByRole('listitem');
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent('No points are kept. You win or lose together.');
  });

  it('draws a **number** blue and gives each cited page a chip that opens it', () => {
    const onOpen = renderEnd();
    expect(screen.getByText('4').tagName).toBe('B');
    const lose = screen.getByRole('region', { name: 'You lose when' });
    expect(within(lose).getAllByRole('link')).toHaveLength(2);
    fireEvent.click(within(lose).getAllByRole('link')[1]);
    expect(onOpen).toHaveBeenCalledWith({ page: 7 });
  });

  it('shows a win or lose line as its condition alone, whatever an older card opened it with', () => {
    renderEnd({
      lines: [
        { text: 'The players win together as soon as cures to all **4** diseases are found.', outcome: 'win' },
        { text: 'The players lose if 8 outbreaks occur.', outcome: 'lose' },
        { text: 'You lose when the deck runs out.', outcome: 'lose' },
        { text: 'The players lose if the clock runs down.', outcome: 'neither' },
        { text: 'Player win if the bank is empty.', outcome: 'win' },
        { text: 'The player lose when the bell rings.', outcome: 'lose' },
      ],
    });
    expect(screen.getByText('The bank is empty.')).toBeInTheDocument();
    expect(screen.getByText('The bell rings.')).toBeInTheDocument();
    expect(screen.getByText(/^Cures to all/)).toBeInTheDocument();
    expect(screen.getByText('8 outbreaks occur.')).toBeInTheDocument();
    expect(screen.getByText('The deck runs out.')).toBeInTheDocument();
    expect(screen.getByText('The players lose if the clock runs down.')).toBeInTheDocument();
  });

  it('bolds only the **numbers**, of any length, and leaves the words round them plain', () => {
    renderEnd({ lines: [{ text: 'Reach **12** points before **3** rounds pass.', outcome: 'win' }] });
    const bold = screen.getAllByText(/^(12|3)$/);
    expect(bold.map((b) => b.tagName)).toEqual(['B', 'B']);
    expect(screen.getByText(/Reach/).querySelectorAll('b')).toHaveLength(2);
    expect(screen.getByText(/Reach/).textContent).toBe('Reach 12 points before 3 rounds pass.');
  });

  it('strips an older opening in each of its spellings, and only from the start', () => {
    const opened = [
      'The player win if A.',
      'Players win when B.',
      'The players  lose  together  as soon as  C.',
      'you  lose  when  D.',
    ];
    const kept = ['They say the players lose if E.', 'Players win E, if F.'];
    const { container } = render(
      <GameEnd
        lines={[
          ...opened.map((text) => ({ text, outcome: 'win' as const })),
          ...kept.map((text) => ({ text, outcome: 'lose' as const })),
        ]}
        pdf="/rules/x.pdf"
        label="Base game"
        readerFailed={false}
        onOpen={vi.fn()}
      />,
    );
    const shown = [...container.querySelectorAll('li > :first-child')].map((el) => el.textContent);
    expect(shown).toEqual(['A.', 'B.', 'C.', 'D.', 'They say the players lose if E.', 'Players win E, if F.']);
  });

  it('strips the opening and starts with a capital inside bold words too', () => {
    renderEnd({
      lines: [
        { text: '**You win if** 3 are left.', outcome: 'win' },
        { text: '**You win if everyone** passes.', outcome: 'win' },
        { text: '**first to 10** wins.', outcome: 'win' },
        { text: 'You win if  **you** pass.', outcome: 'win' },
      ],
    });
    expect(screen.getAllByText(/./, { selector: 'b' }).map((b) => b.textContent)).toEqual([
      'You win if',
      'Everyone',
      'First to 10',
      'You',
    ]);
  });

  it('draws a badge only for a win or a lose card, and a chip column only for a line with a page', () => {
    renderEnd();
    const win = screen.getByRole('region', { name: 'You win when' });
    expect(win.querySelectorAll('h2 [aria-hidden="true"] svg')).toHaveLength(1);
    const neither = screen.getByRole('region', { name: 'The game ends when' });
    expect(neither.querySelector('h2 [aria-hidden="true"]')).toBeNull();
    expect(within(neither).queryAllByRole('link')).toHaveLength(0);
    expect(neither.querySelectorAll('li > div > :nth-child(2)')).toHaveLength(0);
    expect(win.querySelectorAll('li > div > :nth-child(2)')).toHaveLength(1);
  });

  it('gives every chip its full height, alone or one of several', () => {
    renderEnd();
    const win = within(screen.getByRole('region', { name: 'You win when' })).getByRole('link', { name: /p\.5/ });
    const [first, second] = within(screen.getByRole('region', { name: 'You lose when' })).getAllByRole('link');
    expect(win).toHaveClass('h-11');
    expect(first).toHaveClass('h-11');
    expect(second).toHaveClass('h-11');
  });

  it('folds and opens the Scoring Rules from their title', () => {
    renderEnd();
    const toggle = screen.getByRole('button', { name: 'Scoring Rules' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText(/worth/)).not.toBeVisible();
    fireEvent.click(toggle);
    expect(screen.getByText(/worth/)).toBeVisible();
  });

  it('shows what follows the Scoring Rules', () => {
    renderEnd({ extra: <p>Open an issue</p> });
    expect(screen.getByText('Open an issue')).toBeInTheDocument();
  });
});
