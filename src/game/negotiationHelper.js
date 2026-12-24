// src/game/negotiationHelper.js
// Table-driven negotiation helpers (pure logic; loads lookup JSON from disk in Node.js)

import { readFile } from 'node:fs/promises';
import { state }    from '../stateStore.js';

export const SLOT_COUNT = 5;

const _tableCache = new Map();
export async function loadTable(tries, goodsCount) {
  const key = `${tries}_${goodsCount}`;
  if (_tableCache.has(key)) return _tableCache.get(key);
  const url = new URL(`../../data/${key}.json`, import.meta.url);
  const table = await readFile(url, 'utf8')
    .then(txt => JSON.parse(txt.replace(/^\uFEFF/, '')))
    .catch(() => null);
  _tableCache.set(key, table);
  return table;
}

export function invGet(id) {
  const inv = state.inventory || {};
  return Number(inv[id] ?? inv.resources?.[id] ?? 0);
}

export function invHasQuantities(needMap) {
  for (const [rid, need] of Object.entries(needMap)) {
    if (invGet(rid) < need) return false;
  }
  return true;
}

export function contCodeFromResults(resultByPos /* array of 5 strings */) {
  // map: correct=0, wrong_person=1, not_needed=2
  const toVal = s => (s === 'correct' ? 0 : s === 'wrong_person' ? 1 : 2);
  let code = 0;
  for (const s of resultByPos) code = code * 4 + toVal(s);
  return code;
}

export function makeNeedMapForTurn(offers, perCost) {
  const need = {};
  for (const o of offers) {
    const rid = o.resourceId;
    const c   = Number(perCost[rid] ?? 1);
    need[rid] = (need[rid] || 0) + c;
  }
  return need;
}

/**
 * Choose what to offer this turn, using the current table.gu if available,
 * otherwise fallback to the first usable good not banned / not tried on that slot.
 */
export function proposeOffers({ solved, banned, triedBySlot, goods, tableGu }) {
  const offers = [];
  for (let slot = 0; slot < SLOT_COUNT; slot++) {
    if (solved.has(slot)) continue;

    let pick = null;

    if (Array.isArray(tableGu) && tableGu.length > slot && tableGu[slot] !== 255) {
      const idx = tableGu[slot];
      if (idx >= 0 && idx < goods.length) {
        const rid = goods[idx];
        if (!banned.has(rid) && !triedBySlot[slot].has(rid)) {
          pick = rid;
        }
      }
    }

    if (!pick) {
      pick = goods.find(g => !banned.has(g) && !triedBySlot[slot].has(g)) || goods[0];
    }

    offers.push({ __class__: 'NegotiationGameSlot', slotId: slot, resourceId: pick });
  }
  return offers;
}

/** Update our knowledge with the server results. Returns {resultByPos, anyChange}. */
export function applyTurnResults({ slots, solved, banned, triedBySlot }) {
  const resultByPos = new Array(SLOT_COUNT).fill('correct');
  let changed = false;

  for (const s of (slots || [])) {
    const slotId = Number(s.slotId || 0);
    const rid    = s.resourceId;
    const st     = s.state; // 'correct' | 'wrong_person' | 'not_needed'

    if (st === 'correct') {
      if (!solved.has(slotId)) changed = true;
      solved.set(slotId, rid);
    } else if (st === 'not_needed') {
      if (!banned.has(rid)) changed = true;
      banned.add(rid);
      if (!triedBySlot[slotId].has(rid)) changed = true;
      triedBySlot[slotId].add(rid);
    } else if (st === 'wrong_person') {
      if (!triedBySlot[slotId].has(rid)) changed = true;
      triedBySlot[slotId].add(rid);
    }
    resultByPos[slotId] = st;
  }

  return { resultByPos, anyChange: changed };
}
