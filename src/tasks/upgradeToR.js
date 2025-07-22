// src/tasks/upgradeToR.js
import chalk                    from 'chalk';
import { payloadBuilder }       from '../packetHandler.js';
import { sendPacket }           from '../transport/sendPacket.js';
import { state }                from '../stateStore.js';
import { sleep, randomBetween } from '../utils/sleep.js';
import { log }                  from '../logger.js';

/**
 * Task: check for TowerOfRelics upgrade, unlock if available.
 */

export default async function upgradeToR({ client, jar }) {
  const invPayload = payloadBuilder.generatePayload(
    'BlueprintService',
    'getGreatBuildingInventoryForGreatBuilding_TowerOfRelics'
  );
  await sendPacket({ client, jar }, invPayload);
  await sleep(randomBetween(0.3, 0.7));

  if (state.canUpgradeRelicTower) {
    const lvl = state.relicTowerMaxLvl + 1;
    const unlock = payloadBuilder.generatePayload(
      'BlueprintService',
      'unlockLevel'
    );
    await sendPacket({ client, jar }, unlock);
    log(`[ToR] Upgraded Tower of Relics to level ${chalk.yellow(lvl)}`);
  } else {
    log('[ToR] No Tower of Relics upgrades available');
  }
  process.stdout.write('\n');
}
