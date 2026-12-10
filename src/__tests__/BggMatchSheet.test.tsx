import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import BggMatchSheet from '../components/BggMatchSheet';
import type { PreviewDetails } from '../utils/lookupNotice';

const match = (over: Partial<PreviewDetails>): PreviewDetails => ({
  bggId: 1,
  name: 'Container',
  year: 2007,
  min: 2,
  max: 5,
  mins: 90,
  desc: '',
  kw: [],
  section: 'strat',
  honours: [],
  ...over,
});

const OLD = match({ bggId: 20, year: 1999 });
const NEW = match({ bggId: 30, year: 2020 });
const NEW_TWIN = match({ bggId: 10, year: 2020 });
const UNDATED = match({ bggId: 5, year: undefined });

function renderSheet(matches: PreviewDetails[], current?: number) {
  const onPick = vi.fn();
  const onClose = vi.fn();
  render(<BggMatchSheet name="Container" matches={matches} current={current} onPick={onPick} onClose={onClose} />);
  return { onPick, onClose };
}

const useButtons = () => screen.getAllByRole('button', { name: /^Use / });

describe('BggMatchSheet', () => {
  it('is a modal dialog named for the search, focusable by script only', () => {
    renderSheet([OLD, NEW]);
    const dialog = screen.getByRole('dialog', { name: 'Which Container?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('tabindex', '-1');
    expect(within(dialog).getByRole('heading', { level: 3, name: 'Which Container?' })).toBeInTheDocument();
  });

  it('says how many games BoardGameGeek has under the name', () => {
    const { onClose } = renderSheet([OLD]);
    expect(screen.getByText('BoardGameGeek has one game called Container.')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('counts several in the plural', () => {
    renderSheet([OLD, NEW, UNDATED]);
    expect(screen.getByText('BoardGameGeek has 3 games called Container.')).toBeInTheDocument();
  });

  it('lists the newest first, an undated one last, and games of one year by BGG id', () => {
    renderSheet([UNDATED, OLD, NEW, NEW_TWIN]);
    expect(useButtons().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Use Container (2020), BGG 10',
      'Use Container (2020), BGG 30',
      'Use Container (1999), BGG 20',
      'Use Container, BGG 5',
    ]);
  });

  it('keeps the dated ones above two undated ones, ordered by id, and leaves its input as given', () => {
    const input = [match({ bggId: 9, year: undefined }), OLD, match({ bggId: 4, year: undefined })];
    renderSheet(input);
    expect(useButtons().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Use Container (1999), BGG 20',
      'Use Container, BGG 4',
      'Use Container, BGG 9',
    ]);
    expect(input.map((m) => m.bggId)).toEqual([9, 20, 4]);
  });

  it('shows a card for each, with its BGG id, and marks only the current one', () => {
    renderSheet([OLD, NEW], 20);
    expect(screen.getByText('BGG 20 · current')).toBeInTheDocument();
    expect(screen.getByText('BGG 30')).toBeInTheDocument();
    expect(screen.getAllByText(/· current/)).toHaveLength(1);
    expect(screen.getAllByText('Container', { exact: false }).length).toBeGreaterThan(1);
  });

  it('marks none as current when there is none', () => {
    renderSheet([OLD, NEW]);
    expect(screen.queryByText(/current/)).toBeNull();
  });

  it('hands back the match that was picked', () => {
    const { onPick, onClose } = renderSheet([OLD, NEW]);
    fireEvent.click(screen.getByRole('button', { name: 'Use Container (1999), BGG 20' }));
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith(OLD);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes from its button, the backdrop and Escape', () => {
    const { onClose } = renderSheet([OLD]);
    fireEvent.click(screen.getByRole('button', { name: /^Close Which/ }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('draws the cards with no margin above them', () => {
    renderSheet([OLD]);
    const card = screen.getByRole('dialog').querySelector('.border-border.p-3')!;
    expect(card).toHaveClass('mt-0');
    expect(card).not.toHaveClass('mt-3.5');
  });
});
