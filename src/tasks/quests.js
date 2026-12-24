// js/tasks/quests.js
import { state, RESOURCES_LIST }                         from '../stateStore.js';
import { payloadBuilder }                                from '../packetHandler.js';
import { sendCustomRequest }                             from '../transport/sendPacket.js';
import { sleepBetween, sleepHuman }                      from '../utils/sleep.js';
import { loadFootprints, findFirstFreeSpotForFootprint, categorizeCityGrid } from '../game/gridHelper.js';
import { openGreatBuilding, contributeToGreatBuilding } from '../game/gbHelper.js';
import {
  SLOT_COUNT,
  loadTable,
  contCodeFromResults,
  proposeOffers,
  makeNeedMapForTurn,
  invHasQuantities,
  applyTurnResults,
} from '../game/negotiationHelper.js';

const ERA_ORDER = {
  StoneAge: 0,
  BronzeAge: 1,
  IronAge: 2,
  EarlyMiddleAge: 3,
  HighMiddleAge: 4,
  LateMiddleAge: 5,
  ColonialAge: 6,
  IndustrialAge: 7,
  ProgressiveEra: 8,
  ModernEra: 9,
  PostModernEra: 10,
  ContemporaryEra: 11,
  TomorrowEra: 12,
  FutureEra: 13,
  ArcticFuture: 14,
  OceanicFuture: 15,
  VirtualFuture: 16,
  SpaceAgeMars: 17,
  SpaceAgeAsteroidBelt: 18,
  SpaceAgeVenus: 19,
  SpaceAgeJupiterMoon: 20,
  SpaceAgeTitan: 21,
  SpaceAgeSpaceHub: 22,
  NextEra: 23,
};

const COLLECT_ONLY_PRODUCERS = new Set([
  'X_ProgressiveEra_Landmark1',
]);

const flagHandlers = {
    pay_condition: handlePayCondition,
    negotiate_condition: handleNegotiateCondition,
    fight_condition: handleFightCondition,
    uses_happiness: handleIncreaseHappiness,
    only_forward: handlePolivatePlayers,

};

const RESIDENTIAL_BUILD_BY_ERA = {
  BronzeAge: { id: 'R_BronzeAge_Residential3', buildSec: 10 },
  IronAge:   { id: 'R_IronAge_Residential1', buildSec: 1200 },
};

const PRODUCTION_BUILD_BY_ERA = {
  BronzeAge: { id: 'G_BronzeAge_Lumbermill', buildSec: 1800 },
  IronAge:   { id: 'G_IronAge_Leadfoundry', buildSec: 5400 },
};

const MILITARY_BUILD_BY_ERA = {
  BronzeAge: { id: 'M_BronzeAge_JavelinerBarracks', buildSec: 10 },
  IronAge:   { id: 'M_IronAge_Archeryrange', buildSec: 4800 },
};

const DECORATION_BUILD_BY_ERA = {
  BronzeAge: { id: 'D_BronzeAge_Hedge', buildSec: 5 },
  IronAge:   { id: 'D_IronAge_Bushinflowertub', buildSec: 5 },
};

const CULTURAL_BUILD_BY_ERA = {
  BronzeAge: { id: 'A_BronzeAge_Tavern', buildSec: 2400 },
  IronAge:   { id: 'A_IronAge_Triumphalarch', buildSec: 3600 },
};

const GOODS_FACTORY_BUILD_BY_ERA = {
  BronzeAge: { id: 'P_BronzeAge_Blacksmith', buildSec: 1200 },
  IronAge:   { id: 'P_IronAge_Butcher', buildSec: 4200 },
};



function getPreviousEra(era) {
  const cur = ERA_ORDER[era];
  if (!cur) return null;
  const prev = Object.entries(ERA_ORDER).find(([, n]) => n === cur - 1);
  return prev ? prev[0] : null;
}

function getEntityEra(entityId) {
  if (!entityId || typeof entityId !== 'string') return null;
  const parts = entityId.split('_');
  return parts[1] || null;
}

function optionFromDuration(num, unit) {
  // num is Number, unit is normalized (minute/heure/jour variants)
  const u = (unit || '').toLowerCase();
  if (u.startsWith('minute')) {
    if (num === 5)  return 1;
    if (num === 15) return 2;
  } else if (u.startsWith('heure')) {
    if (num === 1)  return 3;
    if (num === 4)  return 4;
    if (num === 8)  return 5;
  } else if (u.startsWith('jour')) {
    if (num === 1)  return 6;
  }
  return null; // unknown combo
}

function getCondProgress(questId, condId, fallbackMax = 0) {
  const q = (state.questList || []).find(x => x.id === questId);
  const c = q?.successConditions?.find(x => x.id === condId);
  return {
    current: c?.currentProgress ?? 0,
    max:     c?.maxProgress ?? fallbackMax
  };
}

function isPrevEraMilitary(b, prevEra) {
  return b?.type === 'military' && getEntityEra(b.cityentity_id) === prevEra;
}

function isCurrentEraMilitary(b, era = state.playerEra) {
  return b?.type === 'military' && getEntityEra(b.cityentity_id) === era;
}

function isCollectOnlyProducer(b) {
  return !!b && COLLECT_ONLY_PRODUCERS.has(b.cityentity_id);
}

function isReadyToPickup(b) {
  return b?.state?.__class__ === 'ProductionFinishedState';
}

function entityHasGoodsInProduct(b) {
  const res = b?.state?.current_product?.product?.resources;
  if (!res || typeof res !== 'object') return false;
  return Object.keys(res).some(k => RESOURCES_LIST.includes(k) && (res[k] ?? 0) > 0);
}

function entityHasGoodsInProductionOption(b) {
  const products = b?.state?.productionOption?.products;
  if (!Array.isArray(products)) return false;
  for (const p of products) {
    // Player goods are under playerResources.resources
    const rr = p?.playerResources?.resources;
    if (rr && Object.keys(rr).some(k => RESOURCES_LIST.includes(k) && (rr[k] ?? 0) > 0)) {
      return true;
    }
  }
  return false;
}

function findCollectableGoodsBuildings() {
  const all = Array.isArray(state.cityEntities) ? state.cityEntities : [];
  return all.filter(b =>
    isReadyToPickup(b) && (entityHasGoodsInProduct(b) || entityHasGoodsInProductionOption(b))
  );
}

function iterFreeSlots(b) {
  const slots = b?.unitSlots || [];
  const out = [];
  for (const s of slots) {
    const unlocked = s.unlocked === true;
    const empty    = (s.unit == null) && (s.unit_id == null || s.unit_id === -1);
    const training = s.is_training === true;
    if (unlocked && empty && !training) {
      // slot index for API: first slot uses 0, others use nr
      const slotIndex = (s.nr == null ? 0 : s.nr);
      out.push(slotIndex);
    }
  }
  return out;
}

function findAnyUnitId(b) {
  for (const s of (b?.unitSlots || [])) {
    if (s.unit?.unitId != null) return s.unit.unitId;
  }
  return null;
}

// Filter the type of quests we want to tackle
function isWantedQuest(q) {
    return q.category === 'events'
  // return q.category === 'events' || q.category === 'allies';
}

function normalizeDesc(s) {
  return (s ?? '')
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')   // é → e, â → a, etc.
    .replace(/[’]/g, "'")             // curly apostrophe → straight
    .replace(/\s+/g, ' ')             // collapse spaces
    .trim();
}

const reRecruitCurrentAge = /^recruter\s+(\d+)\s+unites?\s+de\s+(?:votre\s+age|l'?age\s+en\s+cours)\b/;
const reRecruitPrevAge = /^recruter\s+(\d+)\s+unites?\s+de\s+l'?age\s+precedent\b/;
const reCollectMoney = /^collecter\s+([\d\s]+)\s+pieces\b/;
const reCollectSupplies = /^collecter\s+([\d\s]+)\s+marchandises\b/;
const reDonateTreasury = /^donner\s+([\d\s]+)\s+ressources?\s+a\s+la\s+tresorerie\s+de\s+la\s+guilde\b/;
const reCollectGoods = /^(collecter|obtenir)\s+([\d\s]+)\s+ressources?\b/i;
const reBuildDecorations = /^construire\s+(\d+)\s+decorations?\b/;
const reGoodsProduction = /^dans un batiment de marchandises,?\s*terminer un cycle de production de\s+(5|15|1|4|8)\s+(minutes?|heures?|jour)\s+a\s+(\d+)\s+reprises?/;
const reGoodsProductionAlt = /^terminer un cycle de production de\s+(5|15|1|4|8)\s+(minutes?|heures?|jour)\s+a\s+(\d+)\s+reprises?\s*,?\s*dans un batiment de marchandises\b/;
const reGoodsProductionAlt2 = /^dans un batiment de marchandises,?\s*terminer un cycle de production de\s+(5|15|1|4|8)\s+(minutes?|heures?|jour)\s+(\d+)\s+fois?/
const reSpendForgePoints = /^depenser\s+([\d\s]+)\s+points?\s+forge\b/i;
const reBuildResCurrentAge = /^construire\s+(\d+)\s+batiments?\s+residentiels?\s+de\s+(?:l'?age\s+en\s+cours|votre\s+age)\b/;
const reBuildResPrevAge    = /^construire\s+(\d+)\s+batiments?\s+residentiels?\s+de\s+l'?age\s+precedent\b/;
const reCollectIncidents = /^collecter\s+(\d+)\s+incidents?\b/;
const reVisitFriendsTaverns = /^visiter\s+(\d+)\s+tavernes?\s+des\s+amis\b/;
const reIncreasePopulation = /^augmenter\s+votre\s+population\s+de\s+([\d\s]+)/i;
const reWinBattles = /^(remporter|remportez)\s+(\d+)\s+batailles?\b/;
const reBuildProdCurrentAge = /^construire\s+(\d+)\s+batiments?\s+de\s+production\s+de\s+(?:votre\s+age|l'?age\s+en\s+cours)\b/;
const reBuildProdPrevAge = /^construire\s+(\d+)\s+batiments?\s+de\s+production\s+de\s+l'?age\s+precedent\b/;
const reBuyForgePoints = /^acheter\s+([\d\s]+)\s+points?\s+forge\b/i;
const reFinishGoodsProdCurrentAge = /^terminer\s+(\d+)\s+productions?\s+dans\s+des\s+batiments?\s+de\s+marchandises\s+de\s+(?:votre\s+age|l'?age\s+en\s+cours)\b/;
const reFinishGoodsProdPrevAge = /^terminer\s+(\d+)\s+productions?\s+dans\s+des\s+batiments?\s+de\s+marchandises\s+de\s+l'?age\s+precedent\b/;
const reSpendTavernSilver = /^depenser\s+([\d\s]+)\s+unites?\s+d'?argent\s+de\s+taverne\s+dans\s+la\s+taverne\s+des\s+amis\b/i;
const reBuildMilCurrentAge = /^construire\s+(\d+)\s+batiments?\s+militaires?\s+de\s+(?:l'?age\s+en\s+cours|votre\s+age)\b/;
const reBuildMilPrevAge = /^construire\s+(\d+)\s+batiments?\s+militaires?\s+de\s+l'?age\s+precedent\b/;
const reBuildDecoCurrentAge = /^construire\s+(\d+)\s+decorations?\b\s+de\s+(?:l'?age\s+en\s+cours|votre\s+age)\b/;
const reBuildDecoPrevAge = /^construire\s+(\d+)\s+decorations?\b\s+de\s+l'?age\s+precedent\b/;
const reBuildCulturalCurrentAge = /^construire\s+(\d+)\s+batiments?\s+culturels?\s+de\s+(?:l'?age\s+en\s+cours|votre\s+age)\b/;
const reBuildCulturalPrevAge = /^construire\s+(\d+)\s+batiments?\s+culturels?\s+de\s+l'?age\s+precedent\b/;
const reBuildGoodsFactoryCurrentAge = /^construire\s+(\d+)\s+usines?\s+de\s+marchandises?\s+de\s+(?:l'?age\s+en\s+cours|votre\s+age)\b/;
const reBuildGoodsFactoryPrevAge = /^construire\s+(\d+)\s+usines?\s+de\s+marchandises?\s+de\s+l'?age\s+precedent\b/;
const reBuildGoodsFactoryCurrentAge2 = /^construire\s+(\d+)\s+batiment?\s+de\s+marchandises?\s+de\s+(?:l'?age\s+en\s+cours|votre\s+age)\b/;
const reBuildGoodsFactoryPrevAge2 = /^construire\s+(\d+)\s+batiment?\s+de\s+marchandises?\s+de\s+l'?age\s+precedent\b/;
const reDefeatUnits = /^vaincre\s+(\d+)\s+unit[eé]s?\b/i;
const reWinBattlesNoLoss = /^remporter\s+(\d+)\s+batailles?\s+sans\s+perdre\b/;
const reCollectTavernSilver = /^collecter\s+([\d\s]+)\s+unites?\s+d'?argent\s+de\s+taverne\b/;
const reActivateFriendTavernBoosts  = /^activer\s+([\d\s]+)\s+bonus?\s+dans\s+la\s+taverne\s+des\s+amis\b/i;


const regexHandlers = [
  {
    test  : reRecruitCurrentAge,
    action: async (cond, match) => handleRecruitCurrentAge(cond, Number(match[1])),
  },
  {
    test  : reWinBattlesNoLoss,
    action: async (cond, match) => handleWinBattlesNoLoss(cond, Number(match[1])),
  },
  {
    test  : reCollectTavernSilver,
    action: async (cond, match) => handleCollectTavernSilver(cond, Number(match[1])),
  },
  {
    test  : reDefeatUnits,
    action: async (cond, match) => handleDefeatUnits(cond, Number(match[1])),
  },
  {
    test  : reRecruitPrevAge,
    action: async (cond, match) => handleRecruitPreviousAge(cond, Number(match[1])),
  },
  {
    test  : reFinishGoodsProdCurrentAge,
    action: async (cond, m) => handleFinishGoodsProductionsCurrentAge(cond, Number(m[1] || '0')),
  },
  {
    test  : reFinishGoodsProdPrevAge,
    action: async (cond, m) => handleFinishGoodsProductionsPrevAge(cond, Number(m[1] || '0')),
  },
  {
    test  : reBuildMilCurrentAge,
    action: async (cond, m) => handleBuildMilitaryCurrentAge(cond, Number(m[1] || '0')),
  },
  {
    test  : reBuildMilPrevAge,
    action: async (cond, m) => handleBuildMilitaryPrevAge(cond, Number(m[1] || '0')),
  },
  {
    test  : reBuildDecoCurrentAge,
    action: async (cond, m) => handleBuildDecorationsCurrentAge(cond, Number(m[1] || '0')),
  },
  {
    test  : reBuildDecoPrevAge,
    action: async (cond, m) => handleBuildDecorationsPrevAge(cond, Number(m[1] || '0')),
  },
  {
    test  : reBuildDecorations,
    action: async (cond, match) => handleBuildDecorations(cond, Number(match[1] || '0')),
  },
  {
    test  : reBuildResCurrentAge,
    action: async (cond, m) => handleBuildResidentialCurrentAge(cond, Number(m[1] || '0')),
  },
  {
    test  : reBuildResPrevAge,
    action: async (cond, m) => handleBuildResidentialPrevAge(cond, Number(m[1] || '0')),
  },
  {
    test  : reCollectIncidents,
    action: async (cond, match) => handleCollectIncidents(cond, Number(match[1] || '0')),
  },
  {
    test  : reVisitFriendsTaverns,
    action: async (cond, match) => handleVisitFriendsTaverns(cond, Number(match[1] || '0')),
  },
  {
    test  : reWinBattles,
    action: async (cond, m) => handleWinBattles(cond, Number(m[2] || '0')),
  },
  { 
    test: reBuildProdCurrentAge,
    action: async (cond, m) => handleBuildProductionCurrentAge(cond, Number(m[1] || '0')) 
  },
  { 
    test: reBuildProdPrevAge,
    action: async (cond, m) => handleBuildProductionPrevAge(cond, Number(m[1] || '0')) 
  },
  { 
    test: reBuildCulturalCurrentAge,  
    action: async (cond, m) => handleBuildCulturalCurrentAge(cond,  Number(m[1] || '0')) 
  },
  {
    test: reBuildCulturalPrevAge,
    action: async (cond, m) => handleBuildCulturalPrevAge(cond,     Number(m[1] || '0')) 
  },
  {
    test: reBuildGoodsFactoryCurrentAge,
    action: async (cond, m) => handleBuildGoodsFactoryCurrentAge(cond, Number(m[1] || '0')) 
  },
  {
    test: reBuildGoodsFactoryPrevAge,
    action: async (cond, m) => handleBuildGoodsFactoryPrevAge(cond,    Number(m[1] || '0')) 
  },
  {
    test: reBuildGoodsFactoryCurrentAge2,
    action: async (cond, m) => handleBuildGoodsFactoryCurrentAge(cond, Number(m[1] || '0')) 
  },
  {
    test: reBuildGoodsFactoryPrevAge2,
    action: async (cond, m) => handleBuildGoodsFactoryPrevAge(cond,    Number(m[1] || '0')) 
  },
  {
    test  : reCollectMoney,
    action: async (cond, match) => {
      const rawNum = (match[1] || '').replace(/\s+/g, '');
      const parsed = Number.parseInt(rawNum, 10);
      const target = Number.isFinite(cond.maxProgress) ? cond.maxProgress
                   : Number.isFinite(parsed) ? parsed
                   : 0;
      return handleCollectMoney(cond, target);
    },
  },
  {
    test  : reCollectSupplies,
    action: async (cond, match) => {
      const rawNum = (match[1] || '').replace(/\s+/g, '');
      const parsed = Number.parseInt(rawNum, 10);
      const target = Number.isFinite(cond.maxProgress) ? cond.maxProgress
                   : Number.isFinite(parsed) ? parsed
                   : 0;
      return handleCollectSupplies(cond, target);
    },
  },
  { test: reDonateTreasury,    action: async (cond, m) => {
      const raw = (m[1] || '').replace(/\s+/g, '');
      const parsed = Number.parseInt(raw, 10);
      const target = Number.isFinite(cond.maxProgress) ? cond.maxProgress :
                     Number.isFinite(parsed) ? parsed : 0;
      return handleDonateGuildTreasury(cond, target);
    }
  },
  {
    test  : reCollectGoods,
    action: async (cond, match) => {
      const rawNum = (match[2] || '').replace(/\s+/g, '');
      const parsed = Number.parseInt(rawNum, 10);
      const target = Number.isFinite(cond.maxProgress) ? cond.maxProgress
                   : Number.isFinite(parsed) ? parsed
                   : 0;
      return handleCollectResources(cond, target);
    },
  },
  {
  test  : reGoodsProduction,
  action: async (cond, match) => {
    const num      = Number(match[1]);
    const unit     = match[2];
    const repeats  = Number(match[3]);
    const option   = optionFromDuration(num, unit);
    const target   = Number.isFinite(cond.maxProgress) ? cond.maxProgress : repeats;
    return handleGoodsProduction(cond, option, target);
    },
  },
  {
  test  : reGoodsProductionAlt,
  action: async (cond, match) => {
    const num     = Number(match[1]);
    const unit    = match[2];
    const repeats = Number(match[3]);
    const option  = optionFromDuration(num, unit);
    const target  = Number.isFinite(cond.maxProgress) ? cond.maxProgress : repeats;
    return handleGoodsProduction(cond, option, target);
    },
  },
  {
  test  : reGoodsProductionAlt2,
  action: async (cond, match) => {
    const num     = Number(match[1]);
    const unit    = match[2];
    const repeats = Number(match[3]);
    const option  = optionFromDuration(num, unit);
    const target  = Number.isFinite(cond.maxProgress) ? cond.maxProgress : repeats;
    return handleGoodsProduction(cond, option, target);
    },
  },
  {
  test  : reSpendForgePoints,
  action: async (cond, m) => {
    const raw   = (m[1] || '').replace(/\s+/g, '');
    const want  = Number.parseInt(raw, 10) || 0;
    return handleSpendForgePoints(cond, want);
    },
  },
  {
  test  : reIncreasePopulation,
  action: async (cond, m) => {
    const raw   = (m[1] || '').replace(/\s+/g, '');
    const want  = Number.parseInt(raw, 10) || 0;
    const target = Number.isFinite(cond.maxProgress) ? cond.maxProgress : want;
    return handleIncreasePopulation(cond, target);
    },
  },
  {
  test: reBuyForgePoints,
  action: async (cond, m) => {
    const raw = (m[1] || '').replace(/\s+/g, '');
    const want = Number.parseInt(raw, 10) || Number(cond.maxProgress || 0) || 0;
    return handleBuyForgePoints(cond, want);
    },
  },
  {
  test  : reSpendTavernSilver,
  action: async (cond, m) => {
    const raw = (m[1] || '').replace(/\s+/g, '');
    const need = Number.parseInt(raw, 10) || 0;
    return handleSpendTavernSilver(cond, need);
    },
  },
  {
  test  : reActivateFriendTavernBoosts,
  action: async (cond, m) => {
    const raw = (m[1] || '').replace(/\s+/g, '');
    const need = Number.parseInt(raw, 10) || 2;
    return handleActivateFriendTavernBoosts(cond, need);
    },
  },

  // add more regex handlers here over time
];

function isFulfilled(cond) {
    if (cond?.currentProgress == null || cond?.maxProgress == null) return false;
    return cond.currentProgress >= cond.maxProgress;
}

function isFinishedMoneyEntity(e) {
  return e?.state?.__class__ === 'ProductionFinishedState'
      && e?.state?.current_product?.product?.resources?.money > 0;
}

function isFinishedSuppliesEntity(e) {
  return e?.state?.__class__ === 'ProductionFinishedState'
      && e?.state?.current_product?.product?.resources?.supplies > 0;
}


async function attemptQuest(quest) {
  for (const group of quest.successConditionGroups ?? []) {
    const isOr = group.type === 'or';
    let groupOK = isOr ? false : true;       // AND/none default true, OR default false
    let acted   = false;

    for (const condId of (group.conditionIds ?? [])) {
      const cond = quest.successConditions.find(c => c.id === condId);
      if (!cond) continue;

      cond.questId = quest.id;

      const { ok, acted: didAct } = await dispatchCondition(cond);
      acted ||= didAct;

      if (isOr) {
        groupOK ||= ok;
        if (groupOK) break;                  // one success is enough
      } else {
        groupOK &&= ok;
        if (!groupOK) break;                 // any failure breaks AND
      }
    }
    if (groupOK && acted) return true;      // Only report progress if we acted
  }
  return false;
}


async function dispatchCondition(cond) {
    if (isFulfilled(cond)) return { ok: true, acted: false };

    // 1) Try flag-based handlers first
    for (const flag of (cond.flags ?? [])) {
      const fn = flagHandlers[flag];
      if (fn) {
        const acted = await fn(cond);
        return { ok: acted, acted };
      }
    }

    // 2) If no flags (or none recognized), try regex-based handlers on description
    const desc = normalizeDesc(cond.description);
    for (const { test, action } of regexHandlers) {
      const m = desc.match(test);
      if (m) {
        const acted = await action(cond, m);
        return { ok: acted, acted };
      }
    }

    // Nothing we can do (yet)
    return { ok: false, acted: false };
}


async function collectFinishedQuests() {
    while (true) {
        const q = state.questList.find(q => q.state === 'collectReward');
        if (!q) break;

        const pkt = payloadBuilder.generatePayload('QuestService', 'advanceQuest');
        pkt[0].requestData.push(q.id);
        console.log("collecting a quest")
        await sendCustomRequest(pkt);
        await sleepHuman(1000, 0.6);
    }
}


export async function questMainLoop() {
    if (!Array.isArray(state.questList)) return;

    // 1. collect everything ready now (may enqueue follow-ups)
    await collectFinishedQuests();

    // 2. iterate accepted quests until no more progress is possible
    let progress;
    do {
        console.log("loop running")
        progress = false;

        // fresh snapshot in case getUpdates ran
        const active = state.questList.filter(q => q.state === 'accepted' && isWantedQuest(q))

        for (const quest of active) {
            const doneNow = await attemptQuest(quest);
            if (doneNow) {
                progress = true; // we did something → re-evaluate later
                await sleepHuman(1000, 0.6);
                await collectFinishedQuests();  // may spawn follow-ups
            }
        }
    } while (progress);
    console.log("progress over")
}


async function handlePayCondition(cond) {
    if (isFulfilled(cond)) return true;

    // Check that we have the resources
    const cost = cond.payload?.[0]?.cost?.resources ?? {};
    for (const [res, amt] of Object.entries(cost)) {
        let available = state.inventory?.[res] ?? 0;

        if (res === 'strategy_points') {
        available += state.package_forge_points ?? 0;
        }

        if (available < amt) return false;
    }

    // build packet: [ questId, conditionId, "quest" ]
    const pkt = payloadBuilder.generatePayload('QuestService', 'paySuccessCondition');
    pkt[0].requestData.push(cond.questId, cond.id, 'quest');

    await sendCustomRequest(pkt);
    await sleepHuman(1000, 0.6);
    return true;
}

async function handleNegotiateCondition(cond) {
  const tag = `[Negotiate q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} begin`);

  // First check that there is no ongoing negotiations
  if (state.negotiationUnfinished) {
    const giveUp = payloadBuilder.generatePayload('NegotiationGameService', 'giveUp');
    await sendCustomRequest(giveUp);
    state.negotiationUnfinished = false
    console.log(`${tag} Ongoing negotiation aborted`);
    await sleepHuman(2000, 0.5);
  }
  console.log("Waiting here")
  await sleepHuman(20000, 0.5);
  
  // 1) Start negotiation
  const startPkt = payloadBuilder.generatePayload('QuestService', 'startNegotiation');
  startPkt[0].requestData.push(Number(cond.questId), Number(cond.id), 'quest');
  await sendCustomRequest(startPkt);
  await sleepHuman(1500, 0.5);

  // Parse goods + costs + tries
  const costs = state.negotiationResources
  const goods = Object.keys(costs).sort();
  const goodsCount = goods.length;
  const tries = Math.min(5, Number(state.inventory?.negotiation_game_turn ?? 0) || 5);

  // Load table
  let table = await loadTable(tries, goodsCount);
  if (!table) {
    console.warn(`${tag} missing table ${tries}_${goodsCount}.json`);
  }
  
  const solved = new Map(); // slot -> resourceId
  const banned = new Set(); // resourceId
  const triedBySlot = Array.from({ length: SLOT_COUNT }, () => new Set());

  // Main loop: up to <tries> turns
  for (let turn = 1; turn <= tries; turn++) {
    // If everything already solved, we’re done
    if (solved.size >= SLOT_COUNT) {
      console.log(`${tag} already solved early on turn ${turn}`);
      return true;
    }

    const tableGu = table?.gu;
    const offers = proposeOffers({ solved, banned, triedBySlot, goods, tableGu });

    const needMap = makeNeedMapForTurn(offers, costs);
    if (!invHasQuantities(needMap)) {
      console.warn(`${tag} insufficient goods for turn ${turn}`, needMap);
      // giveUp then exit
      const giveUp = payloadBuilder.generatePayload('NegotiationGameService', 'giveUp');
      await sendCustomRequest(giveUp);
      return false;
    }

    // Submit turn
    const submit = payloadBuilder.generatePayload('NegotiationGameService', 'submitTurn');
    submit[0].requestData.push(offers, turn);
    await sendCustomRequest(submit);
    await sleepHuman(2000, 0.5);


    const turnState = state.negotitionState;
    const slotsResp = Array.isArray(state.negotiationResult) ? state.negotiationResult : [];

    // Update knowledge
    const { resultByPos, anyChange } = applyTurnResults({
      slots: slotsResp,
      solved,
      banned,
      triedBySlot
    });

    // Terminal states
    if (turnState === 'won') {
      console.log(`${tag} victory on turn ${turn}`);
      return true;
    }
    if (turnState === 'out_of_turns') {
      console.warn(`${tag} out of turns; sending giveUp`);
      const giveUp = payloadBuilder.generatePayload('NegotiationGameService', 'giveUp');
      await sendCustomRequest(giveUp);
      return false;
    }

    if (solved.size >= SLOT_COUNT) {
      console.log(`${tag} solved after turn ${turn}`);
      return true;
    }

    // Continue: descend table
    if (table?.r) {
      const code = contCodeFromResults(resultByPos);
      table = table.r?.[code] || null;
    }

    // small human pause
    await sleepHuman(2000, 0.5);
  }

  // If loop ended without 'won', we didn’t solve it
  console.log(`${tag} ended without win (tries exhausted or early exit)`);
  return false;
}

async function handleFightCondition(cond) {
  const tag = `[Fight q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start`);

  // If already fulfilled, nothing to do
  if (isFulfilled(cond)) {
    console.log(`${tag} already fulfilled`);
    return true;
  }

  // Build quest context objects
  const battleType = {
    __class__: "QuestBattleType",
    attackerPlayerId: 0,
    defenderPlayerId: 0,
    type: "quest_battle",
    currentWaveId: 0,
    totalWaves: 0,
    questId: cond.questId,
    conditionId: cond.id,
    armyId: 0,
    questType: "quest",
  };

  const battleTypeSecondWave = {
    __class__: "QuestBattleType",
    attackerPlayerId: state.playerId,
    defenderPlayerId: 0,
    era: state.playerEra, // Add era "era": state.playerEra, it should actually be the era of the most senior attacking unit
    type: "quest_battle",
    currentWaveId: 0,
    totalWaves: 2,
    questId: cond.questId,
    conditionId: cond.id,
    armyId: 0,
    questType: "quest",
  };

  const armyCtx = {
    __class__: "QuestArmyContext",
    battleType: "quest_battle",
    questId: cond.questId,
    conditionId: cond.id,
    questType: "quest",
  };

  // 1) Preview defender
  try {
    const previewPkt = payloadBuilder.generatePayload('BattlefieldService', 'getArmyPreview');
    previewPkt[0].requestData.push(battleType);
    await sendCustomRequest(previewPkt);
  } catch (e) {
    console.warn(`${tag} getArmyPreview failed`, e);
  }

  // 2) Get our army info in this quest context
  try {
    const armyInfoPkt = payloadBuilder.generatePayload('ArmyUnitManagementService', 'getArmyInfo');
    armyInfoPkt[0].requestData.push(armyCtx);
    await sendCustomRequest(armyInfoPkt);
    await sleepHuman(1500, 0.5);
  } catch (e) {
    console.error(`${tag} getArmyInfo failed`, e);
    return false;
  }

  // 3) Choose up to 8 attacker units
  const needed = 8;
  const ids = Array.isArray(state.balistaIdList) ? state.balistaIdList.slice(0, needed) : [];
  if (ids.length < needed) {
    console.log(`${tag} not enough preferred units: have ${ids.length}, need ${needed}`);
    return false;
  }
  console.log(`${tag} attackers: %o`, ids);

   try {
    const tplId = state.templateId
    const unitType = state.preferredUnit || 'balista';
    const unitTypeIds = Array(ids.length).fill(unitType);

    const saveTplPkt = payloadBuilder.generatePayload('ArmyUnitManagementService', 'saveTemplate');
    saveTplPkt[0].requestData.push({
      __class__: "ArmyPoolTemplate",
      id: tplId,
      unitTypeIds
    });

    await sendCustomRequest(saveTplPkt);
  } catch (e) {
    console.warn(`${tag} saveTemplate failed`, e);
  }

  // 4) Update pools with our attackers
  try {
    const updatePoolsPkt = payloadBuilder.generatePayload('ArmyUnitManagementService', 'updatePools');
    updatePoolsPkt[0].requestData.push(
      [
        { __class__: "ArmyPool", units: ids, type: "attacking" },
        { __class__: "ArmyPool", units: [], type: "defending" },
        { __class__: "ArmyPool", units: [], type: "arena_defending" },
      ],
      armyCtx
    );
    await sendCustomRequest(updatePoolsPkt);
  } catch (e) {
    console.error(`${tag} updatePools failed`, e);
    return false;
  }

  // 5) Start the fight (auto = true)
  try {
    const startPkt = payloadBuilder.generatePayload('BattlefieldService', 'startByBattleType');
    startPkt[0].requestData.push(battleType, true);
    await sendCustomRequest(startPkt);
    await sleepHuman(1500, 0.5);
  } catch (e) {
    console.error(`${tag} startByBattleType failed`, e);
    return false;
  }

  // 6) check if second wave is there
  if (state.nextWave && state.lastBattleOutcome) {
    try {
      const wave2Pkt = payloadBuilder.generatePayload('BattlefieldService', 'startSecondWave');
      wave2Pkt[0].requestData.push(battleTypeSecondWave, true);
      await sendCustomRequest(wave2Pkt);
      await sleepHuman(1500, 0.5);
    } catch (e) {
      console.warn(`${tag} startSecondWave failed`, e);
    }
  }

  console.log(`${tag} battle initiated`);
  return true; // we acted
}

async function handleDefeatUnits(cond, count) {
  const tag = `[DefeatUnits q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start. requested=%s`, count);

  // progress bootstrap
  let { current, max } = getCondProgress(cond.questId, cond.id, count ?? 0);
  let remaining = Math.max(0, (max || (count ?? 0)) - current);
  console.log(`${tag} progress current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) {
    console.log(`${tag} already complete. exiting.`);
    return true;
  }

  // Build shield set from protectedPlayers
  const shielded = new Set(
    (state.protectedPlayers ?? [])
      .map(p => Number(p.playerId))
      .filter(id => Number.isFinite(id))
  );

  const me = Number(state.playerId);
  const attackables = (state.neighborsList ?? [])
    .filter(n =>
      n &&
      n.is_neighbor === true &&
      Number(n.player_id) !== me &&
      !n.next_interaction_in &&
      !shielded.has(Number(n.player_id))
    )
    // sort by decreasing rank (largest rank value first)
    .sort((a, b) => Number(b.rank ?? 0) - Number(a.rank ?? 0));

  // stash for later steps of the battle flow
  state.attackableNeighbors = attackables;

  if (!attackables.length) {
    console.log(`${tag} no eligible neighbors to attack.`);
    return false;
  }
  let acted = false;

  for (const nb of attackables) {
    // 1) getArmyInfo (PvP context)
    try {
      const armyInfoPkt = payloadBuilder.generatePayload('ArmyUnitManagementService', 'getArmyInfo');
      armyInfoPkt[0].requestData.push({ __class__: "ArmyContext", battleType: "pvp" });
      await sendCustomRequest(armyInfoPkt);
      await sleepHuman(800, 0.4);
    } catch (e) {
      console.error(`${tag} getArmyInfo failed`, e);
      return false;
    }

    // - state.balistaIdList (preferred unit IDs, HP=10)
    // - state.templateId (first template id if present)
    const needed = 8;
    const ids = Array.isArray(state.balistaIdList) ? state.balistaIdList.slice(0, needed) : [];
    if (ids.length < needed) {
      console.log(`${tag} not enough preferred units; have ${ids.length} need ${needed}.`);
      return false;
    }
    const tplId    = state.templateId;
    const unitType = state.preferredUnit || 'balista';
    const unitTypeIds = Array(ids.length).fill(unitType);

    // 2) saveTemplate
    try {
      const saveTplPkt = payloadBuilder.generatePayload('ArmyUnitManagementService', 'saveTemplate');
      saveTplPkt[0].requestData.push({
        __class__: "ArmyPoolTemplate",
        id: tplId,
        unitTypeIds
      });
      await sendCustomRequest(saveTplPkt);
    } catch (e) {
      console.warn(`${tag} saveTemplate failed (non-fatal)`, e);
    }

    // 3) updatePools (attach our attackers for PvP context)
    try {
      const updatePoolsPkt = payloadBuilder.generatePayload('ArmyUnitManagementService', 'updatePools');
      updatePoolsPkt[0].requestData.push(
        [
          { __class__: "ArmyPool", units: ids, type: "attacking" },
          { __class__: "ArmyPool", units: [],  type: "defending" },
          { __class__: "ArmyPool", units: [],  type: "arena_defending" },
        ],
        { __class__: "ArmyContext", battleType: "pvp" }
      );
      await sendCustomRequest(updatePoolsPkt);
    } catch (e) {
      console.error(`${tag} updatePools failed`, e);
      return false;
    }

    const defenderId = Number(nb.player_id);
    if (!Number.isFinite(defenderId)) continue;

    // startByBattleType (PvP + auto=true)
    try {
      const startPkt = payloadBuilder.generatePayload('BattlefieldService', 'startByBattleType');
      startPkt[0].requestData.push(
        {
          __class__: "PvpBattleType",
          attackerPlayerId: me,
          defenderPlayerId: defenderId,
          type: "pvp",
          currentWaveId: 0,
          totalWaves: 0,
          isRevenge: false
        },
        true
      );
      await sendCustomRequest(startPkt);
      acted = true;
    } catch (e) {
      console.error(`${tag} startByBattleType failed vs ${defenderId}`, e);
      continue; // try next neighbor
    }
    await sleepHuman(1500, 0.5);
    // After battle, refresh city
    try {
      const refresh = payloadBuilder.generatePayload('CityMapService', 'getEntities');
      refresh[0].requestData.push('main');
      await sendCustomRequest(refresh);
    } catch (e) {
      console.warn(`${tag} getEntities(main) failed (non-fatal)`, e);
    }

    // Remove from polivate list (cannot aid after attacking)
    if (Array.isArray(state.polivateList)) {
      state.polivateList = state.polivateList.filter(pid => Number(pid) !== defenderId);
    }

    await sleepHuman(900, 0.5);

    // check progress again
    ({ current, max } = getCondProgress(cond.questId, cond.id, max ?? count ?? 0));
    remaining = Math.max(0, (max || (count ?? 0)) - current);
    console.log(`${tag} fought ${defenderId}. progress ${current}/${max}. remaining=${remaining}`);
    if (remaining <= 0) break;
  }

  console.log(`${tag} end. acted=%s remaining=%s`, acted, remaining);
  return acted;
}

async function handleWinBattlesNoLoss(cond, count) {
  const tag = `[WinBattleStreak q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start. requested=%s`, count);

  // progress bootstrap
  let { current, max } = getCondProgress(cond.questId, cond.id, count ?? 0);
  let remaining = Math.max(0, (max || (count ?? 0)) - current);
  console.log(`${tag} progress current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) {
    console.log(`${tag} already complete. exiting.`);
    return true;
  }

  // Build shield set from protectedPlayers
  const shielded = new Set(
    (state.protectedPlayers ?? [])
      .map(p => Number(p.playerId))
      .filter(id => Number.isFinite(id))
  );

  const me = Number(state.playerId);
  const attackables = (state.neighborsList ?? [])
    .filter(n =>
      n &&
      n.is_neighbor === true &&
      Number(n.player_id) !== me &&
      !n.next_interaction_in &&
      !shielded.has(Number(n.player_id))
    )
    // sort by decreasing rank (largest rank value first)
    .sort((a, b) => Number(b.rank ?? 0) - Number(a.rank ?? 0));

  // stash for later steps of the battle flow
  state.attackableNeighbors = attackables;

  if (!attackables.length) {
    console.log(`${tag} no eligible neighbors to attack.`);
    return false;
  }
  let acted = false;

  for (const nb of attackables) {
    // 1) getArmyInfo (PvP context)
    try {
      const armyInfoPkt = payloadBuilder.generatePayload('ArmyUnitManagementService', 'getArmyInfo');
      armyInfoPkt[0].requestData.push({ __class__: "ArmyContext", battleType: "pvp" });
      await sendCustomRequest(armyInfoPkt);
      await sleepHuman(800, 0.4);
    } catch (e) {
      console.error(`${tag} getArmyInfo failed`, e);
      return false;
    }

    // - state.balistaIdList (preferred unit IDs, HP=10)
    // - state.templateId (first template id if present)
    const needed = 8;
    const ids = Array.isArray(state.balistaIdList) ? state.balistaIdList.slice(0, needed) : [];
    if (ids.length < needed) {
      console.log(`${tag} not enough preferred units; have ${ids.length} need ${needed}.`);
      return false;
    }
    const tplId    = state.templateId;
    const unitType = state.preferredUnit || 'balista';
    const unitTypeIds = Array(ids.length).fill(unitType);

    // 2) saveTemplate
    try {
      const saveTplPkt = payloadBuilder.generatePayload('ArmyUnitManagementService', 'saveTemplate');
      saveTplPkt[0].requestData.push({
        __class__: "ArmyPoolTemplate",
        id: tplId,
        unitTypeIds
      });
      await sendCustomRequest(saveTplPkt);
    } catch (e) {
      console.warn(`${tag} saveTemplate failed (non-fatal)`, e);
    }

    // 3) updatePools (attach our attackers for PvP context)
    try {
      const updatePoolsPkt = payloadBuilder.generatePayload('ArmyUnitManagementService', 'updatePools');
      updatePoolsPkt[0].requestData.push(
        [
          { __class__: "ArmyPool", units: ids, type: "attacking" },
          { __class__: "ArmyPool", units: [],  type: "defending" },
          { __class__: "ArmyPool", units: [],  type: "arena_defending" },
        ],
        { __class__: "ArmyContext", battleType: "pvp" }
      );
      await sendCustomRequest(updatePoolsPkt);
    } catch (e) {
      console.error(`${tag} updatePools failed`, e);
      return false;
    }

    const defenderId = Number(nb.player_id);
    if (!Number.isFinite(defenderId)) continue;

    // startByBattleType (PvP + auto=true)
    try {
      const startPkt = payloadBuilder.generatePayload('BattlefieldService', 'startByBattleType');
      startPkt[0].requestData.push(
        {
          __class__: "PvpBattleType",
          attackerPlayerId: me,
          defenderPlayerId: defenderId,
          type: "pvp",
          currentWaveId: 0,
          totalWaves: 0,
          isRevenge: false
        },
        true
      );
      await sendCustomRequest(startPkt);
      acted = true;
    } catch (e) {
      console.error(`${tag} startByBattleType failed vs ${defenderId}`, e);
      continue; // try next neighbor
    }
    await sleepHuman(1500, 0.5);
    // After battle, refresh city
    try {
      const refresh = payloadBuilder.generatePayload('CityMapService', 'getEntities');
      refresh[0].requestData.push('main');
      await sendCustomRequest(refresh);
    } catch (e) {
      console.warn(`${tag} getEntities(main) failed (non-fatal)`, e);
    }

    // Remove from polivate list (cannot aid after attacking)
    if (Array.isArray(state.polivateList)) {
      state.polivateList = state.polivateList.filter(pid => Number(pid) !== defenderId);
    }

    await sleepHuman(900, 0.5);

    // check progress again
    ({ current, max } = getCondProgress(cond.questId, cond.id, max ?? count ?? 0));
    remaining = Math.max(0, (max || (count ?? 0)) - current);
    console.log(`${tag} fought ${defenderId}. progress ${current}/${max}. remaining=${remaining}`);
    if (remaining <= 0) break;
  }

  console.log(`${tag} end. acted=%s remaining=%s`, acted, remaining);
  return acted;
}

async function handleRecruitCurrentAge(cond, count) {
  const tag = `[RecruitCurrAge q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start. requested count=%s`, count);

  // how many do we still need?
  let { current, max } = getCondProgress(cond.questId, cond.id, count ?? 0);
  let remaining = Math.max(0, (max || (count ?? 0)) - current);
  console.log(`${tag} progress: current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) {
    console.log(`${tag} already complete. exiting.`);
    return true;
  }

  // current-era barracks
  const barracks = (state.cityEntities || []).filter(b => isCurrentEraMilitary(b, state.playerEra));
  console.log(`${tag} cityEntities=%s → current-era barracks=%s`, (state.cityEntities || []).length, barracks.length);
  if (!barracks.length) {
    console.log(`${tag} no current-era barracks found. exiting.`);
    return false;
  }
  console.log(`${tag} barracks ids: %o`, barracks.map(b => ({ id: b.id, entity: b.cityentity_id, state: b.state?.__class__ })));
  
  const collectSources = (state.cityEntities || []).filter(
    b => isCurrentEraMilitary(b, state.playerEra) || isCollectOnlyProducer(b)
  );

  let collected = false;

  // ── Phase 1: collect finished (counts immediately toward quest)
  console.log(`${tag} phase1: collect finished productions if any`);
  for (const b of collectSources) {
    if (remaining <= 0) break;
    if (!isReadyToPickup(b)) continue;

    console.log(`${tag} pickupProduction → buildingId=%s (state=%s)`, b.id, b.state?.__class__);
    const pkt = payloadBuilder.generatePayload('CityProductionService', 'pickupProduction');
    if (!pkt || !pkt[0]) {
      console.warn(`${tag} ERROR: payload template missing for pickupProduction`);
      continue;
    }
    pkt[0].requestData.push([b.id]);

    try {
      await sendCustomRequest(pkt);
      collected = true;
      await sleepHuman(500, 0.3);
    } catch (e) {
      console.error(`${tag} pickupProduction failed for buildingId=%s`, b.id, e);
      continue;
    }

    ({ current, max } = getCondProgress(cond.questId, cond.id, count ?? 0));
    remaining = Math.max(0, (max || (count ?? 0)) - current);
    console.log(`${tag} after pickup: current=%s max=%s remaining=%s`, current, max, remaining);
  }

  if (remaining <= 0) {
    console.log(`${tag} done via pickups. exiting.`);
    return true;
  }

  // ── Phase 2: start trainings, but do NOT wait or claim "acted" (so no loop)
  // We want to start up to min(remaining, number of distinct barracks)
  const neededStarts = Math.min(remaining, barracks.length);
  let started = 0;

  console.log(`${tag} phase2: start training without waiting. neededStarts=%s`, neededStarts);

  // First pass: fill free slots in as many different barracks as possible (one per barrack)
  const noFreeBarracks = [];
  for (const b of barracks) {
    if (started >= neededStarts) break;

    const slots = iterFreeSlots(b);
    if (slots.length > 0) {
      const slotIndex = slots[0];
      console.log(`${tag} startProduction (free slot) → buildingId=%s slotIndex=%s`, b.id, slotIndex);

      const start = payloadBuilder.generatePayload('CityProductionService', 'startProduction');
      if (!start || !start[0]) {
        console.warn(`${tag} ERROR: payload template missing for startProduction`);
        continue;
      }
      start[0].requestData.push(b.id, slotIndex);

      try {
        await sendCustomRequest(start);
        started += 1;
      } catch (e) {
        console.error(`${tag} startProduction failed (free slot) b=%s slot=%s`, b.id, slotIndex, e);
      }
    } else {
      noFreeBarracks.push(b);
    }
  }

  // Second pass: if we still need starts, delete one unit in distinct barracks and start one
  for (const b of noFreeBarracks) {
    if (started >= neededStarts) break;

    const victim = findAnyUnitId(b);
    if (victim == null) {
      console.log(`${tag} no deletable unit in building %s`, b.id);
      continue;
    }

    console.log(`${tag} deleteUnits → unitId=%s (buildingId=%s)`, victim, b.id);
    const del = payloadBuilder.generatePayload('ArmyUnitManagementService', 'deleteUnits');
    if (!del || !del[0]) {
      console.warn(`${tag} ERROR: payload template missing for deleteUnits`);
      continue;
    }
    del[0].requestData.push([victim]);

    try {
      await sendCustomRequest(del);
      await sleepHuman(400, 0.3);
    } catch (e) {
      console.error(`${tag} deleteUnits failed for unitId=%s`, victim, e);
      continue;
    }

    // after deletion, there should be a free slot now
    const slots = iterFreeSlots(b);
    if (!slots.length) {
      console.log(`${tag} still no free slot after deletion for building %s`, b.id);
      continue;
    }
    const slotIndex = slots[0];
    console.log(`${tag} startProduction (post-delete) → buildingId=%s slotIndex=%s`, b.id, slotIndex);

    const start = payloadBuilder.generatePayload('CityProductionService', 'startProduction');
    if (!start || !start[0]) {
      console.warn(`${tag} ERROR: payload template missing for startProduction`);
      continue;
    }
    start[0].requestData.push(b.id, slotIndex);

    try {
      await sendCustomRequest(start);
      started += 1;
    } catch (e) {
      console.error(`${tag} startProduction failed (post-delete) b=%s slot=%s`, b.id, slotIndex, e);
    }
  }

  console.log(`${tag} training started in %s barrack(s). collected=%s`, started, collected);

  // IMPORTANT: If we only started training (no pickups), DO NOT report "acted"
  // so the outer quest loop won't spin again right away.
  // If we collected anything, return true so progress can be re-evaluated.
  return collected;
}

async function handleRecruitPreviousAge(cond, count) {
  console.log(`[Quests] Recruit ${count} unit(s) of *your age* for quest ${cond.questId}, cond ${cond.id} — TODO`);

  const tag = `[RecruitPrevAge q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start. requested count=%s`, count);

  const prevEra = getPreviousEra(state.playerEra);
  console.log(`${tag} playerEra=%s → prevEra=%s`, state.playerEra, prevEra);
  if (!prevEra) {
    console.log(`${tag} abort: could not resolve previous era`);
    return false;
  }

  let { current, max } = getCondProgress(cond.questId, cond.id, count ?? 0);
  let remaining = Math.max(0, (max || (count ?? 0)) - current);
  console.log(`${tag} progress: current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) {
    console.log(`${tag} already complete. exiting.`);
    return true;
  }

  let barracks = (state.cityEntities || []).filter(b => isPrevEraMilitary(b, prevEra));
  console.log(`${tag} cityEntities=%s → prev-era barracks=%s`, (state.cityEntities || []).length, barracks.length);
  if (barracks.length) {
    console.log(`${tag} barracks ids: %o`, barracks.map(b => ({ id: b.id, entity: b.cityentity_id, state: b.state?.__class__ })));
  } else {
    console.log(`${tag} no matching barracks found. exiting.`);
    return false;
  }

  const collectSources = (state.cityEntities || []).filter(
    b => isPrevEraMilitary(b, prevEra) || isCollectOnlyProducer(b)
  );

  let acted = false;

  // 1) collect anything already finished
  console.log(`${tag} phase1: collect finished productions if any`);
  for (const b of collectSources) {
    if (remaining <= 0) break;
    if (!isReadyToPickup(b)) continue;

    console.log(`${tag} pickupProduction → buildingId=%s (state=%s)`, b.id, b.state?.__class__);
    const pkt = payloadBuilder.generatePayload('CityProductionService', 'pickupProduction');
    if (!pkt || !pkt[0]) {
      console.warn(`${tag} ERROR: payload template missing for pickupProduction`);
      continue;
    }
    pkt[0].requestData.push([b.id]);
    try {
      await sendCustomRequest(pkt);
      acted = true;
      await sleepHuman(500, 0.3);
    } catch (e) {
      console.error(`${tag} pickupProduction failed for buildingId=%s`, b.id, e);
      continue;
    }

    ({ current, max } = getCondProgress(cond.questId, cond.id, count ?? 0));
    remaining = Math.max(0, (max || (count ?? 0)) - current);
    console.log(`${tag} after pickup: current=%s max=%s remaining=%s`, current, max, remaining);
  }
  if (remaining <= 0) {
    console.log(`${tag} done via pickups only. exiting.`);
    return acted || true;
  }

  // helper: start->wait->pickup one slot
  const startTrainAndPickup = async (buildingId, slotIndex) => {
    console.log(`${tag} startProduction → buildingId=%s slotIndex=%s`, buildingId, slotIndex);
    const start = payloadBuilder.generatePayload('CityProductionService', 'startProduction');
    if (!start || !start[0]) {
      console.warn(`${tag} ERROR: payload template missing for startProduction`);
      return;
    }
    start[0].requestData.push(buildingId, slotIndex);
    try {
      await sendCustomRequest(start);
      acted = true;
    } catch (e) {
      console.error(`${tag} startProduction failed (b=%s slot=%s)`, buildingId, slotIndex, e);
      return;
    }

    console.log(`${tag} sleeping ~11-12s to allow training...`);
    await sleepBetween(11000, 12000);

    console.log(`${tag} pickupProduction → buildingId=%s`, buildingId);
    const pick = payloadBuilder.generatePayload('CityProductionService', 'pickupProduction');
    if (!pick || !pick[0]) {
      console.warn(`${tag} ERROR: payload template missing for pickupProduction (post-train)`);
      return;
    }
    pick[0].requestData.push([buildingId]);
    try {
      await sendCustomRequest(pick);
      await sleepHuman(500, 0.3);
    } catch (e) {
      console.error(`${tag} pickupProduction (post-train) failed for buildingId=%s`, buildingId, e);
      return;
    }

    const prog = getCondProgress(cond.questId, cond.id, count ?? 0);
    current    = prog.current;
    max        = prog.max;
    remaining  = Math.max(0, (max || (count ?? 0)) - current);
    console.log(`${tag} after train+pickup: current=%s max=%s remaining=%s`, current, max, remaining);
  };

  // 2) train in free slots
  console.log(`${tag} phase2: training in free slots`);
  const freeJobs = [];
  for (const b of barracks) {
    const slots = iterFreeSlots(b);
    if (slots.length) {
      console.log(`${tag} building %s free slots: %o`, b.id, slots);
      for (const idx of slots) freeJobs.push({ buildingId: b.id, slotIndex: idx });
    } else {
      console.log(`${tag} building %s has no free slots`, b.id);
    }
  }
  console.log(`${tag} total freeJobs=%s`, freeJobs.length);

  for (const job of freeJobs) {
    if (remaining <= 0) break;
    await startTrainAndPickup(job.buildingId, job.slotIndex);
  }
  if (remaining <= 0) {
    console.log(`${tag} done after training in free slots. exiting.`);
    return true;
  }

  // 3) delete + retrain loop (bounded)
  console.log(`${tag} phase3: delete one unit then train (bounded attempts)`);
  for (let attempts = 0; attempts < 5 && remaining > 0; attempts++) {
    console.log(`${tag} delete attempt #%s (remaining=%s)`, attempts + 1, remaining);

    let victim = null;
    let victimB = null;
    for (const b of barracks) {
      const unitId = findAnyUnitId(b);
      if (unitId != null) { victim = unitId; victimB = b; break; }
    }
    if (victim == null) {
      console.log(`${tag} no unit found to delete in prev-era barracks. stopping delete loop.`);
      break;
    }

    console.log(`${tag} deleteUnits → unitId=%s (buildingId=%s)`, victim, victimB?.id);
    const del = payloadBuilder.generatePayload('ArmyUnitManagementService', 'deleteUnits');
    if (!del || !del[0]) {
      console.warn(`${tag} ERROR: payload template missing for deleteUnits`);
      break;
    }
    del[0].requestData.push([victim]);
    try {
      await sendCustomRequest(del);
      acted = true;
      await sleepHuman(600, 0.4);
    } catch (e) {
      console.error(`${tag} deleteUnits failed for unitId=%s`, victim, e);
      continue;
    }

    const slots = iterFreeSlots(victimB);
    console.log(`${tag} after delete, building %s free slots now: %o`, victimB?.id, slots);
    if (slots.length === 0) {
      console.log(`${tag} still no free slot after delete, continuing...`);
      continue;
    }

    await startTrainAndPickup(victimB.id, slots[0]);
  }

  console.log(`${tag} end. acted=%s remaining=%s`, acted, remaining);
  return acted;
}

async function handleCollectMoney(cond, target) {
  const tag = `[CollectMoney q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start. target=%s`, target);

  let { current, max } = getCondProgress(cond.questId, cond.id, target ?? 0);
  const effectiveMax   = Number.isFinite(max) && max > 0 ? max : (target ?? 0);
  let remaining        = Math.max(0, effectiveMax - (current ?? 0));
  console.log(`${tag} progress: current=%s max=%s remaining=%s`, current, effectiveMax, remaining);
  if (remaining <= 0) return true;

  const sources = (state.cityEntities || []).filter(isFinishedMoneyEntity);
  console.log(`${tag} finished money sources: %s`, sources.length);
  if (!sources.length) return false;

  let acted = false;

  for (const b of sources) {
    if (remaining <= 0) break;

    const before = getCondProgress(cond.questId, cond.id, effectiveMax).current ?? 0;

    const pkt = payloadBuilder.generatePayload('CityProductionService', 'pickupProduction');
    if (!pkt || !pkt[0]) {
      console.warn(`${tag} payload template missing for pickupProduction`);
      continue;
    }
    pkt[0].requestData.push([b.id]);

    try {
      console.log(`${tag} pickupProduction → buildingId=%s (money=%s)`,
        b.id, b?.state?.current_product?.product?.resources?.money);
      await sendCustomRequest(pkt);
      await sleepHuman(1000, 0.6);
    } catch (e) {
      console.error(`${tag} pickup failed for bId=%s`, b.id, e);
      continue;
    }

    const after = getCondProgress(cond.questId, cond.id, effectiveMax).current ?? before;
    if (after > before) {
      acted = true;
      remaining = Math.max(0, effectiveMax - after);
      console.log(`${tag} progress advanced: ${before} → ${after} (remaining=${remaining})`);
    } else {
      console.log(`${tag} no progress change after pickup`);
    }
  }

  console.log(`${tag} end. acted=%s remaining=%s`, acted, remaining);
  return acted;
}

async function handleCollectSupplies(cond, target) {
  const tag = `[CollectSupplies q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start. target=%s`, target);

  let { current, max } = getCondProgress(cond.questId, cond.id, target ?? 0);
  const effectiveMax   = Number.isFinite(max) && max > 0 ? max : (target ?? 0);
  let remaining        = Math.max(0, effectiveMax - (current ?? 0));
  console.log(`${tag} progress: current=%s max=%s remaining=%s`, current, effectiveMax, remaining);
  if (remaining <= 0) return true;

  const sources = (state.cityEntities || []).filter(isFinishedSuppliesEntity);
  console.log(`${tag} finished supplies sources: %s`, sources.length);
  if (!sources.length) return false;

  let acted = false;

  for (const b of sources) {
    if (remaining <= 0) break;

    const before = getCondProgress(cond.questId, cond.id, effectiveMax).current ?? 0;

    const pkt = payloadBuilder.generatePayload('CityProductionService', 'pickupProduction');
    if (!pkt || !pkt[0]) {
      console.warn(`${tag} payload template missing for pickupProduction`);
      continue;
    }
    pkt[0].requestData.push([b.id]);

    try {
      console.log(`${tag} pickupProduction → buildingId=%s (supplies=%s)`,
        b.id, b?.state?.current_product?.product?.resources?.supplies);
      await sendCustomRequest(pkt);
      await sleepHuman(1000, 0.6);
    } catch (e) {
      console.error(`${tag} pickup failed for bId=%s`, b.id, e);
      continue;
    }

    const after = getCondProgress(cond.questId, cond.id, effectiveMax).current ?? before;
    if (after > before) {
      acted = true;
      remaining = Math.max(0, effectiveMax - after);
      console.log(`${tag} progress advanced: ${before} → ${after} (remaining=${remaining})`);
    } else {
      console.log(`${tag} no progress change after pickup`);
    }
  }

  console.log(`${tag} end. acted=%s remaining=%s`, acted, remaining);
  return acted;
}

async function handleDonateGuildTreasury(cond, target) {
  const tag = `[DonateTreasury q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start. target=%s`, target);

  let { current, max } = getCondProgress(cond.questId, cond.id, target ?? 0);
  const effectiveMax   = Number.isFinite(max) && max > 0 ? max : (target ?? 0);
  let remaining        = Math.max(0, (effectiveMax - (current ?? 0)));
  console.log(`${tag} progress: current=%s max=%s remaining=%s`, current, effectiveMax, remaining);
  if (remaining <= 0) return true;

  try {
    const own = payloadBuilder.generatePayload('ClanService', 'getOwnClanData');
    await sendCustomRequest(own);
    await sleepBetween(1000, 2000);

    const bag = payloadBuilder.generatePayload('ClanService', 'getTreasuryBag');
    await sendCustomRequest(bag);
    await sleepBetween(500, 2000);
  } catch (e) {
    console.warn(`${tag} preflight clan calls failed (continuing anyway):`, e);
  }

  const goods = (RESOURCES_LIST || [])
    .map(name => ({ name, qty: state.inventory?.[name] ?? 0 }))
    .filter(g => g.qty > 0)
    .sort((a, b) => b.qty - a.qty);

  console.log(`${tag} candidate goods: %o`, goods.map(g => ({ [g.name]: g.qty })).slice(0, 10));
  if (!goods.length) return false;

  let acted = false;

  for (const g of goods) {
    if (remaining <= 0) break;

    const donateAmt = Math.min(g.qty, remaining);
    if (donateAmt <= 0) continue;

    const pkt = payloadBuilder.generatePayload('ClanService', 'donateTreasury');
    if (!pkt || !pkt[0]) {
      console.warn(`${tag} payload template missing for donateTreasury`);
      break;
    }

    pkt[0].requestData.push(
      { __class__: 'Resources', resources: { [g.name]: donateAmt } },
      null,
      { __enum__: 'ResourceBagType', value: 'ClanMain' }
    );

    console.log(`${tag} donate → %s x %s`, donateAmt, g.name);

    try {
      await sendCustomRequest(pkt);
      acted = true;
      await sleepHuman(300, 0.25);
    } catch (e) {
      console.error(`${tag} donation failed for %s x %s`, g.name, donateAmt, e);
      continue;
    }

    // refresh progress after each donation
    const p2 = getCondProgress(cond.questId, cond.id, effectiveMax);
    current   = p2.current ?? current;
    remaining = Math.max(0, effectiveMax - current);
    console.log(`${tag} after donate: current=%s remaining=%s`, current, remaining);
  }

  console.log(`${tag} end. acted=%s remaining=%s`, acted, remaining);
  return acted;
}

async function handleCollectResources(cond, target) {
  const tag = `[CollectGoods q=${cond.questId} c=${cond.id}]`;
  const targetCount = Number.isFinite(target) ? target : 0;
  console.log(`${tag} start target=%s`, targetCount);

  // Helper to read progress safely
  const progress = () => getCondProgress(cond.questId, cond.id, targetCount);
  let { current, max } = progress();
  let remaining = Math.max(0, (max || targetCount) - current);
  console.log(`${tag} progress current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) return true;

  // ============== STEP 1: PICKUP finished producers of goods ==============
  const goodsBuildings = findCollectableGoodsBuildings();
  console.log(`${tag} step1: collectable goods buildings: %o`, goodsBuildings.map(b => ({id:b.id, type:b.type})));

  for (const b of goodsBuildings) {
    if (remaining <= 0) break;
    const pkt = payloadBuilder.generatePayload('CityProductionService', 'pickupProduction');
    if (!pkt?.[0]) continue;
    pkt[0].requestData.push([b.id]);

    try {
      await sendCustomRequest(pkt);
      await sleepHuman(1000, 0.5);
      ({ current, max } = progress());
      remaining = Math.max(0, (max || targetCount) - current);
      console.log(`${tag} after pickup building=%s → current=%s remaining=%s`, b.id, current, remaining);
    } catch (e) {
      console.warn(`${tag} pickup failed for building=%s`, b.id, e);
    }
  }
  if (remaining <= 0) return true;

  // ============== STEP 2: CASTLE REWARDS (daily points + daily reward) ==============
  let castleActed = false;
  try {
    if (state.currentTime > state.castlePointsCollectionTime) {
      const p1 = payloadBuilder.generatePayload('CastleSystemService', 'collectDailyPoints');
      if (p1?.[0]) {
        await sendCustomRequest(p1);
        castleActed = true;
        console.log(`${tag} collected Castle Daily Points`);
        await sleepBetween(500, 950);
      }
    }
    if (state.currentTime > state.castleRewardCollectionTime) {
      const p2 = payloadBuilder.generatePayload('CastleSystemService', 'collectDailyReward');
      if (p2?.[0]) {
        await sendCustomRequest(p2);
        castleActed = true;
        console.log(`${tag} collected Castle Daily Reward`);
        await sleepBetween(500, 750);
      }
    }
  } catch (e) {
    console.warn(`${tag} castle collect failed`, e);
  }
  if (castleActed) {
    ({ current, max } = progress());
    remaining = Math.max(0, (max || targetCount) - current);
    console.log(`${tag} after castle collect → current=%s remaining=%s`, current, remaining);
    if (remaining <= 0) return true;
  }

  // ============== STEP 3: MARKET TRADES ==============
  // Pull trade offers
  try {
    const get = payloadBuilder.generatePayload('TradeService', 'getTradeOffers');
    if (get?.[0]) {
      await sendCustomRequest(get);
      await sleepHuman(400, 0.4);
    }
  } catch (e) {
    console.warn(`${tag} getTradeOffers failed`, e);
  }

  const offers = Array.isArray(state.tradeOffers) ? state.tradeOffers : [];
  console.log(`${tag} trade offers loaded=${offers.length}`);

  // Filter: need is affordable, sp >=1, id>0, offer>=need, offer>=20, need<100
  const sp = state.inventory?.strategy_points ?? 0;
  if (sp < 1) {
    console.log(`${tag} skip trades: not enough strategy_points`);
    return false;
  }

  const eligible = offers.filter(o => {
    if (!o?.id || o.id <= 0) return false;
    const offerVal = o?.offer?.value ?? 0;
    const needVal  = o?.need?.value ?? 0;
    const needId   = o?.need?.good_id;
    const haveNeed = (state.inventory?.[needId] ?? 0);

    const offerGoodId = o?.offer?.good_id;
    const isGoodsOffer = RESOURCES_LIST.includes(offerGoodId) && RESOURCES_LIST.includes(needId);

    return isGoodsOffer
      && offerVal >= 20
      && needVal < 100
      && offerVal >= needVal
      && haveNeed >= needVal;
  });

  // Sort by best ratio first (offer/need), then biggest offer
  eligible.sort((a, b) => {
    const rA = (a.offer.value || 0) / Math.max(1, a.need.value || 0);
    const rB = (b.offer.value || 0) / Math.max(1, b.need.value || 0);
    if (rB !== rA) return rB - rA;
    return (b.offer.value || 0) - (a.offer.value || 0);
  });

  console.log(`${tag} eligible trades=${eligible.length}`);

  let traded = false;
  for (const off of eligible) {
    if (remaining <= 0) break;
    if ((state.inventory?.strategy_points ?? 0) < 1) {
      console.log(`${tag} out of strategy_points while trading`);
      break;
    }

    const accept = payloadBuilder.generatePayload('TradeService', 'acceptOfferById');
    if (!accept?.[0]) continue;

    accept[0].requestData.push(off.id);

    try {
      await sendCustomRequest(accept);
      traded = true;
      await sleepHuman(1800, 0.5);

      ({ current, max } = progress());
      remaining = Math.max(0, (max || targetCount) - current);
      console.log(`${tag} accepted trade id=%s → current=%s remaining=%s`, off.id, current, remaining);
    } catch (e) {
      console.warn(`${tag} acceptOfferById failed id=%s`, off.id, e);
    }
  }

  return traded;
}

async function handleBuildDecorations(cond, count) {
  const tag = `[BuildDecor q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start. requested=%s`, count);

  // remaining needed
  let current = Number(cond.currentProgress || 0);
  let max     = Number(cond.maxProgress ?? count ?? 0);
  let need    = Math.max(0, max - current);
  console.log(`${tag} progress current=%s max=%s need=%s`, current, max, need);
  if (need <= 0) return true;

  const DECOR_ID = 'D_StoneAge_Rockformation';

  // Load footprint (w,h)
  const footprints = await loadFootprints();
  const fp = footprints[DECOR_ID];
  if (!fp) {
    console.warn(`${tag} missing footprint for ${DECOR_ID}. Add it to building_footprints.json.`);
    return false;
  }
  const w = fp.x, h = fp.y;

  // Find the first spot (does NOT need to be next to street)
  const spot = await findFirstFreeSpotForFootprint(state, w, h);
  if (!spot) {
    console.log(`${tag} no free ${w}x${h} spot found. Try clearing space first.`);
    return false;
  }
  console.log(`${tag} using spot at x=${spot.x}, y=${spot.y} (size ${w}x${h})`);

  let acted = false;

  // Loop: place → wait → remove, then re-check progress
  for (let i = 0; i < need; i++) {
    // Allocate construction id
    const cid = state.nextConstructionID++;


    // placeBuilding
    const placePkt = payloadBuilder.generatePayload('CityMapService', 'placeBuilding');
    if (!placePkt || !placePkt[0]) {
      console.warn(`${tag} payloadBuilder missing CityMapService.placeBuilding`);
      return acted;
    }

    const now = Math.floor(state.currentTime ?? Date.now());

    const placeEntity = {
      "__class__": "CityMapEntity",
      "id": cid,
      "player_id": 0,
      "cityentity_id": DECOR_ID,
      "type": "decoration",
      "x": spot.x,
      "y": spot.y,
      "connected": 1,
      "state": {
        "__class__": "ConstructionState",
        "next_state_transition_in": 2,
        "next_state_transition_at": now,
        "invested_forge_points": 0,
        "forge_points_for_level_up": 0,
        "pausedAt": 0,
        "socialInteractionStartedAt": 0,
        "decaysAt": 0,
        "collections": 0,
        "timeReductionsUsed": 0
      },
      "level": 0,
      "max_level": 0,
      "bonuses": []
    };

    placePkt[0].requestData.push(placeEntity);

    try {
      await sendCustomRequest(placePkt);
      console.log(`${tag} placing ${DECOR_ID} (c=${cid}) at ${spot.x},${spot.y}`);
      acted = true;
    } catch (e) {
      console.error(`${tag} placeBuilding failed for c=${cid}`, e);
      break;
    }

    // tiny wait so the server registers placement
    await sleepBetween(1000, 2200);

    // removeBuilding
    const remPkt = payloadBuilder.generatePayload('CityMapService', 'removeBuilding');
    if (!remPkt || !remPkt[0]) {
      console.warn(`${tag} payloadBuilder missing CityMapService.removeBuilding`);
      return acted;
    }
    remPkt[0].requestData.push(cid);

    try {
      console.log(`${tag} removing c=${cid}`);
      await sendCustomRequest(remPkt);
    } catch (e) {
      console.error(`${tag} removeBuilding failed for c=${cid}`, e);
      // continue anyway; worst case the spot is now occupied (but we planned to reuse same spot)
    }

    await sleepHuman(1500, 0.5);

    // Recompute remaining from live state (response handler should refresh questList)
    const prog = getCondProgress(cond.questId, cond.id, max);
    current    = prog.current;
    max        = prog.max;
    const remaining = Math.max(0, max - current);
    console.log(`${tag} after iteration ${i+1}: current=${current} / ${max} remaining=${remaining}`);
    await sleepHuman(1500, 0.5);
    if (remaining <= 0) break;
  }

  // We acted (placed at least once), let the main loop re-check quest progress
  return acted;
}

async function handleGoodsProduction(cond, optionIndex, targetRepeats) {
  const tag = `[GoodsProd q=${cond.questId} c=${cond.id}]`;
  if (!Number.isFinite(optionIndex) || optionIndex < 1 || optionIndex > 6) {
    console.warn(`${tag} invalid optionIndex`, optionIndex);
    return false;
  }

  // How many cycles still needed?
  let current = Number(cond.currentProgress || 0);
  let max     = Number(cond.maxProgress ?? targetRepeats ?? 0);
  let remaining = Math.max(0, max - current);
  console.log(`${tag} option=${optionIndex} progress current=${current} max=${max} remaining=${remaining}`);
  if (remaining <= 0) return true;

  // 1) Collect finished productions first (these count immediately)
  const finished = (state.cityEntities || []).filter(
    b => b.type === 'production' && b.state?.__class__ === 'ProductionFinishedState'
  );

  let collected = false;

  for (const b of finished) {
    if (remaining <= 0) break;

    const pkt = payloadBuilder.generatePayload('CityProductionService', 'pickupProduction');
    if (!pkt || !pkt[0]) {
      console.warn(`${tag} payloadBuilder missing CityProductionService.pickupProduction`);
      break;
    }
    pkt[0].requestData.push([b.id]);

    try {
      console.log(`${tag} pickupProduction buildingId=${b.id}`);
      await sendCustomRequest(pkt);
      await sleepHuman(850, 0.5);
    } catch (e) {
      console.error(`${tag} pickupProduction failed for buildingId=${b.id}`, e);
      continue;
    }

    // refresh progress from state if you have a helper; otherwise decrement safely
    if (typeof getCondProgress === 'function') {
      const prog = getCondProgress(cond.questId, cond.id, max);
      current    = prog.current;
      max        = prog.max;
      remaining  = Math.max(0, max - current);
    } else {
      remaining = Math.max(0, remaining - 1);
    }
    console.log(`${tag} after pickup: current=${current} max=${max} remaining=${remaining}`);
  }
  if (remaining <= 0) return true; // we acted (collected), progress should be re-evaluated

  // 2) Start productions on idle buildings (does NOT count yet → return false if we only start)
  const idle = (state.cityEntities || []).filter(
    b => b.type === 'production' && b.state?.__class__ === 'IdleState'
  );

  let started = 0;
  for (const b of idle) {
    if (started >= remaining) break;

    const startPkt = payloadBuilder.generatePayload('CityProductionService', 'startProduction');
    if (!startPkt || !startPkt[0]) {
      console.warn(`${tag} payloadBuilder missing CityProductionService.startProduction`);
      break;
    }
    startPkt[0].requestData.push(b.id, optionIndex);

    try {
      console.log(`${tag} startProduction buildingId=${b.id} option=${optionIndex}`);
      await sendCustomRequest(startPkt);
      started += 1;
      await sleepHuman(600, 0.25);
    } catch (e) {
      console.error(`${tag} startProduction failed for buildingId=${b.id}`, e);
      continue;
    }
  }

  console.log(`${tag} collected=${collected} started=${started} stillNeeded=${Math.max(0, remaining - started)}`);

  // Return true only if we collected something (progress changed).
  // If we only started productions, return false so the main loop doesn’t spin.
  return collected;
}

async function handleSpendForgePoints(cond, parsedTarget) {
  const tag = `[SpendFP q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start; parsedTarget=%s`, parsedTarget);

  // how many we still need to spend
  const current = Number(cond.currentProgress || 0);
  const max     = Number.isFinite(cond.maxProgress) ? cond.maxProgress : (parsedTarget || 0);
  let need      = Math.max(0, max - current);
  console.log(`${tag} progress current=%s max=%s need=%s`, current, max, need);
  if (need <= 0) return true;

  // Do we have enough FP to complete the quest in one go?
  let fpInventory = (state.inventory?.strategy_points ?? 0) + (state.package_forge_points ?? 0);
  if (fpInventory < need) {
    console.log(`${tag} not enough FP in inventory (%s) for need=%s`, fpInventory, need);
    return false;
  }

  let acted = false;

  const tryOneNeighborBatch = async () => {
    const beforeLen = state.greatBuildingInvestList.length;

    // Pull next neighbor’s GB overview (your builder/response uses state.userWithGbList internally)
    const ov = payloadBuilder.generatePayload('GreatBuildingsService', 'getOtherPlayerOverview');
    await sendCustomRequest(ov);
    await sleepHuman(1000, 0.5);

    const batch = state.greatBuildingInvestList.slice(beforeLen);
    if (!batch.length) {
      console.log(`${tag} overview returned no GBs for this neighbor`);
      return false;
    }

    state.greatBuildingShortlist.length = 0;

    for (const gb of batch) {
      state.currentGbCheckId       = gb.gb_id;
      state.currentGbCheckOwnerId  = gb.gb_owner_id;

      const getC = payloadBuilder.generatePayload('GreatBuildingsService', 'getConstruction');
      getC[0].requestData.push(gb.gb_id, gb.gb_owner_id);
      await sendCustomRequest(getC);

      // Push so your response handlers can prune this if disconnected, etc.
      state.greatBuildingShortlist.push(gb);

      const conn = payloadBuilder.generatePayload('OtherPlayerService', 'getOtherPlayerCityMapEntity');
      conn[0].requestData.push(gb.gb_id, gb.gb_owner_id);
      await sendCustomRequest(conn);

      await sleepHuman(1350, 0.5);
    }

    // Pick a connected GB with enough room to spend `need`
    const shortlist = state.greatBuildingShortlist || [];
    const candidate = shortlist.find(g => {
      const left = (g.gb_max_progress ?? 0) - (g.gb_progress ?? 0);
      return left >= need;
    });

    if (!candidate) {
      console.log(`${tag} no suitable GB in this neighbor batch (room < need)`);
      return false;
    }

    const left    = (candidate.gb_max_progress ?? 0) - (candidate.gb_progress ?? 0);
    const invest  = Math.min(need, left, fpInventory);
    if (invest <= 0) return false;

    console.log(`${tag} investing %s FP into GB=%s (owner=%s, level=%s, left=%s)`,
      invest, candidate.gb_id, candidate.gb_owner_id, candidate.gb_level, left);

    const pay = payloadBuilder.generatePayload('GreatBuildingsService', 'contributeForgePoints');
    pay[0].requestData.push(
      candidate.gb_id,
      candidate.gb_owner_id,
      candidate.gb_level,
      invest,
      false
    );
    await sendCustomRequest(pay);
    await sleepHuman(450, 0.6);

    fpInventory -= invest;
    need        -= invest;
    acted        = true;

    return true;
  };

  let guard = 10;
  while (need > 0 && guard-- > 0) {
    const ok = await tryOneNeighborBatch();
    if (!ok) {
      if (!(state.userWithGbList?.length > 0)) break;
    } else {
      if (need > 0 && !(state.userWithGbList?.length > 0)) break;
    }
  }

  console.log(`${tag} done. acted=%s`, acted);
  return acted;
}

async function handleBuildCityEntityGeneric(cond, count, def) {
  const tag = `[BuildRes q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start`);

  // remaining needed
  let current = Number(cond.currentProgress || 0);
  let max     = Number(cond.maxProgress ?? count ?? 0);
  let need    = Math.max(0, max - current);
  console.log(`${tag} progress current=%s max=%s need=%s`, current, max, need);
  if (need <= 0) return true;

  const footprints = await loadFootprints();
  const fp = footprints[def.id];
  if (!fp) {
    console.warn(`${tag} missing footprint for %s — add to building_footprints.json`, def.id);
    return false;
  }
  const w = fp.x, h = fp.y;

  // find any free spot (connected NOT required)
  const spot = await findFirstFreeSpotForFootprint(state, w, h);
  if (!spot) {
    console.log(`${tag} no free ${w}x${h} spot found.`);
    return false;
  }
  console.log(`${tag} using spot x=%s y=%s size=%sx%s`, spot.x, spot.y, w, h);

  // use seconds; if state.currentTime is already seconds, keep it
  const now = Math.floor(state.currentTime ?? Date.now());

  let acted = false;

  for (let i = 0; i < need; i++) {
    const cid   = state.nextConstructionID++;
    const nextAt = now + (def.buildSec || 0);

    // place
    const placePkt = payloadBuilder.generatePayload('CityMapService', 'placeBuilding');
    if (!placePkt || !placePkt[0]) {
      console.warn(`${tag} payloadBuilder missing CityMapService.placeBuilding`);
      return acted;
    }
    placePkt[0].requestData.push({
      "__class__": "CityMapEntity",
      "id": cid,
      "player_id": 0,
      "cityentity_id": def.id,
      "type": "residential",
      "x": spot.x,
      "y": spot.y,
      "connected": 1,
      "state": {
        "__class__": "ConstructionState",
        "next_state_transition_in": def.buildSec || 0,
        "next_state_transition_at": nextAt,
        "invested_forge_points": 0,
        "forge_points_for_level_up": 0,
        "pausedAt": 0,
        "socialInteractionStartedAt": 0,
        "decaysAt": 0,
        "collections": 0,
        "timeReductionsUsed": 0
      },
      "level": 0,
      "max_level": 0,
      "bonuses": []
    });

    try {
      console.log(`${tag} placing %s (id=%s) at %s,%s`, def.id, cid, spot.x, spot.y);
      await sendCustomRequest(placePkt);
      acted = true;
    } catch (e) {
      console.error(`${tag} placeBuilding failed id=%s`, cid, e);
      break;
    }

    // brief pause so placement is registered
    await sleepBetween(800, 1700);

    // remove
    const remPkt = payloadBuilder.generatePayload('CityMapService', 'removeBuilding');
    if (!remPkt || !remPkt[0]) {
      console.warn(`${tag} payloadBuilder missing CityMapService.removeBuilding`);
      return acted;
    }
    remPkt[0].requestData.push(cid);

    try {
      console.log(`${tag} removing id=%s`, cid);
      await sendCustomRequest(remPkt);
    } catch (e) {
      console.error(`${tag} removeBuilding failed id=%s`, cid, e);
      // continue; if it sticks around, we still likely got quest credit for "build"
    }

    await sleepHuman(500, 0.4);

    // refresh progress
    const prog = getCondProgress(cond.questId, cond.id, max);
    current    = prog.current;
    max        = prog.max;
    const remaining = Math.max(0, max - current);
    console.log(`${tag} after iter ${i+1}: current=${current}/${max} remaining=${remaining}`);
    if (remaining <= 0) break;

    // small jitter
    await sleepHuman(700, 0.4);
  }

  return acted;
}

async function handleBuildResidentialCurrentAge(cond, count) {
  const era = state.playerEra;
  const def = RESIDENTIAL_BUILD_BY_ERA[era];
  if (!def) {
    console.warn('[BuildRes] No mapping for current era:', era);
    return false;
  }
  return handleBuildCityEntityGeneric(cond, count, def);
}

async function handleBuildResidentialPrevAge(cond, count) {
  const prevEra = getPreviousEra(state.playerEra);
  if (!prevEra) return false;
  const def = RESIDENTIAL_BUILD_BY_ERA[prevEra];
  if (!def) {
    console.warn('[BuildRes] No mapping for previous era:', prevEra);
    return false;
  }
  return handleBuildCityEntityGeneric(cond, count, def);
}

async function handleBuildProductionCurrentAge(cond, count) {
  const era = state.playerEra;
  const def = PRODUCTION_BUILD_BY_ERA[era];
  if (!def) {
    console.warn('[BuildProd] No mapping for current era:', era);
    return false;
  }
  return handleBuildCityEntityGeneric(cond, count, def);
}

async function handleBuildProductionPrevAge(cond, count) {
  const prev = getPreviousEra(state.playerEra);
  if (!prev) return false;
  const def = PRODUCTION_BUILD_BY_ERA[prev];
  if (!def) {
    console.warn('[BuildProd] No mapping for previous era:', prev);
    return false;
  }
  return handleBuildCityEntityGeneric(cond, count, def);
}

async function handleBuildMilitaryCurrentAge(cond, count) {
  const era = state.playerEra;
  const def = MILITARY_BUILD_BY_ERA[era];
  if (!def) {
    console.warn('[BuildProd] No mapping for current era:', era);
    return false;
  }
  return handleBuildCityEntityGeneric(cond, count, def);
}

async function handleBuildMilitaryPrevAge(cond, count) {
  const prev = getPreviousEra(state.playerEra);
  if (!prev) return false;
  const def = MILITARY_BUILD_BY_ERA[prev];
  if (!def) {
    console.warn('[BuildProd] No mapping for previous era:', prev);
    return false;
  }
  return handleBuildCityEntityGeneric(cond, count, def);
}

async function handleBuildDecorationsCurrentAge(cond, count) {
  const era = state.playerEra;
  const def = DECORATION_BUILD_BY_ERA[era];
  if (!def) {
    console.warn('[BuildDeco] No mapping for current era:', era);
    return false;
  }
  return handleBuildCityEntityGeneric(cond, count, def);
}

async function handleBuildDecorationsPrevAge(cond, count) {
  const prev = getPreviousEra(state.playerEra);
  if (!prev) return false;
  const def = DECORATION_BUILD_BY_ERA[prev];
  if (!def) {
    console.warn('[BuildDeco] No mapping for previous era:', prev);
    return false;
  }
  return handleBuildCityEntityGeneric(cond, count, def);
}

async function handleBuildCulturalCurrentAge(cond, count) {
  const era = state.playerEra;
  const def = CULTURAL_BUILD_BY_ERA[era];
  if (!def) {
    console.warn('[BuildCultural] No mapping for current era:', era);
    return false;
  }
  return handleBuildCityEntityGeneric(cond, count, def);
}

async function handleBuildCulturalPrevAge(cond, count) {
  const prev = getPreviousEra(state.playerEra);
  if (!prev) return false;
  const def = CULTURAL_BUILD_BY_ERA[prev];
  if (!def) {
    console.warn('[BuildCultural] No mapping for previous era:', prev);
    return false;
  }
  return handleBuildCityEntityGeneric(cond, count, def);
}

async function handleBuildGoodsFactoryCurrentAge(cond, count) {
  const era = state.playerEra;
  const def = GOODS_FACTORY_BUILD_BY_ERA[era];
  if (!def) {
    console.warn('[BuildGoods] No mapping for current era:', era);
    return false;
  }
  return handleBuildCityEntityGeneric(cond, count, def);
}

async function handleBuildGoodsFactoryPrevAge(cond, count) {
  const prev = getPreviousEra(state.playerEra);
  if (!prev) return false;
  const def = GOODS_FACTORY_BUILD_BY_ERA[prev];
  if (!def) {
    console.warn('[BuildGoods] No mapping for previous era:', prev);
    return false;
  }
  return handleBuildCityEntityGeneric(cond, count, def);
}

async function handleCollectIncidents(cond, count) {
  const tag = `[Incidents q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start. requested=%s`, count);

  // Figure out how many we still need
  let { current, max } = getCondProgress(cond.questId, cond.id, count ?? 0);
  let remaining = Math.max(0, (max || (count ?? 0)) - current);
  console.log(`${tag} progress: current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) {
    console.log(`${tag} already complete. exiting.`);
    return true; // nothing to do
  }

  if (!Array.isArray(state.incidentRewardId) || state.incidentRewardId.length === 0) {
    console.log(`${tag} no incidents queued to collect right now.`);
    return false; // didn't act
  }

  let acted = false;
  // Bound the loop just in case (defensive)
  let safety = 15;

  while (remaining > 0 && state.incidentRewardId.length > 0 && safety-- > 0) {
    console.log(`${tag} collecting incidentId=%s (queue size before=%s)`,
      state.incidentRewardId[0], state.incidentRewardId.length);

    const pkt = payloadBuilder.generatePayload('HiddenRewardService', 'collectReward');
    if (!pkt || !pkt[0]) {
      console.warn(`${tag} payloadBuilder missing HiddenRewardService.collectReward`);
      break;
    }

    try {
      await sendCustomRequest(pkt); // builder shifts the ID internally
      acted = true;
    } catch (e) {
      console.error(`${tag} collectReward failed`, e);
      break;
    }

    await sleepHuman(1800, 0.5);

    // Refresh progress from state
    ({ current, max } = getCondProgress(cond.questId, cond.id, count ?? 0));
    remaining = Math.max(0, (max || (count ?? 0)) - current);
    console.log(`${tag} after collect: current=%s max=%s remaining=%s (queue size now=%s)`,
      current, max, remaining, state.incidentRewardId.length);
  }

  console.log(`${tag} end. acted=%s remaining=%s`, acted, remaining);
  return acted;
}

async function handleVisitFriendsTaverns(cond, count) {
  const tag = `[VisitTaverns q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start. requested=%s`, count);

  let { current, max } = getCondProgress(cond.questId, cond.id, count ?? 0);
  let remaining = Math.max(0, (max || (count ?? 0)) - current);
  console.log(`${tag} progress: current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) {
    console.log(`${tag} already complete. exiting.`);
    return true;
  }

  if (!Array.isArray(state.openTaverns) || state.openTaverns.length === 0) {
    console.log(`${tag} no taverns available to visit right now.`);
    return false;
  }

  let acted = false;
  let safety = 50;

  while (remaining > 0 && state.openTaverns.length > 0 && safety-- > 0) {
    const nextTavernId = state.openTaverns[0];
    console.log(`${tag} visiting tavernId=%s (queue before=%s)`, nextTavernId, state.openTaverns.length);

    const pkt = payloadBuilder.generatePayload('FriendsTavernService', 'getOtherTavern');
    if (!pkt || !pkt[0]) {
      console.warn(`${tag} payloadBuilder missing FriendsTavernService.getOtherTavern`);
      break;
    }

    try {
      await sendCustomRequest(pkt);
      await sleepHuman(700, 0.4);
      acted = true;
    } catch (e) {
      console.error(`${tag} getOtherTavern failed`, e);
      break;
    }

    ({ current, max } = getCondProgress(cond.questId, cond.id, count ?? 0));
    remaining = Math.max(0, (max || (count ?? 0)) - current);
    console.log(`${tag} after visit: current=%s max=%s remaining=%s (queue now=%s)`,
      current, max, remaining, state.openTaverns.length);
  }

  console.log(`${tag} end. acted=%s remaining=%s`, acted, remaining);
  return acted;
}

async function handleIncreaseHappiness(cond) {
  const tag = `[Happiness q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start.`);

  let { current, max } = getCondProgress(cond.questId, cond.id, cond.maxProgress ?? 0);
  let remaining = Math.max(0, (max || (cond.maxProgress ?? 0)) - current);
  console.log(`${tag} progress: current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) {
    console.log(`${tag} already complete. exiting.`);
    return true;
  }

  // Small deco that adds happiness; we just repeat place→wait→remove.
  const DECOR_ID = 'D_StoneAge_Statue';
  const footprints = await loadFootprints();
  const fp = footprints[DECOR_ID];
  if (!fp) {
    console.warn(`${tag} missing footprint for ${DECOR_ID} in building_footprints.json`);
    return false;
  }
  const w = fp.x, h = fp.y;

  // Find any free spot (does NOT need to be road-connected)
  const spot = await findFirstFreeSpotForFootprint(state, w, h);
  if (!spot) {
    console.log(`${tag} no free ${w}x${h} spot found. Aborting for now.`);
    return false;
  }
  console.log(`${tag} using spot x=%s y=%s size=${w}x${h}`, spot.x, spot.y);

  // helper: epoch seconds (if state.currentTime already seconds, keep it)
  const now = Math.floor(state.currentTime ?? Date.now());

  const buildSec = 2;
  let acted = false;
  let safety = 100;

  while (remaining > 0 && safety-- > 0) {
    const cid = state.nextConstructionID++;
    const nextAt = now + buildSec;

    // placeBuilding
    const place = payloadBuilder.generatePayload('CityMapService', 'placeBuilding');
    if (!place || !place[0]) {
      console.warn(`${tag} payloadBuilder missing CityMapService.placeBuilding`);
      break;
    }
    place[0].requestData.push({
      "__class__": "CityMapEntity",
      "id": cid,
      "player_id": 0,
      "cityentity_id": DECOR_ID,
      "type": "decoration",
      "x": spot.x,
      "y": spot.y,
      "connected": 1,
      "state": {
        "__class__": "ConstructionState",
        "next_state_transition_in": buildSec,
        "next_state_transition_at": nextAt,
        "invested_forge_points": 0,
        "forge_points_for_level_up": 0,
        "pausedAt": 0,
        "socialInteractionStartedAt": 0,
        "decaysAt": 0,
        "collections": 0,
        "timeReductionsUsed": 0
      },
      "level": 0,
      "max_level": 0,
      "bonuses": []
    });

    try {
      console.log(`${tag} place ${DECOR_ID} (id=${cid}) @ ${spot.x},${spot.y}`);
      await sendCustomRequest(place);
      acted = true;
    } catch (e) {
      console.error(`${tag} placeBuilding failed (id=${cid})`, e);
      break;
    }

    // Update building state
    await sleepBetween(1999, 2001);
    const upd = payloadBuilder.generatePayload('QuestService', 'getUpdates')
    try {
      await sendCustomRequest(upd);
    } catch (e) {
      console.error(`${tag} removeBuilding failed (id=${cid})`, e);
    }
    await sleepHuman(1000, 0.6);
    
    // removeBuilding
    const rem = payloadBuilder.generatePayload('CityMapService', 'removeBuilding');
    if (!rem || !rem[0]) {
      console.warn(`${tag} payloadBuilder missing CityMapService.removeBuilding`);
      break;
    }
    rem[0].requestData.push(cid);

    try {
      console.log(`${tag} remove id=${cid}`);
      await sendCustomRequest(rem);
    } catch (e) {
      console.error(`${tag} removeBuilding failed (id=${cid})`, e);
    }

    await sleepHuman(800, 0.5);
    const prog = getCondProgress(cond.questId, cond.id, max);
    current = prog.current;
    max = prog.max;
    const remaining = Math.max(0, max - current);
    console.log(`${tag} current=${current}/${max} remaining=${remaining}`);
    if (remaining <= 0) break;
  }

  console.log(`${tag} end. acted=%s remaining=%s`, acted, remaining);
  return acted;
}

async function handleIncreasePopulation(cond, count) {
  const tag = `[Population q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start.`);

  // standard progress calc like your other handlers
  let { current, max } = getCondProgress(cond.questId, cond.id, count ?? 0);
  let remaining = Math.max(0, (max || (count ?? 0)) - current);
  console.log(`${tag} progress: current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) {
    console.log(`${tag} already complete. exiting.`);
    return true;
  }

  const RES_ID   = 'R_StoneAge_Residential';
  const buildSec = 5;

  const footprints = await loadFootprints();
  const fp = footprints[RES_ID];
  if (!fp) {
    console.warn(`${tag} missing footprint for ${RES_ID} in building_footprints.json`);
    return false;
  }
  const w = fp.x, h = fp.y;

  const grid = await categorizeCityGrid(state);
  if (!grid) {
    console.warn(`${tag} grid unavailable.`);
    return false;
  }

  // union of available cells for footprint fit
  const unionAvail = new Set([...grid.availableConnected, ...grid.availableNotConnected]);
  const key = (x,y) => `${x},${y}`;
  const neighbors4 = (x, y) => [ key(x+1,y), key(x-1,y), key(x,y+1), key(x,y-1) ];

  const rectFitsAt = (x0, y0) => {
    for (let x = x0; x < x0 + w; x++) {
      for (let y = y0; y < y0 + h; y++) {
        if (!unionAvail.has(key(x,y))) return false;
      }
    }
    return true;
  };
  const rectHasStreetAdj = (x0, y0) => {
    for (let x = x0; x < x0 + w; x++) {
      for (let y = y0; y < y0 + h; y++) {
        if (neighbors4(x,y).some(n => grid.streets.has(n))) return true;
      }
    }
    return false;
  };

  // First try connected tiles as top-left; ensure rect fits AND is adjacent to street
  let spot = null;
  for (const k of grid.availableConnected) {
    const [x, y] = k.split(',').map(Number);
    if (rectFitsAt(x, y) && rectHasStreetAdj(x, y)) { spot = { x, y }; break; }
  }
  if (!spot) {
    console.log(`${tag} no connected ${w}x${h} spot found. Aborting for now.`);
    return false;
  }
  console.log(`${tag} using connected spot x=%s y=%s size=${w}x${h}`, spot.x, spot.y);


  const now = Math.floor(state.currentTime ?? Date.now());

  let acted  = false;
  let guard  = 100;
  while (remaining > 0 && guard-- > 0) {
    const cid    = state.nextConstructionID++;
    const nextAt = now + buildSec;

    // placeBuilding
    const place = payloadBuilder.generatePayload('CityMapService', 'placeBuilding');
    if (!place || !place[0]) {
      console.warn(`${tag} payloadBuilder missing CityMapService.placeBuilding`);
      break;
    }
    place[0].requestData.push({
      "__class__": "CityMapEntity",
      "id": cid,
      "player_id": 0,
      "cityentity_id": RES_ID,
      "type": "residential",
      "x": spot.x,
      "y": spot.y,
      "connected": 1,
      "state": {
        "__class__": "ConstructionState",
        "next_state_transition_in": buildSec,
        "next_state_transition_at": nextAt,
        "invested_forge_points": 0,
        "forge_points_for_level_up": 0,
        "pausedAt": 0,
        "socialInteractionStartedAt": 0,
        "decaysAt": 0,
        "collections": 0,
        "timeReductionsUsed": 0
      },
      "level": 0,
      "max_level": 0,
      "bonuses": []
    });

    try {
      console.log(`${tag} place ${RES_ID} (id=${cid}) @ ${spot.x},${spot.y}`);
      await sendCustomRequest(place);
      acted = true;
    } catch (e) {
      console.error(`${tag} placeBuilding failed (id=${cid})`, e);
      break;
    }

    await sleepBetween(5001, 5002);

    try {
      // Build the two single-request payloads
      const start   = payloadBuilder.generatePayload('CityProductionService', 'startProduction');
      const refresh = payloadBuilder.generatePayload('CityMapService',       'refreshConstructedEntities');

      // Fill in the building id (cid) and slot index 0
      start[0].requestData.push(cid, 0);

      // Bundle both into ONE payload array and send together
      const batch = start.concat(refresh); // or: [...start, ...refresh]
      await sendCustomRequest(batch);
    } catch (e) {
      console.error(`${tag} batched startProduction+refresh failed`, e);
    }

    await sleepHuman(1000, 0.5);

    const rem = payloadBuilder.generatePayload('CityMapService', 'removeBuilding');
    if (!rem || !rem[0]) {
      console.warn(`${tag} payloadBuilder missing CityMapService.removeBuilding`);
      break;
    }
    rem[0].requestData.push(cid);

    try {
      console.log(`${tag} remove id=${cid}`);
      await sendCustomRequest(rem);
    } catch (e) {
      console.error(`${tag} removeBuilding failed (id=${cid})`, e);
    }

    await sleepHuman(800, 0.5);

    // Refresh progress and continue if needed
    const prog = getCondProgress(cond.questId, cond.id, max);
    current    = prog.current;
    max        = prog.max;
    remaining  = Math.max(0, max - current);
    console.log(`${tag} current=${current}/${max} remaining=${remaining}`);
  }

  console.log(`${tag} end. acted=%s remaining=%s`, acted, remaining);
  return acted;
}

async function handlePolivatePlayers(cond) {
  const tag = `[Polivate q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start`);

  // Standard progress bootstrap
  let { current, max } = getCondProgress(cond.questId, cond.id, cond.maxProgress ?? 0);
  let remaining = Math.max(0, (max || (cond.maxProgress ?? 0)) - current);
  console.log(`${tag} progress: current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) {
    console.log(`${tag} already complete. exiting.`);
    return true;
  }

  // Nothing to do?
  if (!Array.isArray(state.polivateList) || state.polivateList.length === 0) {
    console.log(`${tag} no players to polivate right now.`);
    return false;
  }

  let acted = false;
  let safety = 99;

  while (remaining > 0 && state.polivateList.length > 0 && safety-- > 0) {
    try {
      const pkt = payloadBuilder.generatePayload('OtherPlayerService', 'polivateRandomBuilding');
      await sendCustomRequest(pkt);
      acted = true;
    } catch (err) {
      console.error(`${tag} polivate request failed`, err);
      break; // bail on error
    }

    // Gentle pacing
    await sleepHuman(400, 0.4);

    // Re-check quest progress after each polivate
    const prog = getCondProgress(cond.questId, cond.id, max);
    current    = prog.current;
    max        = prog.max;
    remaining  = Math.max(0, max - current);

    console.log(`${tag} updated progress: ${current}/${max}, remaining=${remaining}`);

    // Stop if list is depleted
    if (!Array.isArray(state.polivateList) || state.polivateList.length === 0) {
      console.log(`${tag} polivate list exhausted.`);
      break;
    }
  }

  console.log(`${tag} end. acted=%s remaining=%s listLeft=%s`, acted, remaining, state.polivateList?.length ?? 0)
  return acted;
}

async function handleWinBattles(cond, count) {
  const tag = `[WinBattles q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start. requested=%s`, count);

  // progress bootstrap
  let { current, max } = getCondProgress(cond.questId, cond.id, count ?? 0);
  let remaining = Math.max(0, (max || (count ?? 0)) - current);
  console.log(`${tag} progress current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) {
    console.log(`${tag} already complete. exiting.`);
    return true;
  }

  // Build shield set from protectedPlayers
  const shielded = new Set(
    (state.protectedPlayers ?? [])
      .map(p => Number(p.playerId))
      .filter(id => Number.isFinite(id))
  );

  const me = Number(state.playerId);
  const attackables = (state.neighborsList ?? [])
    .filter(n =>
      n &&
      n.is_neighbor === true &&
      Number(n.player_id) !== me &&
      !n.next_interaction_in &&
      !shielded.has(Number(n.player_id))
    )
    // sort by decreasing rank (largest rank value first)
    .sort((a, b) => Number(b.rank ?? 0) - Number(a.rank ?? 0));

  // stash for later steps of the battle flow
  state.attackableNeighbors = attackables;

  if (!attackables.length) {
    console.log(`${tag} no eligible neighbors to attack.`);
    return false;
  }
  let acted = false;

  for (const nb of attackables) {
    // 1) getArmyInfo (PvP context)
    try {
      const armyInfoPkt = payloadBuilder.generatePayload('ArmyUnitManagementService', 'getArmyInfo');
      armyInfoPkt[0].requestData.push({ __class__: "ArmyContext", battleType: "pvp" });
      await sendCustomRequest(armyInfoPkt);
      await sleepHuman(800, 0.4);
    } catch (e) {
      console.error(`${tag} getArmyInfo failed`, e);
      return false;
    }

    // - state.balistaIdList (preferred unit IDs, HP=10)
    // - state.templateId (first template id if present)
    const needed = 8;
    const ids = Array.isArray(state.balistaIdList) ? state.balistaIdList.slice(0, needed) : [];
    if (ids.length < needed) {
      console.log(`${tag} not enough preferred units; have ${ids.length} need ${needed}.`);
      return false;
    }
    const tplId    = state.templateId;
    const unitType = state.preferredUnit || 'balista';
    const unitTypeIds = Array(ids.length).fill(unitType);

    // 2) saveTemplate
    try {
      const saveTplPkt = payloadBuilder.generatePayload('ArmyUnitManagementService', 'saveTemplate');
      saveTplPkt[0].requestData.push({
        __class__: "ArmyPoolTemplate",
        id: tplId,
        unitTypeIds
      });
      await sendCustomRequest(saveTplPkt);
    } catch (e) {
      console.warn(`${tag} saveTemplate failed (non-fatal)`, e);
    }

    // 3) updatePools (attach our attackers for PvP context)
    try {
      const updatePoolsPkt = payloadBuilder.generatePayload('ArmyUnitManagementService', 'updatePools');
      updatePoolsPkt[0].requestData.push(
        [
          { __class__: "ArmyPool", units: ids, type: "attacking" },
          { __class__: "ArmyPool", units: [],  type: "defending" },
          { __class__: "ArmyPool", units: [],  type: "arena_defending" },
        ],
        { __class__: "ArmyContext", battleType: "pvp" }
      );
      await sendCustomRequest(updatePoolsPkt);
    } catch (e) {
      console.error(`${tag} updatePools failed`, e);
      return false;
    }

    const defenderId = Number(nb.player_id);
    if (!Number.isFinite(defenderId)) continue;

    // startByBattleType (PvP + auto=true)
    try {
      const startPkt = payloadBuilder.generatePayload('BattlefieldService', 'startByBattleType');
      startPkt[0].requestData.push(
        {
          __class__: "PvpBattleType",
          attackerPlayerId: me,
          defenderPlayerId: defenderId,
          type: "pvp",
          currentWaveId: 0,
          totalWaves: 0,
          isRevenge: false
        },
        true
      );
      await sendCustomRequest(startPkt);
      acted = true;
    } catch (e) {
      console.error(`${tag} startByBattleType failed vs ${defenderId}`, e);
      continue; // try next neighbor
    }
    await sleepHuman(1500, 0.5);
    // After battle, refresh city
    try {
      const refresh = payloadBuilder.generatePayload('CityMapService', 'getEntities');
      refresh[0].requestData.push('main');
      await sendCustomRequest(refresh);
    } catch (e) {
      console.warn(`${tag} getEntities(main) failed (non-fatal)`, e);
    }

    // Remove from polivate list (cannot aid after attacking)
    if (Array.isArray(state.polivateList)) {
      state.polivateList = state.polivateList.filter(pid => Number(pid) !== defenderId);
    }

    await sleepHuman(900, 0.5);

    // check progress again
    ({ current, max } = getCondProgress(cond.questId, cond.id, max ?? count ?? 0));
    remaining = Math.max(0, (max || (count ?? 0)) - current);
    console.log(`${tag} fought ${defenderId}. progress ${current}/${max}. remaining=${remaining}`);
    if (remaining <= 0) break;
  }

  console.log(`${tag} end. acted=%s remaining=%s`, acted, remaining);
  return acted;
}

async function handleBuyForgePoints(cond, want) {
  const tag = `[BuyFP q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start; want=%s`, want);

  // Determine how many we still must BUY (quest tracks "bought", not "spent")
  const current = Number(cond.currentProgress || 0);
  const max     = Number.isFinite(cond.maxProgress) ? cond.maxProgress : (want || 0);
  let needBuy   = Math.max(0, max - current);
  console.log(`${tag} progress current=%s max=%s needBuy=%s`, current, max, needBuy);
  if (needBuy <= 0) return true;

  // 1) Spend *current* strategy points first (do NOT touch packages)
  let spLeft = Number(state.inventory?.strategy_points ?? 0);
  if (spLeft > 0) {
    console.log(`${tag} spending existing strategy_points first: ${spLeft}`);
    const spent = await spendStrategyPointsOnGBsOnce(spLeft);
    spLeft -= spent;

    // If any remain, we must not buy yet
    if (spLeft > 0) {
      console.log(`${tag} could not dispose all strategy points (left=%s). Aborting buy for now.`, spLeft);
      return false;
    }
  }

  // 2) Fetch shop contexts (offers) + packages info
  try {
    const ctx = payloadBuilder.generatePayload('ResourceShopService', 'getContexts');
    ctx[0].requestData.push(['forgePoints']);
    await sendCustomRequest(ctx);

    const inv = payloadBuilder.generatePayload('InventoryService', 'getItemsByType');
    inv[0].requestData.push('forge_point_package');
    await sendCustomRequest(inv);
  } catch (e) {
    console.error(`${tag} failed to fetch shop contexts/packages`, e);
    return false;
  }

  // 3) Choose the minimal offer that fulfills the remaining need
  //    Rules: 1 / 5 / 10 FP packs. If need > 10, buy 10 (quest will loop again later).
  const offer = pickForgePointOffer(state.forgePointsOffers || [], needBuy);
  if (!offer) {
    console.warn(`${tag} no suitable forge-points offer available.`);
    return false;
  }

  // 4) Pay with MONEY, never premium
  const moneyOpt = (offer.costs || []).find(c => c?.resources?.money != null);
  const price = Number(moneyOpt?.resources?.money ?? 0);
  const coins = Number(state.inventory?.money ?? 0);
  if (!price || coins < price) {
    console.warn(`${tag} not enough coins to buy offer=%s need=%s price=%s have=%s`,
      offer.id, needBuy, price, coins);
    return false;
  }

  // 5) Buy it
  try {
    const buy = payloadBuilder.generatePayload('ResourceShopService', 'buyOffer');
    buy[0].requestData.push(
      offer.id,
      { __class__: 'Resources', resources: { money: price } }
    );
    await sendCustomRequest(buy);
    console.log(`${tag} bought offer=%s (+%s FP) for %s coins`, offer.id, offer.gain, price);
    return true; // We initiated the purchase; main loop can re-check progress.
  } catch (e) {
    console.error(`${tag} buyOffer failed`, e);
    return false;
  }
}

async function spendStrategyPointsOnGBsOnce(spBudget) {
  const tag = `[BuyFP:Spend]`;
  let spent = 0;

  // Keep asking the next neighbor until we've spent everything or there are no more neighbors
  while (spent < spBudget && Array.isArray(state.userWithGbList) && state.userWithGbList.length > 0) {

    // Ask for the *next* neighbor’s GB overview (your builder shifts internally)
    const before = state.greatBuildingInvestList.length;
    const ov = payloadBuilder.generatePayload('GreatBuildingsService', 'getOtherPlayerOverview');
    await sendCustomRequest(ov);
    await sleepHuman(800, 0.4);

    const batch = state.greatBuildingInvestList.slice(before);
    if (!batch.length) {
      console.log(`${tag} neighbor had no GBs (skipping)`);
      continue; // move to the next neighbor
    }

    // Clear shortlist for this neighbor so response handlers can prune correctly
    state.greatBuildingShortlist.length = 0;

    // Enrich GBs using 1:1 vanilla open chain (entity -> construction -> overview)
    let lastOpenedGbId = null;
    for (const gb of batch) {
      const opened = await openGreatBuilding(gb.gb_id, gb.gb_owner_id);
      lastOpenedGbId = gb.gb_id;

      if (opened.connected) {
        state.greatBuildingShortlist.push(gb);
      } else {
        console.log(`${tag} GB=${gb.gb_id} (owner=${gb.gb_owner_id}) not connected, skipping`);
      }

      await sleepHuman(1800, 0.5);
    }

    // Try to invest on this neighbor’s shortlist until either no room or budget is exhausted
    const shortlist = state.greatBuildingShortlist || [];
    for (const c of shortlist) {
      if (spent >= spBudget) break;

      if (lastOpenedGbId !== c.gb_id) {
        const reopened = await openGreatBuilding(c.gb_id, c.gb_owner_id);
        lastOpenedGbId = c.gb_id;
        if (!reopened.connected) {
          console.log(`${tag} GB=${c.gb_id} no longer connected, skipping`);
          continue;
        }
      }

      const room = Math.max(0, (c.gb_max_progress ?? 0) - (c.gb_progress ?? 0));
      if (room <= 0) continue;

      const invest = Math.min(room, spBudget - spent);
      if (invest <= 0) continue;

      try {
        await sleepHuman(1500, 0.5);
        await contributeToGreatBuilding(c.gb_id, c.gb_owner_id, c.gb_level, invest, false);
        spent += invest;
        await sleepHuman(1200, 0.5);
        console.log(`${tag} invested %s FP into GB=%s (owner=%s, lvl=%s)`, invest, c.gb_id, c.gb_owner_id, c.gb_level);
      } catch (e) {
        console.warn(`${tag} contributeForgePoints failed for GB=${c.gb_id}`, e);
      }
    }
  }

  if (spent < spBudget) {
    console.log(`${tag} stopped with unspent=${spBudget - spent} (no more neighbors or no room)`);
  }

  return spent;
}

function pickForgePointOffer(offers, needBuy) {
  if (!Array.isArray(offers) || !offers.length) return null;

  const target =
    needBuy <= 1 ? 1 :
    needBuy <= 5 ? 5 :
    10;

  // Find offer whose gain matches 1/5/10 and >= target, preferring the minimal that covers target
  const candidates = offers
    .filter(o => o && (o.gain === 1 || o.gain === 5 || o.gain === 10))
    .sort((a,b) => a.gain - b.gain);

  return candidates.find(o => o.gain >= target) || null;
}

async function handleFinishGoodsProductionsGeneric(cond, targetCount, targetEra) {
  const tag = `[GoodsFinish q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start. era=%s target=%s`, targetEra, targetCount);

  // progress bootstrap (same style as your other handlers)
  let { current, max } = getCondProgress(cond.questId, cond.id, targetCount ?? 0);
  let remaining = Math.max(0, (max || (targetCount ?? 0)) - current);
  console.log(`${tag} progress current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) {
    console.log(`${tag} already complete. exiting.`);
    return true;
  }

  // Filter GOODS buildings (G_*) of the requested era
  const all = Array.isArray(state.cityEntities) ? state.cityEntities : [];
  const goodsOfEra = all.filter(b => {
    if (b?.type !== 'production') return false;
    const id = b.cityentity_id;
    const era = getEntityEra(id);
    return era === targetEra;
  });

  if (!goodsOfEra.length) {
    console.log(`${tag} no goods buildings found for era=%s`, targetEra);
    return false;
  }

  // 1) Pick up finished first
  let collected = false;
  const finished = goodsOfEra.filter(b => b.state?.__class__ === 'ProductionFinishedState');

  for (const b of finished) {
    if (remaining <= 0) break;

    const pkt = payloadBuilder.generatePayload('CityProductionService', 'pickupProduction');
    if (!pkt || !pkt[0]) { console.warn(`${tag} missing CityProductionService.pickupProduction`); break; }
    pkt[0].requestData.push([b.id]);

    try {
      console.log(`${tag} pickupProduction buildingId=${b.id}`);
      await sendCustomRequest(pkt);
      collected = true;
      await sleepHuman(750, 0.4);
    } catch (e) {
      console.error(`${tag} pickupProduction failed for buildingId=${b.id}`, e);
      continue;
    }

    // refresh quest progress
    const prog = getCondProgress(cond.questId, cond.id, max);
    current    = prog.current;
    max        = prog.max;
    remaining  = Math.max(0, max - current);
    console.log(`${tag} after pickup: current=${current}/${max} remaining=${remaining}`);
  }

  if (remaining <= 0) return true; // done

  // 2) Start short productions on idle goods buildings (to finish later)
  const optionIndex = 1;
  let started = 0;
  // Check updated entity list
  const allNew = Array.isArray(state.cityEntities) ? state.cityEntities : [];
  const goodsOfEraNew = all.filter(b => {
    if (b?.type !== 'production') return false;
    const id = b.cityentity_id;
    const era = getEntityEra(id);
    return era === targetEra;
  });

  const idle = goodsOfEraNew.filter(b => b.state?.__class__ === 'IdleState');
  for (const b of idle) {
    if (started >= remaining) break;

    const startPkt = payloadBuilder.generatePayload('CityProductionService', 'startProduction');
    if (!startPkt || !startPkt[0]) { console.warn(`${tag} missing CityProductionService.startProduction`); break; }
    startPkt[0].requestData.push(b.id, optionIndex);

    try {
      console.log(`${tag} startProduction buildingId=${b.id} option=${optionIndex}`);
      await sendCustomRequest(startPkt);
      started += 1;
      await sleepHuman(850, 0.5);
    } catch (e) {
      console.error(`${tag} startProduction failed for buildingId=${b.id}`, e);
    }
  }

  console.log(`${tag} summary: collected=%s started=%s remainingNow=%s`, collected, started, Math.max(0, remaining - started));
  // We return true only if we actually collected something (quest progressed now).
  // If we only started jobs, return false so the main loop will revisit later.
  return collected;
}

async function handleFinishGoodsProductionsCurrentAge(cond, count) {
  return handleFinishGoodsProductionsGeneric(cond, count, state.playerEra);
}

async function handleFinishGoodsProductionsPrevAge(cond, count) {
  const prev = getPreviousEra(state.playerEra);
  if (!prev) {
    console.warn(`[GoodsFinish] no previous era for %s`, state.playerEra);
    return false;
  }
  return handleFinishGoodsProductionsGeneric(cond, count, prev);
}

async function handleSpendTavernSilver(cond, targetSpend) {
  const tag = `[TavernSpend q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start; targetSpend=%s`, targetSpend);

  let { current, max } = getCondProgress(cond.questId, cond.id, targetSpend ?? 0);
  let remaining = Math.max(0, (max || (targetSpend ?? 0)) - current);
  console.log(`${tag} progress current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) {
    console.log(`${tag} already complete. exiting.`);
    return true;
  }

  // 1) Load shop context
  try {
    const cfg = payloadBuilder.generatePayload('FriendsTavernService', 'getConfig');
    await sendCustomRequest(cfg);
    await sleepBetween(450, 550);
    const own = payloadBuilder.generatePayload('FriendsTavernService', 'getOwnTavern');
    await sendCustomRequest(own);
    await sleepBetween(450, 550);

    if (!state.boostActive) {
      await sleepBetween(450, 550);
      const payloadBoost = payloadBuilder.generatePayload("BoostService", "extendTimerBoosts");
      await sendCustomRequest(payloadBoost);
      console.log("Tavern Boost started"); 
      await sleepHuman(3000, 0.4)
    }

    await sleepHuman(2400, 0.4);
    const shop = payloadBuilder.generatePayload('FriendsTavernShopService', 'getShop');
    await sendCustomRequest(shop);
    await sleepHuman(2400, 0.4);
  } catch (e) {
    console.warn(`${tag} failed to fetch shop context`, e);
    return false;
  }

  // 2) Can we buy right now?
  const activeId = state.tavernShopActiveBoostId || '';
  if (activeId && activeId.length) {
    console.log(`${tag} a tavern boost is already active (${activeId}). Cannot purchase now.`);
    return false;
  }

  const items   = Array.isArray(state.tavernShopItems) ? state.tavernShopItems : [];
  const chairs  = Number(state.unlockedTavernChairs ?? 0);
  const silver  = Number(state.inventory?.tavern_silver ?? 0);

  if (!items.length) {
    console.log(`${tag} no shop items available.`);
    return false;
  }

  // 3) Pick the cheapest item that FINISHES the quest in one go:
  const canUse = (it) =>
    Number(it?.requiredChairs ?? 0) <= chairs &&
    Number(it?.price ?? 0) > 0 &&
    Number(it.price) <= silver;

  const finishers = items
    .filter(it => canUse(it) && Number(it.price) >= remaining)
    .sort((a, b) => Number(a.price) - Number(b.price)); // min overprice first

  // Fallback: if none can finish, optionally pick the most expensive affordable to progress
  let pick = finishers[0];
  if (!pick) {
    const partial = items
      .filter(it => canUse(it) && Number(it.price) < remaining)
      .sort((a, b) => Number(b.price) - Number(a.price)); // spend as much as possible
    pick = partial[0] || null;
  }

  if (!pick) {
    console.log(`${tag} no eligible item (chairs=%s, silver=%s, remaining=%s).`, chairs, silver, remaining);
    return false;
  }

  console.log(`${tag} buying item id=%s price=%s chairsReq=%s`, pick.id, pick.price, pick.requiredChairs);

  // 4) Buy
  try {
    const buy = payloadBuilder.generatePayload('FriendsTavernShopService', 'buyItem');
    buy[0].requestData.push(pick.id);
    await sendCustomRequest(buy);
    await sleepHuman(500, 0.4);
  } catch (e) {
    console.error(`${tag} buyItem failed for id=${pick.id}`, e);
    return false;
  }

  // 6) Check quest progress again
  const prog = getCondProgress(cond.questId, cond.id, max);
  const afterCurrent  = prog.current;
  const afterMax      = prog.max;
  const afterRemain   = Math.max(0, afterMax - afterCurrent);
  console.log(`${tag} after buy: current=${afterCurrent}/${afterMax} remaining=${afterRemain}`);

  // We acted (purchased). Return true so the main loop re-checks.
  return true;
}

async function handleActivateFriendTavernBoosts(cond, targetCount) {
  const tag = `[TavernBoost q=${cond.questId} c=${cond.id}]`;
  console.log(`${tag} start; targetCount=%s`, targetCount);

  // Progress snapshot
  let { current, max } = getCondProgress(cond.questId, cond.id, targetCount ?? 0);
  let remaining = Math.max(0, (max || (targetCount ?? 0)) - current);
  console.log(`${tag} progress current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) {
    console.log(`${tag} already complete. exiting.`);
    return true;
  }

  // 1) Load tavern + shop context
  try {
    const cfg = payloadBuilder.generatePayload('FriendsTavernService', 'getConfig');
    await sendCustomRequest(cfg);
    await sleepBetween(450, 550);
    const own = payloadBuilder.generatePayload('FriendsTavernService', 'getOwnTavern');
    await sendCustomRequest(own);

    if (!state.boostActive) {
      await sleepBetween(450, 550);
      const payloadBoost = payloadBuilder.generatePayload("BoostService", "extendTimerBoosts");
      await sendCustomRequest(payloadBoost);
      console.log("Tavern Boost started"); 
      await sleepHuman(3000, 0.4)
    }
    
    await sleepHuman(2400, 0.4);
    const shop = payloadBuilder.generatePayload('FriendsTavernShopService', 'getShop');
    await sendCustomRequest(shop);
    await sleepHuman(2400, 0.4);
  } catch (e) {
    console.warn(`${tag} failed to fetch tavern/shop context`, e);
    return false;
  }

  // 2) If a boost is already active, we can't start another now
  const activeId = state.tavernShopActiveBoostId || '';
  if (activeId && activeId.length) {
    console.log(`${tag} a tavern boost is already active (${activeId}). Cannot purchase now.`);
    return false;
  }

  // 3) Pick the cheapest eligible boost we can afford (no price condition other than affordability)
  const items  = Array.isArray(state.tavernShopItems) ? state.tavernShopItems : [];
  const chairs = Number(state.unlockedTavernChairs ?? 0);
  const silver = Number(state.inventory?.tavern_silver ?? 0);

  if (!items.length) {
    console.log(`${tag} no shop items available.`);
    return false;
  }

  const eligible = items
    .filter(it =>
      Number(it?.requiredChairs ?? 0) <= chairs &&
      Number(it?.price ?? 0) > 0 &&
      Number(it.price) <= silver
    )
    .sort((a, b) => Number(a.price) - Number(b.price));

  const pick = eligible[0] || null;
  if (!pick) {
    console.log(`${tag} no eligible (chairs=%s, silver=%s).`, chairs, silver);
    return false;
  }

  console.log(`${tag} buying cheapest boost id=%s price=%s chairsReq=%s`, pick.id, pick.price, pick.requiredChairs);

  // 4) Buy (activate) the boost
  try {
    const buy = payloadBuilder.generatePayload('FriendsTavernShopService', 'buyItem');
    buy[0].requestData.push(pick.id);
    await sendCustomRequest(buy);
    await sleepHuman(600, 0.4);
  } catch (e) {
    console.error(`${tag} buyItem failed for id=${pick.id}`, e);
    return false;
  }

  // 5) Re-check progress;
  const after = getCondProgress(cond.questId, cond.id, max || targetCount || 0);
  const afterCurrent = Number(after.current ?? 0);
  const afterMax     = Number(after.max ?? 0);
  const done = afterCurrent === afterMax;

  console.log(`${tag} after activation: current=%s/%s done=%s`, afterCurrent, afterMax, done);
  return done;
}

async function handleCollectTavernSilver(cond, match) {
  const amount = Number(match[1].replace(/\s+/g, '')); // "1 200" -> 1200
  console.log(`[CollectTavernSilver q=${cond.questId} c=${cond.id}] amount=${amount}`);
  
  
  let { current, max } = getCondProgress(cond.questId, cond.id, targetSpend ?? 0);
  let remaining = Math.max(0, (max || (amount ?? 0)) - current);
  console.log(`${tag} progress current=%s max=%s remaining=%s`, current, max, remaining);
  if (remaining <= 0) {
    console.log(`${tag} already complete. exiting.`);
    return true;
  }

  // 1) Load shop context
  try {
    const cfg = payloadBuilder.generatePayload('FriendsTavernService', 'getConfig');
    await sendCustomRequest(cfg);

    const own = payloadBuilder.generatePayload('FriendsTavernService', 'getOwnTavern');
    await sendCustomRequest(own);
    await sleepHuman(1300, 0.3);
  } catch (e) {
    console.warn(`${tag} failed to fetch shop context`, e);
    return false;
  }

  // 2) collect tavern
  if (state.sittingTavernCount > 0) {
    const payloadCollectTavern = payloadBuilder.generatePayload("FriendsTavernService", "collectReward");
    await sendCustomRequest(payloadCollectTavern);
    console.log("Tavern Collected."); 
    await sleepHuman(1000, 0.4)
  }

  // 3) Check quest progress again
  const prog = getCondProgress(cond.questId, cond.id, max);
  const afterCurrent  = prog.current;
  const afterMax      = prog.max;
  const afterRemain   = Math.max(0, afterMax - afterCurrent);
  console.log(`${tag} after collection: current=${afterCurrent}/${afterMax} remaining=${afterRemain}`);

  if (afterRemain === 0) {
    return true;
  } else {
    return false;
  }
}
export default questMainLoop;
