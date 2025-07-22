// src/tasks/startup.js
import chalk                    from 'chalk';
import { payloadBuilder }       from '../packetHandler.js';
import { sendPacket }           from '../transport/sendPacket.js';
import { sleep, randomBetween } from '../utils/sleep.js';
import { log }                  from '../logger.js';
import { state }                from '../stateStore.js';

export default async function startup({ client, jar }) {

    log(`[GAME] Initiating game loading sequence…`)
    await sleep(randomBetween(4.591, 5.671));
    let p1 = payloadBuilder.generatePayload('LogService','logViewportMetrics');
    let p2 = payloadBuilder.generatePayload('StartupService','getData');
    await sendPacket({ client, jar }, [...p1, ...p2]);

    await sleep(randomBetween(6.541, 7.542));
    state.startupTime = Date.now() - state.loginTimestamp;
    const p3 = payloadBuilder.generatePayload('SettingsService','trackStartupTime');
    await sendPacket({ client, jar }, p3);
    
    await sleep(randomBetween(0.8, 1.2));
    const p4 = payloadBuilder.generatePayload('TrackingService','trackLoginDone');
    await sendPacket({ client, jar }, p4);

    await sleep(randomBetween(0.4, 0.8));
    const p5 = payloadBuilder.generatePayload('AnnouncementsService','fetchAllAnnouncements');
    await sendPacket({ client, jar }, p5);

    await sleep(randomBetween(2.7, 3.2));
    const p6 = payloadBuilder.generatePayload('InventoryService','getItems');
    await sendPacket({ client, jar }, p6);

    await sleep(randomBetween(0.2, 0.5));
    state.performance = { module: 'City', loadTime: Date.now() - state.loginTimestamp };
    const p7 = payloadBuilder.generatePayload('LogService',         'logPerformanceMetrics');
    const p8 = payloadBuilder.generatePayload('InventoryService',   'getGreatBuildings');
    await sendPacket({ client, jar }, [...p7, ...p8]);

    log(`[GAME] Game successfully loaded [Loadtime = ${chalk.yellow(`${state.performance.loadTime} ms`)}]`);
    process.stdout.write('\n');

}
