// Dungeon Crawler Carl's campaign sheet as kept in this browser, shared by the score pad and the Rule Helper's picker.
import type { CampaignGameId } from '../data/scoreCalculators';
import { loadCampaign, type Campaign } from '../utils/campaignSheet';
import { safeStorage } from './safeStorage';

const keyFor = (game: CampaignGameId) => `gameroom:score:${game}`;

export function loadSheet(game: CampaignGameId): Campaign {
  let saved: unknown;
  try {
    saved = JSON.parse(safeStorage.get(keyFor(game)) ?? 'null');
  } catch {
    // Unreadable text is left as nothing, which loads as a fresh campaign.
  }
  return loadCampaign(saved);
}

export const saveSheet = (game: CampaignGameId, campaign: Campaign): void => {
  safeStorage.set(keyFor(game), JSON.stringify(campaign));
};
