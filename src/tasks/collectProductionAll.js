// src/tasks/collectProductionAll.js
import chalk             from 'chalk';
import { state }         from '../stateStore.js';
import { payloadBuilder } from '../packetHandler.js';
import { sendPacket }    from '../transport/sendPacket.js';
import { sleepHuman }    from '../utils/sleep.js';
import { log, err }      from '../logger.js';

export async function collectProductionAll({ client, jar } = {}) {
  try {
    const raw = Array.isArray(state.productionFinishedList) ? state.productionFinishedList : [];
    const ids = [...new Set(raw.map(n => Number(n)).filter(Number.isFinite))];

    if (ids.length === 0) {
      log('[Production] No finished productions to collect.');
      return;
    }

    const payload = payloadBuilder.generatePayload('CityProductionService', 'pickupProduction');
    payload[0].requestData.push(ids);
    await sendPacket({ client, jar }, payload);

    state.productionFinishedList = raw.filter(id => !ids.includes(Number(id)));

    await sleepHuman(400, 0.4);
    log(`[Production] Collected ${chalk.yellow(ids.length)} production(s) in one request.`);
    process.stdout.write('\n');
  } catch (error) {
    err('[Production] Error in collectProductionAll:', error);
    throw error;
  }
}

export default collectProductionAll;
