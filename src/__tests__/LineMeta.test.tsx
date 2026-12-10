import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import LineMeta from '../components/LineMeta';

describe('LineMeta', () => {
  const line = (props: Partial<React.ComponentProps<typeof LineMeta>> = {}) =>
    render(
      <p>
        <LineMeta players="2–4" dur="30 min" difficulty={<b>bars</b>} {...props} />
      </p>,
    ).container.firstElementChild!;

  it('shows what is known with the card icons, and leaves out what is not', () => {
    const full = line();
    expect(full).toHaveTextContent('2–4 30 minbars');
    expect(full.querySelectorAll('svg')).toHaveLength(2);
    expect(line({ players: '', dur: '' })).toHaveTextContent(/^bars$/);
    expect(line({ difficulty: null })).toHaveTextContent('2–4 30 min');
  });
});
