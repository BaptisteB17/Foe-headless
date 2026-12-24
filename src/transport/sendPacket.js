import { buildSignature }                from '../utils/signature.js';
import { getClientIdentificationHeader } from '../utils/clientHeader.js';
import { recordHttpExchange }            from '../utils/packetLogger.js';
import { state }                         from '../stateStore.js';
import { log, err }                      from '../logger.js';
import { responseHandler }               from '../packetHandler.js';

let activeTransport = {
  client: null,
  jar: null
};

export function setActiveTransport({ client, jar }) {
  activeTransport = { client, jar };
}

export function getActiveTransport() {
  return activeTransport;
}

const requestQueue = [];
let isProcessingQueue = false;

async function _dispatchPacket({ client: game, jar }, payload) {
  if (!game) {
    throw new Error('No active game HTTP client configured for sendPacket');
  }
  if (!state.currentWorld || !state.worldCatalogHash) {
    throw new Error('World connection not initialized (missing currentWorld or worldCatalogHash)');
  }

  const body       = JSON.stringify(payload);
  const signature  = buildSignature(body);
  const url        = `https://${state.currentWorld}.forgeofempires.com/game/json?h=${state.worldCatalogHash}`;
  const reqHeaders = {
    'Content-Type'         : 'application/json',
    'Signature'            : signature,
    'Client-Identification': getClientIdentificationHeader(),
    'Origin'               : `https://${state.currentWorld}.forgeofempires.com`,
    'Referer'              : state.gameIndexUrl || `https://${state.currentWorld}.forgeofempires.com/game/index?ref=master-page-login`,
    'Sec-Fetch-Dest'       : 'empty',
    'Sec-Fetch-Mode'       : 'cors',
    'Sec-Fetch-Site'       : 'same-origin'
  };

  const startedAt = Date.now();
  let res;
  try {
    res = await game.post(url, {
      body,
      cookieJar: jar,
      http2    : true,
      headers  : reqHeaders
    });
  } catch (networkErr) {
    recordHttpExchange({
      label      : 'game_json',
      method     : 'POST',
      url,
      reqHeaders : networkErr?.request?.options?.headers || reqHeaders,
      reqBody    : payload,
      startedAtMs: startedAt,
      durationMs : Date.now() - startedAt,
      error      : networkErr,
      jar
    });
    err('[NETWORK]', networkErr.message);
    throw networkErr;
  }

  if (res.statusCode !== 200) {
    err(`[HTTP ${res.statusCode}]`, res.body);
  }

  const responses = JSON.parse(res.body);

  recordHttpExchange({
    label      : 'game_json',
    method     : 'POST',
    url,
    reqHeaders : res?.request?.options?.headers || reqHeaders,
    reqBody    : payload,
    statusCode : res.statusCode,
    resHeaders : res.headers,
    resBody    : responses,
    startedAtMs: startedAt,
    durationMs : Date.now() - startedAt,
    jar
  });

  if (Array.isArray(responses)) {
    responses.forEach(rsp => {
      try {
        responseHandler.handleResponse(rsp);
      } catch (handlerErr) {
        log('[RESPONSE HANDLER ERROR]', handlerErr);
      }
    });
  }

  return responses;
}

function drainQueue() {
  if (isProcessingQueue || requestQueue.length === 0) return;
  isProcessingQueue = true;

  const { ctx, payload, resolve, reject } = requestQueue[0];
  _dispatchPacket(ctx, payload)
    .then(res => {
      requestQueue.shift();
      isProcessingQueue = false;
      resolve(res);
      drainQueue();
    })
    .catch(error => {
      requestQueue.shift();
      isProcessingQueue = false;
      reject(error);
      drainQueue();
    });
}

/**
 * Send a game JSON-RPC payload batch through the serialized FIFO queue.
 * Accepts either `sendPacket({ client, jar }, payload)` or `sendPacket(payload)`.
 */
export function sendPacket(ctxOrPayload, maybePayload) {
  const isSingleArg = maybePayload === undefined && Array.isArray(ctxOrPayload);
  const ctx     = isSingleArg ? activeTransport : {
    client: ctxOrPayload?.client ?? activeTransport.client,
    jar   : ctxOrPayload?.jar ?? activeTransport.jar
  };
  const payload = isSingleArg ? ctxOrPayload : maybePayload;

  return new Promise((resolve, reject) => {
    requestQueue.push({ ctx, payload, resolve, reject });
    drainQueue();
  });
}

/**
 * 1:1 alias matching FoE-Tool's `sendCustomRequest(payload)` API.
 */
export function sendCustomRequest(payload) {
  return sendPacket(activeTransport, payload);
}