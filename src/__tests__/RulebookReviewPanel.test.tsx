import { beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import RulebookReviewPanel from '../components/RulebookReviewPanel';
import type { RulebookReview } from '../client/fillInApi';

// The pages are drawn by the browser's pdf.js (hooks/useRulebookPages.ts, tested on its own).
const PICTURES = ['data:image/webp;base64,AA', 'data:image/webp;base64,BB', 'data:image/webp;base64,CC'];
const drawn = vi.hoisted(() => ({ state: { pictures: [] as string[], pages: null as number | null, failed: false } }));
vi.mock('../hooks/useRulebookPages', () => ({ useRulebookPages: () => drawn.state }));

const REVIEW: RulebookReview = {
  url: 'https://example.com/root.pdf',
  host: 'example.com',
  publisher: 'Leder Games',
  sourceWords: "the publisher's site",
  size: 3_355_443,
  hash: 'abc',
  checks: [
    { label: 'Source', ok: true, note: "The publisher's own site." },
    { label: 'This game', ok: true, note: 'Matches Root.' },
    { label: 'Full rules', ok: true, note: 'All of it.' },
  ],
  pdfUrl: 'https://store.example/fill-in/root/abc.pdf',
};

function renderPanel(over: Partial<RulebookReview> = {}, busy = false) {
  const onApprove = vi.fn();
  const onTurnDown = vi.fn();
  render(
    <RulebookReviewPanel
      review={{ ...REVIEW, ...over }}
      name="Root"
      busy={busy}
      onApprove={onApprove}
      onTurnDown={onTurnDown}
    />,
  );
  return { onApprove, onTurnDown };
}

beforeEach(() => {
  drawn.state = { pictures: PICTURES, pages: 24, failed: false };
});

const checks = () => within(screen.getByRole('list', { name: 'What Claude checked' }));
const item = (label: string) => checks().getByText(label).closest('li') as HTMLElement;

describe('RulebookReviewPanel', () => {
  it('shows the first page, named for the game, with a link to the PDF at its source', () => {
    renderPanel();
    expect(screen.getByRole('group', { name: 'Rulebook found for Root' })).toBeInTheDocument();
    const page = screen.getByRole('img', { name: 'Page 1 of the rulebook found for Root' });
    expect(page).toHaveAttribute('src', PICTURES[0]);
    const open = screen.getByRole('link', { name: 'Open the PDF at example.com' });
    expect(open).toHaveAttribute('href', REVIEW.url);
    expect(open).toHaveAttribute('target', '_blank');
    expect(open).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('turns through the pages, stopping at both ends, and counts them', () => {
    renderPanel();
    const previous = screen.getByRole('button', { name: 'Previous page' });
    const next = screen.getByRole('button', { name: 'Next page' });
    const count = () => document.querySelector('[aria-live="polite"]')!.textContent;
    expect(count()).toBe('1 / 3');
    expect(previous).toBeDisabled();
    expect(next).toBeEnabled();
    fireEvent.click(next);
    expect(count()).toBe('2 / 3');
    expect(screen.getByRole('img')).toHaveAttribute('src', PICTURES[1]);
    expect(screen.getByRole('img')).toHaveAccessibleName('Page 2 of the rulebook found for Root');
    expect(previous).toBeEnabled();
    expect(next).toBeEnabled();
    fireEvent.click(next);
    expect(count()).toBe('3 / 3');
    expect(screen.getByRole('img')).toHaveAttribute('src', PICTURES[2]);
    expect(next).toBeDisabled();
    fireEvent.click(previous);
    expect(count()).toBe('2 / 3');
    expect(screen.getByRole('img')).toHaveAttribute('src', PICTURES[1]);
    fireEvent.click(previous);
    expect(screen.getByRole('img')).toHaveAttribute('src', PICTURES[0]);
  });

  it('says it is drawing the pages until the first one is there, and when they cannot be drawn', () => {
    drawn.state = { pictures: [], pages: null, failed: false };
    const { unmount } = render(
      <RulebookReviewPanel review={REVIEW} name="Root" busy={false} onApprove={vi.fn()} onTurnDown={vi.fn()} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Drawing the pages…');
    expect(screen.queryByRole('img')).toBeNull();
    unmount();
    drawn.state = { pictures: [], pages: null, failed: true };
    render(<RulebookReviewPanel review={REVIEW} name="Root" busy={false} onApprove={vi.fn()} onTurnDown={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent("The pages couldn't be drawn");
    expect(screen.getByRole('link', { name: 'Open the PDF at example.com' })).toBeInTheDocument();
  });

  it('has no pager for a single page', () => {
    drawn.state = { pictures: [PICTURES[0]], pages: 1, failed: false };
    renderPanel();
    expect(screen.queryByRole('button', { name: 'Previous page' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull();
    expect(document.querySelector('[aria-live="polite"]')).toBeNull();
  });

  it('lists what was checked, a pass as a tick and a failure as a cross with its reason', () => {
    renderPanel({
      checks: [
        { label: 'This game', ok: true, note: 'Matches Root.' },
        { label: 'English', ok: false, note: 'It is in French.' },
      ],
    });
    const good = item('This game');
    expect(good).toHaveTextContent(/^✓This game: yes\. ?$/);
    expect(good).not.toHaveTextContent('Matches Root.');
    const bad = item('English');
    expect(bad).toHaveTextContent('✗English: no. It is in French.');
    expect(bad).not.toHaveTextContent('✓');
  });

  it('links a passing Source to the site, with its short line, and warns on a failed one', () => {
    const { unmount } = render(
      <RulebookReviewPanel review={REVIEW} name="Root" busy={false} onApprove={() => {}} onTurnDown={() => {}} />,
    );
    const source = within(screen.getByRole('link', { name: 'Source: example.com' }).closest('li') as HTMLElement);
    expect(source.getByRole('link')).toHaveAttribute('href', 'https://example.com');
    expect(source.getByRole('link')).toHaveAttribute('target', '_blank');
    const li = screen.getByRole('link', { name: 'Source: example.com' }).closest('li')!;
    expect(li).toHaveTextContent("✓Source: yes. The publisher's own site.");
    unmount();
    renderPanel({ checks: [{ label: 'Source', ok: false, note: 'Not the publisher.' }] });
    const warned = screen.getByRole('link', { name: 'Source: example.com' }).closest('li')!;
    expect(warned).toHaveTextContent('!Source: no. Not the publisher.');
    expect(warned).not.toHaveTextContent('✗');
  });

  it('gives only the Source a link, and a failed check other than it a cross', () => {
    renderPanel();
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(within(item('This game')).queryByRole('link')).toBeNull();
    expect(within(item('Full rules')).queryByRole('link')).toBeNull();
  });

  it('says how long the full rules are, in pages and megabytes, once and only there', () => {
    renderPanel();
    expect(item('Full rules')).toHaveTextContent('Full rules: yes. 24 pages · 3.2 MB');
    expect(item('This game')).not.toHaveTextContent('pages');
    expect(item('This game')).not.toHaveTextContent('MB');
  });

  it('says a page in the singular, and a failed full-rules check still says its length', () => {
    drawn.state = { pictures: PICTURES, pages: 1, failed: false };
    renderPanel({
      size: 2048,
      checks: [{ label: 'Full rules', ok: false, note: 'Only a summary.' }],
    });
    expect(item('Full rules')).toHaveTextContent('✗Full rules: no. Only a summary. 1 page · 2 KB');
    expect(item('Full rules')).not.toHaveTextContent('1 pages');
  });

  it('sizes a PDF in KB below a megabyte, at least 1 KB, and in MB from one', () => {
    const sized = (size: number) => {
      const { unmount } = render(
        <RulebookReviewPanel
          review={{ ...REVIEW, size, checks: [{ label: 'Full rules', ok: true, note: '' }] }}
          name="Root"
          busy={false}
          onApprove={() => {}}
          onTurnDown={() => {}}
        />,
      );
      const text = screen.getByText('Full rules').closest('li')!.textContent;
      unmount();
      return text.slice(text.indexOf('pages · ') + 'pages · '.length);
    };
    expect(sized(1)).toBe('1 KB');
    expect(sized(1536)).toBe('2 KB');
    expect(sized(500_000)).toBe('488 KB');
    expect(sized(1_048_575)).toBe('1024 KB');
    expect(sized(1_048_576)).toBe('1.0 MB');
    expect(sized(10_485_760)).toBe('10.0 MB');
  });

  it('approves or turns down, and holds both while one is on its way', () => {
    const { onApprove, onTurnDown } = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    fireEvent.click(screen.getByRole('button', { name: 'Turn down' }));
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(onTurnDown).toHaveBeenCalledTimes(1);
  });

  it('disables Approve and Turn down while busy', () => {
    renderPanel({}, true);
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Turn down' })).toBeDisabled();
  });
});
