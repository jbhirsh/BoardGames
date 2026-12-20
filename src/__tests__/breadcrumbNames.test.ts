// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { withoutNamedAttributes } from '../utils/breadcrumbNames';

// utils/breadcrumbNames.ts: no player's name in a click's breadcrumb (#626).

describe('withoutNamedAttributes', () => {
  it('keeps the attribute and drops its value, for each attribute Sentry copies', () => {
    expect(
      withoutNamedAttributes(
        'div.grid > button.chip[aria-label="Priya: Grey"][type="button"] > img[alt="Priya"][title="Priya"]',
      ),
    ).toBe('div.grid > button.chip[aria-label][type="button"] > img[alt][title]');
    expect(withoutNamedAttributes('input[name="Priya"]')).toBe('input[name]');
  });

  it('drops a value the SDK cut short, and one holding quotes or brackets', () => {
    expect(withoutNamedAttributes('section > button[aria-label="Maximiliana Okon')).toBe(
      'section > button[aria-label]',
    );
    expect(withoutNamedAttributes('button[aria-label="Jo "the ace" [2]"] > span')).toBe('button[aria-label] > span');
  });

  it('leaves everything else as it was', () => {
    expect(withoutNamedAttributes('main > div#pad.panel > button[type="submit"]')).toBe(
      'main > div#pad.panel > button[type="submit"]',
    );
  });
});
