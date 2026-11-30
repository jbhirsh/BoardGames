import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import MoveSheet from '../components/MoveSheet';
import { ARRIVING_MAX } from '../data/suggestionLimits';

function renderSheet(over: Partial<React.ComponentProps<typeof MoveSheet>> = {}) {
  const onSubmit = vi.fn(async () => null as string | null);
  const onClose = vi.fn();
  render(
    <>
      <button type="button">Opener</button>
      <MoveSheet
        name="Root"
        title="We bought it"
        submitLabel="Move to Coming Soon"
        group=""
        onSubmit={onSubmit}
        onClose={onClose}
        {...over}
      />
    </>,
  );
  return { onSubmit, onClose };
}

const dialog = () => screen.getByRole('dialog', { name: 'We bought it: Root' });
const choose = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));

describe('MoveSheet', () => {
  it('offers the five groups with none chosen, and asks for one before moving', async () => {
    const { onSubmit } = renderSheet();
    expect(screen.getAllByRole('radio').map((r) => r.parentElement?.textContent)).toEqual([
      'Social Deduction',
      'Word & Clue',
      'Party & Active',
      'Strategy',
      'Cooperative',
    ]);
    expect(screen.getAllByRole('radio').some((r) => (r as HTMLInputElement).checked)).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Move to Coming Soon' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a group first');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('starts from the preselected group and due label, and sends what was chosen', async () => {
    const { onSubmit, onClose } = renderSheet({ group: 'strat', arriving: 'Soon' });
    expect(screen.getByRole('radio', { name: 'Strategy' })).toBeChecked();
    expect(screen.getByLabelText('When is it due? (optional)')).toHaveValue('Soon');
    choose('Cooperative');
    fireEvent.change(screen.getByLabelText('When is it due? (optional)'), { target: { value: 'December 2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move to Coming Soon' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith('coop', 'December 2', false);
    expect(screen.getByLabelText('When is it due? (optional)')).toHaveAttribute('maxlength', String(ARRIVING_MAX));
    // We bought it has no It's arrived: only Change details on a game on its way offers it.
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it("offers It's arrived when asked, unticked, and while ticked hides the due label and sends none", async () => {
    const { onSubmit, onClose } = renderSheet({
      title: 'Change details',
      submitLabel: 'Save',
      group: 'strat',
      arriving: 'Soon',
      arrivedChoice: true,
    });
    const arrived = screen.getByRole('checkbox', { name: 'It’s arrived: move it to the shelf' });
    expect(arrived).not.toBeChecked();
    expect(arrived.closest('label')).toHaveClass('min-h-11');
    fireEvent.click(arrived);
    expect(screen.queryByLabelText('When is it due? (optional)')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith('strat', '', true);
  });

  it("drops a tick it no longer offers, as when a refused move's reload puts the game on the shelf", async () => {
    const onSubmit = vi.fn<(group: string, arriving: string, arrived: boolean) => Promise<string | null>>(
      async () => null,
    );
    const props = {
      name: 'Root',
      title: 'Change details' as const,
      submitLabel: 'Save',
      group: 'strat' as const,
      onSubmit,
      onClose: vi.fn(),
    };
    const { rerender } = render(<MoveSheet {...props} arriving="Soon" arrivedChoice />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'It’s arrived: move it to the shelf' }));
    rerender(<MoveSheet {...props} dueLabel={false} arrivedChoice={false} />);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith('strat', 'Soon', false);
  });

  it("keeps the due label for It's arrived ticked and then unticked", async () => {
    const { onSubmit, onClose } = renderSheet({
      title: 'Change details',
      submitLabel: 'Save',
      group: 'strat',
      arriving: 'Soon',
      arrivedChoice: true,
    });
    const arrived = screen.getByRole('checkbox', { name: 'It’s arrived: move it to the shelf' });
    fireEvent.click(arrived);
    fireEvent.click(arrived);
    expect(screen.getByLabelText('When is it due? (optional)')).toHaveValue('Soon');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith('strat', 'Soon', false);
  });

  it('shows a refusal in a Notice and stays open for another try', async () => {
    const { onSubmit, onClose } = renderSheet({ group: 'coop' });
    onSubmit.mockResolvedValueOnce('Root is on its way now');
    fireEvent.click(screen.getByRole('button', { name: 'Move to Coming Soon' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Root is on its way now');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Move to Coming Soon' })).toBeEnabled();
  });

  it('leaves out the due label for a game that is here, and closes on Escape and Cancel', () => {
    const { onClose } = renderSheet({ dueLabel: false, group: 'coop', title: 'We bought it' });
    expect(screen.queryByLabelText(/When is it due/)).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(dialog()).toHaveAttribute('aria-modal', 'true');
  });

  it('gives focus back to what had it when it closes', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const { unmount } = render(
      <MoveSheet
        name="Root"
        title="Change details"
        submitLabel="Save"
        group=""
        onSubmit={async () => null}
        onClose={() => {}}
      />,
    );
    expect(opener).not.toHaveFocus();
    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });
});
