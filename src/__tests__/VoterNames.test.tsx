import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import VoterNames from '../components/VoterNames';

afterEach(cleanup);

/** What the button writes, without the sentence only a screen reader hears. */
const written = () =>
  [...screen.getByRole('button').querySelectorAll('[aria-hidden="true"]')].map((n) => n.textContent);

describe('VoterNames, one under another', () => {
  it('writes up to three names', () => {
    render(<VoterNames voters={['Ann', 'Bo', 'Cy']} masked={false} />);
    expect(written()).toEqual(['Ann', 'Bo', 'Cy']);
  });

  it('writes two and a count past three, and all of them on a tap, and back', () => {
    render(<VoterNames voters={['Ann', 'Bo', 'Cy', 'Di']} masked={false} />);
    const button = screen.getByRole('button', { name: 'Voted by Ann, Bo, Cy, Di' });
    expect(written()).toEqual(['Ann', 'Bo', '+2']);
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(written()).toEqual(['Ann', 'Bo', 'Cy', 'Di']);
    fireEvent.click(button);
    expect(written()).toEqual(['Ann', 'Bo', '+2']);
  });

  it('cuts a Clue character to its surname, and only a character', () => {
    render(<VoterNames voters={['Mr. Green', 'Professor Plum 2']} masked />);
    expect(written()).toEqual(['Green', 'Plum 2']);
    cleanup();
    render(<VoterNames voters={['Mr. Green']} masked={false} />);
    expect(written()).toEqual(['Mr. Green']);
  });
});

describe('VoterNames, on one line', () => {
  it('writes two names in full and a count, then all of them on a tap', () => {
    render(<VoterNames voters={['Mr. Green', 'Miss Scarlett', 'Mrs. White']} masked inline />);
    expect(written()).toEqual(['Mr. Green, Miss Scarlett', '+1']);
    fireEvent.click(screen.getByRole('button'));
    expect(written()).toEqual(['Mr. Green, Miss Scarlett, Mrs. White']);
  });
});
