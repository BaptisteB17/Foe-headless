// utils/payloadBuilder.js
import { state } from './stateStore.js';
import { warn }   from './logger.js';

export const payloadBuilder = {
    generatePayload(requestClass, requestMethod) {

		state.sentRequestIds ??= [];
        state.nextReqId ??= 1;

        const requestId = state.nextReqId++;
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
                }

                break;
    
            case 'ArmyUnitManagementService':
                if (requestMethod === 'getArmyInfo') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [
                            {
                                __class__: "ArmyContext",
                                battleType: "guild_expedition"
                            }
                        ],
                        requestClass: "ArmyUnitManagementService",
                        requestMethod: "getArmyInfo",
                        requestId: requestId
                    }];
                
                } else if (requestMethod === 'saveTemplate'){
                    return [{
                        __class__: "ServerRequest",
                        requestData: [{
                            __class__: "ArmyPoolTemplate",
                            id: state.templateId,
                            unitTypeIds: [state.preferredUnit, state.preferredUnit, state.preferredUnit, state.preferredUnit, state.preferredUnit, state.preferredUnit, state.preferredUnit, state.preferredUnit]
                        }],
                        requestClass: "ArmyUnitManagementService",
                        requestMethod: "saveTemplate",
                        requestId: requestId
                    }];

                } else if (requestMethod === 'updatePools') {
                    const attackingUnits = state.balistaIdList.slice(0, 8);
                    return [{
                        __class__: "ServerRequest",
                        requestData: [
                            [
                                {
                                    __class__: "ArmyPool",
                                    units: attackingUnits,
                                    type: "attacking"
                                },
                                {
                                    __class__: "ArmyPool",
                                    units: [],
                                    type: "defending"
                                },
                                {
                                    __class__: "ArmyPool",
                                    units: [],
                                    type: "arena_defending"
                                }
                            ],
                            {
                                __class__: "ArmyContext",
                                battleType: "guild_expedition"
                            }
                        ],
                        requestClass: "ArmyUnitManagementService",
                        requestMethod: "updatePools",
                        requestId: requestId
                    }];
                }
                break;
    
            case 'BattlefieldService':
                if (requestMethod === 'startByBattleType') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [
                            {
                                __class__: "GuildExpeditionBattleType",
                                attackerPlayerId: 0,
                                defenderPlayerId: 0,
                                type: "guild_expedition",
                                currentWaveId: 0,
                                totalWaves: 0,
                                encounterId: state.GEProgress,
                                armyId: 0
                            },
                            true
                        ],
                        requestClass: "BattlefieldService",
                        requestMethod: "startByBattleType",
                        requestId: requestId
                    }];
                } else if (requestMethod === 'startSecondWave') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [
                            {
                                __class__: "GuildExpeditionBattleType",
                                attackerPlayerId: 0,
                                defenderPlayerId: 0,
                                type: "guild_expedition",
                                currentWaveId: 2,
                                totalWaves: 0,
                                encounterId: state.GEProgress,
                                armyId: 0
                            },
                            true
                        ],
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
                    const productionId = state.productionFinishedList.shift();
                    return [{
                        __class__: "ServerRequest",
                        requestData: [[productionId]],
                        requestClass: "CityProductionService",
                        requestMethod: "pickupProduction",
                        requestId: requestId
                    }];
                }
                break;
            
            case 'ResourceShopService':
                if (requestMethod === 'buyOffer') {
                    const medalPrice = state.nextGEAttemptCost;
                    return [{
                        __class__: "ServerRequest",
                        requestData: [
                            "guild_expedition_attempt1medals0", 
                            {
                                __class__: "Resources",
                                resources: {
                                    medals: medalPrice
                                }
                            }
                        ],
                        requestClass: "ResourceShopService",
                        requestMethod: "buyOffer",
                        requestId: requestId
                    }];

                }  else if (requestMethod === 'getContexts') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: [["guildExpedition"]],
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
                if (requestMethod === 'collectDailyReward') {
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
                } else if (requestMethod === 'unlockLevel') {
                    return [{
                        __class__: "ServerRequest",
                        requestData: ["X_AllAge_Expedition"],
                        requestClass: "BlueprintService",
                        requestMethod: "unlockLevel",
                        requestId: requestId,
                    }];
                }
                break;

            case 'GreatBuildingsService':
                if (requestMethod === 'getOtherPlayerOverview') {
                    const userId = state.userWithGbList.shift();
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
                        requestId: requestId
                    }];
                }
                break;

            case 'LogService':
				if (requestMethod === 'logViewportMetrics') {
					return [{
						__class__     : 'ServerRequest',
						requestData   : [{
							__class__            : 'ViewportMetrics',
							stageWidth           : 1440,
							stageHeight          : 812,
							bufferWidth          : 1440,
							bufferHeight         : 812,
							displayWidth         : 1440,
							displayHeight        : 900,
							contentsScaleFactor  : 1
						}],
						requestClass  : 'LogService',
						requestMethod : 'logViewportMetrics',
						requestId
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
                        requestId
                    }];
                }
                break;

			case 'StartupService':
				if (requestMethod === 'getData') {
					return [{
						__class__     : 'ServerRequest',
						requestData   : [],
						requestClass  : 'StartupService',
						requestMethod : 'getData',
						requestId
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
                        requestId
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
                    requestId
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
                    requestId
                }];
                }
                break;

            case 'InventoryService':
                if (requestMethod === 'getItems') {
                return [{
                    __class__: 'ServerRequest',
                    requestData: [],
                    requestClass: 'InventoryService',
                    requestMethod: 'getItems',
                    requestId
                }];
                } else if (requestMethod === 'getGreatBuildings') {
                return [{
                    __class__: 'ServerRequest',
                    requestData: [],
                    requestClass: 'InventoryService',
                    requestMethod: 'getGreatBuildings',
                    requestId
                }];
                }
                break;

            case 'FriendsTavernService':
                if (requestMethod === 'getOtherTavernStates') {
                    return [{
                        __class__: 'ServerRequest',
                        requestData: [],
                        requestClass: 'FriendsTavernService',
                        requestMethod: 'getOtherTavernStates',
                        requestId
                    }];
                } else if (requestMethod === 'getSittingPlayersCount') {
                return [{
                        __class__: 'ServerRequest',
                        requestData: [],
                        requestClass: 'FriendsTavernService',
                        requestMethod: 'getSittingPlayersCount',
                        requestId
                    }];
                }
                break;

                
            default:
                console.error("Unsupported request class and method:", requestClass, requestMethod);
                return null;
                
        }
        
    }
};

export const responseHandler = {
    handleResponse: function (response) {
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
                        state.sittingTavernCount = response.responseData?.[2];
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
                                if (friend.is_friend && friend.is_active && !friend.next_interaction_in && !state.polivateList.includes(friend.player_id)) {
                                    state.polivateList.push(friend.player_id);
                                }
                                if (friend.is_friend && friend.has_great_building && friend.is_active && !friend.isInvitedFriend) {
                                    state.userWithGbList.push(friend.player_id);
                                }
                                if (!friend.is_active && !friend.isInvitedFriend) {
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
                                if (guild.is_guild_member && !guild.next_interaction_in && !state.polivateList.includes(guild.player_id)) {
                                    state.polivateList.push(guild.player_id);
                                }
                            });
                        }
                    
                        if (Array.isArray(neighbors)) {
                            neighbors.forEach((neighbor) => {
                                if (neighbor.is_neighbor && !neighbor.next_interaction_in && !state.polivateList.includes(neighbor.player_id)) {
                                    state.polivateList.push(neighbor.player_id);
                                }
                                if  (neighbor.is_neighbor && neighbor.has_great_building) {
                                    state.userWithGbList.push(neighbor.player_id);
                                }
                            });
                        }
                    }
                    break;

                case "StartupService":
                    if (response.requestMethod === "getData") {
                        state.player.id = response.responseData?.user_data?.player_id;
                        state.playerGuildName = response.responseData?.user_data?.clan_name;

                        if (
                            response.responseData?.running_battle?.battleType?.attackerPlayerId ||
                            response.responseData?.running_battle?.battleType?.era ||
                            response.responseData?.running_battle?.battleType?.type
                        ) {
                            state.isRunningBattle = true;
                            warn("battle running")
                        } else {
                            state.isRunningBattle = false;
                        }

                        if (Array.isArray(response.responseData?.city_map?.entities)) {
                            response.responseData.city_map.entities.forEach((entity) => {
                                if (entity.state?.__class__ === "ProductionFinishedState") {
                                    state.productionFinishedList.push(entity.id);
                                }
                            });
                        }
                    }
                    break;
                
                case "GuildExpeditionService":
                    if (response.requestMethod === "getOverview" || response.requestMethod === "changeDifficulty") {
                        state.GEState = response.responseData?.state;
                        state.GEParticipating = response.responseData?.isPlayerParticipating;
                
                        if (!response.responseData.progress.currentEntityId) {
                            state.GEProgress = 0;
                        } else {
                            state.GEProgress = response.responseData.progress.currentEntityId;
                        }
                        console.log("current GE step:", state.GEProgress)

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
                        const outcome = response.responseData?.[0]?.state?.ranking_data?.winner;
                        if (outcome === 1) {
                            state.lastBattleOutcome = true;
                        } else {
                            state.lastBattleOutcome = false;
                        }

                        // Check if there is an additional wave to fight
                        const nextWave = response.responseData?.[0]?.state?.ranking_data?.nextArmy;
                        if (nextWave) {
                            state.nextWave = true;
                        } else {
                            state.nextWave = false;
                        }
                    }
                    break;

                case "ResourceShopService":
                    if (response.requestMethod === "getContexts") {
                        state.nextGEAttemptCost = response.responseData?.[0].offers?.[0].costsOptions?.[0].resources?.medals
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
                                    state.location.href = responseData;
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
                
                case "BoostService":
                    if (response.requestMethod === "extendTimerBoosts") {
                        if (response.responseData?.boosts?.expireTime > 1) {
                            state.boostActive = true;
                        } else {
                            state.boostActive = false;
                        }
                    } else if (response.requestMethod === "getTimerBoost") {
                        if (response.responseData?.boosts?.expireTime > 1) {
                            state.boostActive = true;
                        } else {
                            state.boostActive = false;
                        }
                    }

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

                        response.responseData.forEach((gb) => {
                            if (gb.current_progress > 1) {
                                const gbDetails = {
                                    gb_id: gb.entity_id,
                                    gb_level: gb.level,
                                    gb_type: gb.city_entity_id,
                                    gb_progress: gb.current_progress,
                                    gb_max_progress: gb.max_progress,
                                    gb_owner_id: gb.player.player_id,
                                };
                
                                state.greatBuildingInvestList.push(gbDetails);
                            }
                        });
                    } else if (response.requestMethod === "getConstruction") {
                    const rankings = Array.isArray(response.responseData?.rankings)
                        ? response.responseData.rankings
                        : [];

                    // keep every row that has a concrete player_id
                    const validRankings = rankings
                        .filter(r => r.player?.player_id != null)          // drop “no participant yet”
                        .map(r => ({
                        player_id   : r.player.player_id,
                        forge_points: r.forge_points ?? 0,
                        rank        : r.rank ?? null                     // owner row has null
                        }));

                    // locate the GB we *just* queried (investFP sets this helper id)
                    const gb = state.greatBuildingInvestList
                        .find(g => 
                            g.gb_id === state.currentGbCheckId &&
                            g.gb_owner_id === state.currentGbCheckOwnerId);
                    if (gb) gb.rankings = validRankings;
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
                                    // console.log(`Random Clan ID selected: ${state.randomClanId}`);
                                } else {
                                    warn("No valid clan ID found in the random rankin.");
                                }
                            } else {
                                warn("Rankings array is empty or invalid");
                            }
                        } else {
                            warn("Clan search was not successful");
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
                
                            // console.log(`Player to invite: ${state.playersToInvite}`);
                        } else {
                            warn("Invalid or missing members data in the response");
                        }
                    }
                    break;

            // Add more cases as needed
            default:
                break;
        }
    }
}