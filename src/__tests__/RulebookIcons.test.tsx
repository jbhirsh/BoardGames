import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { CloseIcon, DownloadIcon, OpenIcon } from '../components/RulebookIcons';

// components/RulebookIcons.tsx: the rulebook toolbar's line icons.

const svg = (inner: string) =>
  `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" ` +
  `stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

describe('RulebookIcons', () => {
  it.each([
    ['CloseIcon', CloseIcon, '<path d="M4 4l8 8M12 4l-8 8"></path>'],
    ['DownloadIcon', DownloadIcon, '<path d="M8 2.5v8M4.8 7.5L8 10.7l3.2-3.2M3 13.2h10"></path>'],
    ['OpenIcon', OpenIcon, '<path d="M9 2.5h4.5V7M13.5 2.5L7.5 8.5M12 10v3H3V4h3"></path>'],
  ])('%s draws its own shape in a 16px line icon', (_name, Icon, inner) => {
    expect(render(<Icon />).container.innerHTML).toBe(svg(inner));
  });
});
