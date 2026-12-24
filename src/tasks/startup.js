// src/tasks/startup.js
// Replicates the exact ForgeHX 1.350 startup packet sequence verified across live HAR captures:
//   1. [LogService.logViewportMetrics, StartupService.getData]
//   2. TrackingService.trackLoginDone
//   3. AnnouncementsService.fetchAllAnnouncements
//   4. InventoryService.getItems
//   5. [LogService.logPerformanceMetrics, InventoryService.getGreatBuildings]

import chalk                    from 'chalk';
import { payloadBuilder }       from '../packetHandler.js';
import { sendPacket }           from '../transport/sendPacket.js';
import { getActiveSocket }      from '../transport/socketClient.js';
import { sleep, randomBetween } from '../utils/sleep.js';
import { log }                  from '../logger.js';
import { state }                from '../stateStore.js';

export default async function startup({ cfg, client, jar } = {}) {
  log(`[GAME] Initiating game loading sequence…`);
  await sleep(randomBetween(2.2, 3.4));

  const p1 = payloadBuilder.generatePayload('LogService', 'logViewportMetrics');
  const p2 = payloadBuilder.generatePayload('StartupService', 'getData');
  await sendPacket({ client, jar }, [...p1, ...p2]);

  // Flush any WebSocket frames buffered while HTTP startup was initializing
  getActiveSocket()?.startHandling();

  const baseTs = state.loginTimestamp || Date.now();

  if (cfg?.trackStartupTime) {
    await sleep(randomBetween(0.8, 1.4));
    state.startupTime = Date.now() - baseTs;
    const pStartupTime = payloadBuilder.generatePayload('SettingsService', 'trackStartupTime');
    await sendPacket({ client, jar }, pStartupTime);
  }

  await sleep(randomBetween(2.3, 3.3));
  const p4 = payloadBuilder.generatePayload('TrackingService', 'trackLoginDone');
  await sendPacket({ client, jar }, p4);

  await sleep(randomBetween(0.25, 0.45));
  const p5 = payloadBuilder.generatePayload('AnnouncementsService', 'fetchAllAnnouncements');
  await sendPacket({ client, jar }, p5);

  await sleep(randomBetween(0.7, 2.8));
  const p6 = payloadBuilder.generatePayload('InventoryService', 'getItems');
  await sendPacket({ client, jar }, p6);

  await sleep(randomBetween(0.18, 0.42));
  state.performance = { module: 'City', loadTime: Date.now() - baseTs };
  const p7 = payloadBuilder.generatePayload('LogService', 'logPerformanceMetrics');
  const p8 = payloadBuilder.generatePayload('InventoryService', 'getGreatBuildings');
  await sendPacket({ client, jar }, [...p7, ...p8]);

  log(`[GAME] Game successfully loaded [Loadtime = ${chalk.yellow(`${state.performance.loadTime} ms`)}]`);
  process.stdout.write('\n');
}
