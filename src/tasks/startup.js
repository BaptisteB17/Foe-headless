// src/tasks/startup.js
// Replicates ForgeHX 1.350's exact `$Ca` bootstrap sequence and concurrency
// verified directly against ForgeHX source + fr5_1859.har:
//   - Pre-socket tracking: javascript -> dom_loaded -> translations_loaded ->
//     game_loaded -> game_launched -> window_loaded -> context3d_created ->
//     ConfigureAssetsCommand
//   - M1a._setupBackendConnection opens WebSocket (non-blocking) concurrently
//     with ConfigureLoadingScreenCommand (gDa) and ConfigureBatchedRequestsCommand (lDa)
//   - Inside lDa, iDa (LogService.logViewportMetrics, id=1) + uDa (StartupService.getData, id=2)
//     are flushed immediately in one HTTP batch BEFORE WS_OPEN assigns id=3 to authWithToken
//   - While StartupService.getData is in flight, parallel steps emit:
//       ConfigureLoadingScreenCommand_Completed
//       ConfigureReflibBatchableCommand_Completed
//       ConfigureViewMappingsBatchableCommand_Completed
//   - Once getData returns:
//       ConfigureStartupDataBatchableCommand_Completed ->
//       ConfigureStaticDataBatchableCommand_Completed
//   - Burst 1 (concurrent): ConfigureFeaturesCommand (mDa), ConfigureSocketCommand (oDa),
//     ConfigureViewCommand (Mfa) -> flushes buffered WS pushes & starts LogService.logState
//   - Burst 2 (concurrent): ConfigureTutorialCommand (sDa), ConfigureSoundsCommand (tDa),
//     ConfigureSoundsCommand_Completed, login_done (eDa)
//   - HTTP #1 (id=4): TrackingService.trackLoginDone
//   - HTTP #2 (id=5): AnnouncementsService.fetchAllAnnouncements
//   - WS (id=6,7...): ChatService.joinChat (chat_global, chat_neighbors, chat_clan)
//   - HTTP #3 (id=8): InventoryService.getItems
//   - HTTP #4 (id=9,10): [LogService.logPerformanceMetrics, InventoryService.getGreatBuildings]

import chalk                    from 'chalk';
import { payloadBuilder }       from '../packetHandler.js';
import { sendPacket }           from '../transport/sendPacket.js';
import { getActiveSocket }      from '../transport/socketClient.js';
import {
  trackLoadingProcess,
  DEFAULT_GPU_LABEL
} from '../transport/tracking.js';
import { sleep, randomBetween } from '../utils/sleep.js';
import { log }                  from '../logger.js';
import { state }                from '../stateStore.js';

export default async function startup({ cfg, client, jar } = {}) {
  const sendTracking  = cfg?.trackLoadingSteps !== false;
  const joinChatRooms = cfg?.joinChat !== false;
  const track = (step, details) =>
    sendTracking ? trackLoadingProcess({ client, jar }, step, details) : Promise.resolve(false);

  const baseTs   = state.loginTimestamp || Date.now();
  const wsClient = getActiveSocket();

  log(`[GAME] Initiating game loading sequence…`);

  // 1. Pre-socket bootstrap tracking (matches HAR +213ms .. +1494ms)
  await sleep(randomBetween(0.14, 0.22));
  await track('javascript');
  await sleep(randomBetween(0.02, 0.04));
  await track('dom_loaded');
  await sleep(randomBetween(0.05, 0.09));
  await track('translations_loaded');
  await sleep(randomBetween(0.85, 1.15));
  await track('game_loaded');
  await sleep(randomBetween(0.08, 0.13));
  await track('game_launched');
  await sleep(randomBetween(0.01, 0.02));
  await track('window_loaded');
  await sleep(randomBetween(0.005, 0.015));
  await track('context3d_created', {
    openflVersion: state.openflVersion || 'OFL-7.1.1',
    gpu          : cfg?.gpuLabel || DEFAULT_GPU_LABEL
  });

  // 2. Concurrent bootstrap launch (ConfigureAssetsCommand + WS connect +
  //    ConfigureLoadingScreenCommand + ConfigureBatchedRequestsCommand)
  const pAssets = track('ConfigureAssetsCommand');

  let wsConnectPromise = null;
  if (wsClient && !wsClient.isConnected) {
    wsConnectPromise = wsClient.connect(5_000);
  }

  const pLoadScreen = track('ConfigureLoadingScreenCommand');
  const pBatched    = track('ConfigureBatchedRequestsCommand');

  // 3. Synchronously reserve requestId 1 & 2 and immediately flush HTTP #0
  //    (mirrors ForgeHX iDa buffer + uDa sendNow right inside ConfigureBatchedRequestsCommand,
  //     guaranteeing authWithToken on WS_OPEN takes requestId 3)
  const p1 = payloadBuilder.generatePayload('LogService', 'logViewportMetrics');
  const p2 = payloadBuilder.generatePayload('StartupService', 'getData');
  const startupDataPromise = sendPacket({ client, jar }, [...p1, ...p2]);

  // 4. Parallel batchable commands running while StartupService.getData is in flight
  //    (matches HAR: LoadingScreen_Completed +1599ms, Reflib +1879ms, ViewMappings +1893ms)
  const pLoadingDone = (async () => {
    await sleep(randomBetween(0.02, 0.05));
    await track('ConfigureLoadingScreenCommand_Completed');
  })();
  const pReflibDone = (async () => {
    await sleep(randomBetween(0.24, 0.36));
    await track('ConfigureReflibBatchableCommand_Completed');
  })();
  const pViewMappingsDone = (async () => {
    await sleep(randomBetween(0.26, 0.40));
    await track('ConfigureViewMappingsBatchableCommand_Completed');
  })();

  await Promise.allSettled([
    pAssets,
    pLoadScreen,
    pBatched,
    pLoadingDone,
    pReflibDone,
    pViewMappingsDone,
    startupDataPromise
  ]);

  // Re-throw if StartupService.getData itself failed
  await startupDataPromise;

  // 5. Optional SettingsService.trackStartupTime (when enabled in config)
  if (cfg?.trackStartupTime) {
    await sleep(randomBetween(0.15, 0.30));
    state.startupTime = Date.now() - baseTs;
    const pStartupTime = payloadBuilder.generatePayload('SettingsService', 'trackStartupTime');
    await sendPacket({ client, jar }, pStartupTime);
  }

  // Ensure WS handshake has settled before ConfigureSocketCommand flushes buffered pushes
  if (wsConnectPromise) {
    await wsConnectPromise;
  }

  // 6. Startup data & static data completion steps (HAR +2545ms, +2894ms)
  await sleep(randomBetween(0.04, 0.09));
  await track('ConfigureStartupDataBatchableCommand_Completed');
  await sleep(randomBetween(0.28, 0.42));
  await track('ConfigureStaticDataBatchableCommand_Completed');

  // 7. Burst 1 (HAR +4165..+4166ms): Features + Socket + View fired concurrently
  await sleep(randomBetween(0.95, 1.35));
  await Promise.allSettled([
    track('ConfigureFeaturesCommand'),
    track('ConfigureSocketCommand'),
    track('ConfigureViewCommand')
  ]);

  // ConfigureSocketCommand: flush buffered WS push messages & start LogService.logState pooling
  if (wsClient) {
    wsClient.startHandling();
    if (state.connectionStateLogging) {
      wsClient.startStateLogging(state.connectionStateLogging, async vo => {
        const logStateReq = payloadBuilder.generatePayload('LogService', 'logState');
        logStateReq[0].requestData.push(vo);
        await sendPacket({ client, jar }, logStateReq);
      });
    }
  }

  // 8. Burst 2 (HAR +4493..+4496ms): Tutorial + Sounds + Sounds_Completed + login_done concurrently
  await sleep(randomBetween(0.26, 0.38));
  await Promise.allSettled([
    track('ConfigureTutorialCommand'),
    track('ConfigureSoundsCommand'),
    track('ConfigureSoundsCommand_Completed'),
    track('login_done')
  ]);

  // 9. Login done notification (id=4)
  await sleep(randomBetween(0.28, 0.42));
  const p4 = payloadBuilder.generatePayload('TrackingService', 'trackLoginDone');
  await sendPacket({ client, jar }, p4);

  // 10. Announcements (id=5)
  await sleep(randomBetween(0.18, 0.30));
  const p5 = payloadBuilder.generatePayload('AnnouncementsService', 'fetchAllAnnouncements');
  await sendPacket({ client, jar }, p5);

  // 11. Chat room joins over WebSocket (id=6, 7... matching ChatModel._createRooms + JoinRoomsCommand)
  if (joinChatRooms && wsClient) {
    wsClient.joinChat('chat_global');
    if (Array.isArray(state.neighborsList) && state.neighborsList.length > 0) {
      wsClient.joinChat('chat_neighbors');
    }
    const hasClan =
      Boolean(state.playerGuildName) ||
      (Array.isArray(state.guildList) && state.guildList.length > 0);
    if (hasClan) {
      wsClient.joinChat('chat_clan');
    }
  }

  // 12. Inventory items (id=8) — browser loads ~1.5-5.4s after announcements
  await sleep(randomBetween(1.8, 4.8));
  const p6 = payloadBuilder.generatePayload('InventoryService', 'getItems');
  await sendPacket({ client, jar }, p6);

  // 13. Performance metrics + Great Buildings inventory (id=9, 10)
  await sleep(randomBetween(0.18, 0.42));
  state.performance = { module: 'City', loadTime: Date.now() - baseTs };
  const p7 = payloadBuilder.generatePayload('LogService', 'logPerformanceMetrics');
  const p8 = payloadBuilder.generatePayload('InventoryService', 'getGreatBuildings');
  await sendPacket({ client, jar }, [...p7, ...p8]);

  log(`[GAME] Game successfully loaded [Loadtime = ${chalk.yellow(`${state.performance.loadTime} ms`)}]`);
  process.stdout.write('\n');
}
