import fs   from 'fs';
import yaml from 'js-yaml';
import { state } from './stateStore.js';

export function loadConfig(file) {
  const txt = fs.readFileSync(file, 'utf8');
  const raw = yaml.load(txt) || {};

  const cfg = {
    region: 'fr',
    ...raw,
    rateLimit: {
      minDelayMs: raw.rateLimit?.minDelayMs ?? 400,
      maxDelayMs: raw.rateLimit?.maxDelayMs ?? 1100
    }
  };

  state.applyConfig(cfg);
  return cfg;
}
