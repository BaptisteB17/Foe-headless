// src/tasks/collectOwnTavern.js
import chalk                    from 'chalk';
import { payloadBuilder }       from '../packetHandler.js';
import { sendPacket }           from '../transport/sendPacket.js';
import { state }                from '../stateStore.js';
import { sleep, randomBetween } from '../utils/sleep.js';
import { log }                  from '../logger.js';

export default async function collectOwnTavern({ client, jar }) {
  // Start Tavern boost if not active
  if (!state.boostActive) {
    const boostPayload = payloadBuilder.generatePayload(
      'BoostService',
      'extendTimerBoosts'
    );
    await sendPacket({ client, jar }, boostPayload);
    log('[Tavern] Boost started');
    await sleep(randomBetween(0.3, 0.7));
  }

  // Collect Tavern coins
  if (state.sittingTavernCount > 0) {
    const collectPayload = payloadBuilder.generatePayload(
      'FriendsTavernService',
      'collectReward'
    );
    await sendPacket({ client, jar }, collectPayload);
    log('[Tavern] Collected tavern coins');
  } else {
    log('[Tavern] No tavern coins to collect');
  }
  process.stdout.write('\n');
}
