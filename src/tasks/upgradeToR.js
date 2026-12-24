// src/tasks/upgradeToR.js
import chalk              from 'chalk';
import { payloadBuilder } from '../packetHandler.js';
import { sendPacket }     from '../transport/sendPacket.js';
import { state }          from '../stateStore.js';
import { sleepBetween }   from '../utils/sleep.js';
import { log }            from '../logger.js';

/**
 * Task: check for Tower of Relics blueprint upgrade and unlock via GreatBuildingsService
 * (`getUnlockCosts` -> 50-165ms -> `unlockLevel`) matching ForgeHX 1.350.
 */
export async function upgradeToR({ client, jar } = {}) {
  const invPayload = payloadBuilder.generatePayload(
    'BlueprintService',
    'getGreatBuildingInventoryForGreatBuilding_TowerOfRelics'
  );
  await sendPacket({ client, jar }, invPayload);
  await sleepBetween(1000, 1500);

  if (state.canUpgradeRelicTower) {
    const lvl = state.relicTowerMaxLvl + 1;

    const unlockCostsPayload = payloadBuilder.generatePayload(
      'GreatBuildingsService',
      'getUnlockCosts'
    );
    await sendPacket({ client, jar }, unlockCostsPayload);
    await sleepBetween(50, 165); // Matches vanilla getUnlockCosts -> unlockLevel chain (47-163ms)

    const unlockLevelPayload = payloadBuilder.generatePayload(
      'GreatBuildingsService',
      'unlockLevel'
    );
    await sendPacket({ client, jar }, unlockLevelPayload);
    log(`[ToR] Upgraded Tower of Relics to level ${chalk.yellow(lvl)}`);
    await sleepBetween(1000, 1500);
  } else {
    log('[ToR] No Tower of Relics upgrades available');
  }
  process.stdout.write('\n');
}

export default upgradeToR;
