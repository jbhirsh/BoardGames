// What the rulebook's bar holds in its middle (#886): the Rule Helper's button, or nothing.
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { SearchBar } from '../components/PdfSearchBar';

const bar = (open: boolean, middle?: string) =>
  render(
    <SearchBar
      hidden={false}
      open={open}
      middle={middle}
      ready
      query=""
      onOpen={() => {}}
      onQuery={() => {}}
      onClose={() => {}}
      onSubmit={() => {}}
      fieldRef={createRef()}
      magnifierRef={createRef()}
    />,
  ).container;

/** The wrapper that centers the middle. */
const centered = (c: HTMLElement) => c.querySelectorAll('span.absolute');

describe('SearchBar middle', () => {
  it.each([true, false])('centers it only when there is one, searching: %s', (open) => {
    expect(centered(bar(open))).toHaveLength(0);
    const with_ = bar(open, 'Helper');
    expect(centered(with_)).toHaveLength(1);
    expect(screen.getByText('Helper')).toBeInTheDocument();
  });
});
