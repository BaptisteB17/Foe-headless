// src/tasks/collectCastleSystem.js
import chalk                    from 'chalk';
import { payloadBuilder }       from '../packetHandler.js';
import { sendPacket }           from '../transport/sendPacket.js';
import { state }                from '../stateStore.js';
import { sleep, randomBetween } from '../utils/sleep.js';
import { log }                  from '../logger.js';

export default async function collectCastleSystem({ client, jar }) {
  if (state.currentTime > state.castlePointsCollectionTime) {
    const payload = payloadBuilder.generatePayload(
      'CastleSystemService',
      'collectDailyPoints'
    );
    await sendPacket({ client, jar }, payload);
    log('[Castle] Collected daily points');
  } else {
    log('[Castle] Daily points not yet available');
  }

  await sleep(randomBetween(0.3, 0.7));
  
  if (state.currentTime > state.castleRewardCollectionTime) {
    const payload = payloadBuilder.generatePayload(
      'CastleSystemService',
      'collectDailyReward'
    );
    await sendPacket({ client, jar }, payload);
    log('[Castle] Collected daily reward');
  } else {
    log('[Castle] Daily reward not yet available');
  }
  process.stdout.write('\n');
}