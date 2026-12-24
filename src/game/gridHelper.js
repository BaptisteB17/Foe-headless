// src/game/gridHelper.js
// Classify city cells into: occupied, available (next to street), available (not next to street)
// Loads data/building_footprints.json from local disk in Node.js.

import { readFile } from 'node:fs/promises';

let _footprintsPromise = null;
export function loadFootprints() {
  if (!_footprintsPromise) {
    const url = new URL('../../data/building_footprints.json', import.meta.url);
    _footprintsPromise = readFile(url, 'utf8')
      .then(txt => JSON.parse(txt.replace(/^\uFEFF/, '')))
      .catch(err => {
        console.error('[grid] Failed to load building_footprints.json:', err);
        return {};
      });
  }
  return _footprintsPromise;
}

function rectFitsAt(x0, y0, w, h, availableSet) {
  for (let x = x0; x < x0 + w; x++) {
    for (let y = y0; y < y0 + h; y++) {
      if (!availableSet.has(`${x},${y}`)) return false;
    }
  }
  return true;
}

export async function findFirstFreeSpotForFootprint(state, w, h) {
  const grid = await categorizeCityGrid(state);
  const allAvailable = new Set([...grid.availableNotConnected, ...grid.availableConnected]);

  // Scan isolated cells first
  for (const k of grid.availableNotConnected) {
    const [x, y] = k.split(',').map(Number);
    if (rectFitsAt(x, y, w, h, allAvailable)) {
      return { x, y };
    }
  }
  // Fall back to street-adjacent pool
  for (const k of grid.availableConnected) {
    const [x, y] = k.split(',').map(Number);
    if (rectFitsAt(x, y, w, h, allAvailable)) {
      return { x, y };
    }
  }
  return null;
}

export async function categorizeCityGrid(state) {
  const footprints = await loadFootprints();

  const getFootprintWH = cityentity_id => {
    const fp = footprints[cityentity_id];
    if (!fp) {
      console.warn('[grid] missing footprint for', cityentity_id);
      return null;
    }
    return { w: fp.x, h: fp.y };
  };

  const key = (x, y) => `${x},${y}`;
  const markRect = (set, x0, y0, w, h) => {
    for (let x = x0; x < x0 + w; x++) {
      for (let y = y0; y < y0 + h; y++) set.add(key(x, y));
    }
  };

  const buildUnlockedSet = (unlockedAreas = []) => {
    const u = new Set();
    for (const a of unlockedAreas) markRect(u, a.x, a.y, a.width, a.length);
    return u;
  };

  const isStreetEntityId = (id = '') => {
    const parts = id.split('_');
    const third = parts[2] || '';
    return third.startsWith('Street') || third.startsWith('CarStreet');
  };

  const buildOccupiedAndStreets = (cityEntities = []) => {
    const occupied = new Set();
    const streets  = new Set();
    for (const b of cityEntities) {
      const fp = getFootprintWH(b.cityentity_id);
      if (!fp) continue;
      const setRef = isStreetEntityId(b.cityentity_id) ? streets : occupied;
      markRect(setRef, b.x, b.y, fp.w, fp.h);
    }
    return { occupied, streets };
  };

  const neighbors4 = (x, y) => [
    key(x + 1, y), key(x - 1, y), key(x, y + 1), key(x, y - 1)
  ];

  const unlocked = buildUnlockedSet(state.unlockedArea);
  const { occupied, streets } = buildOccupiedAndStreets(state.cityEntities);

  const available = new Set();
  for (const k of unlocked) {
    if (!occupied.has(k) && !streets.has(k)) available.add(k);
  }

  const availableConnected    = new Set();
  const availableNotConnected = new Set();

  for (const k of available) {
    const [x, y] = k.split(',').map(Number);
    const adj = neighbors4(x, y).some(n => streets.has(n));
    (adj ? availableConnected : availableNotConnected).add(k);
  }

  console.log(
    '[grid] unlocked=%d occupied=%d available=%d (adjacent=%d, isolated=%d)',
    unlocked.size, occupied.size, available.size,
    availableConnected.size, availableNotConnected.size
  );

  return { unlocked, occupied, streets, availableConnected, availableNotConnected };
}
