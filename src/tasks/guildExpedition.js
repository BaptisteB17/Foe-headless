// src/tasks/guildExpedition.js
import chalk                        from 'chalk';
import { state }                    from '../stateStore.js';
import { payloadBuilder }           from '../packetHandler.js';
import { sendPacket }               from '../transport/sendPacket.js';
import { sleep, sleepBetween, sleepHuman } from '../utils/sleep.js';
import { DEFAULT_GPU_LABEL }                 from '../transport/tracking.js';
import { log, warn, err }                    from '../logger.js';
import { collectIncidents }                  from './collectIncidents.js';

/**
 * Task: Guild Expedition automation ported from FoE-Tool and updated for ForgeHX 1.350:
 *   - Uses `state` instead of legacy `window` globals
 *   - Handles `GuildExpeditionTrialsOverview` by selecting a trial then refreshing overview
 *   - Emits GE entry performance metrics (FPSPerformance City + LoadTimePerformance GE)
 *   - Unlocks difficulties up to level 4 if guild treasury resources suffice
 *   - Passes explicit `ArmyContext`, `ArmyPoolTemplate`, `ArmyPool`, and `GuildExpeditionBattleType`
 *     (matching fr6.har: attackerPlayerId=0, currentWaveId=0 on both waves, totalWaves=2 on wave 2)
 *   - Sends `markContributionNotificationsRead` after battles/chests
 *   - Purchases additional attempts via ResourceShopService.getContexts(["guildExpedition"]) & buyOffer
 */
export async function guildExpedition({ cfg, client, jar } = {}) {
  const pause = () => sleepHuman(state.breakLength || 841, 0.4);
  const geEnterTs = Date.now();

  try {
    if (state.isRunningBattle) {
      const retreatPayload = payloadBuilder.generatePayload('BattlefieldService', 'retreatRunningBattle');
      await sendPacket({ client, jar }, retreatPayload);
      await pause();
      log('[GE] Retreated from previously running battle');
      state.isRunningBattle = false;
    }

    // 1. Request GE overview
    state.GETrialsOverview = null;
    const overviewPayload = payloadBuilder.generatePayload('GuildExpeditionService', 'getOverview');
    await sendPacket({ client, jar }, overviewPayload);
    await pause();

    // Handle ForgeHX 1.350 GuildExpeditionTrialsOverview if no trial has been picked yet
    if (state.GETrialsOverview && state.GEState === 'active') {
      const trials = Array.isArray(state.GETrialsOverview.trials) ? state.GETrialsOverview.trials : [];
      const trialId =
        cfg?.geTrialId ??
        state.GETrialsOverview.recommendedTrialId ??
        state.GETrialsOverview.defaultTrialId ??
        trials[0]?.id ??
        1;

      log(`[GE] Selecting Guild Expedition trial ${chalk.yellow(trialId)}…`);
      const selectPayload = payloadBuilder.generatePayload('GuildExpeditionService', 'selectTrial');
      selectPayload[0].requestData.push(trialId);
      await sendPacket({ client, jar }, selectPayload);

      // Matches fr6.har: selectTrial([id]) -> ~573ms -> getOverview([])
      await sleepBetween(500, 650);
      const refreshOverview = payloadBuilder.generatePayload('GuildExpeditionService', 'getOverview');
      await sendPacket({ client, jar }, refreshOverview);
      await pause();
    }

    if (!(state.GEParticipating === true && state.GEState === 'active')) {
      log('[GE] Guild Expedition not active or player not participating.');
      process.stdout.write('\n');
      return;
    }

    // Emit GE entry performance telemetry matching fr6.har (FPSPerformance City + LoadTimePerformance GE)
    const fpsReq = payloadBuilder.generatePayload('LogService', 'logPerformanceMetrics');
    fpsReq[0].requestData = [{
      __class__    : 'FPSPerformance',
      module       : 'City',
      fps          : 30,
      vram         : 0,
      isLimited    : true,
      openflVersion: state.openflVersion || 'OFL-7.1.1',
      gpu          : cfg?.gpuLabel || DEFAULT_GPU_LABEL
    }];
    const prevPerf = state.performance;
    state.performance = { module: 'GE', loadTime: Math.max(150, Date.now() - geEnterTs) };
    const loadReq = payloadBuilder.generatePayload('LogService', 'logPerformanceMetrics');
    state.performance = prevPerf;
    await sendPacket({ client, jar }, [...fpsReq, ...loadReq]);
    await pause();

    // 2. Check and unlock GE difficulties (1..4)
    const getDifficultiesPayload = payloadBuilder.generatePayload('GuildExpeditionService', 'getDifficulties');
    await sendPacket({ client, jar }, getDifficultiesPayload);
    await pause();

    while (state.GEUnlockableLevel != null && state.GEUnlockableLevel <= 4) {
      const level = state.GEUnlockableLevel;
      const getUnlockCostsPayload = payloadBuilder.generatePayload('GuildExpeditionService', `getUnlockCosts${level}`);
      if (!getUnlockCostsPayload) break;

      await sendPacket({ client, jar }, getUnlockCostsPayload);
      await pause();

      const unlockCosts       = state.GEUnlockCosts;
      const treasuryResources = state.treasuryResources;

      if (!unlockCosts || !treasuryResources || Object.keys(unlockCosts).length === 0) {
        break;
      }

      const hasEnoughResources = Object.keys(unlockCosts).every(
        resource => Number(treasuryResources[resource] ?? 0) >= Number(unlockCosts[resource] ?? 0)
      );

      if (hasEnoughResources) {
        const unlockDifficultyPayload = payloadBuilder.generatePayload('GuildExpeditionService', `unlockDifficulty${level}`);
        if (!unlockDifficultyPayload) break;
        await sendPacket({ client, jar }, unlockDifficultyPayload);
        log(`[GE] Unlocked difficulty level ${chalk.yellow(level)}`);
        await pause();

        const refreshDiff = payloadBuilder.generatePayload('GuildExpeditionService', 'getDifficulties');
        await sendPacket({ client, jar }, refreshDiff);
        await pause();
      } else {
        log('[GE] Not enough guild treasury resources to unlock the next level.');
        break;
      }
    }

    // 3. Main encounter & chest loop
    const armyCtx = {
      __class__ : 'ArmyContext',
      battleType: 'guild_expedition'
    };

    while (true) {
      while (Number(state.inventory?.guild_expedition_attempt ?? 0) > 0) {
        if (state.GEProgress % 2 !== 0) {
          // Odd step -> Open chest
          const chestPayload = payloadBuilder.generatePayload('GuildExpeditionService', 'openChest');
          await sendPacket({ client, jar }, chestPayload);
          await pause();

          const progress = state.GEProgress;
          if (progress === 127) {
            if (state.incidentRewardId.length > 0) {
              await collectIncidents({ client, jar });
            }
            log('[GE] Guild Expedition completed!');
            process.stdout.write('\n');
            return;
          } else if ([31, 63, 95].includes(progress)) {
            if (state.incidentRewardId.length > 0) {
              log('[GE] Collecting hidden relics before advancing difficulty…');
              await collectIncidents({ client, jar });
              await pause();
            }

            const diffPayload = payloadBuilder.generatePayload('GuildExpeditionService', 'getDifficulties');
            await sendPacket({ client, jar }, diffPayload);
            await pause();

            const nextLevel = (() => {
              if (progress === 31 && (state.GEUnlockableLevel == null || state.GEUnlockableLevel > 1)) return 1;
              if (progress === 63 && (state.GEUnlockableLevel == null || state.GEUnlockableLevel > 2)) return 2;
              if (progress === 95 && (state.GEUnlockableLevel == null || state.GEUnlockableLevel > 3)) return 3;
              return null;
            })();

            if (nextLevel !== null) {
              const changePayload = payloadBuilder.generatePayload('GuildExpeditionService', `changeDifficulty${nextLevel}`);
              await sendPacket({ client, jar }, changePayload);
              log(`[GE] Changed difficulty to level ${chalk.yellow(nextLevel)}`);
              await pause();
            } else {
              log('[GE] Next GE difficulty level is locked; stopping.');
              process.stdout.write('\n');
              return;
            }
          }
        } else {
          // Even step -> Fight encounter
          const armyInfoPayload = payloadBuilder.generatePayload('ArmyUnitManagementService', 'getArmyInfo');
          armyInfoPayload[0].requestData.push(armyCtx);
          await sendPacket({ client, jar }, armyInfoPayload);
          await pause();

          const unitType    = state.preferredUnit || 'balista';
          const unitTypeIds = Array(8).fill(unitType);
          const saveTemplatePayload = payloadBuilder.generatePayload('ArmyUnitManagementService', 'saveTemplate');
          saveTemplatePayload[0].requestData.push({
            __class__: 'ArmyPoolTemplate',
            id       : state.templateId,
            unitTypeIds
          });
          await sendPacket({ client, jar }, saveTemplatePayload);
          await pause();

          if (state.balistaIdList.length < 8) {
            warn(`[GE] Not enough full-HP "${unitType}" units left (${state.balistaIdList.length}/8); stopping.`);
            process.stdout.write('\n');
            return;
          }

          const attackingUnits = state.balistaIdList.slice(0, 8);
          const updatePoolsPayload = payloadBuilder.generatePayload('ArmyUnitManagementService', 'updatePools');
          updatePoolsPayload[0].requestData.push(
            [
              { __class__: 'ArmyPool', units: attackingUnits, type: 'attacking' },
              { __class__: 'ArmyPool', units: [],             type: 'defending' },
              { __class__: 'ArmyPool', units: [],             type: 'arena_defending' }
            ],
            armyCtx
          );
          await sendPacket({ client, jar }, updatePoolsPayload);
          await pause();

          const encounterId = state.GEProgress;
          const attackPayload = payloadBuilder.generatePayload('BattlefieldService', 'startByBattleType');
          attackPayload[0].requestData.push(
            {
              __class__       : 'GuildExpeditionBattleType',
              attackerPlayerId: 0,
              defenderPlayerId: 0,
              type            : 'guild_expedition',
              currentWaveId   : 0,
              totalWaves      : 0,
              encounterId,
              armyId          : 0
            },
            true
          );
          await sendPacket({ client, jar }, attackPayload);
          await sleepBetween(500, 700);

          // Matches fr6.har: markContributionNotificationsRead([]) after battle
          const markReadPayload = payloadBuilder.generatePayload('GuildExpeditionService', 'markContributionNotificationsRead');
          await sendPacket({ client, jar }, markReadPayload);
          await pause();

          if (state.nextWave && state.lastBattleOutcome) {
            const secondWavePayload = payloadBuilder.generatePayload('BattlefieldService', 'startSecondWave');
            secondWavePayload[0].requestData.push(
              {
                __class__       : 'GuildExpeditionBattleType',
                attackerPlayerId: 0,
                defenderPlayerId: 0,
                ...(state.secondWaveEra ? { era: state.secondWaveEra } : {}),
                type            : 'guild_expedition',
                currentWaveId   : 0,
                totalWaves      : state.secondWaveTotalWaves || 2,
                encounterId,
                armyId          : 0
              },
              true
            );
            await sendPacket({ client, jar }, secondWavePayload);
            await pause();
          }

          if (!state.lastBattleOutcome) {
            warn(`[GE] Battle lost at step ${encounterId}; stopping GE to preserve units.`);
            process.stdout.write('\n');
            return;
          }
        }
      }

      // Out of attempts -> check medal shop
      if (Number(state.inventory?.guild_expedition_attempt ?? 0) === 0) {
        const getContextsPayload = payloadBuilder.generatePayload('ResourceShopService', 'getContexts');
        getContextsPayload[0].requestData.push(['guildExpedition']);
        await sendPacket({ client, jar }, getContextsPayload);
        await pause();

        if (
          state.nextGEAttemptCost != null &&
          state.nextGEAttemptCost <= state.maxAttemptCost &&
          state.nextGEAttemptCost <= Number(state.inventory?.medals ?? 0)
        ) {
          const offerId   = state.nextGEAttemptOfferId || 'guild_expedition_attempt1medals0';
          const offerCost = state.nextGEAttemptCost;
          const buyOfferPayload = payloadBuilder.generatePayload('ResourceShopService', 'buyOffer');
          buyOfferPayload[0].requestData.push(
            offerId,
            {
              __class__: 'Resources',
              resources: { medals: offerCost }
            }
          );
          await sendPacket({ client, jar }, buyOfferPayload);
          log(`[GE] Purchased extra GE attempt (${offerId}) for ${chalk.yellow(offerCost)} medals`);
          await pause();
          continue;
        } else {
          log('[GE] No more affordable attempts to buy; stopping.');
          break;
        }
      } else {
        break;
      }
    }

    process.stdout.write('\n');
  } catch (error) {
    err('[GE] Error during Guild Expedition:', error);
    throw error;
  }
}

export default guildExpedition;
