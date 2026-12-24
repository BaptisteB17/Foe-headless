// src/transport/tracking.js
// Sends ForgeHX `/game/tracking?action=track_loading_process&step=...` GET pings
// with exact browser headers matching live HAR captures.

import { state } from '../stateStore.js';
import { warn }  from '../logger.js';

export const DEFAULT_GPU_LABEL =
  'ANGLE (Intel, Intel(R) HD Graphics 400 Direct3D11 vs_5_0 ps_5_0), or similar';

export async function trackLoadingProcess({ client, jar }, step, details = {}) {
  if (!client || !state.currentWorld) return false;

  const params = new URLSearchParams({
    action: 'track_loading_process',
    step
  });
  for (const [k, v] of Object.entries(details)) {
    if (v != null) params.set(k, String(v));
  }

  const url = `https://${state.currentWorld}.forgeofempires.com/game/tracking?${params.toString()}`;
  const referer =
    state.gameIndexUrl ||
    `https://${state.currentWorld}.forgeofempires.com/game/index?ref=master-page-login`;

  try {
    await client.get(url, {
      cookieJar: jar,
      http2    : true,
      headers  : {
        'Client-Identification': 'platformType=html5',
        'X-Requested-With'     : 'XMLHttpRequest',
        'Referer'              : referer,
        'Sec-Fetch-Dest'       : 'empty',
        'Sec-Fetch-Mode'       : 'cors',
        'Sec-Fetch-Site'       : 'same-origin'
      }
    });
    return true;
  } catch (error) {
    warn(`[TRACKING] step="${step}" failed: ${error?.message || error}`);
    return false;
  }
}
