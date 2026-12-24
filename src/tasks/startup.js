// src/tasks/startup.js
// Replicates the exact ForgeHX 1.350 browser startup sequence verified against
// fr5.forgeofempires.com_Archive [26-12-23 18-59-45].har:
//   1. /game/tracking steps: javascript -> dom_loaded -> translations_loaded ->
//      game_loaded -> game_launched -> window_loaded -> context3d_created -> ConfigureAssetsCommand
//   2. WebSocket handshake wss://<world>.forgeofempires.com/socket/ (non-blocking)
//   3. /game/tracking: ConfigureLoadingScreenCommand -> ConfigureBatchedRequestsCommand
//   4. HTTP #0 (id=1,2): [LogService.logViewportMetrics, StartupService.getData]
//      (WS authWithToken sends id=3 as soon as handshake completes)
//   5. /game/tracking: ConfigureLoadingScreenCommand_Completed ->
//      ConfigureReflibBatchableCommand_Completed -> ConfigureViewMappingsBatchableCommand_Completed ->
//      ConfigureStartupDataBatchableCommand_Completed -> ConfigureStaticDataBatchableCommand_Completed ->
//      ConfigureFeaturesCommand -> ConfigureSocketCommand (startHandling + state logging) ->
//      ConfigureViewCommand -> ConfigureTutorialCommand -> ConfigureSoundsCommand ->
//      ConfigureSoundsCommand_Completed -> login_done
//   6. HTTP #1 (id=4): TrackingService.trackLoginDone
//   7. HTTP #2 (id=5): AnnouncementsService.fetchAllAnnouncements
//   8. WS (id=6,7...): ChatService.joinChat (chat_global, chat_neighbors if unlocked, chat_clan if in clan)
//   9. HTTP #3 (id=8): InventoryService.getItems
//  10. HTTP #4 (id=9,10): [LogService.logPerformanceMetrics, InventoryService.getGreatBuildings]

import chalk                      from 'chalk';
import { payloadBuilder }         from '../packetHandler.js';
import { sendPacket }             from '../transport/sendPacket.js';
import { getActiveSocket }        from '../transport/socketClient.js';
import {
  trackLoadingProcess,
  DEFAULT_GPU_LABEL
} from '../transport/tracking.js';
import { sleep, randomBetween }   from '../utils/sleep.js';
import { log }                    from '../logger.js';
import { state }                  from '../stateStore.js';

export default async function startup({ cfg, client, jar } = {}) {
  const sendTracking = cfg?.trackLoadingSteps !== false;
  const joinChatRooms = cfg?.joinChat !== false;
  const track = (step, details) =>
    sendTracking ? trackLoadingProcess({ client, jar }, step, details) : Promise.resolve(false);

  const baseTs = state.loginTimestamp || Date.now();
  const wsClient = getActiveSocket();

  log(`[GAME] Initiating game loading sequence…`);

  // 1. Pre-socket bootstrap tracking (HAR +213ms .. +1494ms)
  await sleep(randomBetween(0.18, 0.25));
  await track('javascript');
  await sleep(randomBetween(0.02, 0.04));
  await track('dom_loaded');
  await sleep(randomBetween(0.06, 0.10));
  await track('translations_loaded');
  await sleep(randomBetween(0.9, 1.2));
  await track('game_loaded');
  await sleep(randomBetween(0.08, 0.14));
  await track('game_launched');
  await sleep(randomBetween(0.01, 0.02));
  await track('window_loaded');
  await sleep(randomBetween(0.005, 0.015));
  await track('context3d_created', {
    openflVersion: state.openflVersion || 'OFL-7.1.1',
    gpu          : cfg?.gpuLabel || DEFAULT_GPU_LABEL
  });
  await sleep(randomBetween(0.01, 0.02));
  await track('ConfigureAssetsCommand');

  // 2. Open WebSocket handshake (non-blocking so HTTP #0 reserves requestId 1 & 2,
  //    and authWithToken gets requestId 3 right after, matching HAR +1497ms WS -> +1578ms /game/json)
  let wsConnectPromise = null;
  if (wsClient && !wsClient.isConnected) {
    wsConnectPromise = wsClient.connect(5_000);
  }

  // 3. Batched bootstrap commands & HTTP #0
  await track('ConfigureLoadingScreenCommand');
  await track('ConfigureBatchedRequestsCommand');
  await sleep(randomBetween(0.06, 0.11));

  const p1 = payloadBuilder.generatePayload('LogService', 'logViewportMetrics');
  const p2 = payloadBuilder.generatePayload('StartupService', 'getData');
  await sendPacket({ client, jar }, [...p1, ...p2]);

  // 4. Optional SettingsService.trackStartupTime (when enabled in config)
  if (cfg?.trackStartupTime) {
    await sleep(randomBetween(0.25, 0.45));
    state.startupTime = Date.now() - baseTs;
    const pStartupTime = payloadBuilder.generatePayload('SettingsService', 'trackStartupTime');
    await sendPacket({ client, jar }, pStartupTime);
  }

  // Ensure WS handshake has settled before ConfigureSocketCommand flushes buffered pushes
  if (wsConnectPromise) {
    await wsConnectPromise;
  }

  // 5. Post-startup-data bootstrap tracking sequence (HAR +1599ms .. +4496ms)
  await track('ConfigureLoadingScreenCommand_Completed');
  await sleep(randomBetween(0.20, 0.35));
  await track('ConfigureReflibBatchableCommand_Completed');
  await sleep(randomBetween(0.01, 0.03));
  await track('ConfigureViewMappingsBatchableCommand_Completed');
  await sleep(randomBetween(0.45, 0.75));
  await track('ConfigureStartupDataBatchableCommand_Completed');
  await sleep(randomBetween(0.28, 0.45));
  await track('ConfigureStaticDataBatchableCommand_Completed');
  await sleep(randomBetween(0.8, 1.4));
  await track('ConfigureFeaturesCommand');
  await track('ConfigureSocketCommand');

  // ConfigureSocketCommand: flush buffered WS push messages and register LogService.logState pooling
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

  await track('ConfigureViewCommand');
  await sleep(randomBetween(0.25, 0.40));
  await track('ConfigureTutorialCommand');
  await track('ConfigureSoundsCommand');
  await track('ConfigureSoundsCommand_Completed');
  await track('login_done');

  // 6. Login done notification (id=4)
  await sleep(randomBetween(0.28, 0.42));
  const p4 = payloadBuilder.generatePayload('TrackingService', 'trackLoginDone');
  await sendPacket({ client, jar }, p4);

  // 7. Announcements (id=5)
  await sleep(randomBetween(0.18, 0.35));
  const p5 = payloadBuilder.generatePayload('AnnouncementsService', 'fetchAllAnnouncements');
  await sendPacket({ client, jar }, p5);

  // 8. Chat room joins over WebSocket (id=6, 7... matching ChatModel._createRooms + JoinRoomsCommand)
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

  // 9. Inventory items (id=8)
  await sleep(randomBetween(0.7, 2.8));
  const p6 = payloadBuilder.generatePayload('InventoryService', 'getItems');
  await sendPacket({ client, jar }, p6);

  // 10. Performance metrics + Great Buildings inventory (id=9, 10)
  await sleep(randomBetween(0.18, 0.42));
  state.performance = { module: 'City', loadTime: Date.now() - baseTs };
  const p7 = payloadBuilder.generatePayload('LogService', 'logPerformanceMetrics');
  const p8 = payloadBuilder.generatePayload('InventoryService', 'getGreatBuildings');
  await sendPacket({ client, jar }, [...p7, ...p8]);

  log(`[GAME] Game successfully loaded [Loadtime = ${chalk.yellow(`${state.performance.loadTime} ms`)}]`);
  process.stdout.write('\n');
}
