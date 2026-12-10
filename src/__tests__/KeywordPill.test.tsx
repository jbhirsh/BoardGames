import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import KeywordPill from '../components/KeywordPill';

describe('KeywordPill', () => {
  it('renders the keyword label', () => {
    render(<KeywordPill keyword="strategy" />);
    expect(screen.getByText('Strategy')).toBeInTheDocument();
  });

  it('renders as non-interactive when no onClick provided', () => {
    render(<KeywordPill keyword="strategy" />);
    const pill = screen.getByText('Strategy');
    expect(pill).not.toHaveAttribute('role');
    expect(pill).not.toHaveAttribute('tabindex');
    expect(pill).not.toHaveAttribute('aria-pressed');
  });

  it('renders as interactive with aria-pressed=false when inactive', () => {
    render(<KeywordPill keyword="strategy" onClick={() => {}} />);
    const pill = screen.getByText('Strategy');
    expect(pill).toHaveAttribute('role', 'button');
    expect(pill).toHaveAttribute('tabindex', '0');
    expect(pill).toHaveAttribute('aria-pressed', 'false');
  });

  it('applies lit class and aria-pressed=true when active', () => {
    render(<KeywordPill keyword="strategy" active onClick={() => {}} />);
    const pill = screen.getByText('Strategy');
    expect(pill).toHaveClass('lit');
    expect(pill).toHaveAttribute('aria-pressed', 'true');
  });

  it('calls onClick when clicked', () => {
    const onClick = vi.fn();
    render(<KeywordPill keyword="party" onClick={onClick} />);
    fireEvent.click(screen.getByText('Party'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('calls onClick on Enter keypress', () => {
    const onClick = vi.fn();
    render(<KeywordPill keyword="party" onClick={onClick} />);
    fireEvent.keyDown(screen.getByText('Party'), { key: 'Enter' });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('calls onClick on Space keypress', () => {
    const onClick = vi.fn();
    render(<KeywordPill keyword="party" onClick={onClick} />);
    fireEvent.keyDown(screen.getByText('Party'), { key: ' ' });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('does not call onClick on other keypresses', () => {
    const onClick = vi.fn();
    render(<KeywordPill keyword="party" onClick={onClick} />);
    fireEvent.keyDown(screen.getByText('Party'), { key: 'Tab' });
    expect(onClick).not.toHaveBeenCalled();
  });

  it('stops a click and a key from reaching what the pill sits in', () => {
    const outerClick = vi.fn();
    const outerKey = vi.fn();
    const onClick = vi.fn();
    render(
      <div role="presentation" onClick={outerClick} onKeyDown={outerKey}>
        <KeywordPill keyword="party" onClick={onClick} />
      </div>,
    );
    fireEvent.click(screen.getByText('Party'));
    fireEvent.keyDown(screen.getByText('Party'), { key: 'Enter' });
    fireEvent.keyDown(screen.getByText('Party'), { key: ' ' });
    expect(onClick).toHaveBeenCalledTimes(3);
    expect(outerClick).not.toHaveBeenCalled();
    expect(outerKey).not.toHaveBeenCalled();
  });

  it('takes over Enter and Space, but leaves other keys to the page', () => {
    render(<KeywordPill keyword="party" onClick={() => {}} />);
    const pill = screen.getByText('Party');
    expect(fireEvent.keyDown(pill, { key: 'Enter' })).toBe(false);
    expect(fireEvent.keyDown(pill, { key: ' ' })).toBe(false);
    expect(fireEvent.keyDown(pill, { key: 'Tab' })).toBe(true);
  });

  it('ignores a click and keys when it has no onClick, leaving them to the row around it', () => {
    const outerClick = vi.fn();
    const outerKey = vi.fn();
    render(
      <div role="presentation" onClick={outerClick} onKeyDown={outerKey}>
        <KeywordPill keyword="party" />
      </div>,
    );
    fireEvent.click(screen.getByText('Party'));
    expect(fireEvent.keyDown(screen.getByText('Party'), { key: 'Enter' })).toBe(true);
    expect(outerClick).toHaveBeenCalledTimes(1);
    expect(outerKey).toHaveBeenCalledTimes(1);
  });

  it('carries its keyword icon, 12px, and 14px in a stacked tile', () => {
    const { rerender } = render(<KeywordPill keyword="party" />);
    const icon = () => screen.getByText('Party').querySelector('svg')!;
    expect(icon()).toHaveClass('size-3', 'shrink-0');
    expect(icon()).not.toHaveClass('size-3.5');
    rerender(<KeywordPill keyword="party" stacked />);
    expect(icon()).toHaveClass('size-3.5', 'shrink-0');
    expect(icon()).not.toHaveClass('size-3');
  });

  it('shapes a pill the same on every use, and varies only what each prop asks for', () => {
    const { rerender } = render(<KeywordPill keyword="party" onClick={() => undefined} />);
    const pill = () => screen.getByText('Party');
    const base = ['kw-pill', 'inline-flex', 'w-max', 'max-w-32', 'cursor-pointer', 'items-center', 'select-none'];
    expect(pill()).toHaveClass(...base, 'text-[12px]', 'border-tag-border', 'bg-transparent', 'text-text2');
    for (const c of ['lit', 'my-0', 'my-0.5', 'mr-0.5', 'flex-col', 'rounded-lg', 'bg-blue-bg', 'text-blue'])
      expect(pill()).not.toHaveClass(c);

    rerender(<KeywordPill keyword="party" onClick={() => undefined} small />);
    expect(pill()).toHaveClass(...base, 'my-0.5', 'mr-0.5', 'text-[12px]');
    expect(pill()).not.toHaveClass('flex-col');

    rerender(<KeywordPill keyword="party" onClick={() => undefined} stacked />);
    expect(pill()).toHaveClass(...base, 'my-0', 'flex-col', 'gap-0', 'rounded-lg', 'px-1', 'leading-tight');
    expect(pill()).not.toHaveClass('my-0.5');

    rerender(<KeywordPill keyword="party" active onClick={() => undefined} />);
    expect(pill()).toHaveClass('lit', 'border-blue-tint/35', 'bg-blue-bg', 'font-medium', 'text-blue');
    expect(pill()).not.toHaveClass('border-tag-border');
    expect(pill()).not.toHaveClass('bg-transparent');
    expect(pill()).not.toHaveClass('text-text2');
  });
});

it('leaves a pill with no click looking like a label: no pointer, no hover, no tap area', () => {
  render(<KeywordPill keyword="party" />);
  const pill = screen.getByText('Party');
  expect(pill).not.toHaveClass('cursor-pointer', 'can-hover:hover:bg-blue-bg', 'after:absolute');
  expect(pill).not.toHaveAttribute('role');
});

it('is the regular pill unless tiny is asked for', () => {
  const { rerender } = render(<KeywordPill keyword="strategy" />);
  expect(screen.getByText('Strategy')).not.toHaveClass('h-5.5');
  rerender(<KeywordPill keyword="strategy" tiny />);
  expect(screen.getByText('Strategy')).toHaveClass('h-5.5');
});
