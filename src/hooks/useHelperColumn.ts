import { useMediaQuery } from './useMediaQuery';

// Two columns need the 912px rulebook, the 456px helper and a gap (#886). Narrower windows use the dock.
const DOCK = '(max-width: 1399px)';

/** True where the Rule Helper sits beside the rulebook; false where it is a dock of tabs at the bottom. */
export function useHelperColumn(): boolean {
  return !useMediaQuery(DOCK);
}
