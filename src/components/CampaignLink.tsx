import { Link } from 'react-router';
import { AuthProvider } from '../context/AuthContext';
import { useAuth } from '../context/useAuth';
import { CAMPAIGN_TITLE } from '../data/hogwartsCampaign';
import { ROUTES } from '../routes';
import { cameFromPage } from '../utils/fromList';
import { ArrowRightSmallIcon } from './PlayLogIcons';

function OwnersLink({ from }: { from: string }) {
  const { admin } = useAuth();
  if (!admin) return null;
  return (
    <Link
      to={ROUTES.campaign}
      state={cameFromPage(from)}
      className="mb-4 flex min-h-11 items-center justify-between rounded-control border border-border bg-surface px-4 text-[14px] font-semibold text-text hover:text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
    >
      {CAMPAIGN_TITLE}
      <ArrowRightSmallIcon />
    </Link>
  );
}

/**
 * The way to the owner's campaign from Hogwarts Battle's rules page (`from`, where Back returns). It asks for the
 * session, as the rules page has no AuthProvider. A browser that was never hers asks nothing.
 */
export default function CampaignLink({ from }: { from: string }) {
  return (
    <AuthProvider remembered>
      <OwnersLink from={from} />
    </AuthProvider>
  );
}
