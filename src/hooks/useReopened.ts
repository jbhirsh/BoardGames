import { useEffect, useEffectEvent, useState } from 'react';
import { useLocation, useNavigate, type Location } from 'react-router';

/**
 * Whether Back from a full page asked for this part of the Rule Helper again (`helper` in the
 * history state). The asking is used up once, so a later visit starts folded.
 */
export function useReopened(reopen: string): boolean {
  const location = useLocation() as Location<{ helper?: unknown } | null>;
  const navigate = useNavigate();
  const [asked] = useState(() => location.state?.helper === reopen);
  const forget = useEffectEvent(() => {
    if (location.state?.helper !== reopen) return;
    void navigate(location.pathname + location.search, {
      replace: true,
      state: { ...location.state, helper: undefined },
      preventScrollReset: true,
    });
  });
  useEffect(() => forget(), []);
  return asked;
}
