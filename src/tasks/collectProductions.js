// src/tasks/collectProductions.js
import chalk                    from 'chalk';
import { payloadBuilder }       from '../packetHandler.js';
import { sendPacket }           from '../transport/sendPacket.js';
import { state }                from '../stateStore.js';
import { sleep, randomBetween } from '../utils/sleep.js';
import { log }                  from '../logger.js';
import { ProgressBar }          from '../utils/progressBar.js';

/*
 * Task: Collect finished productions across the city
 */

export default async function collectProductions({ client, jar }) {
  const total = state.productionFinishedList.length;
  if (total === 0) {
    log('[Production] No productions to collect');
    return;
  }

  log(`[Production] Collecting ${chalk.yellow(total)} productions…`);

  // initialise progress bar
  const bar = new ProgressBar('>', { color: 'green', width: 60 });
  bar.start(total);

  while (state.productionFinishedList.length > 0) {
    const payload = payloadBuilder.generatePayload('CityProductionService', 'pickupProduction');
    await sendPacket({ client, jar }, payload);

    // server responses remove collected id from list
    bar.tick();
    await sleep(randomBetween(0.3, 0.7));
  }

  bar.stop();
  log('[Production] All productions collected');
  process.stdout.write('\n');
}
