import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import SheetFrame from '../components/SheetFrame';

const noop = () => {};

describe('SheetFrame', () => {
  it('is 480px wide from sm up, 640px when large, and a narrow 360px dialog when centred', () => {
    const { unmount } = render(
      <SheetFrame label="S" onClose={noop}>
        {null}
      </SheetFrame>,
    );
    let d = screen.getByRole('dialog');
    expect(d).toHaveClass('rounded-t-panel', 'sm:rounded-panel', 'sm:max-w-120');
    expect(d).not.toHaveClass('sm:max-w-160', 'max-w-90');
    unmount();
    const lg = render(
      <SheetFrame label="S" size="lg" onClose={noop}>
        {null}
      </SheetFrame>,
    );
    d = screen.getByRole('dialog');
    expect(d).toHaveClass('sm:max-w-160');
    expect(d).not.toHaveClass('sm:max-w-120');
    lg.unmount();
    render(
      <SheetFrame label="S" centered onClose={noop}>
        {null}
      </SheetFrame>,
    );
    d = screen.getByRole('dialog');
    expect(d).toHaveClass('max-w-90', 'rounded-panel');
    expect(d).not.toHaveClass('sm:max-w-120', 'sm:max-w-160', 'rounded-t-panel');
  });

  it("is named by its title's heading only when it has no label of its own", () => {
    const a = render(
      <SheetFrame title="Filters" onClose={noop}>
        {null}
      </SheetFrame>,
    );
    const heading = screen.getByRole('heading', { name: 'Filters' });
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-labelledby', heading.id);
    expect(heading.id).not.toBe('');
    a.unmount();
    const b = render(
      <SheetFrame label="Mine" title="Filters" onClose={noop}>
        {null}
      </SheetFrame>,
    );
    expect(screen.getByRole('dialog')).not.toHaveAttribute('aria-labelledby');
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-label', 'Mine');
    b.unmount();
    render(
      <SheetFrame label="Mine" onClose={noop}>
        {null}
      </SheetFrame>,
    );
    expect(screen.getByRole('dialog')).not.toHaveAttribute('aria-labelledby');
  });

  it('draws the grab handle on a sheet that rises, not on a centred one', () => {
    const a = render(
      <SheetFrame label="S" onClose={noop}>
        {null}
      </SheetFrame>,
    );
    expect(screen.getByRole('dialog').querySelector('span[data-sheet-grab]')).not.toBeNull();
    a.unmount();
    render(
      <SheetFrame label="S" centered onClose={noop}>
        {null}
      </SheetFrame>,
    );
    expect(screen.getByRole('dialog').querySelector('span[data-sheet-grab]')).toBeNull();
  });

  it('draws a header and a footer only when it is given a title and a footer', () => {
    const a = render(
      <SheetFrame label="S" onClose={noop}>
        {null}
      </SheetFrame>,
    );
    let d = screen.getByRole('dialog');
    expect(d.querySelector('h2')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Close/ })).toBeNull();
    expect(d.querySelector('.border-t')).toBeNull();
    a.unmount();
    render(
      <SheetFrame title="T" footer={<button type="button">Go</button>} onClose={noop}>
        <p>Body</p>
      </SheetFrame>,
    );
    d = screen.getByRole('dialog');
    expect(d.querySelector('h2')).toHaveTextContent('T');
    expect(screen.getByRole('button', { name: 'Close T' })).toBeInTheDocument();
    expect(d.querySelector('.border-t')).toContainElement(screen.getByRole('button', { name: 'Go' }));
  });

  it('lets a floating footer lie over the body, with only its buttons in the way', () => {
    render(
      <SheetFrame title="T" floating footer={<button type="button">Go</button>} onClose={noop}>
        <p>Body</p>
      </SheetFrame>,
    );
    const d = screen.getByRole('dialog');
    expect(d.querySelector('.border-t')).toBeNull();
    expect(d.querySelector('.absolute.pointer-events-none')).toContainElement(
      screen.getByRole('button', { name: 'Go' }),
    );
  });

  it('puts a header action beside the ✕, and leaves the ✕ alone in the header with none', () => {
    const a = render(
      <SheetFrame title="T" onClose={noop}>
        {null}
      </SheetFrame>,
    );
    const header = screen.getByRole('heading', { name: 'T' }).parentElement!;
    expect(screen.getByRole('button', { name: 'Close T' }).parentElement?.parentElement).toBe(header);
    expect(screen.getByRole('button', { name: 'Close T' }).parentElement?.children).toHaveLength(1);
    a.unmount();
    render(
      <SheetFrame title="T" action={<button type="button">Edit</button>} onClose={noop}>
        {null}
      </SheetFrame>,
    );
    const close = screen.getByRole('button', { name: 'Close T' });
    expect(close.parentElement).toContainElement(screen.getByRole('button', { name: 'Edit' }));
    expect(close.previousElementSibling).toBe(screen.getByRole('button', { name: 'Edit' }));
  });
});
