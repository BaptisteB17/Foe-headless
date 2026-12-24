// src/tasks/investMaxROI.js
import chalk              from 'chalk';
import { state }          from '../stateStore.js';
import { payloadBuilder } from '../packetHandler.js';
import { sendPacket }     from '../transport/sendPacket.js';
import { sleepHuman }     from '../utils/sleep.js';
import { log }            from '../logger.js';
import { ProgressBar }    from '../utils/progressBar.js';
import {
  fetchPlayerGBOverview,
  openGreatBuilding,
  contributeToGreatBuilding
} from '../game/gbHelper.js';

const GB_DATA = {
  X_BronzeAge_Easter                        : { era: 'NoAge' },
  X_AllAge_Expedition                       : { era: 'NoAge' },
  X_AllAge_Oracle                           : { era: 'NoAge' },
  X_AllAge_Galata                           : { era: 'NoAge' },
  X_BronzeAge_Landmark1                     : { era: 'BronzeAge' },
  X_BronzeAge_Landmark2                     : { era: 'BronzeAge' },
  X_IronAge_Landmark1                       : { era: 'IronAge' },
  X_IronAge_Landmark2                       : { era: 'IronAge' },
  X_EarlyMiddleAge_Landmark1                : { era: 'EarlyMiddleAge' },
  X_EarlyMiddleAge_Landmark2                : { era: 'EarlyMiddleAge' },
  X_EarlyMiddleAge_Landmark3                : { era: 'EarlyMiddleAge' },
  X_HighMiddleAge_Landmark1                 : { era: 'HighMiddleAge' },
  X_HighMiddleAge_Landmark3                 : { era: 'HighMiddleAge' },
  X_LateMiddleAge_Landmark1                 : { era: 'LateMiddleAge' },
  X_LateMiddleAge_Landmark3                 : { era: 'LateMiddleAge' },
  X_ColonialAge_Landmark1                   : { era: 'ColonialAge' },
  X_ColonialAge_Landmark2                   : { era: 'ColonialAge' },
  X_IndustrialAge_Landmark1                 : { era: 'IndustrialAge' },
  X_IndustrialAge_Landmark2                 : { era: 'IndustrialAge' },
  X_ProgressiveEra_Landmark1                : { era: 'ProgressiveEra' },
  X_ProgressiveEra_Landmark2                : { era: 'ProgressiveEra' },
  X_ModernEra_Landmark1                     : { era: 'ModernEra' },
  X_ModernEra_Landmark2                     : { era: 'ModernEra' },
  X_PostModernEra_Landmark1                 : { era: 'PostModernEra' },
  X_PostModernEra_Landmark2                 : { era: 'PostModernEra' },
  X_ContemporaryEra_Landmark1               : { era: 'ContemporaryEra' },
  X_ContemporaryEra_Landmark2               : { era: 'ContemporaryEra' },
  X_TomorrowEra_Landmark1                   : { era: 'TomorrowEra' },
  X_TomorrowEra_Landmark2                   : { era: 'TomorrowEra' },
  X_FutureEra_Landmark1                     : { era: 'FutureEra' },
  X_FutureEra_Landmark2                     : { era: 'FutureEra' },
  X_ArcticFuture_Landmark1                  : { era: 'ArcticFuture' },
  X_ArcticFuture_Landmark2                  : { era: 'ArcticFuture' },
  X_ArcticFuture_Landmark3                  : { era: 'ArcticFuture' },
  X_OceanicFuture_Landmark1                 : { era: 'OceanicFuture' },
  X_OceanicFuture_Landmark2                 : { era: 'OceanicFuture' },
  X_OceanicFuture_Landmark3                 : { era: 'OceanicFuture' },
  X_VirtualFuture_Landmark1                 : { era: 'VirtualFuture' },
  X_VirtualFuture_Landmark2                 : { era: 'VirtualFuture' },
  X_SpaceAgeMars_Landmark1                  : { era: 'SpaceAgeMars' },
  X_SpaceAgeMars_Landmark2                  : { era: 'SpaceAgeMars' },
  X_SpaceAgeAsteroidBelt_Landmark1          : { era: 'SpaceAgeAsteroidBelt' },
  X_SpaceAgeVenus_Landmark1                 : { era: 'SpaceAgeVenus' },
  X_SpaceAgeJupiterMoon_Landmark1           : { era: 'SpaceAgeJupiterMoon' },
  X_SpaceAgeTitan_Landmark1                 : { era: 'SpaceAgeTitan' },
  X_SpaceAgeTitan_Landmark2                 : { era: 'SpaceAgeTitan' },
  X_SpaceAgeTitan_Landmark3                 : { era: 'SpaceAgeTitan' },
  X_SpaceAgeSpaceHub_Landmark1              : { era: 'SpaceAgeSpaceHub' },
  X_SpaceAgeSpaceHub_Landmark2              : { era: 'SpaceAgeSpaceHub' }
};

function isSnipeWorthy(gb) {
  const { gb_type: id, gb_level: lvl, gb_progress: cur, gb_max_progress: max } = gb;
  if (!lvl || cur <= 0 || cur >= max) return false;
  const pct  = cur / max;
  const meta = GB_DATA[id] ?? { era: 'Unknown' };

  const EARLY_ERAS = new Set([
    'NoAge', 'BronzeAge', 'IronAge',
    'EarlyMiddleAge', 'HighMiddleAge', 'LateMiddleAge'
  ]);
  if (EARLY_ERAS.has(meta.era)) {
    if (lvl < 25) return false;
    if (lvl < 40 && pct < 0.25) return false;
    return true;
  }

  const MID_ERAS = new Set([
    'ColonialAge', 'IndustrialAge', 'ProgressiveEra',
    'ModernEra', 'PostModernEra', 'ContemporaryEra', 'TomorrowEra'
  ]);
  if (MID_ERAS.has(meta.era)) {
    if (lvl < 15) return false;
    if (lvl < 30 && pct < 0.20) return false;
    return true;
  }

  if (lvl < 8) return false;
  if (lvl < 20 && pct < 0.15) return false;
  return true;
}

function computeBestROI(gb, arcFactor, currentFPinventory) {
  const remaining = gb.gb_max_progress - gb.gb_progress;
  if (remaining <= 0) return null;

  const ranks = (gb.rankings ?? [])
    .filter(r => r.player_id !== gb.gb_owner_id)
    .sort((a, z) => z.forge_points - a.forge_points);

  const youRow = ranks.find(r => r.player_id === state.playerId);
  const yourFP = youRow ? youRow.forge_points : 0;

  let best = null;

  for (let pos = 1; pos <= 5; pos++) {
    const rewardFPBase = gb.rewardsFP?.[pos - 1] ?? 0;
    if (rewardFPBase === 0) continue;

    let competitorFP = 0;
    if (ranks[pos - 1]?.player_id !== state.playerId) {
      competitorFP = ranks[pos - 1]?.forge_points ?? 0;
    } else {
      competitorFP = ranks[pos]?.forge_points ?? 0;
    }

    // Already fully safe-locked
    if (yourFP >= competitorFP + remaining) continue;

    const rewardFP = (rewardFPBase * arcFactor) | 0;
    const enterFP  = Math.max(0, competitorFP - yourFP + 1);
    const lockFP   = Math.floor((competitorFP + remaining - yourFP) / 2) + 1;
    const needFP   = Math.max(enterFP, lockFP);
    if (needFP > remaining || needFP > currentFPinventory || needFP <= 0) continue;

    const profit = rewardFP - needFP;
    if (profit <= 0) continue;

    const roi = profit / needFP;

    const cand = {
      gb,
      gb_id   : gb.gb_id,
      owner_id: gb.gb_owner_id,
      level   : gb.gb_level,
      position: pos,
      investFP: needFP,
      rewardFP,
      profitFP: profit,
      roi
    };

    if (!best || cand.roi > best.roi) best = cand;
  }

  return best;
}

export async function investMaxROI({ cfg, client, jar } = {}) {
  // 1. PHASE 1: GET OTHER-PLAYER GB OVERVIEWS
  const playersCount = state.userWithGbList.length;
  if (playersCount > 0) {
    log(`[InvestMaxROI] Scanning GB overviews across ${chalk.yellow(playersCount)} players…`);
    const bar1 = new ProgressBar('>', { color: 'green', width: 60 });
    bar1.start(playersCount);

    while (state.userWithGbList.length) {
      const p = payloadBuilder.generatePayload('GreatBuildingsService', 'getOtherPlayerOverview');
      await sendPacket({ client, jar }, p);
      bar1.tick();
      await sleepHuman(2200, 0.5);
    }
    bar1.stop();
  }

  log(`[InvestMaxROI] Scanned ${chalk.yellow(state.greatBuildingInvestList.length)} active Great Buildings`);

  const preShortlist = state.greatBuildingInvestList.filter(isSnipeWorthy);
  log(`[InvestMaxROI] After snipe-worthiness filter: ${chalk.yellow(preShortlist.length)} buildings left`);

  if (preShortlist.length === 0) {
    process.stdout.write('\n');
    return;
  }

  // 2. PHASE 2: FOR EACH SHORTLISTED GB, PULL ENTITY + CONSTRUCTION + OVERVIEW (1:1 vanilla open chain)
  state.greatBuildingShortlist.length = 0;
  let lastOwnerId    = null;
  let lastOpenedGbId = null;

  const bar2 = new ProgressBar('>', { color: 'green', width: 60 });
  bar2.start(preShortlist.length);

  for (const gb of preShortlist) {
    if (lastOwnerId !== gb.gb_owner_id) {
      await sleepHuman(2500, 0.6);
      await fetchPlayerGBOverview(gb.gb_owner_id);
      lastOwnerId = gb.gb_owner_id;
      await sleepHuman(1900, 0.5);
    }

    const opened = await openGreatBuilding(gb.gb_id, gb.gb_owner_id);
    lastOpenedGbId = gb.gb_id;

    if (opened.connected) {
      state.greatBuildingShortlist.push(gb);
    } else {
      log(`[InvestMaxROI] GB#${gb.gb_id} (owner ${gb.gb_owner_id}) not connected, skipping`);
    }

    bar2.tick();
    await sleepHuman(1800, 0.5);
  }
  bar2.stop();

  // 3. BUILD ONE BEST-ROI CANDIDATE PER GB
  const arcFactor          = 1 + (state.arcBonusPercent ?? 0) / 100;
  let   currentFPinventory = Number(state.inventory?.strategy_points ?? 0) + Number(state.package_forge_points ?? 0);

  log(`[InvestMaxROI] Arc factor: ${chalk.cyan(arcFactor.toFixed(3))} | Total FP budget: ${chalk.yellow(currentFPinventory)}`);

  const candidates = state.greatBuildingShortlist
    .map(gb => computeBestROI(gb, arcFactor, currentFPinventory))
    .filter(Boolean);

  candidates.sort((a, b) => b.roi - a.roi);

  // 4. PHASE 3: RE-OPEN ONLY THE WINNERS, RE-VALIDATE LIVE STATE, AND INVEST
  const MIN_ROI = cfg?.minROI ?? 0.10;

  for (const c of candidates) {
    if (c.roi < MIN_ROI) break;
    if (currentFPinventory < c.investFP) break;

    if (lastOwnerId !== c.owner_id) {
      await sleepHuman(2800, 0.5);
      await fetchPlayerGBOverview(c.owner_id);
      lastOwnerId    = c.owner_id;
      lastOpenedGbId = null;
      await sleepHuman(2000, 0.5);
    }

    if (lastOpenedGbId !== c.gb_id) {
      const reopened = await openGreatBuilding(c.gb_id, c.owner_id);
      lastOpenedGbId = c.gb_id;

      if (!reopened.connected) {
        log(`[InvestMaxROI] GB#${c.gb_id} is no longer connected, skipping`);
        continue;
      }

      if (reopened.overviewRow && reopened.overviewRow.level !== c.level) {
        log(`[InvestMaxROI] GB#${c.gb_id} changed level (${c.level} -> ${reopened.overviewRow.level}), skipping`);
        continue;
      }
    }

    const live = computeBestROI(c.gb, arcFactor, currentFPinventory);
    if (!live || live.roi < MIN_ROI || currentFPinventory < live.investFP) {
      log(`[InvestMaxROI] GB#${c.gb_id} is no longer profitable after re-check, skipping`);
      continue;
    }

    await sleepHuman(1800, 0.5);
    await contributeToGreatBuilding(live.gb_id, live.owner_id, live.level, live.investFP, false);
    currentFPinventory -= live.investFP;

    log(
      `[InvestMaxROI] GB#${chalk.cyan(live.gb_id)} L${live.level} – ` +
      `locked rank ${live.position} with ${chalk.yellow(live.investFP)} FP ` +
      `(reward ${live.rewardFP}, profit +${live.profitFP}, ROI ${(live.roi * 100).toFixed(1)}%)`
    );

    await sleepHuman(3200, 0.5);
  }

  log('[InvestMaxROI] Investment round complete – FP exhausted or no further ROI-positive locks.');
  process.stdout.write('\n');
}

export default investMaxROI;
