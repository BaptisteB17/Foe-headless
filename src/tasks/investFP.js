// src/tasks/investFP.js
import chalk                    from 'chalk';
import { payloadBuilder }       from '../packetHandler.js';
import { sendPacket }           from '../transport/sendPacket.js';
import { state }                from '../stateStore.js';
import { sleep, randomBetween } from '../utils/sleep.js';
import { log }                  from '../logger.js';
import { ProgressBar }          from '../utils/progressBar.js';

/**
 * Task: gather great building candidates and invest forge points
 */
export default async function investFP({ cfg, client, jar }) {

  // Store target GB name
  let target_GB_name;
  if (state.targetGreatBuildingForInvestment === "X_AllAge_Expedition") {
    target_GB_name = "Tower of Relics"
  } else {
    target_GB_name = state.targetGreatBuildingForInvestment
  }

  // 1. query all players' GB overview
  const totalPlayers = state.userWithGbList.length;
  log(`[InvestFP] Scanning ${chalk.yellow(totalPlayers)} nearby players for investments…`);

  const bar = new ProgressBar('>', { color: 'green', width: 60 });
  bar.start(totalPlayers);

  while (state.userWithGbList.length > 0) {
    const payload = payloadBuilder.generatePayload(
      'GreatBuildingsService',
      'getOtherPlayerOverview'
    );
    await sendPacket({ client, jar }, payload);
    bar.tick();
    await sleep(randomBetween(0.3, 0.7));
  }
  bar.stop();
  log(`[InvestFP] Scanned ${chalk.yellow(state.greatBuildingInvestList.length)} buildings for investment`);

  // 2. fetch construction details for target type
  const shortlist = state.greatBuildingInvestList.filter(
    gb => gb.gb_type === state.targetGreatBuildingForInvestment
  );
  if (shortlist.length === 0) {
    log('[InvestFP] No target buildings to invest'); 
    return;  
  }

  log(`[InvestFP] Found ${chalk.yellow(shortlist.length)} candidate(s) for investment`);

  state.greatBuildingShortlist.length = 0;               // reset
  for (const gb of shortlist) {
    state.currentGbCheckId = gb.gb_id;                   // <── lets handler match
    state.currentGbCheckOwnerId = gb.gb_owner_id;
    const p = payloadBuilder.generatePayload(
      'GreatBuildingsService', 'getConstruction');
    p[0].requestData.push(gb.gb_id, gb.gb_owner_id);

    await sendPacket({ client, jar }, p);
    state.greatBuildingShortlist.push(gb);               // rankings filled by now
    await sleep(randomBetween(0.3, 0.7));
  }

  // ── invest loop ─────────────────────────────────────────────
  const toInvest = [...state.greatBuildingShortlist];

  while (state.inventory.strategy_points > 0 && toInvest.length) {
    toInvest.sort((a, b) =>                   // highest progress first
      b.gb_progress / b.gb_max_progress -
      a.gb_progress / a.gb_max_progress);

    const target = toInvest.shift();
    // log(target)
    // exclude the owner from competition list
    const competitors = (target.rankings ?? [])
      .filter(r => r.player_id !== target.gb_owner_id);

    // current self contribution
    const me = competitors.find(r => r.player_id === state.player.id)
            ?? { player_id: state.player.id, forge_points: 0 };

    const needed   = target.gb_max_progress - target.gb_progress;
    const invest   = Math.min(state.inventory.strategy_points, needed);
    me.forge_points += invest;

    // recompute leaderboard
    const leaderboard = [
      ...competitors.filter(r => r.player_id !== state.player.id),
      me
    ].sort((a, b) => b.forge_points - a.forge_points);

    const position = leaderboard.findIndex(r => r.player_id === state.player.id) + 1;

    if (position <= 5) {
      const pay = payloadBuilder.generatePayload(
        'GreatBuildingsService', 'contributeForgePoints');
      pay[0].requestData.push(
        target.gb_id, target.gb_owner_id, target.gb_level, invest, false
      );
      await sendPacket({ client, jar }, pay);

      state.inventory.strategy_points -= invest;
      log(`[InvestFP] Invested ${chalk.yellow(invest)} points in ${chalk.cyan(target_GB_name)} level ${chalk.yellow(target.gb_level)} (rank ${chalk.yellow(position)})`);
    }
    await sleep(randomBetween(0.5, 2));
  }

  log('[InvestFP] All FP investments processed'); 
  process.stdout.write('\n');
}
