// src/tasks/collectProductions.js
import chalk              from 'chalk';
import { payloadBuilder } from '../packetHandler.js';
import { sendPacket }     from '../transport/sendPacket.js';
import { state }          from '../stateStore.js';
import { sleepHuman }     from '../utils/sleep.js';
import { log }            from '../logger.js';
import { ProgressBar }    from '../utils/progressBar.js';

/**
 * Task: collect finished productions one-by-one (`collectProduction`).
 */
export async function collectProductions({ client, jar } = {}) {
  const total = state.productionFinishedList.length;
  if (total === 0) {
    log('[Productions] Nothing ready to collect');
    return;
  }

  log(`[Productions] Collecting ${chalk.yellow(total)} finished productions…`);

  const bar = new ProgressBar('>', { color: 'green', width: 60 });
  bar.start(total);

  while (state.productionFinishedList.length > 0) {
    const prodId = state.productionFinishedList.shift();
    if (prodId == null) break;

    const payload = payloadBuilder.generatePayload(
      'CityProductionService',
      'pickupProduction'
    );
    payload[0].requestData.push([prodId]);

    await sendPacket({ client, jar }, payload);

    bar.tick();
    await sleepHuman(400, 0.4);
  }

  bar.stop();
  log('[Productions] All finished productions collected');
  process.stdout.write('\n');
}

export default collectProductions;
