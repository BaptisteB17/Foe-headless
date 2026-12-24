// src/utils/clientHeader.js
import { state } from '../stateStore.js';

export function getClientIdentificationHeader() {
  const version         = state.header.version || '1.350';
  const requiredVersion = state.header.requiredVersion || '1.350';
  const platform        = state.header.platform || 'bro';
  const platformType    = 'html5';
  const platformVersion = state.header.platformVersion || 'web';
  return `version=${version}; requiredVersion=${requiredVersion}; platform=${platform}; platformType=${platformType}; platformVersion=${platformVersion}`;
}