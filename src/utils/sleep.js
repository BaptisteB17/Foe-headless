// src/utils/sleep.js
export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function randomBetween(minSec, maxSec) {
  const ms = Math.floor((Math.random() * (maxSec - minSec) + minSec) * 1000);
  return ms;
}
