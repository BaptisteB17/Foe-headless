// src/stateStore.js
// ----------------------------------------------------------------------------
//  Central session state.  Import { state } wherever you need read/write.
// ----------------------------------------------------------------------------
export const state = {
	/* ---- immutable per-login info -------------------------------------- */
	header: {
		version: null,
		requiredVersion: null,
		platform: null,
		platformVersion: null
	},
	
	player: {
		name:   null,
		id:     null,
		worlds: {}
	},

	performance: {
		module: 'City',
		loadTime: 14582
	},

	requestId: 1,
	sentRequestIds: [],
	loginTimestamp: 0,
	startupTime: 11543,

	/* ---- list of every available server ------------------------------- */
	worldCatalog: [],          // full objects [{ id:"fr1", url:"https://fr1.…" }, …]
	worldById: {},             // quick lookup map

	/* ---- runtime selection -------------------------------------------- */
	currentWorld: null,        // e.g. "fr1" (changes when we rotate)
	worldState: {},            // per-world mutable data (inventory, geProgress …)
	signatureSalt: null,	   // The salt key used to forge packet signature
	worldCatalogHash: null,    // The h = key used in the json request URL

	/* ---- helper setters ----------------------------------------------- */
	setPlayerInfo(payload) {
		this.player.name   = payload.player_name;
		this.player.worlds = payload.player_worlds ?? {};
	},

	setHeaderInfo(version, requiredVersion, platform, platformVersion) {
		this.header.version = version;
		this.header.requiredVersion = requiredVersion;
		this.header.platform = platform;
		this.header.platformVersion = platformVersion;
	},

	setWorldCatalog(list) {
		this.worldCatalog = list;
		this.worldById    = Object.fromEntries(list.map(w => [w.id, w]));
	},

	switchWorld(id) {
		this.currentWorld = id;
		this.worldState[id] ??= {};
	},

	merge(obj) {
		Object.assign(this, obj);
	},

	/* ---- Legacy variables ----------------------------------------------- */
	// GE User settings
    maxAttemptCost: 60,
    preferredUnit: "balista",
    serverNumber: "",
    breakLength: 841,
    targetGreatBuildingForInvestment: "X_AllAge_Expedition",

	// Global variables
    currentTime: null, 
    incidentRewardId: [],
    productionFinishedList: [],
    openTaverns: [],
    inventory: {},
    polivateList: [],
    templateId: 0,
    balistaIdList: [],
    inactivePlayersList: [],
    pendingFriendsRequestsList: [],
    incomingFriendsRequestsList: [],
    invitedPlayersCount: 0,
    totalFriendsCount: 0,
    randomClanId: null,
    playersToInvite: [],
    playerGuildName: "",

    GEState: null,
    GEParticipating: null,
    GEProgress: null,
    GEUnlockableLevel: null,
    lastBattleOutcome: null,
    nextWave: null,
    nextGEAttemptCost: null,
    isRunningBattle: false,
    treasuryResources: {},
    GEunlockCosts: {},

    castleRewardCollectionTime: null,
    castlePointsCollectionTime: null,
    castleBonusPointsCollectionTime: null,
    sittingTavernCount: 0,
    boostActive: false,

    // For ToR upgrades
    relicTowerMaxLvl: 0,
    canUpgradeRelicTower: false,

    // For GB checks
    userWithGbList: [],
    greatBuildingInvestList: [],
    currentGbCheckId: 0,
	currentGbCheckOwnerId: 0,
    greatBuildingShortlist: []

};
