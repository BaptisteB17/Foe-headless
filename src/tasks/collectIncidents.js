// src/tasks/collectIncidents.js
import chalk                    from 'chalk';
import { payloadBuilder }       from '../packetHandler.js';
import { sendPacket }           from '../transport/sendPacket.js';
import { state }                from '../stateStore.js';
import { sleep, randomBetween } from '../utils/sleep.js';
import { log }                  from '../logger.js';
import { ProgressBar }          from '../utils/progressBar.js';

export default async function collectIncidents({ client, jar }) {
  const total = state.incidentRewardId.length;
  if (total === 0) {
    log('[Incidents] No hidden rewards to collect');
    return;
  }

  log(`[Incidents] Found ${chalk.yellow(total)} hidden rewards to be collected…`);
  // Initialise progress bar
  const bar = new ProgressBar('>', { color: 'green', width: 60 });
  bar.start(total);

  while (state.incidentRewardId.length > 0) {
    const payload = payloadBuilder.generatePayload('HiddenRewardService', 'collectReward');
    await sendPacket({ client, jar }, payload);
    bar.tick();
    await sleep(randomBetween(0.6, 1.2));
  }

  bar.stop();
  log('[Incidents] All hidden rewards collected');
  process.stdout.write('\n');
}