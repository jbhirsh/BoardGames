import { Navigate, useLocation, type Location } from 'react-router';
import NotFoundPage from './NotFoundPage';
import { RulesFallback } from './RouteFallback';
import { useAuth } from '../context/useAuth';
import { CAMPAIGN_GAME } from '../data/hogwartsCampaign';
import { rulebookPath } from '../utils/rulebooks';

/**
 * The campaign's own address, /campaign/hogwarts-battle. The owner goes on to the game's rules page, its Rule Helper
 * open on Setup, under the castle's picker. The address is replaced, so Back goes where it did. Others get not-found.
 */
export default function CampaignRedirect() {
  const { admin, loaded } = useAuth();
  const { state } = useLocation() as Location<unknown>;
  if (!loaded) return <RulesFallback />;
  if (!admin) return <NotFoundPage />;
  return <Navigate replace to={rulebookPath(CAMPAIGN_GAME)} state={{ ...(state as object), helper: 'pick' }} />;
}
