// src/tasks/polivate.js
import chalk              from 'chalk';
import { payloadBuilder } from '../packetHandler.js';
import { sendPacket }     from '../transport/sendPacket.js';
import { state }          from '../stateStore.js';
import { sleepHuman }     from '../utils/sleep.js';
import { log, err }       from '../logger.js';
import { ProgressBar }    from '../utils/progressBar.js';

/**
 * Task: repeatedly polivate random buildings until the queue is empty.
 */
export async function polivate({ client, jar } = {}) {
  const total = state.polivateList.length;
  if (total === 0) {
    log('[Polivate] No buildings to process');
    return;
  }

  log(`[Polivate] Starting ${chalk.yellow(total)} polivate actions…`);

  const bar = new ProgressBar('>', { color: 'green', width: 60 });
  bar.start(total);

  while (state.polivateList.length > 0) {
    const payload = payloadBuilder.generatePayload(
      'OtherPlayerService',
      'polivateRandomBuilding'
    );
    try {
      await sendPacket({ client, jar }, payload);
      bar.tick();
      await sleepHuman(1100, 0.4);
    } catch (error) {
      err('[Polivate] Error sending request:', error);
      break;
    }
  }

  bar.stop();
  log('[Polivate] All actions completed');
  process.stdout.write('\n');
}

export default polivate;
