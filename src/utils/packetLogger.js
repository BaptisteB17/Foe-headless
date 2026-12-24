// src/utils/packetLogger.js
// ----------------------------------------------------------------------------
//  Structured JSONL packet & lifecycle recorder (`--record-log [file]`).
//  Captures every HTTP request/response (login, world join, /game/index,
//  ForgeHX bundle, /game/tracking, /game/json) and every WebSocket frame
//  with both `startedOffsetMs` and completion `offsetMs` so headless runs can
//  be diffed 1:1 against browser HAR captures.
//
//  Automatically redacts sensitive credentials/tokens/cookie values so logs
//  are safe to inspect and share.
// ----------------------------------------------------------------------------
import fs   from 'node:fs';
import path from 'node:path';

const SENSITIVE_QUERY_PARAMS = new Set(['h', 'token', 'sid', 'cid', 'password', 'session']);
const SENSITIVE_BODY_KEYS    = new Set(['password', 'socketToken', 'token']);

let logStream      = null;
let logFilePath    = null;
let sessionStartMs = 0;

function makeDefaultLogPath() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return path.join('logs', `foe-session-${stamp}.jsonl`);
}

export function isPacketLogActive() {
  return Boolean(logStream);
}

export function getPacketLogPath() {
  return logFilePath;
}

export function getSessionOffsetMs(timestampMs = Date.now()) {
  if (!sessionStartMs) return 0;
  return Math.max(0, Math.round(timestampMs - sessionStartMs));
}

export function startPacketLog(fileOption) {
  if (logStream) return logFilePath;

  const target =
    typeof fileOption === 'string' && fileOption.trim().length > 0
      ? fileOption.trim()
      : makeDefaultLogPath();

  const resolved = path.resolve(target);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });

  logStream      = fs.createWriteStream(resolved, { flags: 'w', encoding: 'utf8' });
  logFilePath    = resolved;
  sessionStartMs = Date.now();

  writeLine({
    ts      : new Date(sessionStartMs).toISOString(),
    offsetMs: 0,
    type    : 'SESSION_START',
    node    : process.version,
    platform: process.platform
  });

  return logFilePath;
}

export function closePacketLog() {
  if (!logStream) return Promise.resolve();
  const stream = logStream;
  writeLine({
    ts      : new Date().toISOString(),
    offsetMs: getSessionOffsetMs(),
    type    : 'SESSION_END'
  });
  logStream   = null;
  logFilePath = null;
  return new Promise(resolve => stream.end(() => resolve()));
}

function writeLine(obj) {
  if (!logStream) return;
  try {
    logStream.write(JSON.stringify(obj) + '\n');
  } catch { /* never interrupt bot execution on logging failure */ }
}

/**
 * Redact only sensitive query params in-place without re-encoding unrelated
 * parameters (so `%20` and `(` / `)` stay exact in logged URLs).
 */
export function redactUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
  const qIdx = rawUrl.indexOf('?');
  if (qIdx === -1) return rawUrl;

  const hashIdx = rawUrl.indexOf('#', qIdx);
  const base    = rawUrl.slice(0, qIdx);
  const query   = hashIdx === -1 ? rawUrl.slice(qIdx + 1) : rawUrl.slice(qIdx + 1, hashIdx);
  const frag    = hashIdx === -1 ? '' : rawUrl.slice(hashIdx);

  const redactedQuery = query
    .split('&')
    .map(part => {
      const eq = part.indexOf('=');
      if (eq === -1) return part;
      const rawKey = part.slice(0, eq);
      const rawVal = part.slice(eq + 1);
      if (SENSITIVE_QUERY_PARAMS.has(rawKey.toLowerCase())) {
        let decodedLen = rawVal.length;
        try { decodedLen = decodeURIComponent(rawVal).length; } catch { /* ignore */ }
        return `${rawKey}=<REDACTED:len=${decodedLen}>`;
      }
      return part;
    })
    .join('&');

  return `${base}?${redactedQuery}${frag}`;
}

export function summarizeCookieHeader(cookieStr) {
  if (!cookieStr || typeof cookieStr !== 'string') return [];
  return cookieStr
    .split(';')
    .map(part => part.trim())
    .filter(Boolean)
    .map(part => {
      const eq = part.indexOf('=');
      return eq >= 0 ? part.slice(0, eq).trim() : part;
    });
}

function summarizeSetCookie(value) {
  const parts = String(value).split(';').map(p => p.trim());
  const first = parts[0] || '';
  const eq = first.indexOf('=');
  const name = eq >= 0 ? first.slice(0, eq) : first;
  const attrs = parts.slice(1).join('; ');
  return attrs ? `${name}=<REDACTED>; ${attrs}` : `${name}=<REDACTED>`;
}

export function sanitizeHeaders(headers, cookieNamesOverride = null) {
  const out = {};
  if (headers && typeof headers === 'object') {
    for (const [k, v] of Object.entries(headers)) {
      if (v === undefined) continue;
      const lk = k.toLowerCase();
      if (lk === 'cookie') {
        out[k] = summarizeCookieHeader(Array.isArray(v) ? v.join('; ') : String(v));
      } else if (lk === 'set-cookie') {
        const arr = Array.isArray(v) ? v : [v];
        out[k] = arr.map(summarizeSetCookie);
      } else if (lk === 'authorization') {
        out[k] = '<REDACTED>';
      } else if (lk === 'referer') {
        out[k] = redactUrl(String(v));
      } else {
        out[k] = v;
      }
    }
  }
  if (cookieNamesOverride && cookieNamesOverride.length > 0 && !Object.keys(out).some(k => k.toLowerCase() === 'cookie')) {
    out.Cookie = cookieNamesOverride;
  }
  return out;
}

export function sanitizeValue(val, parentKey = null) {
  if (val == null) return val;
  if (typeof val === 'string') {
    if (parentKey && SENSITIVE_BODY_KEYS.has(parentKey)) {
      return `<REDACTED:len=${val.length}>`;
    }
    if (parentKey === 'login_url' || parentKey === 'redirectUrl' || parentKey === 'url') {
      return redactUrl(val);
    }
    if (/^https?:\/\//i.test(val) && /[?&](h|token|sid)=/i.test(val)) {
      return redactUrl(val);
    }
    return val;
  }
  if (Array.isArray(val)) {
    return val.map(item => sanitizeValue(item));
  }
  if (typeof val === 'object') {
    if (
      val.requestClass === 'SocketAuthenticationService' &&
      val.requestMethod === 'authWithToken' &&
      Array.isArray(val.requestData)
    ) {
      return {
        ...val,
        requestData: val.requestData.map(tok =>
          typeof tok === 'string' ? `<REDACTED:len=${tok.length}>` : tok
        )
      };
    }

    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = sanitizeValue(v, k);
    }
    return out;
  }
  return val;
}

export function recordEvent(type, data = {}) {
  if (!logStream) return;
  writeLine({
    ts      : new Date().toISOString(),
    offsetMs: getSessionOffsetMs(),
    type,
    ...sanitizeValue(data)
  });
}

export function recordHttpExchange({
  label,
  method,
  url,
  httpVersion = 'HTTP/2',
  reqHeaders,
  reqBody,
  statusCode,
  resHeaders,
  resBody,
  startedAtMs,
  durationMs,
  error,
  jar
}) {
  if (!logStream) return;

  let cookieNames = null;
  if (jar?.getCookieStringSync && url) {
    try {
      cookieNames = summarizeCookieHeader(jar.getCookieStringSync(url));
    } catch { /* ignore */ }
  }

  let parsedReqBody = reqBody;
  if (typeof reqBody === 'string') {
    try { parsedReqBody = JSON.parse(reqBody); } catch { /* leave as string */ }
  }

  let parsedResBody = resBody;
  if (typeof resBody === 'string') {
    try { parsedResBody = JSON.parse(resBody); } catch { /* leave as string */ }
  }

  const endMs = Date.now();
  const startMs = startedAtMs ?? (durationMs != null ? endMs - durationMs : endMs);

  writeLine({
    ts             : new Date(endMs).toISOString(),
    startedOffsetMs: getSessionOffsetMs(startMs),
    offsetMs       : getSessionOffsetMs(endMs),
    type           : 'HTTP',
    label,
    method,
    url            : redactUrl(url),
    httpVersion,
    statusCode     : statusCode ?? null,
    durationMs     : durationMs != null ? Math.round(durationMs) : Math.max(0, endMs - startMs),
    reqHeaders     : sanitizeHeaders(reqHeaders, cookieNames),
    ...(parsedReqBody !== undefined ? { reqBody: sanitizeValue(parsedReqBody) } : {}),
    ...(resHeaders ? { resHeaders: sanitizeHeaders(resHeaders) } : {}),
    ...(parsedResBody !== undefined ? { resBody: sanitizeValue(parsedResBody) } : {}),
    ...(error ? { error: String(error?.message || error) } : {})
  });
}

export function recordWsEvent(event, data = {}) {
  if (!logStream) return;
  const payload = {
    ts      : new Date().toISOString(),
    offsetMs: getSessionOffsetMs(),
    type    : event
  };
  if (data.url) payload.url = redactUrl(data.url);
  if (data.headers) payload.headers = sanitizeHeaders(data.headers);
  if (data.frame !== undefined) {
    payload.frame = typeof data.frame === 'string' ? data.frame : sanitizeValue(data.frame);
  }
  if (data.code !== undefined) payload.code = data.code;
  if (data.reason !== undefined) payload.reason = String(data.reason);
  if (data.error !== undefined) payload.error = String(data.error?.message || data.error);
  if (data.attempt !== undefined) payload.attempt = data.attempt;
  if (data.delayMs !== undefined) payload.delayMs = data.delayMs;
  if (data.worldId !== undefined) payload.worldId = data.worldId;
  writeLine(payload);
}
