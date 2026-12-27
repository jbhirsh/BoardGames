import { useConfirm } from '../components/ConfirmSheet';

/**
 * Asks before a sheet drops unsaved work. `leave(then)` runs `then` at once while nothing is `dirty`, else asks first.
 * Asking answers `false`, so a swiped sheet comes back. Render `dialog` once, after the sheet.
 */
export function useLeaveGuard(dirty: boolean) {
  const { ask, dialog } = useConfirm();
  const leave = (then: () => void): boolean => {
    if (!dirty) {
      then();
      return true;
    }
    ask({
      title: 'Discard your edits?',
      body: 'Your changes are not saved yet.',
      yes: 'Discard edits',
      danger: true,
      alert: true,
      run: then,
    });
    return false;
  };
  return { leave, dialog };
}
