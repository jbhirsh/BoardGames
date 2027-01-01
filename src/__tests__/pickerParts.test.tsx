import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Person } from '../components/pickerParts';
import { buttonIn } from './helpers/buttons';

describe('a crawler or hero’s button', () => {
  it('excuses a Hero’s face from the centring check, and no other button', () => {
    render(
      <>
        <Person name="Ron" art="<svg></svg>" on={false} onClick={() => {}} />
        <Person name="Carl" on onClick={() => {}} />
      </>,
    );
    // The check reads the rule's name before the colon, then why.
    expect(buttonIn(document, 'Ron').getAttribute('data-lint-ok')).toMatch(/^centred: \w/);
    expect(buttonIn(document, /Carl$/)).not.toHaveAttribute('data-lint-ok');
  });
});
