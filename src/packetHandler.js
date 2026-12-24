import { state } from './stateStore.js';

export const PacketHandler = {
    handle(body) {
        try {
            const decoder = new TextDecoder('utf-8');
            const payload = JSON.parse(decoder.decode(body));

            if (Array.isArray(payload)) {
                payload.forEach(req => {
                    if (req.requestId != null) {
                        req.requestId = state.nextRequestId++;
                        state.lastRequestId = req.requestId;
                        state.sentRequestIds.push(req.requestId);
                    }
                });
            }

            return new TextEncoder().encode(JSON.stringify(payload));
        } catch (err) {
            console.error("Error modifying request payload:", err);
            return body;
        }
    }
};


function ensurePopGameState() {
  if (!state.popGame) state.popGame = {};
  if (!state.popGame.tilesById) state.popGame.tilesById = {};
  if (!state.popGame.grid) state.popGame.grid = [];
  if (typeof state.popGame.width !== 'number')  state.popGame.width  = 0;
  if (typeof state.popGame.height !== 'number') state.popGame.height = 0;
  if (!Array.isArray(state.popGame.tiles)) state.popGame.tiles = [];
}

function normalizePos(pos) {
    // Server sometimes omits x/y when they're 0
    return { x: Number(pos?.x ?? 0), y: Number(pos?.y ?? 0) };
}

function rebuildGridFromTiles(width, height, tiles) {
  state.popGame.grid = Array.from({ length: height }, () => Array(width).fill(null));
  state.popGame.tilesById = {};
  for (const t of tiles) {
    const { x, y } = normalizePos(t.position);
    const entry = {
      id: t.id,
      type: t.type,
      popType: t.popType,
      x, y,
      components: Array.isArray(t.components) ? t.components : []
    };
    if (y >= 0 && y < height && x >= 0 && x < width) {
      state.popGame.grid[y][x] = t.id;
    }
    state.popGame.tilesById[t.id] = entry;
  }
}

function rebuildTilesArrayFromIndex() {
  const byId = state.popGame.tilesById || {};
  state.popGame.tiles = Object.values(byId).map(t => ({
    id: t.id,
    type: t.type,
    popType: t.popType,
    position: { x: t.x, y: t.y },
    components: Array.isArray(t.components) ? t.components : []
  }));
}
function applyTileChanges(width, height, change) {
  const tilesById = state.popGame.tilesById || {};
  const grid = state.popGame.grid || [];

  // Remove
  for (const id of (change.removedTileIds || [])) {
    const old = tilesById[id];
    if (old && grid[old.y] && grid[old.y][old.x] === id) {
      grid[old.y][old.x] = null;
    }
    delete tilesById[id];
  }

  // Update existing
  for (const t of (change.updatedTiles || [])) {
    const { x, y } = normalizePos(t.position);
    const prev = tilesById[t.id];
    if (prev && grid[prev.y] && grid[prev.y][prev.x] === t.id) {
      grid[prev.y][prev.x] = null;
    }
    if (y >= 0 && y < height && x >= 0 && x < width) {
      grid[y][x] = t.id;
    }
    tilesById[t.id] = {
      id: t.id,
      type: t.type,
      popType: t.popType,
      x, y,
      components: Array.isArray(t.components) ? t.components : []
    };
  }

  // Insert new
  for (const t of (change.newTiles || [])) {
    const { x, y } = normalizePos(t.position);
    if (y >= 0 && y < height && x >= 0 && x < width) {
      grid[y][x] = t.id;
    }
    tilesById[t.id] = {
      id: t.id,
      type: t.type,
      popType: t.popType,
      x, y,
      components: Array.isArray(t.components) ? t.components : []
    };
  }

  // Rebuild canonical tiles array for the task code
  rebuildTilesArrayFromIndex();
}



export function createServerRequest(requestClass, requestMethod, requestData = []) {
    const requestId = state.nextRequestId++;
    state.lastRequestId  = requestId;
    state.sentRequestIds.push(requestId);
    return [{
        __class__: "ServerRequest",
        requestData,
        requestClass,
        requestMethod,
        requestId
    }];
}

export const payloadBuilder = {
    generatePayload: function (requestClass, requestMethod){
        const requestId = state.nextRequestId++;
        state.lastRequestId  = requestId;
        state.sentRequestIds.push(requestId);

        switch (requestClass) {
            case 'GuildExpeditionService':
                if (requestMethod === 'getOverview') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "GuildExpeditionService",
                        requestMethod: "getOverview",
                        requestId: requestId
                    }];

                } else if (requestMethod === 'markContributionNotificationsRead') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "GuildExpeditionService",
                        requestMethod: "markContributionNotificationsRead",
                        requestId: requestId
                    }];

                } else if (requestMethod === 'openChest') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [state.GEProgress],
                        requestClass: "GuildExpeditionService",
                        requestMethod: "openChest",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getDifficulties') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "GuildExpeditionService",
                        requestMethod: "getDifficulties",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getUnlockCosts1') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [1], 
                        requestClass: "GuildExpeditionService",
                        requestMethod: "getUnlockCosts",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'unlockDifficulty1') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [1], 
                        requestClass: "GuildExpeditionService",
                        requestMethod: "unlockDifficulty",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getUnlockCosts2') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [2], 
                        requestClass: "GuildExpeditionService",
                        requestMethod: "getUnlockCosts",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'unlockDifficulty2') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [2], 
                        requestClass: "GuildExpeditionService",
                        requestMethod: "unlockDifficulty",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getUnlockCosts3') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [3], 
                        requestClass: "GuildExpeditionService",
                        requestMethod: "getUnlockCosts",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'unlockDifficulty3') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [3], 
                        requestClass: "GuildExpeditionService",
                        requestMethod: "unlockDifficulty",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'changeDifficulty1') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [1], 
                        requestClass: "GuildExpeditionService",
                        requestMethod: "changeDifficulty",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'changeDifficulty2') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [2], 
                        requestClass: "GuildExpeditionService",
                        requestMethod: "changeDifficulty",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'changeDifficulty3') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [3], 
                        requestClass: "GuildExpeditionService",
                        requestMethod: "changeDifficulty",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getUnlockCosts4') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [4],
                        requestClass: "GuildExpeditionService",
                        requestMethod: "getUnlockCosts",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'unlockDifficulty4') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [4],
                        requestClass: "GuildExpeditionService",
                        requestMethod: "unlockDifficulty",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'changeDifficulty4') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [4],
                        requestClass: "GuildExpeditionService",
                        requestMethod: "changeDifficulty",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'selectTrial') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "GuildExpeditionService",
                        requestMethod: "selectTrial",
                        requestId: requestId
                    }];
                }

                break;
    
            case 'ArmyUnitManagementService':
                if (requestMethod === 'getArmyInfo') {
                    // add battleType: 'guild_expedition' for GE fights
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "ArmyUnitManagementService",
                        requestMethod: "getArmyInfo",
                        requestId: requestId
                    }];
                
                } else if (requestMethod === 'saveTemplate'){
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "ArmyUnitManagementService",
                        requestMethod: "saveTemplate",
                        requestId: requestId
                    }];

                } else if (requestMethod === 'updatePools') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "ArmyUnitManagementService",
                        requestMethod: "updatePools",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'deleteUnits') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [
                        ],
                        requestClass: "ArmyUnitManagementService",
                        requestMethod: "deleteUnits",
                        requestId: requestId
                    }];
                
                }
                break;
    
            case 'BattlefieldService':
                if (requestMethod === 'startByBattleType') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "BattlefieldService",
                        requestMethod: "startByBattleType",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'startSecondWave') {
                    // In ForgeHX 1.350, next wave auto-battle calls startByBattleType(battleType, true)
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "BattlefieldService",
                        requestMethod: "startByBattleType",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'retreatRunningBattle') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "BattlefieldService",
                        requestMethod: "retreatRunningBattle",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getArmyPreview') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "BattlefieldService",
                        requestMethod: "getArmyPreview",
                        requestId: requestId
                    }];
                }
                break;

            case 'OtherPlayerService':
                if (requestMethod === 'polivateRandomBuilding') {
                    const polivateId = state.polivateList.shift();
                    return [{
                        __class__: "ServerRequest",
                        requestData: [polivateId],
                        requestClass: "OtherPlayerService",
                        requestMethod: "polivateRandomBuilding",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getOtherPlayerCityMapEntity') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "OtherPlayerService",
                        requestMethod: "getOtherPlayerCityMapEntity",
                        requestId: requestId
                    }];
                }
                break;

            case 'SeasonalEventService':
                if (requestMethod === 'initMainComponentsData') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "SeasonalEventService",
                        requestMethod: "initMainComponentsData",
                        requestId: requestId
                    }];
                } 
                break;
            
            case 'PopGameService':
                if (requestMethod === 'getOverview') {
                    return [{
                    __class__: "ServerRequest",
                    requestData: [],
                    requestClass: "PopGameService",
                    requestMethod: "getOverview",
                    requestId
                    }];
                } else if (requestMethod === 'startGame') {
                    return [{
                    __class__: "ServerRequest",
                    requestData: [],
                    requestClass: "PopGameService",
                    requestMethod: "startGame",
                    requestId
                    }];
                } else if (requestMethod === 'popTile') {
                    return [{
                    __class__: "ServerRequest",
                    requestData: [],
                    requestClass: "PopGameService",
                    requestMethod: "popTile",
                    requestId
                    }];
                } else if (requestMethod === 'endGame') {
                    return [{
                    __class__: "ServerRequest",
                    requestData: [],
                    requestClass: "PopGameService",
                    requestMethod: "endGame",
                    requestId
                    }];
                }
                break;

            case 'EventModifierService':
                if (requestMethod === 'getOverview') {
                    return [{
                    __class__: "ServerRequest",
                    requestData: [],
                    requestClass: "EventModifierService",
                    requestMethod: "getOverview",
                    requestId
                    }];
                } else if (requestMethod === 'useModifier') {
                    return [{
                    __class__: "ServerRequest",
                    requestData: [],
                    requestClass: "EventModifierService",
                    requestMethod: "useModifier",
                    requestId
                    }];
                }
                break;

            case 'FriendsTavernService':
                if (requestMethod === 'getOtherTavern') {
                    const tavernId = state.openTaverns.shift();
                    return [{
                        __class__: "ServerRequest",
                        requestData: [tavernId],
                        requestClass: "FriendsTavernService",
                        requestMethod: "getOtherTavern",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'collectReward') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "FriendsTavernService",
                        requestMethod: "collectReward",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getConfig') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "FriendsTavernService",
                        requestMethod: "getConfig",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getOwnTavern') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "FriendsTavernService",
                        requestMethod: "getOwnTavern",
                        requestId: requestId
                    }];
                }
                break;
            
            case 'HiddenRewardService':
                if (requestMethod === 'collectReward') {
                    const incidentId = state.incidentRewardId.shift();
                    return [{
                        __class__: "ServerRequest",
                        requestData: [incidentId],
                        requestClass: "HiddenRewardService",
                        requestMethod: "collectReward",
                        requestId: requestId
                    }];
                }
                break;

            case 'CityProductionService':
                if (requestMethod === 'pickupProduction') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "CityProductionService",
                        requestMethod: "pickupProduction",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'startProduction') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "CityProductionService",
                        requestMethod: "startProduction",
                        requestId: requestId
                    }];
                }
                break;
            
            case 'ResourceShopService':
                if (requestMethod === 'buyOffer') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "ResourceShopService",
                        requestMethod: "buyOffer",
                        requestId: requestId
                    }];

                }  else if (requestMethod === 'getContexts') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [], // add for GE: ["guildExpedition"]
                        requestClass: "ResourceShopService",
                        requestMethod: "getContexts",
                        requestId: requestId
                    }];
                }

                break;
            
            case 'WorldService':
                if (requestMethod === 'getWorlds') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "WorldService",
                        requestMethod: "getWorlds",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'switchWorld') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "WorldService",
                        requestMethod: "switchWorld",
                        requestId: requestId
                    }];
                }
                break;

            case 'CastleSystemService':
                if (requestMethod === 'getOverview') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "CastleSystemService",
                        requestMethod: "getOverview",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'collectDailyReward') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "CastleSystemService",
                        requestMethod: "collectDailyReward",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'collectDailyPoints') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "CastleSystemService",
                        requestMethod: "collectDailyPoints",
                        requestId: requestId
                    }];
                }
                break;

            case 'TradeService':
                if (requestMethod === 'getTradeOffers') {
                    return [{
                    __class__: "ServerRequest",
                    requestData: [null],
                    requestClass: "TradeService",
                    requestMethod: "getTradeOffers",
                    requestId
                    }];
                } else if (requestMethod === 'acceptOfferById') {
                    return [{
                    __class__: "ServerRequest",
                    requestData: [],
                    requestClass: "TradeService",
                    requestMethod: "acceptOfferById",
                    requestId
                    }];
                }
                break;

            case 'BoostService':
                if (requestMethod === 'extendTimerBoosts') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "BoostService",
                        requestMethod: "extendTimerBoosts",
                        requestId: requestId
                    }];
                }
                break;

            case 'BlueprintService':
                if (requestMethod === 'getGreatBuildingInventoryForGreatBuilding_TowerOfRelics') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: ["X_AllAge_Expedition"],
                        requestClass: "BlueprintService",
                        requestMethod: "getGreatBuildingInventoryForGreatBuilding",
                        requestId: requestId,
                    }];
                }
                break;

            case 'GreatBuildingsService':
                if (requestMethod === 'getOtherPlayerOverview') {
                    const userId = state.userWithGbList.shift();
                    if (userId == null) return null;
                    return [{
                        __class__: "ServerRequest",
                        requestData: [userId],
                        requestClass: "GreatBuildingsService",
                        requestMethod: "getOtherPlayerOverview",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getConstruction') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "GreatBuildingsService",
                        requestMethod: "getConstruction",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'contributeForgePoints') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [], //building id, player id, current level, amount to contribute, false)
                        requestClass: "GreatBuildingsService",
                        requestMethod: "contributeForgePoints",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getUnlockCosts') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: ["X_AllAge_Expedition"],
                        requestClass: "GreatBuildingsService",
                        requestMethod: "getUnlockCosts",
                        requestId: requestId,
                    }];
                } else if (requestMethod === 'unlockLevel') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: ["X_AllAge_Expedition"],
                        requestClass: "GreatBuildingsService",
                        requestMethod: "unlockLevel",
                        requestId: requestId,
                    }];
                }
                break;
            
            case 'FriendService':
                if (requestMethod === 'deleteFriend') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "FriendService",
                        requestMethod: "deleteFriend",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'acceptInvitation') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "FriendService",
                        requestMethod: "acceptInvitation",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'withdrawInvitation') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "FriendService",
                        requestMethod: "withdrawInvitation",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'invitePlayerById') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "FriendService",
                        requestMethod: "invitePlayerById",
                        requestId: requestId
                    }];
                }
                break;

            case 'RankingService':
                if (requestMethod === 'searchRanking') {
                    const rankingCategory = "battlegrounds_clan_global";
                    const searchTerm = state.playerGuildName;
                    const exactMatch = true;
                    const extraField = "";
            
                    return [{
                        __class__: "ServerRequest",
                        requestData: [
                            { __enum__: "RankingCategory", value: rankingCategory },
                            null, // Second parameter is null in the payload
                            searchTerm,
                            exactMatch,
                            extraField
                        ],
                        requestClass: "RankingService",
                        requestMethod: "searchRanking",
                        requestId: requestId
                    }];
                }
                break;
            
            case 'ClanService':
                if (requestMethod === 'getClanData') {
                    return [{
                    __class__: "ServerRequest",
                    requestData: [],
                    requestClass: "ClanService",
                    requestMethod: "getClanData",
                    requestId
                    }];
                } else if (requestMethod === 'getOwnClanData') {
                    return [{
                    __class__: "ServerRequest",
                    requestData: [],
                    requestClass: "ClanService",
                    requestMethod: "getOwnClanData",
                    requestId
                    }];
                } else if (requestMethod === 'getTreasuryBag') {
                    return [{
                    __class__: "ServerRequest",
                    requestData: [
                        {
                            __enum__: "ResourceBagType",
                            value: "ClanMain"
                        }
                    ],
                    requestClass: "ClanService",
                    requestMethod: "getTreasuryBag",
                    requestId
                    }];
                } else if (requestMethod === 'donateTreasury') {
                    return [{
                    __class__: "ServerRequest",
                    requestData: [],
                    requestClass: "ClanService",
                    requestMethod: "donateTreasury",
                    requestId
                    }];
                }
                break;
            
            case 'QuestService':
                if (requestMethod === 'advanceQuest') {
                    return [{
                    __class__: 'ServerRequest',
                    requestData: [],
                    requestClass: 'QuestService',
                    requestMethod: 'advanceQuest',
                    requestId
                    }];
                } else if (requestMethod === 'paySuccessCondition') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "QuestService",
                        requestMethod: "paySuccessCondition",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getUpdates') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "QuestService",
                        requestMethod: "getUpdates",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'startNegotiation') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "QuestService",
                        requestMethod: "startNegotiation",
                        requestId: requestId
                    }];
                }
                break;

            case 'CityMapService':
                if (requestMethod === 'placeBuilding') {
                    return [{
                    __class__: 'ServerRequest',
                    requestData: [],
                    requestClass: 'CityMapService',
                    requestMethod: 'placeBuilding',
                    requestId
                    }];
                } else if (requestMethod === 'removeBuilding') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "CityMapService",
                        requestMethod: "removeBuilding",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'refreshConstructedEntities') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "CityMapService",
                        requestMethod: "refreshConstructedEntities",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getEntities') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "CityMapService",
                        requestMethod: "getEntities",
                        requestId: requestId
                    }];
                }
                break;
            
            case 'NegotiationGameService':
                if (requestMethod === 'submitTurn') {
                    return [{
                    __class__: 'ServerRequest',
                    requestData: [],
                    requestClass: 'NegotiationGameService',
                    requestMethod: 'submitTurn',
                    requestId: requestId
                    }];
                } else if (requestMethod === 'giveUp') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [],
                        requestClass: "NegotiationGameService",
                        requestMethod: "giveUp",
                        requestId: requestId
                    }];
                }
                break;

            case "InventoryService":
                if (requestMethod === 'getItemsByType') {
                    return [{
                        __class__: 'ServerRequest',
                        requestData: [],
                        requestClass: 'InventoryService',
                        requestMethod: 'getItemsByType',
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getItems') {
                    return [{
                        __class__: 'ServerRequest',
                        requestData: [],
                        requestClass: 'InventoryService',
                        requestMethod: 'getItems',
                        requestId: requestId
                    }];
                } else if (requestMethod === 'getGreatBuildings') {
                    return [{
                        __class__: 'ServerRequest',
                        requestData: [],
                        requestClass: 'InventoryService',
                        requestMethod: 'getGreatBuildings',
                        requestId: requestId
                    }];
                }
                break;

            case "FriendsTavernShopService":
                if (requestMethod === 'buyItem') {
                    return [{
                    __class__: 'ServerRequest',
                    requestData: [],
                    requestClass: 'FriendsTavernShopService',
                    requestMethod: 'buyItem',
                    requestId: requestId
                    }];
                } else if (requestMethod === 'getShop') {
                    return [{
                    __class__: 'ServerRequest',
                    requestData: [],
                    requestClass: 'FriendsTavernShopService',
                    requestMethod: 'getShop',
                    requestId: requestId
                    }];
                }
                break; 

            case 'LogService':
                if (requestMethod === 'logViewportMetrics') {
                    const vp = state.viewport || {};
                    return [{
                        __class__: 'ServerRequest',
                        requestData: [{
                            __class__: 'ViewportMetrics',
                            stageWidth: vp.stageWidth ?? 1352,
                            stageHeight: vp.stageHeight ?? 947,
                            bufferWidth: vp.bufferWidth ?? 1352,
                            bufferHeight: vp.bufferHeight ?? 947,
                            displayWidth: vp.displayWidth ?? 1920,
                            displayHeight: vp.displayHeight ?? 1080,
                            contentsScaleFactor: vp.contentsScaleFactor ?? 1
                        }],
                        requestClass: 'LogService',
                        requestMethod: 'logViewportMetrics',
                        requestId: requestId
                    }];
                } else if (requestMethod === 'logPerformanceMetrics') {
                    return [{
                        __class__: 'ServerRequest',
                        requestData: [{
                            __class__: 'LoadTimePerformance',
                            module: state.performance.module,
                            loadTime: state.performance.loadTime
                        }],
                        requestClass: 'LogService',
                        requestMethod: 'logPerformanceMetrics',
                        requestId: requestId
                    }];
                } else if (requestMethod === 'logState') {
                    return [{
                        __class__: 'ServerRequest',
                        requestData: [],
                        requestClass: 'LogService',
                        requestMethod: 'logState',
                        requestId: requestId
                    }];
                }
                break;

            case 'StartupService':
                if (requestMethod === 'getData') {
                    return [{
                        __class__: 'ServerRequest',
                        requestData: [],
                        requestClass: 'StartupService',
                        requestMethod: 'getData',
                        requestId: requestId
                    }];
                }
                break;

            case 'SettingsService':
                if (requestMethod === 'trackStartupTime') {
                    return [{
                        __class__: 'ServerRequest',
                        requestData: [
                            state.startupTime,
                            false
                        ],
                        requestClass: 'SettingsService',
                        requestMethod: 'trackStartupTime',
                        requestId: requestId
                    }];
                } else if (requestMethod === 'updateSettings') {
                    return [{
                        __class__: 'ServerRequest',
                        requestData: [],
                        requestClass: 'SettingsService',
                        requestMethod: 'updateSettings',
                        requestId: requestId
                    }];
                }
                break;

            case 'TrackingService':
                if (requestMethod === 'trackLoginDone') {
                    return [{
                        __class__: 'ServerRequest',
                        requestData: [],
                        requestClass: 'TrackingService',
                        requestMethod: 'trackLoginDone',
                        requestId: requestId
                    }];
                }
                break;

            case 'AnnouncementsService':
                if (requestMethod === 'fetchAllAnnouncements') {
                    return [{
                        __class__: 'ServerRequest',
                        requestData: [],
                        requestClass: 'AnnouncementsService',
                        requestMethod: 'fetchAllAnnouncements',
                        requestId: requestId
                    }];
                }
                break;

            // Add more cases for other request classes and methods
            default:
                console.error("Unsupported request class and method:", requestClass, requestMethod);
                return null;
                
        }
        
    }
};

export const responseHandler = {
    handleResponse: async function (response) {

        // Catch internal‑server “Error” replies and log them
        if (response?.__class__ === 'Error') {
            console.error(`[FoE-Tool] Server Error: ${response.title || 'Unknown'} - ${response.message || ''}`);
            return;
        }

        if (!response || typeof response !== "object") return;

        switch (response.requestClass) {
            case "TimeService":
                if (response.requestMethod === "updateTime") {
                    const timeValue = response.responseData?.time;
                    if (timeValue !== undefined) {
                        state.currentTime = timeValue;
                    }
                }
                break;
            
            case "InventoryService":
                if (response.requestMethod === "getItems") {
                    const fpValue = {
                        small_forgepoints: 2,
                        medium_forgepoints: 5,
                        large_forgepoints: 10,
                        huge_forgepoints: 100,
                        giant_forgepoints: 500,
                        colossal_forgepoints: 1000
                    };
                    state.package_forge_points = (Array.isArray(response.responseData) ? response.responseData : []).reduce(
                        (sum, entry) => {
                            const gain = entry?.item?.__class__ === "ForgePointPackagePayload"
                                ? Number(entry.item?.resource_package?.gain ?? 0)
                                : (fpValue[entry?.itemAssetName] ?? 0);
                            return sum + gain * (entry?.inStock ?? 0);
                        },
                        0
                    );
                }
                break;

            case "HiddenRewardService":
                if (response.requestMethod === "getOverview") {
                    const hiddenRewards = response.responseData?.hiddenRewards;
                    state.incidentRewardId = [] // Clear list
                    if (Array.isArray(hiddenRewards)) {
                        hiddenRewards.forEach((reward) => {
                            const startTime = reward.startTime ?? 1;
                            const expireTime = reward.expireTime;
    
                            if (state.currentTime >= startTime && state.currentTime <= expireTime) {
                                state.incidentRewardId.push(reward.hiddenRewardId);
                            }
                        });
                    }
                }
                break;
            
                case "FriendsTavernService":
                    if (response.requestMethod === "getOtherTavernStates") {
                        const taverns = response.responseData;
                        state.openTaverns = [] // Clear list
                        if (Array.isArray(taverns)) {
                            taverns.forEach((tavern) => {
                                if (!tavern.state && tavern.unlockedChairCount > tavern.sittingPlayerCount) {
                                    state.openTaverns.push(tavern.ownerId);
                                }
                            });
                        }
                    } else if (response.requestMethod === "getSittingPlayersCount") {
                        if (response.responseData?.[0] === state.playerId) {
                            state.sittingTavernCount = response.responseData?.[2];
                            state.unlockedTavernChairs = response.responseData?.[1];
                        }
                    }
                    break;

                case "ResourceService":
                    if (response.requestMethod === "getPlayerResourceBag") {
                        const resources = response.responseData?.resources?.resources;
                        state.inventory = {} // Clear inventory
                        if (resources && typeof resources === "object") {
                            state.inventory = { ...resources };
                        }
                    }
                    break;

                case "OtherPlayerService":
                    if (response.requestMethod === "getSocialList") {
                        const friends = response.responseData?.friends;
                        const guilds = response.responseData?.guildMembers;
                        const neighbors = response.responseData?.neighbours;

                        state.neighborsList = neighbors
                        state.guildList = guilds
                        state.friendsList = friends
                        

                        // Clear list
                        state.polivateList = []; 
                        state.userWithGbList = [];
                        state.inactivePlayersList = [];
                        state.pendingFriendsRequestsList = [];
                        state.incomingFriendsRequestsList = [];
                        state.invitedPlayersCount = 0;
                        state.totalFriendsCount = 0;

                        if (Array.isArray(friends)) {
                            friends.forEach((friend) => {
                                if (friend.player_id !== state.playerId && friend.is_friend && friend.is_active && !friend.next_interaction_in && !state.polivateList.includes(friend.player_id)) {
                                    state.polivateList.push(friend.player_id);
                                }
                                if (friend.player_id !== state.playerId && friend.is_friend && friend.has_great_building && friend.is_active && !friend.isInvitedFriend) {
                                    if (!state.userWithGbList.includes(friend.player_id)) {
                                        state.userWithGbList.push(friend.player_id);
                                    }
                                }
                                if (!friend.is_active && !friend.isInvitedFriend && friend.player_id !== state.playerId) {
                                    state.inactivePlayersList.push(friend.player_id);
                                }
                                if (friend.isInvitedFriend) {
                                    if (!friend.incoming) {
                                        state.pendingFriendsRequestsList.push(friend.player_id);
                                    } else {
                                        state.incomingFriendsRequestsList.push(friend.player_id);
                                    }
                                }
                                if (friend.is_friend && !friend.incoming) {
                                    state.invitedPlayersCount ++;
                                }
                                if (!(friend.isInvitedFriend && friend.incoming))
                                    state.totalFriendsCount ++;
                            });
                        }
                        if (Array.isArray(guilds)) {
                            guilds.forEach((guild) => {
                                if (guild.player_id !== state.playerId && guild.is_guild_member && !guild.next_interaction_in && !state.polivateList.includes(guild.player_id)) {
                                    state.polivateList.push(guild.player_id);
                                }
                            });
                        }
                    
                        if (Array.isArray(neighbors)) {
                            neighbors.forEach((neighbor) => {
                                if (neighbor.player_id !== state.playerId && neighbor.is_neighbor && !neighbor.next_interaction_in && !state.polivateList.includes(neighbor.player_id)) {
                                    state.polivateList.push(neighbor.player_id);
                                }
                                if (neighbor.player_id !== state.playerId && neighbor.is_neighbor && neighbor.has_great_building) {
                                    if (!state.userWithGbList.includes(neighbor.player_id)) {
                                        state.userWithGbList.push(neighbor.player_id);
                                    }
                                }
                            });
                        }

                    } else if (response.requestMethod === 'getOtherPlayerCityMapEntity') {
                        const ent = response.responseData;
                        if (ent && !ent.connected) {
                            const idx = state.greatBuildingShortlist.findIndex(
                            g => g.gb_id === ent.id && g.gb_owner_id === ent.player_id
                            );
                            if (idx !== -1) {
                                state.greatBuildingShortlist.splice(idx, 1);
                                console.log("Building not connected, deleting from list", idx)
                            }
                        }
                    } else if (response.requestMethod === 'getCityProtections') {
                        const list = response.responseData;
                        if (list) {
                            state.protectedPlayers = list
                        }
                    }
                    break;

                case "StartupService":
                    if (response.requestMethod === "getData") {
                        state.playerId = response.responseData?.user_data?.player_id;
                        state.playerGuildName = response.responseData?.user_data?.clan_name;
                        state.playerEra = response.responseData?.user_data?.era;
                        state.polivateList = state.polivateList.filter(id => id !== state.playerId);
                        state.userWithGbList = state.userWithGbList.filter(id => id !== state.playerId);
                        state.inactivePlayersList = state.inactivePlayersList.filter(id => id !== state.playerId);
                        state.unlockedArea = response.responseData?.city_map?.unlocked_areas;

                        if (
                            response.responseData?.running_battle?.battleType?.attackerPlayerId ||
                            response.responseData?.running_battle?.battleType?.era ||
                            response.responseData?.running_battle?.battleType?.type
                        ) {
                            state.isRunningBattle = true;
                            console.log("battle running")
                        } else {
                            state.isRunningBattle = false;
                        }

                        if (Array.isArray(response.responseData?.city_map?.entities)) {
                            state.cityEntities = response.responseData.city_map.entities
                            response.responseData.city_map.entities.forEach((entity) => {
                                if (entity.state?.__class__ === "ProductionFinishedState") {
                                    state.productionFinishedList.push(entity.id);
                                }
                                if (entity.cityentity_id === "X_FutureEra_Landmark1") {     // Check for Arc GB match
                                    const contribBonus = Array.isArray(entity.bonuses)
                                        ? entity.bonuses.find(b => b?.type === "contribution_boost")?.value
                                        : undefined;
                                    state.arcBonusPercent = contribBonus ?? entity.bonus?.value ?? 0;
                                }
                            });
                        }

                        if (!state.isStartupComplete) {
                            console.log("activating startup")
                            state.isStartupComplete = true;
                            if (typeof document !== "undefined" && typeof Event !== "undefined") { document.dispatchEvent(new Event("foeStartupComplete")); }
                        }
                    }
                    break;
                
                case "GuildExpeditionService":
                    if (response.requestMethod === "getOverview" || response.requestMethod === "changeDifficulty" || response.requestMethod === "selectTrial") {
                        const data = response.responseData;
                        state.GEState = data?.state;

                        if (data?.__class__ === "GuildExpeditionTrialsOverview") {
                            state.GETrialsOverview = data;
                            state.GEParticipating = null;
                            state.GEProgress = null;
                            console.log("GE trials overview received (no trial selected yet):", data.trials?.length ?? 0, "trials");
                        } else {
                            state.GEParticipating = data?.isPlayerParticipating;
                            if (!data?.progress?.currentEntityId) {
                                state.GEProgress = 0;
                            } else {
                                state.GEProgress = data.progress.currentEntityId;
                            }
                            console.log("current GE step:", state.GEProgress);
                        }

                    } else if (response.requestMethod === "getState") {
                        state.GEProgress = response.responseData?.[0]?.currentEntityId;
                        console.log("New GE progress:", state.GEProgress);

                    } else if (response.requestMethod === "getDifficulties") {
                        const difficulties = response.responseData;
                        
                        if (Array.isArray(difficulties)) {
                            const unlockableDifficulty = difficulties.find(difficulty => difficulty.unlockable === true);
                            state.GEUnlockableLevel = unlockableDifficulty ? unlockableDifficulty.id : null;
                        } else {
                            console.error("Invalid response format for getDifficulties:", difficulties);
                            state.GEUnlockableLevel = null;
                        }
                    } else if (response.requestMethod === "unlockDifficulty") {
                        const difficulties = response.responseData;
                        
                        if (Array.isArray(difficulties)) {
                            const unlockableDifficulty = difficulties.find(difficulty => difficulty.unlockable === true);
                            state.GEUnlockableLevel = unlockableDifficulty ? unlockableDifficulty.id : null;
                    
                        } else {
                            console.error("Invalid response format for getDifficulties:", difficulties);
                            state.GEUnlockableLevel = null;
                        }
                    } else if (response.requestMethod === "getUnlockCosts") {
                        const responseData = response.responseData;
                        if (responseData) {
                            // Extract treasury resources
                            const treasuryResources = responseData.treasuryResources?.resources;
                            if (treasuryResources && typeof treasuryResources === "object") {
                                state.treasuryResources = { ...treasuryResources };
                            } else {
                                state.treasuryResources = {};
                            }
                    
                            // Extract unlock costs
                            const unlockCosts = responseData.unlockCosts?.resources;
                            if (unlockCosts && typeof unlockCosts === "object") {
                                state.GEUnlockCosts = { ...unlockCosts };
                            } else {
                                state.GEUnlockCosts = {};
                            }
                        } else {
                            console.error("Invalid responseData for getUnlockCosts.");
                            state.treasuryResources = {};
                            state.GEUnlockCosts = {};
                        }
                    }
                    break;

                case "ArmyUnitManagementService":
                    if (response.requestMethod === "getArmyInfo") {
                        state.balistaIdList = [];
                        state.templateId = response.responseData?.templates?.[0]?.id
                        const units = response.responseData?.units;

                        // Get id of all Balista with 10 HP
                        if (Array.isArray(units)) {
                            units.forEach((unit) => {
                                if (unit.unitTypeId === state.preferredUnit && unit.currentHitpoints === 10) {
                                    if (unit.__class__ === "ArmyUnitStack") {
                                        unit?.unitIds.forEach((Id) => {
                                            state.balistaIdList.push(Id);
                                        });
                                    } else if (unit.__class__ === "ArmyUnit") {
                                        state.balistaIdList.push(unit.unitId)
                                    }
                                }
                            });
                        }
                    }
                    break;
                
                case "BattlefieldService":
                    if (response.requestMethod === "startByBattleType") {
                        state.secondWaveEra = response.responseData?.battleType?.era
                        state.secondWaveTotalWaves = response.responseData?.battleType?.totalWaves
                        const outcome = response.responseData?.state?.ranking_data?.winner;
                        if (outcome === 1) {
                            state.lastBattleOutcome = true;
                        } else {
                            state.lastBattleOutcome = false;
                        }

                        // Check if there is an additional wave to fight (matches BattleRealmState.hasNextWave)
                        const nextWave = response.responseData?.state?.ranking_data?.nextArmy;
                        if (Array.isArray(nextWave?.units) && nextWave.units.length > 0) {
                            state.nextWave = true;
                            console.log("Preparing for second wave")
                        } else {
                            state.nextWave = false;
                        }
                    }
                    break;

                case "ResourceShopService":
                    if (response.requestMethod === "getContexts") {
                        const ctxs = Array.isArray(response.responseData) ? response.responseData : [response.responseData];

                        // For GE
                        const geCtx = ctxs.find(c => c?.context === 'guildExpedition' && Array.isArray(c.offers));
                        if (geCtx) {
                            const medalOffer = geCtx.offers.find(o => o?.costsOptions?.[0]?.resources?.medals != null) ?? geCtx.offers?.[0];
                            if (medalOffer?.id) state.nextGEAttemptOfferId = medalOffer.id;
                            const medalCost = medalOffer?.costsOptions?.[0]?.resources?.medals;
                            if (medalCost != null) state.nextGEAttemptCost = medalCost;
                        }

                        // To buy FPs
                        const fpCtx = ctxs.find(c => c?.context === 'forgePoints' && Array.isArray(c.offers));
                        if (fpCtx) state.forgePointsOffers = fpCtx.offers.map(o => ({
                            id: o.id,
                            gain: Number(o?.gains?.resources?.strategy_points ?? 0),
                            costs: o.costsOptions || [],
                        }));
                    } else if (response.requestMethod === "buyOffer") {
                        // Update next GE attempt medal cost and offer id from the refreshed offer list
                        const offers = Array.isArray(response.responseData) ? response.responseData : [];
                        const geAttemptOffer = offers.find(o =>
                            o?.gains?.resources?.guild_expedition_attempt != null &&
                            o?.costsOptions?.[0]?.resources?.medals != null
                        );
                        if (geAttemptOffer?.id) state.nextGEAttemptOfferId = geAttemptOffer.id;
                        const nextMedalCost = geAttemptOffer?.costsOptions?.[0]?.resources?.medals;
                        if (nextMedalCost != null) state.nextGEAttemptCost = nextMedalCost;
                    }
                    break;
                
                case "WorldService":
                    if (response.requestMethod === "switchWorld") {
                        const responseData = response.responseData;
                
                        if (responseData) {
                            try {
                                // Extract the login URL
                                const loginUrl = new URL(responseData);
                                const token = loginUrl.searchParams.get("token");
                
                                if (token) {
                                    console.log("Switching to server using login URL:", responseData);
                                    
                                    // Redirect to the new server
                                    state.switchWorldUrl = responseData;
                                } else {
                                    console.error("Token not found in switchWorld response.");
                                }
                            } catch (error) {
                                console.error("Invalid responseData format in switchWorld response:", error);
                            }
                        } else {
                            console.error("No responseData found for switchWorld response.");
                        }
                    }
                    break;
                
                case "CastleSystemService":
                    if (response.requestMethod === "getOverview") {
                        state.castlePointsCollectionTime = response.responseData?.dailyPointsCollectionAvailableAt
                        state.castleRewardCollectionTime = response.responseData?.dailyRewardCollectionAvailableAt
                        state.castleBonusPointsCollectionTime = response.responseData?.dailyBonusPointsCollectionAvailableAt
                    }
                    break;
                
                case "BoostService":
                    if (response.requestMethod === "extendTimerBoosts") {
                        if (response.responseData?.expireTime > 1) {
                            console.log("Tavern Boost active"); 
                            state.boostActive = true;
                        } else {
                            console.log("Tavern Boost not active"); 
                            state.boostActive = false;
                        }
                    } else if (response.requestMethod === "getTimerBoost") {
                        if (response.responseData?.expireTime > 1) {
                            console.log("Tavern Boost active"); 
                            state.boostActive = true;
                        } else {
                            console.log("Tavern Boost not active"); 
                            state.boostActive = false;
                        }
                    }
                    break;

                case "BlueprintService":
                    if (response.requestMethod === "getGreatBuildingInventoryForGreatBuilding") {
                        const responseData = response.responseData;
                
                        if (responseData?.cityentity_id === "X_AllAge_Expedition") {
                            // Record the maximum level of the Relic Tower
                            state.relicTowerMaxLvl = responseData.max_level;
                
                            // Check if all blueprint pieces have an amount > 0
                            const blueprints = responseData.blueprints || [];
                            const canUpgrade = blueprints.every((blueprint) => blueprint.amount > 0);
                
                            state.canUpgradeRelicTower = canUpgrade;
                        }
                    }
                    break;

                case "GreatBuildingsService":
                    if (response.requestMethod === "getOtherPlayerOverview") {

                        (Array.isArray(response.responseData) ? response.responseData : []).forEach((gb) => {
                            if (gb.current_progress > 0 && gb.level) {
                                const gbDetails = {
                                    gb_id: gb.entity_id,
                                    gb_level: gb.level,
                                    gb_type: gb.city_entity_id,
                                    gb_progress: gb.current_progress,
                                    gb_max_progress: gb.max_progress,
                                    gb_owner_id: gb.player.player_id,
                                };
                                // Update existing entry in-place so re-opened GBs stay fresh
                                const existing = state.greatBuildingInvestList.find(g => g.gb_id === gbDetails.gb_id && g.gb_owner_id === gbDetails.gb_owner_id);
                                if (existing) {
                                    existing.gb_level = gbDetails.gb_level;
                                    existing.gb_type = gbDetails.gb_type;
                                    existing.gb_progress = gbDetails.gb_progress;
                                    existing.gb_max_progress = gbDetails.gb_max_progress;
                                } else {
                                    state.greatBuildingInvestList.push(gbDetails);
                                }
                            }
                        });
                    } else if (response.requestMethod === "getConstruction") {
                        const rankings = Array.isArray(response.responseData?.rankings)
                            ? response.responseData.rankings
                            : [];

                        // keep every row that has a concrete player_id
                        const validRankings = rankings
                            .filter(r => r.player?.player_id != null)
                            .map(r => ({
                            player_id   : r.player.player_id,
                            forge_points: r.forge_points ?? 0,
                            rank        : r.rank ?? null
                            }));
                        
                        // List FP, BP and medal rewards for each place
                        const rewardsFP = [0, 0, 0, 0, 0];
                        const rewardsBP = [0, 0, 0, 0, 0];
                        const rewardsMedals = [0, 0, 0, 0, 0];

                        rankings.forEach(r => {
                            const idx = (r.rank ?? 0) -1;
                            if (idx >= 0 && idx < 5 && r.reward?.strategy_point_amount != null) {
                                rewardsFP[idx] = r.reward.strategy_point_amount
                            }
                            if (idx >= 0 && idx < 5) {
                                if (Array.isArray(r.reward?.blueprintRewards)) {
                                    rewardsBP[idx] = r.reward.blueprintRewards.reduce((sum, bp) => sum + Number(bp?.amount ?? 0), 0);
                                } else if (r.reward?.blueprints != null) {
                                    rewardsBP[idx] = r.reward.blueprints;
                                }
                            }
                            if (idx >= 0 && idx < 5 && r.reward?.resources?.medals != null) {
                                rewardsMedals[idx] = r.reward.resources.medals
                            }
                        })

                        // locate the GB we *just* queried (investFP sets this helper id)
                        const gb = state.greatBuildingInvestList
                            .find(g => 
                                g.gb_id === state.currentGbCheckId &&
                                g.gb_owner_id === state.currentGbCheckOwnerId);
                        if (gb) {
                            gb.rankings = validRankings;
                            gb.rewardsFP = rewardsFP;
                            gb.rewardsBP = rewardsBP;
                            gb.rewardsMedals = rewardsMedals;
                            console.log('Ranking added for', gb);
                        }
                    } else if (response.requestMethod === "getAvailablePackageForgePoints") {
                        // Still pushed by the server after contributeForgePoints even though ForgeHX 1.350 has no outbound call for it
                        const availableFP = Array.isArray(response.responseData) ? response.responseData[0] : 0;
                        state.package_forge_points = availableFP;
                    }
                    break;

                case "CityMapService":
                    if (response.requestMethod === "updateEntity") {
                        const entity = response.responseData?.[0];

                        if (entity) {
                            const isConnected = entity.connected === 1;
                            const matchingGb = state.greatBuildingInvestList.find(
                                (gb) => gb.gb_id === entity.id
                            );

                            if (matchingGb) {
                                matchingGb.is_available = isConnected ? true : false;
                            } 
                        }
                    } else if (response.requestMethod === "getNextId") {
                        const nextBuildingId = response.responseData;

                        if (nextBuildingId) {
                            state.nextConstructionID = nextBuildingId
                        }
                    }
                    break;

                case 'RankingService':
                    if (response.requestMethod === 'searchRanking') {
                        const responseData = response.responseData;
                
                        if (responseData?.search_successful) {
                            const rankings = responseData.rankings;
                
                            if (Array.isArray(rankings) && rankings.length > 0) {
                                const randomRanking = rankings[Math.floor(Math.random() * rankings.length)];
                
                                // Assign the clan ID to state.randomClanId
                                if (randomRanking?.clan?.id !== undefined) {
                                    state.randomClanId = randomRanking.clan.id;
                                    console.log(`Random Clan ID selected: ${state.randomClanId}`);
                                } else {
                                    console.warn("No valid clan ID found in the random ranking.");
                                }
                            } else {
                                console.warn("Rankings array is empty or invalid.");
                            }
                        } else {
                            console.log("Clan search not successful.");
                        }
                    }
                    break;

                case 'ClanService':
                    if (response.requestMethod === 'getClanData') {
                        const responseData = response.responseData;
                        state.playersToInvite = [];
                
                        if (responseData?.members && Array.isArray(responseData.members)) {
                            state.playersToInvite = state.playersToInvite || [];
                
                            responseData.members.forEach(member => {
                                const { player_id, score, is_active, is_friend } = member;
                
                                if (score > 1000000 && is_active && !is_friend) {
                                    state.playersToInvite.push(player_id);
                                }
                            });
                
                            console.log(`Player to invite: ${state.playersToInvite}`);
                        } else {
                            console.log("Invalid or missing members data in the response.");
                        }
                    }
                    break;

                case 'QuestService':
                    if (response.requestMethod === 'getUpdates') {
                        const quests = Array.isArray(response.responseData)
                        ? response.responseData
                        : [];

                        state.questList = quests;
                    } else if (response.requestMethod === 'startNegotiation') {
                        if (response?.responseData?.possibleCosts?.resources) {
                            state.negotiationResources = response?.responseData?.possibleCosts?.resources
                        }
                    }
                    break;
                
                case 'TradeService':
                    if (response.requestMethod === 'getTradeOffers') {
                        const trades = Array.isArray(response.responseData)
                        ? response.responseData
                        : [];

                        state.tradeOffers = trades;
                    }
                    break;

                case 'CityProductionService':
                    const m = response.requestMethod;
                    if (m === 'pickupProduction' || m === 'startProduction' || m === 'cancelProduction') {
                        const updated = Array.isArray(response.responseData?.updatedEntities) ? response.responseData.updatedEntities: [];

                        if (!Array.isArray(state.cityEntities)) state.cityEntities = [];
                        for (const ent of updated) {
                            const idx = state.cityEntities.findIndex(e => e?.id === ent?.id);
                            if (idx >= 0) {
                                state.cityEntities[idx] = ent;
                            } else {
                                state.cityEntities.push(ent);
                            }
                        }
                    }
                    break;
                    
                case 'NegotiationGameService':
                    if (response.requestMethod === 'submitTurn') {
                        const results = Array.isArray(response.responseData?.turnResult?.slots) ? response.responseData.turnResult.slots: [];
                        state.negotiationResult = results
                        state.negotitionState = response.responseData?.state

                    } else if (response.requestMethod === 'getUnfinished') {
                        state.negotiationUnfinished = true;
                        console.log("NEGO ONGOING")
                    }
                    break;

                case 'FriendsTavernShopService':
                    if (response.requestMethod === 'getShop') {
                        const items = Array.isArray(response.responseData?.items) ? response.responseData.items : [];
                        state.tavernShopItems = items;
                        state.tavernShopActiveBoostId = response.responseData?.boostState?.activeBoostItemId ?? '';
                    }
                    break;

                case 'PopGameService': {
                    if (response.requestMethod === 'getOverview') {
                        const ov = response.responseData || {};
                        ensurePopGameState();
                        state.popGame.context = ov.context ?? state.popGame.context ?? 'fall_event';
                        state.popGame.startGameCost = ov.startGameCost?.resources || {};
                        state.popGame.boosters = Array.isArray(ov.boosters) ? ov.boosters : [];
                        state.popGame.multiplierConfigs = Array.isArray(ov.multiplierConfigs) ? ov.multiplierConfigs : [];
                        state.popGame.activeMultiplierOptionId = ov.activeMultiplierOptionId ?? null;

                        const game = ov.currentGame || {};
                        const cfg  = game.config || {};
                        // Store dims both in config and at top-level
                        state.popGame.config = {
                        movesResourceId: cfg.movesResourceId ?? null,
                        width:  Number(cfg.width  ?? 0),
                        height: Number(cfg.height ?? 0),
                        emptyTiles: Array.isArray(cfg.emptyTiles) ? cfg.emptyTiles : [],
                        rewardLevels: Array.isArray(cfg.rewardLevels) ? cfg.rewardLevels : []
                        };
                        state.popGame.width  = state.popGame.config.width;
                        state.popGame.height = state.popGame.config.height;

                        // Normalize and store tiles canonically
                        const rawTiles = Array.isArray(game.tiles) ? game.tiles : [];
                        state.popGame.tiles = rawTiles.map(t => {
                        const { x, y } = normalizePos(t.position);
                        return {
                            id: t.id,
                            type: t.type,
                            popType: t.popType,
                            position: { x, y },
                            components: Array.isArray(t.components) ? t.components : []
                        };
                        });

                        // Keep fast index/grid in sync
                        rebuildGridFromTiles(state.popGame.width, state.popGame.height, state.popGame.tiles);

                        console.log(`[PopGame] Overview loaded: ${state.popGame.width}×${state.popGame.height}, tiles=${state.popGame.tiles.length}, activeMult=${state.popGame.activeMultiplierOptionId}`);

                    } else if (response.requestMethod === 'popTile') {
                        const width  = Number(state.popGame?.width  ?? 0);
                        const height = Number(state.popGame?.height ?? 0);
                        ensurePopGameState();

                        const changes = Array.isArray(response.responseData?.changes) ? response.responseData.changes : [];
                        for (const ch of changes) {
                        state.popGame.lastLeaguePointsGained = ch.leaguePointsGained || null;
                        if (ch.leaguePointsGained?.regularPopPoints) {
                            state.popGame.totalLeaguePoints = (state.popGame.totalLeaguePoints || 0) + Number(ch.leaguePointsGained.regularPopPoints || 0);
                        }
                        applyTileChanges(width, height, ch);   // <-- also refreshes state.popGame.tiles
                        }

                    }
                    break;
                    }
            case 'LogService':
                if (response.requestMethod === 'setLogState' && response.responseData) {
                    state.connectionStateLogging = response.responseData;
                }
                break;
            // Add more cases as needed
            default:
                break;
        }
    }
}