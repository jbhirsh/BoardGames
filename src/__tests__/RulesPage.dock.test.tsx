// Which of the helper's two places the page takes (#886), and what the page's frame is told.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import RulesPage from '../components/RulesPage';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { openSetup } from './helpers/ruleHelper';

// A test fails the reader by its button.
vi.mock('../components/PdfReader', () => ({
  default: ({
    src,
    onFail,
    actions,
    middle,
  }: {
    src: string;
    onFail?: (src: string) => void;
    actions?: import('react').ReactNode;
    middle?: import('react').ReactNode;
  }) => (
    <div>
      {middle}
      {actions}
      <button type="button" onClick={() => onFail?.(src)}>
        Fail the reader
      </button>
    </div>
  ),
}));

function at(path: string) {
  return render(
    <CollectionFixture collection={SHELF}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/rules/:slug/:part?"
            element={
              <FilterProvider>
                <RulesPage />
              </FilterProvider>
            }
          />
        </Routes>
      </MemoryRouter>
    </CollectionFixture>,
  );
}

const useDock = () => {
  const real = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    query === '(max-width: 1399px)'
      ? ({ media: query, matches: true, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList)
      : real(query),
  );
};
const marks = () => ({
  beside: document.querySelector('[data-beside]') !== null,
  dock: document.querySelector('[data-dock]') !== null,
});

beforeEach(() => {
  localStorage.clear();
  window.innerHeight = 800;
});
afterEach(() => vi.restoreAllMocks());

describe('RulesPage, beside the rulebook', () => {
  it('marks its frame only while the column is open, and keeps the floating button', () => {
    at('/rules/7-wonders');
    expect(marks()).toEqual({ beside: false, dock: false });
    expect(screen.getByRole('button', { name: 'Ask AI' })).toBeInTheDocument();
    openSetup();
    expect(marks()).toEqual({ beside: true, dock: false });
    fireEvent.click(screen.getByRole('button', { name: 'Close Rule Helper' }));
    expect(marks()).toEqual({ beside: false, dock: false });
  });
});

describe('RulesPage, with the dock', () => {
  beforeEach(useDock);

  it('marks its frame as docked, with no floating button, and opens from the handle', () => {
    at('/rules/7-wonders');
    expect(marks()).toEqual({ beside: false, dock: true });
    expect(document.querySelector('[data-ask-pill]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open the Rule Helper' }));
    expect(marks()).toEqual({ beside: false, dock: true });
    expect(screen.getByRole('button', { name: 'Make the Rule Helper taller' })).toBeInTheDocument();
  });

  it('leaves room to scroll a failed rulebook’s notice out from under it', () => {
    at('/rules/7-wonders');
    expect(document.querySelector('[data-dock]')).toHaveAttribute('data-dock', '');
    fireEvent.click(screen.getByRole('button', { name: 'Fail the reader' }));
    expect(document.querySelector('[data-dock]')).toHaveAttribute('data-dock', 'short');
  });
});
