// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { markTimer, namesTimer } from '../utils/markTimer';

const mark = (text: string) => markTimer(text, { done: false });

describe('markTimer', () => {
  it.each([
    [
      'The timer person starts a 60-second timer and says "go!"',
      'The timer person starts a {timer: 60-second timer} and says "go!"',
    ],
    ['Flip the sand timer.', 'Flip the {timer: sand timer}.'],
    ['A 2 minute timer runs.', 'A {timer: 2 minute timer} runs.'],
    ['Timer ends.', '{timer: Timer} ends.'],
    ['Start the timer, then stop the timer.', 'Start the {timer: timer}, then stop the timer.'],
    ['Play without a timer.', 'Play without a timer.'],
    ['Play with no sand timer.', 'Play with no sand timer.'],
    ['Play without a timer, or start the timer.', 'Play without a timer, or start the {timer: timer}.'],
    ['Ask the timer person.', 'Ask the timer person.'],
    ['Set two timers.', 'Set two timers.'],
    ['{piece 1: timer} then the timer.', '{piece 1: timer} then the {timer: timer}.'],
  ])('marks %s', (text, marked) => {
    expect(mark(text)).toBe(marked);
  });

  it('marks once a line, across its parts', () => {
    const seen = { done: false };
    expect(markTimer('Start the timer.', seen)).toBe('Start the {timer: timer}.');
    expect(markTimer('The timer ends.', seen)).toBe('The timer ends.');
  });

  it('says whether words name a timer', () => {
    expect(namesTimer('Flip the timer.')).toBe(true);
    expect(namesTimer('Draw a card.')).toBe(false);
  });
});

describe('markTimer with more than one space', () => {
  it.each(['Play without  a  timer.', 'The timer  person starts.'])('leaves %s alone', (text) => {
    expect(markTimer(text, {})).toBe(text);
  });
});
