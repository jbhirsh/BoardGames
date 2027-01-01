// The Rule Helper's Timer tab, a rule's timer and the calculator in Game end (#912).
import { openGameEnd, openSetup } from './helpers/ruleHelper';
import { describe, it, expect, vi, afterEach, beforeEach, beforeAll } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import RulesPage from '../components/RulesPage';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { press } from './helpers/buttons';

vi.mock('../components/PdfReader', () => ({
  default: ({ middle }: { middle?: import('react').ReactNode }) => <div>{middle}</div>,
}));
vi.mock('../client/tableSound', () => ({ playEnd: vi.fn(), unlockSound: vi.fn() }));

function Where() {
  const { pathname, state } = useLocation() as { pathname: string; state: unknown };
  return <output data-testid="where">{`${pathname} ${JSON.stringify(state)}`}</output>;
}

const renderAt = (path: string, state?: unknown) =>
  render(
    <CollectionFixture>
      <MemoryRouter initialEntries={[{ pathname: path, state }]}>
        <Where />
        <Routes>
          <Route
            path="/rules/:slug/:part?"
            element={
              <FilterProvider>
                <RulesPage />
              </FilterProvider>
            }
          />
          <Route path="/score/:slug" element={null} />
        </Routes>
      </MemoryRouter>
    </CollectionFixture>,
  );

const tabs = () => screen.getByRole('group', { name: 'Rule Helper' });
const run = (seconds: number) => {
  act(() => {
    vi.advanceTimersByTime(seconds * 1000);
  });
};
/** The rule's own timer word, in the open tab. */
const word = () => screen.getByRole('button', { name: 'timer' });

// The first test would otherwise pay for the page's first draw and the calculator's import.
beforeAll(async () => {
  await Promise.all([import('../components/ScoreCalculatorPage'), import('../components/TeamPad')]);
  renderAt('/rules/taboo');
  openGameEnd();
  fireEvent.click(screen.getByRole('button', { name: 'Calculator' }));
  await act(() => vi.dynamicImportSettled());
  cleanup();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the Rule Helper timer', () => {
  it('opens a small timer under the rule that names one, and closes it again', () => {
    renderAt('/rules/cranium');
    openSetup();
    expect(screen.queryByRole('timer')).toBeNull();
    fireEvent.click(word());
    expect(word()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('timer')).toHaveTextContent('1:00');
    expect(screen.queryByRole('button', { name: 'Reset the timer' })).toBeNull();
    fireEvent.click(word());
    expect(screen.queryByRole('timer')).toBeNull();
  });

  it('runs one countdown, which the rule, the tab and its label all show', () => {
    renderAt('/rules/cranium');
    openSetup();
    fireEvent.click(word());
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    run(4);
    expect(screen.getByRole('timer')).toHaveTextContent('0:56');
    expect(within(tabs()).getByRole('button', { name: 'Timer, 0:56' })).toHaveTextContent('0:56');
    fireEvent.click(screen.getByRole('button', { name: 'Open the Timer tab' }));
    expect(screen.getByRole('timer', { name: '0:56' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    run(4);
    press(tabs(), 'Setup');
    expect(screen.getByRole('timer')).toHaveTextContent('0:56');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset the timer' }));
    expect(screen.getByRole('timer')).toHaveTextContent('1:00');
    expect(within(tabs()).getByRole('button', { name: 'Timer' })).toBeInTheDocument();
  });

  it('says Time’s up over any tab, and Next team turns to the other', () => {
    renderAt('/rules/cranium');
    openSetup();
    fireEvent.click(word());
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    run(61);
    const up = screen.getByRole('alertdialog', { name: "Time's up" });
    fireEvent.click(within(up).getByRole('button', { name: /Next team/ }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    press(tabs(), 'Timer');
    expect(screen.getByRole('button', { name: /Team 2's turn/ })).toBeInTheDocument();
  });

  it('keeps the timer the timer page saved', () => {
    window.localStorage.setItem('timer:cranium', JSON.stringify({ status: 'paused', length: 90, leftMs: 30_000 }));
    renderAt('/rules/cranium');
    openSetup();
    expect(within(tabs()).getByRole('button', { name: 'Timer, 0:30' })).toBeInTheDocument();
  });
});

describe('the Rule Helper calculator', () => {
  it('opens the score pad in Game end and keeps it while folded', async () => {
    renderAt('/rules/taboo');
    openGameEnd();
    const card = screen.getByRole('region', { name: 'Calculator' });
    expect(within(card).queryByRole('button', { name: 'Start' })).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Calculator' }));
    await act(() => vi.dynamicImportSettled());
    fireEvent.change(within(card).getByRole('textbox', { name: /Team 1/ }), { target: { value: 'Owls' } });
    expect(window.localStorage.getItem('gameroom:score:setup:card:taboo')).toContain('Owls');
    fireEvent.click(within(card).getByRole('button', { name: 'Calculator' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Calculator' }));
    expect(within(card).getByRole('textbox', { name: /Team 1/ })).toHaveValue('Owls');
    // Game end has the Scoring Rules, so the pad inside it shows none of its own.
    expect(within(card).queryByRole('button', { name: 'Scoring Rules' })).toBeNull();
  });

  it('remembers it was here when its arrows open the full page', async () => {
    renderAt('/rules/taboo');
    openGameEnd();
    fireEvent.click(screen.getByRole('link', { name: 'Open the full score page' }));
    await act(async () => {});
    expect(screen.getByTestId('where')).toHaveTextContent('/score/taboo {"backTo":"/rules/taboo"}');
  });

  it('comes back with Game end and the calculator open', async () => {
    renderAt('/rules/taboo', { helper: 'calculator' });
    await act(() => vi.dynamicImportSettled());
    expect(screen.getByRole('button', { name: 'Calculator' })).toHaveAttribute('aria-expanded', 'true');
  });
});

/** Taboo's calculator, a game started in it. */
async function startPad(first: string, second = '') {
  openGameEnd();
  const card = screen.getByRole('region', { name: 'Calculator' });
  fireEvent.click(within(card).getByRole('button', { name: 'Calculator' }));
  await act(() => vi.dynamicImportSettled());
  fireEvent.change(within(card).getByRole('textbox', { name: /Team 1/ }), { target: { value: first } });
  fireEvent.change(within(card).getByRole('textbox', { name: /Team 2/ }), { target: { value: second } });
  fireEvent.click(within(card).getByRole('button', { name: 'Start' }));
  return card;
}

describe('the countdown while a team calculator has a game on', () => {
  // slow-test: it starts a pad game, then moves through the Timer and Game end tabs to its last second.
  it('shows the pad’s turn and names, and leaves moving the turn to the pad', async () => {
    renderAt('/rules/taboo');
    const card = await startPad('Owls', 'Hawks');
    press(tabs(), 'Timer');
    expect(screen.getByRole('button', { name: "Owls's turn. Show the turn order" })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /teams\. Change settings/ })).toBeInTheDocument();
    press(tabs(), 'Game end');
    fireEvent.click(within(card).getByRole('button', { name: /End turn/ }));
    press(tabs(), 'Timer');
    fireEvent.click(screen.getByRole('button', { name: /Hawks's turn/ }));
    const order = screen.getByRole('dialog', { name: 'Turn order' });
    expect(order).toHaveTextContent('Owls');
    expect(within(order).queryByRole('button', { name: /Next team/ })).toBeNull();
    fireEvent.click(within(order).getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    run(61);
    const up = screen.getByRole('alertdialog', { name: "Time's up" });
    expect(up).toHaveTextContent('Hawks is done');
    expect(within(up).queryByRole('button', { name: /Next team/ })).toBeNull();
  });

  it('still names the pad’s turn after the page is left, with the pad unopened', async () => {
    renderAt('/rules/taboo');
    const card = await startPad('Owls', 'Hawks');
    fireEvent.click(within(card).getByRole('button', { name: /End turn/ }));
    cleanup();
    renderAt('/rules/taboo');
    openSetup();
    press(tabs(), 'Timer');
    expect(screen.getByRole('button', { name: "Hawks's turn. Show the turn order" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    run(61);
    const up = screen.getByRole('alertdialog', { name: "Time's up" });
    expect(up).toHaveTextContent('Hawks is done');
    expect(within(up).queryByRole('button', { name: /Next team/ })).toBeNull();
  });

  it('keeps its own teams when the saved game can’t be read', () => {
    window.localStorage.setItem('gameroom:score:card:taboo', '{');
    renderAt('/rules/taboo');
    openSetup();
    press(tabs(), 'Timer');
    expect(screen.getByRole('button', { name: /Team 1's turn/ })).toBeInTheDocument();
  });

  it('gets its own teams back once the pad’s game is cleared', async () => {
    renderAt('/rules/taboo');
    const card = await startPad('Owls');
    fireEvent.click(within(card).getByRole('button', { name: 'New game' }));
    press(tabs(), 'Timer');
    expect(screen.getByRole('button', { name: /Team 1's turn/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    run(61);
    const up = screen.getByRole('alertdialog', { name: "Time's up" });
    expect(within(up).getByRole('button', { name: /Next team/ })).toBeInTheDocument();
  });
});

describe('the Rule Helper’s countdown, the rest of it', () => {
  it('pauses from the rule, and reads 0:00 once it is done', () => {
    renderAt('/rules/cranium');
    openSetup();
    fireEvent.click(word());
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    run(3);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    run(3);
    expect(screen.getByRole('timer')).toHaveTextContent('0:57');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    run(60);
    expect(within(tabs()).getByRole('button', { name: 'Timer, 0:00' })).toBeInTheDocument();
  });

  it('keeps the screen awake only while it runs', async () => {
    const release = vi.fn(() => Promise.resolve());
    const request = vi.fn(() => Promise.resolve({ release, addEventListener: () => {} }));
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
    renderAt('/rules/cranium');
    openSetup();
    await act(async () => {});
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(word());
    expect(screen.getByRole('timer')).toHaveClass('text-text2');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await act(async () => {});
    expect(screen.getByRole('timer')).toHaveClass('text-text');
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Reset the timer' }));
    expect(screen.getByRole('button', { name: 'Start' })).toHaveFocus();
    await act(async () => {});
    expect(release).toHaveBeenCalled();
    Reflect.deleteProperty(navigator, 'wakeLock');
  });
});

describe('the small timer under a rule', () => {
  it('ticks nothing when tapped, and hands focus to the Timer tab', async () => {
    renderAt('/rules/cranium');
    openSetup();
    fireEvent.click(word());
    const line = screen.getAllByRole('checkbox').find((b) => b.closest('li')?.contains(screen.getByRole('timer')))!;
    fireEvent.click(screen.getByRole('timer'));
    expect(line).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Open the Timer tab' }));
    await act(() => new Promise((done) => requestAnimationFrame(done)));
    expect(within(tabs()).getByRole('button', { name: 'Timer' })).toHaveFocus();
  });

  it('is not spoken for by a game with no turn length', () => {
    renderAt('/rules/azul');
    openSetup();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(within(tabs()).queryByRole('button', { name: 'Timer' })).toBeNull();
  });
});
