// src/utils/clientHeader.js
import { state } from '../stateStore.js';

export function getClientIdentificationHeader() {
    const version = state.header.version;
    const requiredVersion = state.header.requiredVersion;
    const platform = state.header.platform;
    const platformType = 'html5';
    const platformVersion = state.header.platformVersion;
    return `version=${version}; requiredVersion=${requiredVersion}; platform=${platform}; platformType=${platformType}; platformVersion=${platformVersion}`;
}