// src/stateStore.js
// ----------------------------------------------------------------------------
//  Central session & game state (unified across Foe-headless and FoE-Tool).
// ----------------------------------------------------------------------------

function createInitialWorldRuntimeState() {
  return {
    // Network request tracking (resets per world connection)
    nextRequestId: 1,
    lastRequestId: 0,
    sentRequestIds: [],
    isStartupComplete: false,
    switchWorldUrl: null,
    gameIndexUrl: null,
    openflVersion: 'OFL-7.1.1',
    socketGatewayUrl: null,
    socketToken: null,
    socketConnected: false,
    socketAuthenticated: false,
    connectionStateLogging: null,

    // Runtime cache
    currentTime: null,
    playerId: 0,
    playerEra: '',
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
    playerGuildName: '',

    // Guild Expedition
    GEState: null,
    GEParticipating: null,
    GEProgress: null,
    GETrialsOverview: null,
    GEUnlockableLevel: null,
    lastBattleOutcome: null,
    nextWave: null,
    secondWaveEra: null,
    secondWaveTotalWaves: null,
    nextGEAttemptCost: null,
    nextGEAttemptOfferId: null,
    isRunningBattle: false,
    treasuryResources: {},
    GEUnlockCosts: {},

    // Castle system & Tavern
    castleRewardCollectionTime: null,
    castlePointsCollectionTime: null,
    castleBonusPointsCollectionTime: null,
    sittingTavernCount: 0,
    unlockedTavernChairs: 0,
    boostActive: false,
    tavernShopItems: [],
    tavernShopActiveBoostId: null,

    // Tower of Relics upgrades
    relicTowerMaxLvl: 0,
    canUpgradeRelicTower: false,

    // Great Buildings checks & Arc bonus
    userWithGbList: [],
    greatBuildingInvestList: [],
    currentGbCheckId: 0,
    currentGbCheckOwnerId: 0,
    greatBuildingShortlist: [],
    arcBonusPercent: 0,
    package_forge_points: 0,

    // Quests, Trade market & City grid
    questList: [],
    tradeOffers: [],
    nextConstructionID: null,
    unlockedArea: [],
    cityEntities: [],

    // Negotiation
    negotiation: {},
    negotiationResources: {},
    negotiationResult: {},
    negotitionState: null,
    negotiationUnfinished: false,

    // Social lists
    protectedPlayers: [],
    neighborsList: [],
    friendsList: [],
    guildList: [],
    attackableNeighbors: [],

    // Resource shop FP offers & Seasonal PopGame
    forgePointsOffers: [],
    popGame: null
  };
}

export const state = {
  /* ---- immutable / account-level session info --------------------------- */
  header: {
    version: '1.350',
    requiredVersion: '1.350',
    platform: 'bro',
    platformVersion: 'web'
  },

  player: {
    name: null,
    id: null,
    worlds: {}
  },

  performance: {
    module: 'City',
    loadTime: 14582
  },

  viewport: {
    stageWidth: 1352,
    stageHeight: 947,
    bufferWidth: 1352,
    bufferHeight: 947,
    displayWidth: 1920,
    displayHeight: 1080,
    contentsScaleFactor: 1
  },

  loginTimestamp: 0,
  startupTime: 11543,

  /* ---- world catalog & selection ---------------------------------------- */
  worldCatalog: [],
  worldById: {},
  currentWorld: null,
  worldState: {},
  signatureSalt: null,
  worldCatalogHash: null,

  /* ---- network flags (FoE-Tool parity) ---------------------------------- */
  _isNewPacket: false,
  _isCustomSignature: false,

  /* ---- user configuration defaults -------------------------------------- */
  maxAttemptCost: 60,
  preferredUnit: 'balista',
  targetGreatBuilding: 'X_AllAge_Expedition',
  breakLength: 841,
  breakLengthMin: 400,
  breakLengthMax: 1100,

  /* ---- per-world runtime fields ----------------------------------------- */
  ...createInitialWorldRuntimeState(),

  /* ---- helper methods --------------------------------------------------- */
  setPlayerInfo(payload) {
    this.player.name = payload.player_name;
    this.player.worlds = payload.player_worlds ?? {};
  },

  setHeaderInfo(version, requiredVersion, platform, platformVersion) {
    this.header.version = version;
    this.header.requiredVersion = requiredVersion;
    this.header.platform = platform;
    this.header.platformVersion = platformVersion;
  },

  setWorldCatalog(list = []) {
    this.worldCatalog = list;
    this.worldById = Object.fromEntries(list.map(w => [w.id, w]));
  },

  resetWorldRuntimeState() {
    Object.assign(this, createInitialWorldRuntimeState());
  },

  switchWorld(id) {
    this.currentWorld = id;
    this.worldState[id] ??= {};
    this.resetWorldRuntimeState();
  },

  applyConfig(cfg = {}) {
    if (cfg.maxAttemptCost != null) this.maxAttemptCost = cfg.maxAttemptCost;
    if (cfg.preferredUnit != null) this.preferredUnit = cfg.preferredUnit;
    if (cfg.targetGreatBuilding != null) this.targetGreatBuilding = cfg.targetGreatBuilding;
    if (cfg.targetGreatBuildingForInvestment != null) {
      this.targetGreatBuilding = cfg.targetGreatBuildingForInvestment;
    }
    if (cfg.breakLength != null) this.breakLength = cfg.breakLength;
    if (cfg.breakLengthMin != null) this.breakLengthMin = cfg.breakLengthMin;
    if (cfg.breakLengthMax != null) this.breakLengthMax = cfg.breakLengthMax;
    if (cfg.viewport && typeof cfg.viewport === 'object') {
      this.viewport = { ...this.viewport, ...cfg.viewport };
    }
  },

  merge(obj) {
    Object.assign(this, obj);
  }
};

// Synchronized property aliases so FoE-Tool and legacy Foe-headless identifiers resolve identically
Object.defineProperties(state, {
  serverNumber: {
    enumerable: true,
    get() { return this.currentWorld ?? ''; },
    set(v) { this.currentWorld = v; }
  },
  lastSignature: {
    enumerable: true,
    get() { return this.worldCatalogHash ?? ''; },
    set(v) { this.worldCatalogHash = v; }
  },
  nextReqId: {
    enumerable: false,
    get() { return this.nextRequestId; },
    set(v) { this.nextRequestId = v; }
  },
  requestId: {
    enumerable: false,
    get() { return this.nextRequestId; },
    set(v) { this.nextRequestId = v; }
  },
  targetGreatBuildingForInvestment: {
    enumerable: false,
    get() { return this.targetGreatBuilding; },
    set(v) { this.targetGreatBuilding = v; }
  },
  GEunlockCosts: {
    enumerable: false,
    get() { return this.GEUnlockCosts; },
    set(v) { this.GEUnlockCosts = v; }
  }
});

export const RESOURCES_LIST = [
  'wine',
  'dye',
  'alabaster',
  'cypress',
  'sandstone',
  'gems',
  'cloth',
  'lead',
  'ebony',
  'limestone',
  'gold',
  'honey',
  'marble',
  'granite',
  'bronze',
  'glass',
  'salt',
  'ropes',
  'brick',
  'herbs',
  'silk',
  'gunpowder',
  'brass',
  'basalt',
  'talc',
  'tar',
  'porcelain',
  'wire',
  'coffee',
  'paper',
  'fertilizer',
  'whaleoil',
  'textiles',
  'rubber',
  'coke',
  'explosives',
  'tinplate',
  'machineparts',
  'petroleum',
  'asbestos',
  'ferroconcrete',
  'flavorants',
  'luxury_materials',
  'packaging',
  'convenience_food',
  'renewable_resources',
  'steel',
  'semiconductors',
  'filters',
  'dna_data',
  'electromagnets',
  'gas',
  'plastics',
  'robots',
  'bionics',
  'translucent_concrete',
  'smart_materials',
  'papercrete',
  'preservatives',
  'nutrition_research',
  'biogeochemical_data',
  'purified_water',
  'algae',
  'superconductors',
  'nanoparticles',
  'nanowire',
  'transester_gas',
  'ai_data',
  'paper_batteries',
  'bioplastics',
  'pearls',
  'artificial_scales',
  'corals',
  'biolight',
  'plankton',
  'tea_silk',
  'data_crystals',
  'golden_rice',
  'nanites',
  'cryptocash',
  'superalloys',
  'biotech_crops',
  'lubricants',
  'mars_microbes',
  'fusion_reactors',
  'bromine',
  'compound_fluid',
  'nickel',
  'platinum_crystals',
  'processed_material',
  'soy_proteins',
  'microgreen_supplement',
  'herbal_snack',
  'sugar_crystals',
  'glowing_seaweed',
  'red_algae',
  'bio_creatures',
  'topological_records',
  'enhanced_porifera',
  'advanced_dna_data',
  'compressed_matter_capsule',
  'isolated_molecules',
  'experimental_data',
  'liquid_binder',
  'upcycled_hydrocarbons',
  'silver_crystals',
  'dark_energy_battery',
  'oxygen_pills',
  'deep_space_data',
  'hypersleep_modules'
];
