// src/tasks/tavernCollection.js
import chalk                    from 'chalk';
import readline                 from 'readline';
import { payloadBuilder }       from '../packetHandler.js';
import { sendPacket }           from '../transport/sendPacket.js';
import { state }                from '../stateStore.js';
import { sleep, randomBetween } from '../utils/sleep.js';
import { log }                  from '../logger.js';
import { ProgressBar }          from '../utils/progressBar.js';

/*
 * Task: repeatedly collect from other taverns until the queue is empty
 */

export default async function tavernCollection({ cfg, client, jar }) {
  const total = state.openTaverns.length;
    if (total === 0) {
      log('[Tavern] No taverns to collect');
      return;
    }

  log(`[Tavern] Starting ${chalk.yellow(total)} collections…`);

  const bar = new ProgressBar('>', { color: 'green', width: 60 });
  bar.start(total);

  while (state.openTaverns.length > 0) {
    const payload = payloadBuilder.generatePayload(
      'FriendsTavernService',
      'getOtherTavern'
    );

    await sendPacket({ client, jar }, payload);
    bar.tick();
    await sleep(randomBetween(0.4, 0.8));
  }

  bar.stop();
  log('[Tavern] All taverns collected');
  process.stdout.write('\n');
}