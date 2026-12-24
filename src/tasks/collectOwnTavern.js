// src/tasks/collectOwnTavern.js
import { payloadBuilder }           from '../packetHandler.js';
import { sendPacket }               from '../transport/sendPacket.js';
import { state }                    from '../stateStore.js';
import { sleepBetween, sleepHuman } from '../utils/sleep.js';
import { log }                      from '../logger.js';

/**
 * Task: open own tavern, activate timer boost only if not already active,
 * and collect sitting rewards followed by vanilla auto-chained getOwnTavern refresh.
 */
export async function collectOwnTavern({ client, jar } = {}) {
  await sleepBetween(1500, 3500);
  const cfgPayload = payloadBuilder.generatePayload('FriendsTavernService', 'getConfig');
  await sendPacket({ client, jar }, cfgPayload);
  await sleepBetween(450, 550);

  const ownPayload = payloadBuilder.generatePayload('FriendsTavernService', 'getOwnTavern');
  await sendPacket({ client, jar }, ownPayload);

  if (!state.boostActive) {
    await sleepBetween(450, 550);
    const boostPayload = payloadBuilder.generatePayload('BoostService', 'extendTimerBoosts');
    await sendPacket({ client, jar }, boostPayload);
    log('[OwnTavern] Tavern Boost started');
    await sleepHuman(3000, 0.4);
  }

  if (state.sittingTavernCount > 0) {
    const collectPayload = payloadBuilder.generatePayload('FriendsTavernService', 'collectReward');
    await sendPacket({ client, jar }, collectPayload);

    // Matches vanilla collectReward -> getOwnTavern chain (579-598ms)
    await sleepBetween(540, 620);
    const refreshPayload = payloadBuilder.generatePayload('FriendsTavernService', 'getOwnTavern');
    await sendPacket({ client, jar }, refreshPayload);

    log('[OwnTavern] Tavern reward collected');
    await sleepHuman(3000, 0.4);
  } else {
    log('[OwnTavern] No visitors sitting – nothing to collect');
  }
  process.stdout.write('\n');
}

export default collectOwnTavern;
