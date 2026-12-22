import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import {
  ArrowRightIcon,
  CheckIcon,
  ClockIcon,
  DiceIcon,
  DownIcon,
  ListIcon,
  NextIcon,
  PauseIcon,
  PeopleIcon,
  PersonIcon,
  PlayIcon,
  ResetIcon,
} from '../components/TimerIcons';

// components/TimerIcons.tsx: the timer's and the picker's line icons.

const svg = (size: number, inner: string) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" ` +
  `stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

const cases: [string, () => React.JSX.Element, number, string][] = [
  ['ArrowRightIcon', ArrowRightIcon, 15, '<path d="M3 8h10M9 4l4 4-4 4"></path>'],
  ['ResetIcon', ResetIcon, 15, '<path d="M3 8a5 5 0 1 0 1.6-3.7"></path><path d="M3 2.5v3h3"></path>'],
  ['NextIcon', NextIcon, 15, '<path d="M3 3v10l7-5z" fill="currentColor"></path><path d="M13 3v10"></path>'],
  [
    'PauseIcon',
    PauseIcon,
    15,
    '<rect x="3" y="2" width="3.4" height="12" rx="1" fill="currentColor"></rect>' +
      '<rect x="9.6" y="2" width="3.4" height="12" rx="1" fill="currentColor"></rect>',
  ],
  ['PlayIcon', PlayIcon, 15, '<path d="M1.5 2v12l9-6z" fill="currentColor"></path>'],
  ['ClockIcon', ClockIcon, 15, '<circle cx="8" cy="8" r="6"></circle><path d="M8 4.5V8l2.2 1.5"></path>'],
  [
    'PersonIcon',
    PersonIcon,
    15,
    '<circle cx="8" cy="5" r="2.6"></circle><path d="M3 13.5c.5-2.7 2.5-4 5-4s4.5 1.3 5 4"></path>',
  ],
  [
    'PeopleIcon',
    PeopleIcon,
    15,
    '<circle cx="6" cy="5.5" r="2.3"></circle>' +
      '<path d="M1.8 13c.4-2.4 2-3.6 4.2-3.6s3.8 1.2 4.2 3.6"></path>' +
      '<circle cx="11.5" cy="6.2" r="1.8"></circle>' +
      '<path d="M11.5 9.6c1.5.1 2.5 1 2.8 3"></path>',
  ],
  [
    'ListIcon',
    ListIcon,
    15,
    '<path d="M5 4h8M5 8h8M5 12h8"></path>' +
      '<circle cx="2.3" cy="4" r=".6"></circle>' +
      '<circle cx="2.3" cy="8" r=".6"></circle>' +
      '<circle cx="2.3" cy="12" r=".6"></circle>',
  ],
  ['CheckIcon', CheckIcon, 16, '<path d="M3 8.5l3.2 3.2L13 4.8"></path>'],
  ['DownIcon', DownIcon, 12, '<path d="M4 6l4 4 4-4"></path>'],
  [
    'DiceIcon',
    DiceIcon,
    15,
    '<rect x="2.5" y="2.5" width="11" height="11" rx="2.5"></rect>' +
      '<circle cx="6" cy="6" r=".6" fill="currentColor"></circle>' +
      '<circle cx="10" cy="6" r=".6" fill="currentColor"></circle>' +
      '<circle cx="6" cy="10" r=".6" fill="currentColor"></circle>' +
      '<circle cx="10" cy="10" r=".6" fill="currentColor"></circle>',
  ],
];

describe('TimerIcons', () => {
  it.each(cases)('%s draws its own shapes in a line icon', (_name, Icon, size, inner) => {
    const { container } = render(<Icon />);
    expect(container.innerHTML).toBe(svg(size, inner));
  });
});
