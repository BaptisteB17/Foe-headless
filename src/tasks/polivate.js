// src/tasks/polivate.js
import chalk                    from 'chalk';
import { payloadBuilder }       from '../packetHandler.js';
import { sendPacket }           from '../transport/sendPacket.js';
import { state }                from '../stateStore.js';
import { sleep, randomBetween } from '../utils/sleep.js';
import { log }                  from '../logger.js';
import { ProgressBar }          from '../utils/progressBar.js';

/**
 * Task: repeatedly polivate random buildings until the queue is empty.
 * Uses the shared ProgressBar utility for consistent terminal output.
 */
export default async function polivate({ cfg, client, jar }) {
  const total = state.polivateList.length;
  if (total === 0) {
    log('[Polivate] No buildings to process');
    return;
  }

  log(`[Polivate] Starting ${chalk.yellow(total)} polivate actions…`);

  // Initialise a green progress bar occupying one reserved terminal line
  const bar = new ProgressBar('>', { color: 'green', width: 60 });
  bar.start(total);

  while (state.polivateList.length > 0) {
    // Send the next polivate request
    const payload = payloadBuilder.generatePayload(
      'OtherPlayerService',
      'polivateRandomBuilding'
    );
    await sendPacket({ client, jar }, payload);

    bar.tick();
    await sleep(randomBetween(0.4, 0.8));
  }

  // Finish up
  bar.stop();
  log('[Polivate] All actions completed');
  process.stdout.write('\n');
}
