import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';
import AwardsSheet from '../components/AwardsSheet';
import type { FoundAward } from '../client/adminApi';
import type { Award } from '../data/types';
import type { OwnAward } from '../utils/awards';

afterEach(cleanup);

const mine: OwnAward[] = [
  { name: 'Gold Cup', year: 2020, result: 'Winner' },
  { name: 'Silver Cup', year: 2019, result: 'Finalist' },
];
const bgg: Award[] = [
  { name: 'Spiel des Jahres', year: 2018, result: 'Winner' },
  { name: 'No Year Prize', result: 'Nominee' },
];
const found: FoundAward[] = [
  { name: 'Found One', year: 2021, result: 'Winner', source: 'example.com' },
  { name: 'Found Two', year: 2022, result: 'Nominee', source: 'other.org' },
];

function sheet(over: Partial<Parameters<typeof AwardsSheet>[0]> = {}) {
  const props = {
    name: 'Game',
    own: mine,
    bgg,
    found: null,
    thisYear: 2026,
    onChange: vi.fn(),
    onDismissFound: vi.fn(),
    onClose: vi.fn(),
    ...over,
  };
  render(<AwardsSheet {...props} />);
  return props;
}
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const openAdd = () => fireEvent.click(screen.getByRole('button', { name: 'Add award' }));
const add = () => fireEvent.click(screen.getByRole('button', { name: 'Add' }));

describe('AwardsSheet rows', () => {
  it('shows each award’s year, and an empty cell for a BoardGameGeek award with none', () => {
    sheet();
    const yours = screen.getByRole('region', { name: 'Yours' });
    expect(within(yours).getByText('2020')).toBeInTheDocument();
    expect(within(yours).getByText('2019')).toBeInTheDocument();
    const theirs = screen.getByRole('region', { name: 'From BoardGameGeek' });
    const li = within(theirs).getByText('No Year Prize').closest('li') as HTMLElement;
    expect(li.firstElementChild?.textContent).toBe('');
    expect(within(theirs).getByText('2018')).toBeInTheDocument();
  });

  it('writes the source under a found award and nothing under the others', () => {
    sheet({ found });
    const f = screen.getByRole('region', { name: 'Found' });
    expect(within(f).getByText('example.com')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Yours' }).querySelector('.truncate')).toBeNull();
    expect(screen.getByRole('region', { name: 'From BoardGameGeek' }).querySelector('.truncate')).toBeNull();
  });

  it('leaves out BoardGameGeek’s section when it has none', () => {
    sheet({ bgg: [] });
    expect(screen.queryByRole('region', { name: 'From BoardGameGeek' })).toBeNull();
  });

  it('removes one of the owner’s own and keeps the rest', () => {
    const p = sheet();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Gold Cup 2020' }));
    expect(p.onChange).toHaveBeenCalledWith([mine[1]]);
  });
});

describe('AwardsSheet found', () => {
  it('says nothing new was found only for an empty answer', () => {
    sheet({ found: [] });
    expect(screen.getByText('Nothing new found')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Found' })).toBeNull();
    cleanup();
    sheet({ found: null });
    expect(screen.queryByText('Nothing new found')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Found' })).toBeNull();
    cleanup();
    sheet({ found });
    expect(screen.queryByText('Nothing new found')).toBeNull();
    expect(screen.getByRole('region', { name: 'Found' })).toBeInTheDocument();
  });

  it('ticks what it found, lets one go and come back, and adds what is ticked', () => {
    const p = sheet({ found });
    const one = screen.getByRole('checkbox', { name: 'Add Found One 2021' });
    const two = screen.getByRole('checkbox', { name: 'Add Found Two 2022' });
    expect(one).toBeChecked();
    expect(two).toBeChecked();
    expect(screen.getByRole('button', { name: 'Add 2' })).toBeEnabled();
    fireEvent.click(one);
    expect(one).not.toBeChecked();
    expect(two).toBeChecked();
    expect(screen.getByRole('button', { name: 'Add 1' })).toBeEnabled();
    fireEvent.click(one);
    expect(one).toBeChecked();
    expect(screen.getByRole('button', { name: 'Add 2' })).toBeEnabled();
    fireEvent.click(one);
    fireEvent.click(screen.getByRole('button', { name: 'Add 1' }));
    expect(p.onChange).toHaveBeenCalledWith([
      { name: 'Found Two', year: 2022, result: 'Nominee', source: 'other.org' },
      mine[0],
      mine[1],
    ]);
    expect(p.onDismissFound).toHaveBeenCalledTimes(1);
  });

  it('cannot add with nothing ticked, and can dismiss what it found', () => {
    const p = sheet({ found });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Add Found One 2021' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Add Found Two 2022' }));
    expect(screen.getByRole('button', { name: 'Add 0' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Not these' }));
    expect(p.onDismissFound).toHaveBeenCalledTimes(1);
    expect(p.onChange).not.toHaveBeenCalled();
  });
});

describe('AwardsSheet add form', () => {
  it('stays shut until asked for, and closes with its own close', () => {
    sheet();
    expect(screen.queryByRole('dialog', { name: 'Add award' })).toBeNull();
    openAdd();
    expect(screen.getByRole('dialog', { name: 'Add award' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Add award' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Add award' })).toBeNull();
  });

  it('wants a name, however much blank it is given', () => {
    const p = sheet();
    openAdd();
    fill('Award', '   ');
    fill('Year', '2020');
    add();
    expect(screen.getByText('Give the award a name')).toBeInTheDocument();
    expect(p.onChange).not.toHaveBeenCalled();
  });

  it('holds the year between 1900 and next year, both ends in', () => {
    const p = sheet();
    openAdd();
    fill('Award', 'Prize');
    for (const bad of ['1899', '2028', '']) {
      fill('Year', bad);
      add();
      expect(screen.getByText('The year is between 1900 and 2027')).toBeInTheDocument();
    }
    expect(p.onChange).not.toHaveBeenCalled();
    fill('Year', '1900');
    add();
    expect(p.onChange).toHaveBeenCalledTimes(1);
  });

  it('accepts next year', () => {
    const p = sheet();
    openAdd();
    fill('Award', 'Prize');
    fill('Year', '2027');
    add();
    expect(p.onChange).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/The year is between/)).toBeNull();
  });

  it('refuses an award BoardGameGeek already lists, name trimmed, and shows no error otherwise', () => {
    const p = sheet();
    openAdd();
    expect(screen.queryByRole('alert')).toBeNull();
    fill('Award', '  spiel-des-jahres ');
    fill('Year', '2018');
    add();
    expect(screen.getByText('That award and year is already listed')).toBeInTheDocument();
    expect(p.onChange).not.toHaveBeenCalled();
  });

  it('adds the award trimmed with its result, and closes', () => {
    const p = sheet();
    openAdd();
    fill('Award', '  New Prize ');
    fill('Year', '2024');
    fireEvent.click(screen.getByRole('radio', { name: 'Finalist' }));
    add();
    expect(p.onChange).toHaveBeenCalledWith([{ name: 'New Prize', year: 2024, result: 'Finalist' }, mine[0], mine[1]]);
    expect(screen.queryByRole('dialog', { name: 'Add award' })).toBeNull();
  });

  it('adds on Enter in either field, and on no other key', () => {
    const p = sheet();
    openAdd();
    fill('Award', 'Prize');
    fill('Year', '2024');
    const name = screen.getByLabelText('Award');
    expect(fireEvent.keyDown(name, { key: 'a' })).toBe(true);
    expect(p.onChange).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(name, { key: 'Enter' })).toBe(false);
    expect(p.onChange).toHaveBeenCalledTimes(1);
    openAdd();
    fill('Award', 'Prize Two');
    fill('Year', '2024');
    expect(fireEvent.keyDown(screen.getByLabelText('Year'), { key: 'Enter' })).toBe(false);
    expect(p.onChange).toHaveBeenCalledTimes(2);
  });
});

describe('leaving a half typed award', () => {
  it('asks before closing the form, and closes it on Discard edits', () => {
    sheet();
    openAdd();
    fill('Award', 'Gold');
    fireEvent.click(screen.getByRole('button', { name: 'Close Add award' }));
    expect(screen.getByRole('dialog', { name: 'Add award' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Discard edits' }));
    expect(screen.queryByRole('dialog', { name: 'Add award' })).not.toBeInTheDocument();
  });
});

describe('AwardsSheet, leaving a new award half typed', () => {
  const close = () => fireEvent.click(screen.getByRole('button', { name: 'Close Add award' }));

  it('closes unasked over a name of spaces alone', () => {
    sheet();
    openAdd();
    fill('Award', '   ');
    close();
    expect(screen.queryByRole('dialog', { name: 'Add award' })).toBeNull();
  });

  it('asks once only a year is typed', () => {
    sheet();
    openAdd();
    fill('Year', '2020');
    close();
    expect(screen.getByRole('button', { name: 'Discard edits' })).toBeInTheDocument();
  });
});
