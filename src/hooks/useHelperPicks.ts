import { useState } from 'react';
import type { HelperTab } from '../components/RuleHelper';

/**
 * What the visitor picked in the Rule Helper (#426): its tab, New or Experienced, and a count. The count is the one
 * picked beside the setup card. `players` is the setup card's own count.
 */
export function useHelperPicks(players: number | null, part: string | undefined) {
  const [tab, setTab] = useState<HelperTab | null>(null);
  const [own, setOwn] = useState<{ n: number; against: number | null; part?: string } | null>(null);
  const [experienced, setExperienced] = useState(false);
  // A count picked beside the Setup card is forgotten once its count or tab changes, never returning.
  if (own && (own.against !== players || own.part !== part)) setOwn(null);
  return { tab, setTab, own, setOwn, experienced, setExperienced };
}
