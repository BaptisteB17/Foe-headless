// src/session.js
import got                      from 'got';
import chalk                    from 'chalk';
import { CookieJar }            from 'tough-cookie';
import { log }                  from './logger.js';
import { state }                from './stateStore.js';
import { sleep, randomBetween } from './utils/sleep.js';
import { resolveBrowserProfile } from './utils/browserProfile.js';
import {
  seedMandatoryCookies,
  seedMetricsUvId,
  seedUrlParameters,
  seedIgConvLastSite
} from './utils/forgeCookies.js';
import { setActiveTransport }   from './transport/sendPacket.js';
import { recordHttpExchange }   from './utils/packetLogger.js';
import {
  SocketClient,
  setActiveSocket,
  closeActiveSocket
} from './transport/socketClient.js';

// Cache parsed ForgeHX bundle values across world switches in the same session
const forgeBundleCache = new Map();

/**
 * Extract `{ server, hash }` from `/game/index` HTML.
 */
export function extractGatewayFromHtml(html, fallbackWorld = null) {
  const fullMatch = /gatewayUrl:\s*['"]https:\/\/([^.'"]+)\.forgeofempires\.com\/game\/json\?h=([^'"]+)['"]/.exec(html);
  if (fullMatch) {
    return { server: fullMatch[1], hash: fullMatch[2] };
  }
  const hOnly = /gatewayUrl:\s*['"][^'"]*?\?h=([^'"]+)['"]/.exec(html);
  if (hOnly) {
    return { server: fallbackWorld, hash: hOnly[1] };
  }
  return null;
}

/**
 * Extract `{ socketGatewayUrl, socketToken }` from `/game/index` HTML.
 */
export function extractSocketConfigFromHtml(html, fallbackWorld = null) {
  let socketGatewayUrl = null;

  const protoMatch = /socketGatewayUrl:\s*\([^)]*\)\s*\+\s*['"]([^'"]+)['"]/.exec(html);
  if (protoMatch) {
    socketGatewayUrl = `wss${protoMatch[1]}`;
  } else {
    const directMatch = /socketGatewayUrl:\s*['"](wss?:\/\/[^'"]+)['"]/.exec(html);
    if (directMatch) {
      socketGatewayUrl = directMatch[1];
    } else if (fallbackWorld) {
      socketGatewayUrl = `wss://${fallbackWorld}.forgeofempires.com/socket/`;
    }
  }

  const tokenMatch = /socketToken:\s*['"]([^'"]+)['"]/.exec(html);
  const socketToken = tokenMatch ? tokenMatch[1] : null;

  return { socketGatewayUrl, socketToken };
}

/**
 * Extract the live ForgeHX client bundle URL from `/game/index` HTML,
 * supporting Haxe 5 / OpenFL 7 filenames while ignoring example comments.
 */
export function extractForgeHXUrlFromHtml(html) {
  const bundleVarMatch = /\bclientBundleUrl\s*=\s*['"]([^'"]*ForgeHX-[^'"]+\.js)['"]/.exec(html);
  if (bundleVarMatch) return bundleVarMatch[1];

  const scriptTagMatch = /<script[^>]+src=['"]([^'"]*ForgeHX-[^'"]+\.js)['"]/i.exec(html);
  if (scriptTagMatch) return scriptTagMatch[1];

  const genericRe = /['"](https?:\/\/[^'"]*ForgeHX-[^'"]+\.js)['"]/g;
  let m;
  while ((m = genericRe.exec(html)) !== null) {
    const candidate = m[1];
    if (candidate.includes('foezz.innogamescdn.com') || candidate.endsWith('-a1b2c3d4.js')) {
      continue;
    }
    return candidate;
  }
  return null;
}

/**
 * Extract signature salt, Client-Identification metadata, and openflVersion from ForgeHX JS bundle text.
 */
export function parseForgeHXBundle(forgeJs) {
  const saltMatch = /this\._signatureHash\s*\+\s*["']([A-Za-z0-9+/=]+)["']/.exec(forgeJs);
  if (!saltMatch) throw new Error('signature salt not found in ForgeHX bundle');

  const versionMatch = /\("Client-Identification",\s*\["version=([\d.]+)",\s*"requiredVersion=([\d.]+)"/.exec(forgeJs);
  if (!versionMatch) throw new Error('Client-Identification header versions not found in ForgeHX bundle');

  const platformMatch = /_getPlatformForClientIdentifiaction\s*:\s*function\s*\(\)\s*{\s*return\s*["']([^"']+)["']\s*}/.exec(forgeJs);
  const platformVersionMatch = /_getPlatformVersionForClientIdentification\s*:\s*function\s*\(\)\s*{\s*return\s*["']([^"']+)["']\s*}/.exec(forgeJs);
  if (!platformMatch || !platformVersionMatch) {
    throw new Error('platform info not found in ForgeHX bundle');
  }

  const openflMatch = /openflVersion\s*=\s*["']([^"']+)["']/.exec(forgeJs) ||
    /openflVersion\s*:\s*["']([^"']+)["']/.exec(forgeJs);

  return {
    salt           : saltMatch[1],
    version        : versionMatch[1],
    requiredVersion: versionMatch[2],
    platform       : platformMatch[1],
    platformVersion: platformVersionMatch[1],
    openflVersion  : openflMatch ? openflMatch[1] : 'OFL-7.1.1'
  };
}

/**
 * Resolve which world IDs to run against based on CLI/config and player's active worlds.
 */
export function resolveTargetWorlds(cfg = {}) {
  const playerWorldIds = Object.keys(state.player.worlds || {});

  if (cfg.world) {
    if (cfg.world === 'all') return playerWorldIds;
    return String(cfg.world)
      .split(',')
      .map(w => w.trim())
      .filter(Boolean);
  }

  if (cfg.worlds) {
    if (cfg.worlds === 'all') return playerWorldIds;
    if (Array.isArray(cfg.worlds) && cfg.worlds.length > 0) {
      return cfg.worlds.map(w => String(w).trim()).filter(Boolean);
    }
  }

  if (playerWorldIds.length === 0) return [];
  return [playerWorldIds[6] ?? playerWorldIds[0]];
}

/**
 * Load a world's `/game/index` login URL, reset per-world runtime state,
 * extract gateway hash, socket config & ForgeHX keys, and register SocketClient
 * (startup() triggers connect() at exact ForgeHX bootstrap timing).
 */
export async function connectWorldFromLoginUrl({
  loginUrl,
  expectedWorldId = null,
  jar,
  region = 'fr',
  browserProfile = null,
  autoConnectSocket = false
}) {
  const profile = browserProfile || resolveBrowserProfile({ region });
  const portalOrigin = `https://${region}0.forgeofempires.com`;
  const indexHeaders = {
    'user-agent'               : profile.userAgent,
    'accept'                   : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'accept-language'          : profile.acceptLanguage,
    'referer'                  : `${portalOrigin}/`,
    'upgrade-insecure-requests': '1',
    'sec-fetch-dest'           : 'document',
    'sec-fetch-mode'           : 'navigate',
    'sec-fetch-site'           : 'same-site',
    'sec-fetch-user'           : '?1',
    'priority'                 : 'u=0, i'
  };
  const indexStart = Date.now();
  const resp = await got.get(loginUrl, {
    cookieJar: jar,
    http2    : true,
    headers  : indexHeaders
  });
  const html = resp.body;

  const gw = extractGatewayFromHtml(html, expectedWorldId);
  const scriptUrl = extractForgeHXUrlFromHtml(html);

  if (!gw?.hash || !scriptUrl) {
    throw new Error('unable to extract gateway h hash or ForgeHX bundle URL from /game/index');
  }

  const resolvedWorld = gw.server || expectedWorldId;
  if (!resolvedWorld) {
    throw new Error('unable to determine target world identifier from login page');
  }

  closeActiveSocket();

  state.switchWorld(resolvedWorld);
  state.loginTimestamp   = Date.now();
  state.worldCatalogHash = gw.hash;
  state.gameIndexUrl     = resp.url?.includes('/game/index')
    ? resp.url
    : `https://${resolvedWorld}.forgeofempires.com/game/index?ref=master-page-login`;

  const { socketGatewayUrl, socketToken } = extractSocketConfigFromHtml(html, resolvedWorld);
  state.socketGatewayUrl = socketGatewayUrl;
  state.socketToken      = socketToken;

  recordHttpExchange({
    label      : 'game_index',
    method     : 'GET',
    url        : resp.url || loginUrl,
    reqHeaders : resp?.request?.options?.headers || indexHeaders,
    statusCode : resp.statusCode,
    resHeaders : resp.headers,
    resBody    : {
      htmlBytes       : Buffer.byteLength(html, 'utf8'),
      world           : resolvedWorld,
      hasGatewayHash  : Boolean(gw?.hash),
      hasSocketToken  : Boolean(socketToken),
      socketGatewayUrl,
      forgeHXUrl      : scriptUrl
    },
    startedAtMs: indexStart,
    durationMs : Date.now() - indexStart,
    jar
  });

  seedIgConvLastSite(jar, `https://${resolvedWorld}.forgeofempires.com/game/index`);

  let parsed = forgeBundleCache.get(scriptUrl);
  if (!parsed) {
    const hxHeaders = {
      'user-agent'     : profile.userAgent,
      'accept'         : '*/*',
      'accept-language': profile.acceptLanguage,
      'origin'         : `https://${resolvedWorld}.forgeofempires.com`,
      'referer'        : `https://${resolvedWorld}.forgeofempires.com/`,
      'sec-fetch-dest' : 'script',
      'sec-fetch-mode' : 'cors',
      'sec-fetch-site' : 'cross-site'
    };
    const hxStart = Date.now();
    const hxResp = await got.get(scriptUrl, {
      http2  : true,
      headers: hxHeaders
    });
    const forgeJs = hxResp.body;
    parsed = parseForgeHXBundle(forgeJs);
    forgeBundleCache.set(scriptUrl, parsed);

    recordHttpExchange({
      label      : 'forgehx_bundle',
      method     : 'GET',
      url        : scriptUrl,
      reqHeaders : hxResp?.request?.options?.headers || hxHeaders,
      statusCode : hxResp.statusCode,
      resHeaders : hxResp.headers,
      resBody    : {
        jsBytes        : Buffer.byteLength(forgeJs, 'utf8'),
        version        : parsed.version,
        requiredVersion: parsed.requiredVersion,
        platform       : parsed.platform,
        platformVersion: parsed.platformVersion,
        openflVersion  : parsed.openflVersion
      },
      startedAtMs: hxStart,
      durationMs : Date.now() - hxStart
    });
  }

  state.signatureSalt = parsed.salt;
  state.openflVersion = parsed.openflVersion || 'OFL-7.1.1';
  state.setHeaderInfo(
    parsed.version,
    parsed.requiredVersion,
    parsed.platform,
    parsed.platformVersion
  );

  if (socketGatewayUrl) {
    const wsClient = new SocketClient({
      url           : socketGatewayUrl,
      token         : socketToken,
      worldId       : resolvedWorld,
      jar,
      userAgent     : profile.userAgent,
      acceptLanguage: profile.acceptLanguage
    });
    setActiveSocket(wsClient);
    if (autoConnectSocket) {
      await wsClient.connect(5_000);
    }
  }

  return resolvedWorld;
}

/**
 * Join a specific world via `play_now_login` and initialize its gateway hash & ForgeHX keys.
 */
export async function joinWorld({ worldId, jar, region = 'fr', browserProfile = null }) {
  const profile = browserProfile || resolveBrowserProfile({ region });
  const portalOrigin = `https://${region}0.forgeofempires.com`;

  const joinUrl = `${portalOrigin}/start/index?action=play_now_login`;
  const joinHeaders = {
    origin            : portalOrigin,
    referer           : `${portalOrigin}/page/`,
    'user-agent'      : profile.userAgent,
    'accept-language' : profile.acceptLanguage,
    'x-requested-with': 'XMLHttpRequest',
    'content-type'    : 'application/x-www-form-urlencoded'
  };
  const joinStart = Date.now();
  const joinResp = await got.post(joinUrl, {
    cookieJar: jar,
    form     : { json: JSON.stringify({ world_id: worldId }) },
    http2    : true,
    headers  : joinHeaders
  });
  const join = JSON.parse(joinResp.body);

  recordHttpExchange({
    label      : 'play_now_login',
    method     : 'POST',
    url        : joinUrl,
    reqHeaders : joinResp?.request?.options?.headers || joinHeaders,
    reqBody    : { json: JSON.stringify({ world_id: worldId }) },
    statusCode : joinResp.statusCode,
    resHeaders : joinResp.headers,
    resBody    : join,
    startedAtMs: joinStart,
    durationMs : Date.now() - joinStart,
    jar
  });

  if (!join?.login_url) {
    throw new Error(`play_now_login response missing login_url for world "${worldId}"`);
  }

  const connectedWorld = await connectWorldFromLoginUrl({
    loginUrl       : join.login_url,
    expectedWorldId: worldId,
    jar,
    region,
    browserProfile : profile
  });

  log(`[CONNECTION] Successful connection to world: ${chalk.yellow(connectedWorld)} (client v${state.header.version})`);
  return connectedWorld;
}

export async function initSession(cfg) {
  const region         = cfg.region || 'fr';
  const browserProfile = resolveBrowserProfile(cfg);
  const playOrigin     = `https://${region}-play.forgeofempires.com`;
  const portalOrigin   = `https://${region}0.forgeofempires.com`;

  /* ── Cookie jar scaffolding (matches browser pre-login cookie state) ── */
  const jar = new CookieJar();
  seedMandatoryCookies(jar, region);
  seedMetricsUvId(jar);
  seedUrlParameters(jar);
  seedIgConvLastSite(jar, `${playOrigin}/`);

  const play = got.extend({
    prefixUrl: playOrigin,
    cookieJar: jar,
    http2    : true,
    headers  : {
      'user-agent'     : browserProfile.userAgent,
      'accept-language': browserProfile.acceptLanguage
    }
  });

  /* ── 1 · Account login ─────────────────────────────────────────────── */
  const loginBody = {
    username     : cfg.username,
    password     : cfg.password,
    useRememberMe: Boolean(cfg.useRememberMe ?? false)
  };
  const loginHeaders = {
    origin : playOrigin,
    referer: `${playOrigin}/`
  };
  const loginStart = Date.now();
  const loginResp = await play.post('api/login', {
    json   : loginBody,
    headers: loginHeaders
  });
  const login = JSON.parse(loginResp.body);

  recordHttpExchange({
    label      : 'api_login',
    method     : 'POST',
    url        : `${playOrigin}/api/login`,
    reqHeaders : loginResp?.request?.options?.headers || loginHeaders,
    reqBody    : loginBody,
    statusCode : loginResp.statusCode,
    resHeaders : loginResp.headers,
    resBody    : login,
    startedAtMs: loginStart,
    durationMs : Date.now() - loginStart,
    jar
  });

  if (!login.redirectUrl) throw new Error('login response missing redirectUrl');
  const redirStart = Date.now();
  const redirHeaders = {
    'user-agent'     : browserProfile.userAgent,
    'accept-language': browserProfile.acceptLanguage
  };
  const redirResp = await got.get(login.redirectUrl, {
    cookieJar: jar,
    http2    : true,
    headers  : redirHeaders
  });
  recordHttpExchange({
    label      : 'login_redirect',
    method     : 'GET',
    url        : login.redirectUrl,
    reqHeaders : redirResp?.request?.options?.headers || redirHeaders,
    statusCode : redirResp.statusCode,
    resHeaders : redirResp.headers,
    resBody    : { htmlBytes: Buffer.byteLength(redirResp.body || '', 'utf8') },
    startedAtMs: redirStart,
    durationMs : Date.now() - redirStart,
    jar
  });
  log(`[CONNECTION] Successful log-in with account: ${chalk.yellow(cfg.username)}`);

  /* ── 2 · World catalogue ───────────────────────────────────────────── */
  await sleep(randomBetween(0.8, 1.2));
  const worldsUrl = `${portalOrigin}/start/index?action=fetch_worlds_for_login_page`;
  const worldsHeaders = {
    origin            : portalOrigin,
    referer           : `${portalOrigin}/page/`,
    'user-agent'      : browserProfile.userAgent,
    'accept-language' : browserProfile.acceptLanguage,
    'x-requested-with': 'XMLHttpRequest'
  };
  const worldsStart = Date.now();
  const worldsResp = await got.post(worldsUrl, {
    cookieJar: jar,
    form     : { json: 'null' },
    http2    : true,
    headers  : worldsHeaders
  });
  const worlds = JSON.parse(worldsResp.body);

  recordHttpExchange({
    label      : 'fetch_worlds',
    method     : 'POST',
    url        : worldsUrl,
    reqHeaders : worldsResp?.request?.options?.headers || worldsHeaders,
    reqBody    : { json: 'null' },
    statusCode : worldsResp.statusCode,
    resHeaders : worldsResp.headers,
    resBody    : {
      playerWorlds: Object.keys(worlds.player_worlds || {}),
      totalWorlds : Array.isArray(worlds.worlds) ? worlds.worlds.length : 0
    },
    startedAtMs: worldsStart,
    durationMs : Date.now() - worldsStart,
    jar
  });

  state.setPlayerInfo(worlds);
  state.setWorldCatalog(worlds.worlds ?? []);

  const targetWorlds = resolveTargetWorlds(cfg);
  if (targetWorlds.length === 0) {
    throw new Error('No playable worlds found on this account');
  }

  /* ── 3 · Join initial world & extract h + ForgeHX 1.350 headers ───── */
  await sleep(randomBetween(0.8, 1.2));
  await joinWorld({ worldId: targetWorlds[0], jar, region, browserProfile });

  const game = got.extend({
    cookieJar: jar,
    http2    : true,
    headers  : {
      'accept'         : '*/*',
      'accept-language': browserProfile.acceptLanguage,
      'user-agent'     : browserProfile.userAgent
    }
  });

  setActiveTransport({ client: game, jar });

  return { play, game, jar, cfg, targetWorlds, region, browserProfile };
}
