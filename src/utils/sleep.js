// src/utils/sleep.js
export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function randomBetween(minSec, maxSec) {
  const ms = Math.floor((Math.random() * (maxSec - minSec) + minSec) * 1000);
  return ms;
}

export function sleepBetween(minMs, maxMs) {
  const delay = minMs + Math.random() * (maxMs - minMs);
  return new Promise(resolve => setTimeout(resolve, delay));
}

export async function sleepHuman(median = 400, spread = 0.4, capMs = 11_332) {
  // Log-normal generator (Box–Muller on ln-scale)
  const u1 = Math.random() || 1e-9; // avoid ln(0)
  const u2 = Math.random();
  const stdNorm = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const ms = Math.min(
    Math.exp(Math.log(median) + spread * stdNorm),
    capMs
  );
  await sleep(ms);
  return ms;
}
