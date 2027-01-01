// The smaller pieces of the Rule Helper's tools (#912).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useContext } from 'react';
import { MemoryRouter } from 'react-router';
import HelperCalculator from '../components/HelperCalculator';
import HelperPicker from '../components/HelperPicker';
import ScorePadFrame from '../components/ScorePadFrame';
import TimerLink from '../components/firstPlayer/TimerLink';
import { HelperRaiseContext } from '../context/helperFrameValue';
import { PadGameContext, type PadGame } from '../context/playLogValue';
import { fitInTab } from '../components/fitInTab';
import KeysFrame from '../components/KeysFrame';
import LineText from '../components/LineText';
import { TimeUpScreen } from '../components/TableTimer';
import { InlinePadContext } from '../context/helperFrameValue';
import { HelperTimerContext, type HelperTimerValue } from '../context/helperTimerValue';
import { markTimer } from '../utils/markTimer';
import { TimerWord } from '../components/TimerWords';
import { stubMatchMedia } from './helpers/stubMatchMedia';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const make = () => document.body.appendChild(document.createElement('div'));
const at = (el: HTMLElement, top: number) => {
  el.getBoundingClientRect = () => ({ top }) as DOMRect;
};

/** A tab from 100, keys from 400 and a sheet `height` tall from 200. */
function sheetOver(height: number, position = 'fixed') {
  const tab = make();
  const sheet = make();
  const keys = make();
  at(tab, 100);
  at(sheet, 200);
  at(keys, 400);
  Object.defineProperty(sheet, 'scrollHeight', { value: height });
  keys.style.position = position;
  const scrollIntoView = vi.fn();
  const scrollBy = vi.fn();
  keys.scrollIntoView = scrollIntoView;
  tab.scrollBy = scrollBy;
  fitInTab(tab, sheet, keys);
  return { sheet, scrollBy, scrollIntoView };
}

describe('fitInTab', () => {
  it('leaves a sheet that ends above the keys', () => {
    const { sheet, scrollBy, scrollIntoView } = sheetOver(200);
    expect(sheet.style.maxHeight).toBe('');
    expect(scrollBy).not.toHaveBeenCalled();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('gives a taller one the room above the keys, and takes it to the top of the tab', () => {
    const { sheet, scrollBy } = sheetOver(201);
    expect(sheet.style.maxHeight).toBe('300px');
    expect(scrollBy).toHaveBeenCalledWith(0, 100);
  });

  it('manages where the browser cannot scroll to a thing', () => {
    expect(() => fitInTab(make(), make(), make())).not.toThrow();
  });

  it('brings keys under the sheet into view', () => {
    const { sheet, scrollBy, scrollIntoView } = sheetOver(900, 'static');
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    expect(sheet.style.maxHeight).toBe('');
    expect(scrollBy).not.toHaveBeenCalled();
  });
});

describe('the number keys of a pad inside the helper', () => {
  const keys = (inPad: boolean) => (
    <InlinePadContext value={inPad}>
      <KeysFrame label="Keys" title="Wonders" sum="1 + 1" result="2">
        <span />
      </KeysFrame>
    </InlinePadContext>
  );

  it('sit under the sheet in the column, and nowhere else', () => {
    stubMatchMedia(false);
    render(keys(true));
    expect(screen.getByTestId('score-keys')).toHaveClass('mt-3');
    cleanup();
    render(keys(false));
    expect(screen.getByTestId('score-keys')).not.toHaveClass('mt-3');
  });
});

const helper = {
  mark: markTimer,
  Word: TimerWord,
  Inline: () => <output>small timer</output>,
} as unknown as HelperTimerValue;

describe('a timer’s words in a line that is in no row of its own', () => {
  it('open the small timer under the line, and close it', () => {
    render(
      <HelperTimerContext value={helper}>
        <LineText text="Flip the timer." />
      </HelperTimerContext>,
    );
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'timer' }));
    expect(screen.getByRole('status')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'timer' }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('keep their tap from what is behind them', () => {
    const behind = vi.fn();
    const onToggle = vi.fn();
    render(
      <div role="presentation" onClick={behind}>
        <TimerWord words="timer" open={false} onToggle={onToggle} />
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'timer' }));
    expect(onToggle).toHaveBeenCalledOnce();
    expect(behind).not.toHaveBeenCalled();
  });
});

describe('Time’s up with a fallback for focus', () => {
  it('hands focus to the fallback it is given now', () => {
    document.body.innerHTML = '<div id="root"><button>Start</button><button>Other</button></div>';
    const [start, other] = [...document.querySelectorAll('button')] as [HTMLButtonElement, HTMLButtonElement];
    const screenWith = (fallback: HTMLElement) => (
      <TimeUpScreen team={undefined} onReset={() => {}} fallback={{ current: fallback }} />
    );
    const view = render(screenWith(start));
    view.rerender(screenWith(other));
    view.unmount();
    expect(other).toHaveFocus();
    document.body.innerHTML = '';
  });
});

describe('the countdown’s dial and screen', () => {
  it('is not sized to a tab on the time’s-up screen, and closes with no fallback for focus', () => {
    document.body.innerHTML = '<div id="root"><button>Start</button></div>';
    const view = render(<TimeUpScreen team={undefined} onReset={() => {}} />);
    expect(screen.getByRole('timer').parentElement!.parentElement).toHaveClass('max-w-85');
    expect(() => view.unmount()).not.toThrow();
    document.body.innerHTML = '';
  });
});

describe('a calculator inside the helper', () => {
  it('still says which game is scored, for the play log', () => {
    const padGame: PadGame = { gameId: 'azul', part: '', logs: true };
    const Seen = () => <output>{useContext(PadGameContext)?.gameId}</output>;
    render(
      <ScorePadFrame name="Azul" inline padGame={padGame}>
        <Seen />
      </ScorePadFrame>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('azul');
  });
});

describe('a timer link inside the helper', () => {
  it('opens the Timer tab instead of the timer page', () => {
    const openTab = vi.fn();
    render(
      <HelperTimerContext value={{ ...helper, openTab }}>
        <TimerLink to="/timer/azul" className="">
          Start the timer
        </TimerLink>
      </HelperTimerContext>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start the timer' }));
    expect(openTab).toHaveBeenCalledOnce();
  });
});

describe('what opening Pick a player or the calculator does', () => {
  it('raises the helper it is in, each time it is given one, and holds the screen awake', async () => {
    const request = vi.fn(() => Promise.resolve({ release: () => Promise.resolve(), addEventListener: () => {} }));
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
    const first = vi.fn();
    const second = vi.fn();
    const pickerIn = (raise: () => void) => (
      <MemoryRouter>
        <HelperRaiseContext value={raise}>
          <HelperPicker to="/first/azul" state={null} />
          <HelperCalculator score={{ to: '/score/azul', state: null }} />
        </HelperRaiseContext>
      </MemoryRouter>
    );
    const view = render(pickerIn(first));
    await act(async () => {});
    expect(first).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Calculator' }));
    await act(async () => {});
    expect(first).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenCalledTimes(2);
    view.rerender(pickerIn(second));
    expect(second).toHaveBeenCalledTimes(2);
    Reflect.deleteProperty(navigator, 'wakeLock');
  });
});
