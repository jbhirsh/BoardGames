import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import PadIcon from '../components/PadIcon';
import TablePad from '../components/TablePad';
import EndPad from '../components/EndPad';
import { ARKHAM, AZUL } from '../data/pads';
import { showResults } from './helpers/startPad';

// The one pad's two shapes (EndPad by player, TablePad for the table) and its icons.

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (name: string | RegExp, value: string) =>
  fireEvent.change(screen.getByRole('spinbutton', { name }), { target: { value } });

const azul = () =>
  render(
    <MemoryRouter>
      <EndPad spec={AZUL} storageKey="azul" seats={AZUL.seats} ruleLines={() => []} slug="azul" />
    </MemoryRouter>,
  );
const arkham = () =>
  render(
    <MemoryRouter>
      <TablePad spec={ARKHAM} storageKey="arkham" ruleLines={[{ text: 'Sum it.' }]} slug="arkham-horror-remastered" />
    </MemoryRouter>,
  );
const team = () => screen.getByRole('region', { name: 'Team score' });

describe('the one pad', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  const total = () =>
    within(screen.getByRole('table', { name: 'Scores by category' }))
      .getByRole('rowheader', { name: 'Total' })
      .closest('tr');

  it('adds typed points and stepped counts', () => {
    azul();
    press('Start');
    type(/Score track/, '30');
    press('More Full colors');
    press('More Full rows');
    press('More Full rows');
    press('Fewer Full rows');
    showResults();
    expect(total()).toHaveTextContent('Total420');
  });

  it('keeps each player’s own points', () => {
    azul();
    press('Start');
    type(/Score track/, '30');
    press('Next: Player 2');
    type(/Score track/, '45');
    showResults();
    expect(total()).toHaveTextContent('Total3045');
  });

  it('scores the whole table on one sheet, keeps it and clears it', () => {
    const view = arkham();
    type(/Surviving investigators/, '3');
    type(/Terror value/, '2');
    type(/Doom value/, '14');
    expect(team()).toHaveTextContent('15 pts');
    view.unmount();
    arkham();
    expect(team()).toHaveTextContent('15 pts');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    press('New game');
    expect(team()).toHaveTextContent('15 pts');
    confirm.mockReturnValue(true);
    press('New game');
    expect(team()).toHaveTextContent('0 pts');
    confirm.mockClear();
    press('New game');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('starts an empty table sheet from a save it cannot read', () => {
    localStorage.setItem('arkham', '{');
    arkham();
    expect(team()).toHaveTextContent('0 pts');
  });

  it('cuts an icon from the cover it was drawn on, and draws it otherwise', () => {
    const icon = AZUL.fields[0].icon!;
    const art = `https://store.example/art/azul-${AZUL.cover}.webp`;
    const { container, rerender } = render(<PadIcon icon={icon} art={art} cover={AZUL.cover} />);
    const crop = container.querySelector<HTMLElement>('[data-crop]')!;
    expect(crop.style.getPropertyValue('--cover')).toBe(`url("${art}")`);
    expect(crop.style.getPropertyValue('--crop-size')).toBe('526.32%');
    for (const other of [
      <PadIcon key="a" icon={icon} art="/art/azul-new.webp" cover={AZUL.cover} />,
      <PadIcon key="b" icon={icon} cover={AZUL.cover} />,
      <PadIcon key="c" icon={icon} art={art} />,
      <PadIcon key="d" icon={{ glyph: 'coin', tint: 'gold' }} art={art} cover={AZUL.cover} />,
    ]) {
      rerender(other);
      expect(container.querySelector('[data-crop]')).toBeNull();
      expect(container.querySelector('svg')).not.toBeNull();
    }
  });
});
