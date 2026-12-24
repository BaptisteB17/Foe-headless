// src/tasks/collectCastleSystem.js
import { payloadBuilder } from '../packetHandler.js';
import { sendPacket }     from '../transport/sendPacket.js';
import { state }          from '../stateStore.js';
import { sleepBetween }   from '../utils/sleep.js';
import { log }            from '../logger.js';

/**
 * Task: open Castle System overview first (ForgeHX 1.350 precondition),
 * then collect daily points and daily reward chest if ready.
 */
export async function collectCastleSystem({ client, jar } = {}) {
  await sleepBetween(1000, 3500);

  const now = state.currentTime ?? Math.floor(Date.now() / 1000);
  const pointsReady = state.castlePointsCollectionTime != null && now > state.castlePointsCollectionTime;
  const rewardReady = state.castleRewardCollectionTime != null && now > state.castleRewardCollectionTime;

  if (!pointsReady && !rewardReady) {
    log('[Castle] Nothing ready to collect');
    process.stdout.write('\n');
    return;
  }

  const overviewPayload = payloadBuilder.generatePayload('CastleSystemService', 'getOverview');
  await sendPacket({ client, jar }, overviewPayload);
  await sleepBetween(1100, 1600);

  const refreshedNow = state.currentTime ?? Math.floor(Date.now() / 1000);

  if (state.castlePointsCollectionTime != null && refreshedNow > state.castlePointsCollectionTime) {
    const ptsPayload = payloadBuilder.generatePayload('CastleSystemService', 'collectDailyPoints');
    await sendPacket({ client, jar }, ptsPayload);
    log('[Castle] Castle Points collected');
    await sleepBetween(1100, 1600);
  }

  if (state.castleRewardCollectionTime != null && refreshedNow > state.castleRewardCollectionTime) {
    const rwPayload = payloadBuilder.generatePayload('CastleSystemService', 'collectDailyReward');
    await sendPacket({ client, jar }, rwPayload);
    log('[Castle] Castle Reward collected');
    await sleepBetween(1100, 1750);
  }

  process.stdout.write('\n');
}

export default collectCastleSystem;