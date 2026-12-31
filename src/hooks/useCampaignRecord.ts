// The owner's Hogwarts Battle record, from her play log. Visitors have none.
import { useMemo } from 'react';
import { useCampaignStart } from './useCampaignStart';
import { usePlays } from './usePlays';
import { useAuth } from '../context/useAuth';
import { attemptsOf, sinceStart } from '../utils/hogwartsCampaign';

export function useCampaignRecord() {
  const { admin } = useAuth();
  const { plays, answered } = usePlays(admin);
  const { startedAt } = useCampaignStart(admin);
  const ready = admin && answered && startedAt !== undefined;
  const history = useMemo(() => attemptsOf(plays), [plays]);
  const attempts = useMemo(() => (ready ? attemptsOf(sinceStart(plays, startedAt)) : []), [ready, plays, startedAt]);
  return { admin, ready, attempts, history };
}
