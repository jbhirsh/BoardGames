import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import DurationPill from '../components/DurationPill';

describe('DurationPill', () => {
  it('renders the pill label for the duration category', () => {
    render(<DurationPill cat="quick" />);
    expect(screen.getByText('Quick')).toBeInTheDocument();
  });

  it('renders as non-interactive when no onClick provided', () => {
    render(<DurationPill cat="medium" />);
    const pill = screen.getByText('Medium');
    expect(pill).not.toHaveAttribute('role');
    expect(pill).not.toHaveAttribute('tabindex');
  });

  it('renders as interactive button when onClick provided', () => {
    render(<DurationPill cat="long" onClick={() => {}} />);
    const pill = screen.getByText('Long');
    expect(pill).toHaveAttribute('role', 'button');
    expect(pill).toHaveAttribute('tabindex', '0');
  });

  it('calls onClick when clicked', () => {
    const onClick = vi.fn();
    render(<DurationPill cat="quick" onClick={onClick} />);
    fireEvent.click(screen.getByText('Quick'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('calls onClick on Enter keypress', () => {
    const onClick = vi.fn();
    render(<DurationPill cat="quick" onClick={onClick} />);
    fireEvent.keyDown(screen.getByText('Quick'), { key: 'Enter' });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('calls onClick on Space keypress', () => {
    const onClick = vi.fn();
    render(<DurationPill cat="quick" onClick={onClick} />);
    fireEvent.keyDown(screen.getByText('Quick'), { key: ' ' });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('does not call onClick on other keypresses', () => {
    const onClick = vi.fn();
    render(<DurationPill cat="quick" onClick={onClick} />);
    fireEvent.keyDown(screen.getByText('Quick'), { key: 'a' });
    expect(onClick).not.toHaveBeenCalled();
  });

  it('applies custom className when provided', () => {
    render(<DurationPill cat="quick" className="custom-cls" />);
    const pill = screen.getByText('Quick');
    expect(pill).toHaveClass('custom-cls');
    expect(pill).toHaveClass('dur-quick');
  });

  it('shows a given label in place of the bucket name', () => {
    render(<DurationPill cat="medium" label="45 min" />);
    expect(screen.getByText('45 min')).toHaveClass('dur-medium');
    expect(screen.queryByText('Medium')).not.toBeInTheDocument();
  });

  it('labels an interactive pill with its time and the budget it filters to', () => {
    render(<DurationPill cat="medium" label="20 min" budget={30} onClick={() => {}} />);
    expect(screen.getByRole('button', { name: '20 min: show games up to 30 min' })).toBeInTheDocument();
  });

  it('stops a click and a key from reaching what the pill sits in', () => {
    const outerClick = vi.fn();
    const outerKey = vi.fn();
    const onClick = vi.fn();
    render(
      <div role="presentation" onClick={outerClick} onKeyDown={outerKey}>
        <DurationPill cat="quick" onClick={onClick} />
      </div>,
    );
    fireEvent.click(screen.getByText('Quick'));
    fireEvent.keyDown(screen.getByText('Quick'), { key: 'Enter' });
    fireEvent.keyDown(screen.getByText('Quick'), { key: ' ' });
    expect(onClick).toHaveBeenCalledTimes(3);
    expect(outerClick).not.toHaveBeenCalled();
    expect(outerKey).not.toHaveBeenCalled();
  });

  it('takes over Enter and Space, but leaves other keys to the page', () => {
    render(<DurationPill cat="quick" onClick={() => {}} />);
    const pill = screen.getByText('Quick');
    expect(fireEvent.keyDown(pill, { key: 'Enter' })).toBe(false);
    expect(fireEvent.keyDown(pill, { key: ' ' })).toBe(false);
    expect(fireEvent.keyDown(pill, { key: 'a' })).toBe(true);
  });

  it('leaves a click and keys to the row around it when it has no onClick', () => {
    const outerClick = vi.fn();
    const outerKey = vi.fn();
    render(
      <div role="presentation" onClick={outerClick} onKeyDown={outerKey}>
        <DurationPill cat="quick" />
      </div>,
    );
    fireEvent.click(screen.getByText('Quick'));
    expect(fireEvent.keyDown(screen.getByText('Quick'), { key: 'Enter' })).toBe(true);
    expect(outerClick).toHaveBeenCalledTimes(1);
    expect(outerKey).toHaveBeenCalledTimes(1);
  });

  it('has its own shape unless a caller gives one, and always the bucket hook and colours', () => {
    const { rerender } = render(<DurationPill cat="long" />);
    const pill = () => screen.getByText('Long');
    expect(pill()).toHaveClass(
      'shrink-0',
      'rounded-[20px]',
      'px-2.25',
      'py-0.75',
      'text-[12px]',
      'font-medium',
      'tracking-[0.4px]',
      'dur-long',
      'border',
      'border-border',
      'bg-bg2',
      'text-text2',
    );
    rerender(<DurationPill cat="long" className="custom-cls" />);
    expect(pill().className.split(' ')).toEqual([
      'custom-cls',
      'dur-long',
      'border',
      'border-border',
      'bg-bg2',
      'text-text2',
    ]);
  });

  it('has no name of its own beyond its text unless it is a button with both a time and a budget', () => {
    const { rerender } = render(<DurationPill cat="medium" label="20 min" budget={30} />);
    const pill = () => screen.getByText('20 min');
    expect(pill()).not.toHaveAttribute('aria-label');
    rerender(<DurationPill cat="medium" budget={30} onClick={() => {}} />);
    expect(screen.getByText('Medium')).not.toHaveAttribute('aria-label');
    rerender(<DurationPill cat="medium" label="20 min" onClick={() => {}} />);
    expect(pill()).not.toHaveAttribute('aria-label');
    rerender(<DurationPill cat="medium" label="20 min" budget={15} onClick={() => {}} />);
    expect(pill()).toHaveAttribute('aria-label', '20 min: show games up to 15 min');
  });
});
