// src/transport/socketClient.js
// ----------------------------------------------------------------------------
//  ForgeHX 1.350 WebSocket client matching SocketConnectionProvider,
//  SocketModel, SocketAuthenticationService, ChatService room joins,
//  and StateLogManager / SocketStateTrackerHandler 1:1:
//    - Single-object ServerRequest JSON framing sharing state.nextRequestId
//    - Authenticates with SocketAuthenticationService.authWithToken([token])
//    - Joins chat rooms (chat_global, chat_neighbors, chat_clan) after auth
//    - Queues inbound push messages until ConfigureSocketCommand calls startHandling()
//    - Keepalive: sends raw "PING" every 30s + random(0, 1000)ms; ignores "PONG"
//    - Periodic LogService.logState reporting using intervalPools from setLogState
//    - Reconnect: 5-10s cooldown -> [1,2,4,8,15,30]s + 0-2s jitter (max 15)
//    - Re-auth: up to 3 retries with 3-8s random delay on auth failure
// ----------------------------------------------------------------------------
import WebSocket           from 'ws';
import chalk               from 'chalk';
import { state }           from '../stateStore.js';
import { log, warn, err }  from '../logger.js';
import { responseHandler } from '../packetHandler.js';
import { recordWsEvent }   from '../utils/packetLogger.js';

const RECONNECTION_TIMEOUTS    = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000];
const RANDOM_TIMEOUT_MAX       = 2_000;
const MAX_CONNECTION_ATTEMPTS  = 15;
const MAX_FAILED_AUTH_ATTEMPTS = 3;
const PING_BASE_MS             = 30_000;
const PING_JITTER_MS           = 1_000;
const RECONNECT_COOLDOWN_MIN   = 5_000;
const RECONNECT_COOLDOWN_MAX   = 10_000;

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';

export class SocketClient {
  constructor({
    url,
    token,
    worldId,
    jar,
    userAgent = DEFAULT_USER_AGENT,
    acceptLanguage = 'en-GB,en-US;q=0.9,en;q=0.8'
  }) {
    this.url            = url;
    this.token          = token;
    this.worldId        = worldId;
    this.jar            = jar;
    this.userAgent      = userAgent;
    this.acceptLanguage = acceptLanguage;

    this._ws                     = null;
    this._connected              = false;
    this._authenticated          = false;
    this._closedIntentionally    = false;
    this._queueMessages          = true;
    this._queuedMessages         = [];
    this._pingTimer              = null;
    this._reconnectCooldownTimer = null;
    this._reconnectTimer         = null;
    this._reauthTimer            = null;
    this._stateLogTimer          = null;
    this._reconnectTries         = 0;
    this._failedAuthAttempts     = 0;
    this._activePools            = new Set();
    this._pendingPoolNoAuth      = null;
    this._chatRooms              = new Set();
    this._joinedChatRooms        = new Set();
    this._lastAuthRequestId      = null;

    // SocketStateTrackerHandler fields (matches LogService.logState VO)
    this._connectionState        = 0; // 0=disconnected, 1=connected, 2=authenticated
    this._connectionStartMs      = 0;
    this._reconnectCount         = 0;
    this._elapsedGameStartMs     = Date.now();
    this._stateLogConfig         = null;
    this._stateLogReporter       = null;
  }

  get isConnected() {
    return this._connected;
  }

  get isAuthenticated() {
    return this._authenticated;
  }

  get isReady() {
    return this._connected && this._authenticated;
  }

  /**
   * Open the WebSocket connection with the exact browser handshake headers & cookies.
   */
  connect(openTimeoutMs = 5_000) {
    this._closedIntentionally = false;
    return this._connectToSocket(openTimeoutMs);
  }

  /**
   * Cleanly shut down the socket, keepalive ping, state logging, and reconnect timers.
   */
  close() {
    const hadSocket = Boolean(this._ws || this._connected);
    this._closedIntentionally = true;
    this.stopStateLogging();
    this._clearReconnectTimers();
    this._resetSocket();
    if (hadSocket) {
      recordWsEvent('WS_CLOSE', { worldId: this.worldId, reason: 'client_close' });
    }
    this._connected           = false;
    this._authenticated       = false;
    this._connectionState     = 0;
    this._joinedChatRooms.clear();
    state.socketConnected     = false;
    state.socketAuthenticated = false;
  }

  /**
   * Flush all messages buffered during startup and switch to live dispatch
   * (matches SocketConnectionProvider.startHandling).
   */
  startHandling() {
    if (!this._queueMessages) return;
    this._queueMessages = false;
    const pending = this._queuedMessages;
    this._queuedMessages = [];
    for (const msg of pending) {
      this._dispatchParsedMessage(msg);
    }
  }

  /**
   * Build the `ConnectionState` telemetry payload matching ForgeHX's `SocketStateTrackerHandler`.
   */
  getConnectionStateVO() {
    const connectedTime =
      this._connectionState === 2 && this._connectionStartMs > 0
        ? Math.floor((Date.now() - this._connectionStartMs) / 1_000)
        : 0;

    return {
      __class__    : 'ConnectionState',
      state        : this._connectionState,
      componentId  : 'socketServer',
      connectedTime,
      reconnects   : this._reconnectCount
    };
  }

  /**
   * Start periodic `LogService.logState` reporting driven by `LogService.setLogState.intervalPools`
   * (e.g. `{ "0": 300, "900": 600 }` -> every 300s until 900s elapsed, then every 600s).
   */
  startStateLogging(config, reportFn) {
    this.stopStateLogging();
    if (!config?.intervalPools || typeof reportFn !== 'function') return;

    const pools = Object.entries(config.intervalPools)
      .map(([threshold, interval]) => ({
        thresholdSec: Number(threshold),
        intervalSec : Number(interval)
      }))
      .filter(p => Number.isFinite(p.thresholdSec) && Number.isFinite(p.intervalSec) && p.intervalSec > 0)
      .sort((a, b) => a.thresholdSec - b.thresholdSec);

    if (pools.length === 0) return;

    this._stateLogConfig   = pools;
    this._stateLogReporter = reportFn;
    this._scheduleNextStateLog();
  }

  stopStateLogging() {
    if (this._stateLogTimer) {
      clearTimeout(this._stateLogTimer);
      this._stateLogTimer = null;
    }
  }

  _scheduleNextStateLog() {
    if (this._closedIntentionally || !this._stateLogConfig || !this._stateLogReporter) return;

    const elapsedSec = Math.floor((Date.now() - this._elapsedGameStartMs) / 1_000);
    let activePool = this._stateLogConfig[0];
    for (const p of this._stateLogConfig) {
      if (elapsedSec >= p.thresholdSec) activePool = p;
    }

    const delayMs = activePool.intervalSec * 1_000;
    this._stateLogTimer = setTimeout(async () => {
      this._stateLogTimer = null;
      if (this._closedIntentionally) return;
      try {
        await this._stateLogReporter(this.getConnectionStateVO());
      } catch { /* non-fatal telemetry */ }
      this._scheduleNextStateLog();
    }, delayMs);

    if (this._stateLogTimer.unref) this._stateLogTimer.unref();
  }

  /**
   * Send a single ServerRequest object over the WebSocket (NOT wrapped in an array),
   * sharing `state.nextRequestId` with HTTP `/game/json` requests.
   */
  send(requestClass, requestMethod, requestData = []) {
    if (!this._ws || !this._connected) {
      warn(`[WS] Not connected – unable to send ${requestClass}.${requestMethod}`);
      return null;
    }

    const requestId = state.nextRequestId++;
    state.lastRequestId = requestId;
    state.sentRequestIds.push(requestId);

    const payload = {
      __class__: 'ServerRequest',
      requestData,
      requestClass,
      requestMethod,
      requestId
    };

    this._ws.send(JSON.stringify(payload));
    recordWsEvent('WS_SEND', { worldId: this.worldId, frame: payload });
    return requestId;
  }

  authenticate() {
    if (!this.token) {
      warn('[WS] Missing socketToken – skipping SocketAuthenticationService.authWithToken');
      return null;
    }
    const reqId = this.send('SocketAuthenticationService', 'authWithToken', [this.token]);
    this._lastAuthRequestId = reqId;
    return reqId;
  }

  joinChat(roomName) {
    if (!roomName) return;
    this._chatRooms.add(roomName);
    if (!this._connected || !this._authenticated) return;
    if (this._joinedChatRooms.has(roomName)) return;
    this._joinedChatRooms.add(roomName);
    this.send('ChatService', 'joinChat', [roomName]);
  }

  leaveChat(roomName) {
    if (!roomName) return;
    this._chatRooms.delete(roomName);
    this._joinedChatRooms.delete(roomName);
    if (this._connected) {
      this.send('ChatService', 'leaveChat', [roomName]);
    }
  }

  joinConnectionPool(poolName) {
    if (!poolName) return;
    this._activePools.add(poolName);
    if (!this._authenticated) {
      this._pendingPoolNoAuth = poolName;
      if (this._connected) this.authenticate();
      return;
    }
    this.send('SocketAuthenticationService', 'joinConnectionPool', [poolName]);
  }

  leaveConnectionPool(poolName) {
    if (!poolName) return;
    this._activePools.delete(poolName);
    if (this._connected) {
      this.send('SocketAuthenticationService', 'leaveConnectionPool', [poolName]);
    }
  }

  _buildHandshakeHeaders() {
    const origin = `https://${this.worldId}.forgeofempires.com`;
    const cookieUrl = `${origin}/socket/`;
    const cookieHeader = this.jar?.getCookieStringSync
      ? this.jar.getCookieStringSync(cookieUrl)
      : '';

    const headers = {
      Origin            : origin,
      'User-Agent'      : this.userAgent,
      Accept            : '*/*',
      'Accept-Language' : this.acceptLanguage,
      Pragma            : 'no-cache',
      'Cache-Control'   : 'no-cache',
      'Sec-Fetch-Dest'  : 'empty',
      'Sec-Fetch-Mode'  : 'websocket',
      'Sec-Fetch-Site'  : 'same-origin'
    };

    if (cookieHeader) {
      headers.Cookie = cookieHeader;
    }

    return headers;
  }

  _connectToSocket(openTimeoutMs = 0) {
    this._resetSocket();

    return new Promise(resolve => {
      let settled = false;
      const done = ok => {
        if (settled) return;
        settled = true;
        if (timeoutId) clearTimeout(timeoutId);
        resolve(ok);
      };

      const timeoutId = openTimeoutMs > 0
        ? setTimeout(() => {
            warn(`[WS] Handshake still pending after ${openTimeoutMs}ms; continuing startup`);
            done(false);
          }, openTimeoutMs)
        : null;
      if (timeoutId?.unref) timeoutId.unref();

      const handshakeHeaders = this._buildHandshakeHeaders();
      recordWsEvent('WS_CONNECT', {
        url    : this.url,
        worldId: this.worldId,
        headers: handshakeHeaders
      });

      const ws = new WebSocket(this.url, {
        headers           : handshakeHeaders,
        perMessageDeflate : true
      });

      this._ws = ws;

      const onOpen = () => {
        this._onSocketConnected();
        done(true);
      };
      const onClose = (code, reason) => {
        this._onSocketDisconnected(code, reason);
        done(false);
      };
      const onError = error => {
        this._onSocketConnectionFault(error);
        done(false);
      };
      const onMessage = raw => this._onSocketMessage(raw);

      ws._foeListeners = { onOpen, onClose, onError, onMessage };
      ws.on('open', onOpen);
      ws.on('close', onClose);
      ws.on('error', onError);
      ws.on('message', onMessage);
    });
  }

  _resetSocket() {
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
    if (this._reauthTimer) {
      clearTimeout(this._reauthTimer);
      this._reauthTimer = null;
    }
    if (this._ws) {
      const ws = this._ws;
      this._ws = null;
      if (ws._foeListeners) {
        ws.off('open', ws._foeListeners.onOpen);
        ws.off('close', ws._foeListeners.onClose);
        ws.off('error', ws._foeListeners.onError);
        ws.off('message', ws._foeListeners.onMessage);
      }
      ws.on('error', () => {});
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      } catch { /* ignore */ }
    }
  }

  _clearReconnectTimers() {
    if (this._reconnectCooldownTimer) {
      clearTimeout(this._reconnectCooldownTimer);
      this._reconnectCooldownTimer = null;
    }
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
  }

  _onSocketConnected() {
    if (this._connectionStartMs !== 0) {
      this._reconnectCount++;
    }
    this._connectionStartMs = Date.now();
    this._connectionState   = 1;
    this._connected         = true;
    state.socketConnected   = true;
    this._joinedChatRooms.clear();
    this._clearReconnectTimers();

    // Exact ForgeHX keepalive timer: 30000 + random(0, 1000) ms
    const pingIntervalMs = PING_BASE_MS + Math.floor(Math.random() * PING_JITTER_MS);
    this._pingTimer = setInterval(() => this._sendPing(), pingIntervalMs);
    if (this._pingTimer.unref) this._pingTimer.unref();

    recordWsEvent('WS_OPEN', { url: this.url, worldId: this.worldId });
    log(`[WS] Connected to ${chalk.cyan(this.url)}`);
    this.authenticate();
  }

  _sendPing() {
    if (this._connected && this._ws?.readyState === WebSocket.OPEN) {
      try {
        this._ws.send('PING');
        recordWsEvent('WS_PING', { worldId: this.worldId, frame: 'PING' });
      } catch { /* close handler will schedule reconnect */ }
    }
  }

  _onSocketMessage(raw) {
    const text = typeof raw === 'string' ? raw : raw.toString('utf8');
    if (text === 'PONG') {
      recordWsEvent('WS_PONG', { worldId: this.worldId, frame: 'PONG' });
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      recordWsEvent('WS_MESSAGE', { worldId: this.worldId, frame: text.slice(0, 200) });
      warn(`[WS] Received non-JSON frame: ${text.slice(0, 120)}`);
      return;
    }

    recordWsEvent('WS_MESSAGE', { worldId: this.worldId, frame: parsed });

    if (this._handleAuthIfPresent(parsed)) {
      return;
    }

    if (this._queueMessages) {
      this._queuedMessages.push(parsed);
    } else {
      this._dispatchParsedMessage(parsed);
    }
  }

  _handleAuthIfPresent(parsed) {
    const items = Array.isArray(parsed) ? parsed : [parsed];
    const authResp = items.find(
      r => r?.requestClass === 'SocketAuthenticationService' && r?.requestMethod === 'authWithToken'
    );
    if (!authResp) return false;

    const ok = Boolean(authResp.responseData);
    this._authenticated       = ok;
    state.socketAuthenticated = ok;

    if (ok) {
      this._connectionState    = 2;
      this._failedAuthAttempts = 0;
      this._reconnectTries     = 0;
      log(`[WS] Authenticated on ${chalk.cyan(this.worldId)}`);

      // Rejoin any pending or previously active connection pools
      const poolsToJoin = new Set(this._activePools);
      if (this._pendingPoolNoAuth) {
        poolsToJoin.add(this._pendingPoolNoAuth);
        this._pendingPoolNoAuth = null;
      }
      for (const pool of poolsToJoin) {
        this.send('SocketAuthenticationService', 'joinConnectionPool', [pool]);
      }

      // Join any chat rooms queued before authentication completed
      for (const room of this._chatRooms) {
        if (!this._joinedChatRooms.has(room)) {
          this._joinedChatRooms.add(room);
          this.send('ChatService', 'joinChat', [room]);
        }
      }
    } else {
      this._connectionState = 1;
      this._failedAuthAttempts++;
      warn(`[WS] authWithToken failed (attempt ${this._failedAuthAttempts}/${MAX_FAILED_AUTH_ATTEMPTS})`);
      this._scheduleReauthenticate();
    }

    const rest = items.filter(r => r !== authResp);
    if (rest.length > 0) {
      if (this._queueMessages) this._queuedMessages.push(rest);
      else this._dispatchParsedMessage(rest);
    }
    return true;
  }

  _scheduleReauthenticate() {
    if (this._closedIntentionally) return;
    if (this._failedAuthAttempts <= MAX_FAILED_AUTH_ATTEMPTS) {
      const delayMs = (3 + 5 * Math.random()) * 1_000;
      this._reauthTimer = setTimeout(() => {
        this._reauthTimer = null;
        if (this._connected && !this._closedIntentionally) {
          this.authenticate();
        }
      }, delayMs);
      if (this._reauthTimer.unref) this._reauthTimer.unref();
    } else {
      this._failedAuthAttempts = 0;
      err('[WS] Max failed authentication attempts reached; scheduling reconnect');
      this._requestReconnect();
    }
  }

  _dispatchParsedMessage(parsed) {
    const items = Array.isArray(parsed) ? parsed : [parsed];
    for (const item of items) {
      if (item?.__class__ === 'Error') {
        warn(`[WS] Server Error: ${item.title || 'Unknown'} - ${item.message || ''}`);
        continue;
      }
      try {
        responseHandler.handleResponse(item);
      } catch (handlerErr) {
        err('[WS] Response handler error:', handlerErr);
      }
    }
  }

  _onSocketDisconnected(code, reason) {
    recordWsEvent('WS_CLOSE', { worldId: this.worldId, code, reason });
    if (!this._closedIntentionally) {
      this._requestReconnect();
    }
  }

  _onSocketConnectionFault(error) {
    recordWsEvent('WS_ERROR', { worldId: this.worldId, error });
    if (!this._closedIntentionally) {
      warn(`[WS] Connection fault: ${error?.message || error}`);
      this._requestReconnect();
    }
  }

  _requestReconnect() {
    if (this._closedIntentionally) return;
    this._resetSocket();
    this._connected           = false;
    this._authenticated       = false;
    this._connectionState     = 0;
    this._joinedChatRooms.clear();
    state.socketConnected     = false;
    state.socketAuthenticated = false;

    if (this._reconnectCooldownTimer || this._reconnectTimer) return;

    const cooldownMs =
      RECONNECT_COOLDOWN_MIN +
      Math.floor(Math.random() * (RECONNECT_COOLDOWN_MAX - RECONNECT_COOLDOWN_MIN));

    this._reconnectCooldownTimer = setTimeout(() => {
      this._reconnectCooldownTimer = null;
      this._startReconnecting();
    }, cooldownMs);
    if (this._reconnectCooldownTimer.unref) this._reconnectCooldownTimer.unref();
  }

  _startReconnecting() {
    if (this._closedIntentionally) return;
    if (this._reconnectTries >= MAX_CONNECTION_ATTEMPTS) {
      err(`[WS] Max reconnect attempts (${MAX_CONNECTION_ATTEMPTS}) reached – giving up`);
      return;
    }

    const idx = Math.min(this._reconnectTries, RECONNECTION_TIMEOUTS.length - 1);
    const delayMs = RECONNECTION_TIMEOUTS[idx] + Math.floor(Math.random() * RANDOM_TIMEOUT_MAX);
    this._reconnectTries++;

    recordWsEvent('WS_RECONNECT', { worldId: this.worldId, attempt: this._reconnectTries, delayMs });

    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      if (!this._closedIntentionally && !this._connected) {
        log(`[WS] Reconnecting (attempt ${this._reconnectTries}/${MAX_CONNECTION_ATTEMPTS})…`);
        this._connectToSocket(5_000).then(ok => {
          if (!ok && !this._closedIntentionally) {
            this._startReconnecting();
          }
        });
      }
    }, delayMs);
    if (this._reconnectTimer.unref) this._reconnectTimer.unref();
  }
}

let activeSocket = null;

export function setActiveSocket(client) {
  if (activeSocket && activeSocket !== client) {
    activeSocket.close();
  }
  activeSocket = client;
}

export function getActiveSocket() {
  return activeSocket;
}

export function closeActiveSocket() {
  if (activeSocket) {
    activeSocket.close();
    activeSocket = null;
  }
}
