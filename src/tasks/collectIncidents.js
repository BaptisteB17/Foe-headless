// src/tasks/collectIncidents.js
import chalk                        from 'chalk';
import { payloadBuilder }           from '../packetHandler.js';
import { sendPacket }               from '../transport/sendPacket.js';
import { state }                    from '../stateStore.js';
import { sleepBetween, sleepHuman } from '../utils/sleep.js';
import { log }                      from '../logger.js';
import { ProgressBar }              from '../utils/progressBar.js';

/**
 * Task: collect all hidden rewards (incidents) around the city.
 */
export async function collectIncidents({ client, jar } = {}) {
  const total = state.incidentRewardId.length;
  if (total === 0) {
    log('[Incidents] No incidents available');
    return;
  }

  log(`[Incidents] Collecting ${chalk.yellow(total)} hidden rewards…`);

  const bar = new ProgressBar('>', { color: 'green', width: 60 });
  bar.start(total);

  while (state.incidentRewardId.length > 0) {
    const payload = payloadBuilder.generatePayload(
      'HiddenRewardService',
      'collectReward'
    );
    await sendPacket({ client, jar }, payload);
    bar.tick();
    await sleepHuman(2800, 0.7);
    if (state.incidentRewardId.length > 0) {
      await sleepBetween(1000, 1500);
    }
  }

  bar.stop();
  log('[Incidents] All hidden rewards collected');
  process.stdout.write('\n');
}

export default collectIncidents;