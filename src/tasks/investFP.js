// src/tasks/investFP.js
import chalk              from 'chalk';
import { payloadBuilder } from '../packetHandler.js';
import { sendPacket }     from '../transport/sendPacket.js';
import { state }          from '../stateStore.js';
import { sleepHuman }     from '../utils/sleep.js';
import { log }            from '../logger.js';
import { ProgressBar }    from '../utils/progressBar.js';
import {
  fetchPlayerGBOverview,
  openGreatBuilding,
  contributeToGreatBuilding
} from '../game/gbHelper.js';

/**
 * Task: scan neighbours' Great Buildings, shortlist target GBs using the vanilla
 * 3-packet open chain, and invest available bar Forge Points if a top-5 rank is reachable.
 */
export async function investFP({ cfg, client, jar } = {}) {
  const targetGb =
    cfg?.targetGreatBuilding ||
    cfg?.targetGreatBuildingForInvestment ||
    state.targetGreatBuilding ||
    'X_AllAge_Expedition';

  const playersCount = state.userWithGbList.length;
  if (playersCount > 0) {
    log(`[InvestFP] Querying GB overviews for ${chalk.yellow(playersCount)} players…`);
    const bar1 = new ProgressBar('>', { color: 'green', width: 60 });
    bar1.start(playersCount);

    while (state.userWithGbList.length > 0) {
      const p = payloadBuilder.generatePayload('GreatBuildingsService', 'getOtherPlayerOverview');
      await sendPacket({ client, jar }, p);
      bar1.tick();
      await sleepHuman(2200, 0.5);
    }
    bar1.stop();
  }

  log(`[InvestFP] Scanned ${chalk.yellow(state.greatBuildingInvestList.length)} buildings for investment`);

  let shortlist = [...state.greatBuildingInvestList];
  if (targetGb !== 'all') {
    shortlist = shortlist.filter(g => g.gb_type === targetGb);
  }
  log(`[InvestFP] Found ${chalk.yellow(shortlist.length)} candidate(s) matching "${targetGb}"`);

  if (shortlist.length === 0) {
    process.stdout.write('\n');
    return;
  }

  // Phase 2: Screen matching GBs using exact vanilla open chain
  state.greatBuildingShortlist.length = 0;
  let lastOwnerId    = null;
  let lastOpenedGbId = null;

  const bar2 = new ProgressBar('>', { color: 'green', width: 60 });
  bar2.start(shortlist.length);

  for (const gb of shortlist) {
    if (lastOwnerId !== gb.gb_owner_id) {
      await sleepHuman(2200, 0.5);
      await fetchPlayerGBOverview(gb.gb_owner_id);
      lastOwnerId = gb.gb_owner_id;
      await sleepHuman(1800, 0.5);
    }

    const opened = await openGreatBuilding(gb.gb_id, gb.gb_owner_id);
    lastOpenedGbId = gb.gb_id;

    if (opened.connected) {
      state.greatBuildingShortlist.push(gb);
    } else {
      log(`[InvestFP] Building ${gb.gb_id} (owner ${gb.gb_owner_id}) not connected, skipping`);
    }

    bar2.tick();
    await sleepHuman(1500, 0.4);
  }
  bar2.stop();

  // Phase 3: Re-open only the GBs we want to invest in, re-validate live state, and contribute
  const toInvest = [...state.greatBuildingShortlist];

  while (Number(state.inventory?.strategy_points ?? 0) > 0 && toInvest.length > 0) {
    toInvest.sort((a, b) => b.gb_progress / b.gb_max_progress - a.gb_progress / a.gb_max_progress);

    const target = toInvest.shift();

    if (lastOwnerId !== target.gb_owner_id) {
      await sleepHuman(2400, 0.5);
      await fetchPlayerGBOverview(target.gb_owner_id);
      lastOwnerId    = target.gb_owner_id;
      lastOpenedGbId = null;
      await sleepHuman(1800, 0.5);
    }

    if (lastOpenedGbId !== target.gb_id) {
      const reopened = await openGreatBuilding(target.gb_id, target.gb_owner_id);
      lastOpenedGbId = target.gb_id;
      if (!reopened.connected) {
        log(`[InvestFP] GB#${target.gb_id} is no longer connected, skipping`);
        continue;
      }
    }

    const competitors = (target.rankings ?? []).filter(r => r.player_id !== target.gb_owner_id);
    const existingMe  = competitors.find(r => r.player_id === state.playerId);
    const me          = { player_id: state.playerId, forge_points: existingMe?.forge_points ?? 0 };
    const needed      = target.gb_max_progress - target.gb_progress;
    if (needed <= 0) continue;

    const invest = Math.min(Number(state.inventory?.strategy_points ?? 0), needed);
    me.forge_points += invest;

    const leaderboard = [...competitors.filter(r => r.player_id !== state.playerId), me]
      .sort((a, b) => b.forge_points - a.forge_points);
    const position = leaderboard.findIndex(r => r.player_id === state.playerId) + 1;

    if (position <= 5 && invest > 0) {
      await sleepHuman(1600, 0.5);
      await contributeToGreatBuilding(target.gb_id, target.gb_owner_id, target.gb_level, invest, false);
      state.inventory.strategy_points -= invest;
      log(
        `[InvestFP] Invested ${chalk.yellow(invest)} FP in ` +
        `${chalk.cyan(targetGb)} L${target.gb_level} (rank ${position})`
      );
    }

    await sleepHuman(2000, 0.4);
  }

  log('[InvestFP] Investment pass completed');
  process.stdout.write('\n');
}

export default investFP;
