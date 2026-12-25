import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import GameDetail from '../components/GameDetail';

const sections = [
  { heading: 'How It Works', body: 'Everyone gets a secret role.' },
  { heading: 'Why It Works', body: 'Ten minutes, then play again.' },
];

describe('GameDetail', () => {
  it('draws each section as a heading over its paragraph, side by side rather than nested', () => {
    const { container } = render(
      <div data-testid="host">
        <GameDetail sections={sections} />
      </div>,
    );
    const host = screen.getByTestId('host');
    expect(host.children).toHaveLength(2);
    for (const section of host.children) expect(section).toHaveClass('detail-section');
    expect(container.querySelector('.detail-section .detail-section')).toBeNull();
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'How It Works',
      'Why It Works',
    ]);
    expect([...host.querySelectorAll('.detail-section > p')].map((p) => p.textContent)).toEqual([
      'Everyone gets a secret role.',
      'Ten minutes, then play again.',
    ]);
  });

  it('draws bold words, a list, steps and a table in a section, as the rule cards do', () => {
    const body = (heading: string, text: string) => ({ heading, body: text });
    render(
      <GameDetail
        sections={[
          body('Bold', 'You **score** at the end.'),
          body('List', 'On a turn:\n- Draw a card\n- Play a card'),
          body('Labels', '- Forest: Gain food\n- Wetland: Draw cards'),
          body('Steps', '1. Give a clue\n2. Guess'),
          body('Lines', 'First thing.\nSecond thing.'),
          body('Table', 'Two ages:\n| Age | Points |\n| I | 1 |'),
        ]}
      />,
    );
    const section = (name: string) => within(screen.getByRole('heading', { name }).parentElement!);
    expect(section('Bold').getByText('score').tagName).toBe('B');
    expect(section('List').getByText('On a turn:')).toHaveClass('text-[14px]', 'leading-[1.62]');
    expect(
      section('List')
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Draw a card', 'Play a card']);
    expect(
      section('Labels')
        .getAllByRole('term')
        .map((t) => t.textContent),
    ).toEqual(['Forest', 'Wetland']);
    expect(section('Steps').getByRole('list').tagName).toBe('OL');
    expect(section('Table').getByRole('table', { name: 'Two ages:' })).toBeInTheDocument();
    expect(section('Lines').getByText('Second thing.').tagName).toBe('P');
    // A list, a table or a second paragraph can't sit in a paragraph.
    expect(document.querySelector('p :is(p, ul, ol, dl, table)')).toBeNull();
  });

  it('shows the words as text, never as markup', () => {
    render(<GameDetail sections={[{ heading: 'Tags <b>', body: '<img src=x onerror=alert(1)> & more' }]} />);
    expect(screen.getByRole('heading')).toHaveTextContent('Tags <b>');
    expect(screen.getByText('<img src=x onerror=alert(1)> & more')).toBeInTheDocument();
    expect(document.querySelector('img, b')).toBeNull();
  });

  it('draws nothing for a write-up with no sections', () => {
    const { container } = render(<GameDetail sections={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
  it('draws a section a size down in an add-on’s More, and full size otherwise', () => {
    const { rerender } = render(<GameDetail sections={sections} />);
    expect(screen.getAllByRole('heading')[0]).toHaveClass('text-[14px]');
    expect(screen.getAllByRole('heading')[0]).not.toHaveClass('text-[12px]');
    expect(screen.getByText('Everyone gets a secret role.')).toHaveClass('text-[14px]', 'leading-[1.62]');
    rerender(<GameDetail sections={sections} small />);
    expect(screen.getAllByRole('heading')[0]).toHaveClass('text-[12px]');
    expect(screen.getAllByRole('heading')[0]).not.toHaveClass('text-[14px]');
    // The words stay at body size (14px) either way; only their line height and the heading come down.
    expect(screen.getByText('Everyone gets a secret role.')).toHaveClass('text-[14px]', 'leading-[1.6]');
    expect(screen.getByText('Everyone gets a secret role.')).not.toHaveClass('leading-[1.62]');
  });
});
