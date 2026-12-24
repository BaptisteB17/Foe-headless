// src/tasks/tavernCollection.js
import chalk              from 'chalk';
import { payloadBuilder } from '../packetHandler.js';
import { sendPacket }     from '../transport/sendPacket.js';
import { state }          from '../stateStore.js';
import { sleepHuman }     from '../utils/sleep.js';
import { log }            from '../logger.js';
import { ProgressBar }    from '../utils/progressBar.js';

/**
 * Task: visit and sit in friends' open taverns (`visitTavern`).
 */
export async function tavernCollection({ client, jar } = {}) {
  const total = state.openTaverns.length;
  if (total === 0) {
    log('[Tavern] No taverns to collect');
    return;
  }

  log(`[Tavern] Starting ${chalk.yellow(total)} collections…`);

  const bar = new ProgressBar('>', { color: 'green', width: 60 });
  bar.start(total);

  while (state.openTaverns.length > 0) {
    await sleepHuman(700, 0.4);
    const payload = payloadBuilder.generatePayload(
      'FriendsTavernService',
      'getOtherTavern'
    );

    await sendPacket({ client, jar }, payload);
    bar.tick();
    await sleepHuman(800, 0.4);
  }

  bar.stop();
  log('[Tavern] All taverns collected');
  process.stdout.write('\n');
}

export default tavernCollection;