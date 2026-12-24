// src/game/gbHelper.js
// Shared helpers replicating the vanilla client's auto-chained GB packet sequences and timings
// verified against HAR capture (ForgeHX 1.350):
//   Open GB:       getOtherPlayerCityMapEntity -> (~70-90ms) -> getConstruction -> (~150-185ms) -> getOtherPlayerOverview
//   Contribute FP: contributeForgePoints       -> (~100-130ms) -> getOtherPlayerOverview

import { state }               from '../stateStore.js';
import { createServerRequest } from '../packetHandler.js';
import { sendCustomRequest }   from '../transport/sendPacket.js';
import { sleepBetween }        from '../utils/sleep.js';

function findResponse(batch, requestClass, requestMethod) {
  if (!Array.isArray(batch)) return null;
  return batch.find(r => r?.requestClass === requestClass && r?.requestMethod === requestMethod) ?? null;
}

export function parseConstructionData(constructionData) {
  const rankings = Array.isArray(constructionData?.rankings) ? constructionData.rankings : [];

  const validRankings = rankings
    .filter(r => r.player?.player_id != null)
    .map(r => ({
      player_id   : r.player.player_id,
      forge_points: r.forge_points ?? 0,
      rank        : r.rank ?? null
    }));

  const rewardsFP     = [0, 0, 0, 0, 0];
  const rewardsBP     = [0, 0, 0, 0, 0];
  const rewardsMedals = [0, 0, 0, 0, 0];

  for (const r of rankings) {
    const idx = (r.rank ?? 0) - 1;
    if (idx < 0 || idx >= 5) continue;
    if (r.reward?.strategy_point_amount != null) {
      rewardsFP[idx] = r.reward.strategy_point_amount;
    }
    if (Array.isArray(r.reward?.blueprintRewards)) {
      rewardsBP[idx] = r.reward.blueprintRewards.reduce((sum, bp) => sum + Number(bp?.amount ?? 0), 0);
    } else if (r.reward?.blueprints != null) {
      rewardsBP[idx] = r.reward.blueprints;
    }
    if (r.reward?.resources?.medals != null) {
      rewardsMedals[idx] = r.reward.resources.medals;
    }
  }

  return { validRankings, rewardsFP, rewardsBP, rewardsMedals };
}

/** Open a player's GB overview list directly by ownerId (does not mutate state.userWithGbList). */
export async function fetchPlayerGBOverview(ownerId) {
  const req  = createServerRequest('GreatBuildingsService', 'getOtherPlayerOverview', [ownerId]);
  const res  = await sendCustomRequest(req);
  const resp = findResponse(res, 'GreatBuildingsService', 'getOtherPlayerOverview');
  return Array.isArray(resp?.responseData) ? resp.responseData : [];
}

/**
 * Replicate vanilla GB open sequence:
 *   1. OtherPlayerService.getOtherPlayerCityMapEntity [gbId, ownerId]
 *   2. (~65-95ms)   GreatBuildingsService.getConstruction [gbId, ownerId]
 *   3. (~145-190ms) GreatBuildingsService.getOtherPlayerOverview [ownerId]
 */
export async function openGreatBuilding(gbId, ownerId) {
  state.currentGbCheckId      = gbId;
  state.currentGbCheckOwnerId = ownerId;

  // 1) Entity lookup (connectivity & current level/progress)
  const entityReq   = createServerRequest('OtherPlayerService', 'getOtherPlayerCityMapEntity', [gbId, ownerId]);
  const entityBatch = await sendCustomRequest(entityReq);
  const entity      = findResponse(entityBatch, 'OtherPlayerService', 'getOtherPlayerCityMapEntity')?.responseData ?? null;

  if (!entity) {
    return {
      connected         : false,
      entity            : null,
      construction      : null,
      overview          : null,
      overviewRow       : null,
      parsedConstruction: null
    };
  }

  // 2) Auto-chained getConstruction (observed delta: 68-87ms)
  await sleepBetween(65, 95);
  const constrReq    = createServerRequest('GreatBuildingsService', 'getConstruction', [gbId, ownerId]);
  const constrBatch  = await sendCustomRequest(constrReq);
  const construction = findResponse(constrBatch, 'GreatBuildingsService', 'getConstruction')?.responseData ?? null;

  // 3) Auto-chained getOtherPlayerOverview (observed delta: 153-181ms)
  await sleepBetween(145, 190);
  const overview    = await fetchPlayerGBOverview(ownerId);
  const overviewRow = overview.find(g => g?.entity_id === gbId && g?.player?.player_id === ownerId) ?? null;

  const parsedConstruction = construction ? parseConstructionData(construction) : null;

  // Keep cached entry in state.greatBuildingInvestList synchronized
  const cached = state.greatBuildingInvestList.find(g => g.gb_id === gbId && g.gb_owner_id === ownerId);
  if (cached) {
    if (overviewRow) {
      cached.gb_level        = overviewRow.level;
      cached.gb_type         = overviewRow.city_entity_id;
      cached.gb_progress     = overviewRow.current_progress;
      cached.gb_max_progress = overviewRow.max_progress;
    } else if (entity.state) {
      if (entity.level != null) cached.gb_level = entity.level;
      if (entity.state.invested_forge_points != null) cached.gb_progress = entity.state.invested_forge_points;
      if (entity.state.forge_points_for_level_up != null) cached.gb_max_progress = entity.state.forge_points_for_level_up;
    }
    if (parsedConstruction) {
      cached.rankings      = parsedConstruction.validRankings;
      cached.rewardsFP     = parsedConstruction.rewardsFP;
      cached.rewardsBP     = parsedConstruction.rewardsBP;
      cached.rewardsMedals = parsedConstruction.rewardsMedals;
    }
  }

  return {
    connected: entity.connected === 1 || entity.connected === true,
    entity,
    construction,
    overview,
    overviewRow,
    parsedConstruction
  };
}

/**
 * Replicate vanilla FP contribution sequence (caller must have already opened the GB):
 *   1. GreatBuildingsService.contributeForgePoints [gbId, ownerId, level, amount, usePremium]
 *   2. (~95-135ms) GreatBuildingsService.getOtherPlayerOverview [ownerId]
 */
export async function contributeToGreatBuilding(gbId, ownerId, level, amount, usePremium = false) {
  const payReq = createServerRequest(
    'GreatBuildingsService',
    'contributeForgePoints',
    [gbId, ownerId, level, amount, usePremium]
  );
  const response = await sendCustomRequest(payReq);

  // Auto-chained getOtherPlayerOverview (observed delta: 102-124ms)
  await sleepBetween(95, 135);
  const overview = await fetchPlayerGBOverview(ownerId);

  return { response, overview };
}
