// src/transport/tracking.js
// Sends ForgeHX `/game/tracking?action=track_loading_process&step=...` GET pings
// with exact browser headers and `encodeURIComponent` query encoding (%20, literal parens)
// matching jQuery `$.get` and live HAR captures.

import { state }              from '../stateStore.js';
import { warn }               from '../logger.js';
import { recordHttpExchange } from '../utils/packetLogger.js';

export const DEFAULT_GPU_LABEL =
  'ANGLE (Intel, Intel(R) HD Graphics 400 Direct3D11 vs_5_0 ps_5_0), or similar';

/**
 * Encode query parameters identically to jQuery's `$.get` (`encodeURIComponent`),
 * using `%20` for spaces and keeping `(` / `)` unencoded.
 */
export function buildTrackingQuery(step, details = {}) {
  const entries = [
    ['action', 'track_loading_process'],
    ['step', step],
    ...Object.entries(details).filter(([, v]) => v != null)
  ];
  return entries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
}

export async function trackLoadingProcess({ client, jar }, step, details = {}) {
  if (!client || !state.currentWorld) return false;

  const qs  = buildTrackingQuery(step, details);
  const url = `https://${state.currentWorld}.forgeofempires.com/game/tracking?${qs}`;
  const referer =
    state.gameIndexUrl ||
    `https://${state.currentWorld}.forgeofempires.com/game/index?ref=master-page-login`;

  const reqHeaders = {
    'Client-Identification': 'platformType=html5',
    'X-Requested-With'     : 'XMLHttpRequest',
    'Referer'              : referer,
    'Sec-Fetch-Dest'       : 'empty',
    'Sec-Fetch-Mode'       : 'cors',
    'Sec-Fetch-Site'       : 'same-origin'
  };

  const startedAt = Date.now();
  try {
    const res = await client.get(url, {
      cookieJar: jar,
      http2    : true,
      headers  : reqHeaders
    });
    const effectiveHeaders = res?.request?.options?.headers || reqHeaders;
    recordHttpExchange({
      label      : 'game_tracking',
      method     : 'GET',
      url,
      reqHeaders : effectiveHeaders,
      statusCode : res?.statusCode ?? 200,
      resHeaders : res?.headers,
      startedAtMs: startedAt,
      durationMs : Date.now() - startedAt,
      jar
    });
    return true;
  } catch (error) {
    const effectiveHeaders = error?.request?.options?.headers || reqHeaders;
    recordHttpExchange({
      label      : 'game_tracking',
      method     : 'GET',
      url,
      reqHeaders : effectiveHeaders,
      startedAtMs: startedAt,
      durationMs : Date.now() - startedAt,
      error,
      jar
    });
    warn(`[TRACKING] step="${step}" failed: ${error?.message || error}`);
    return false;
  }
}
