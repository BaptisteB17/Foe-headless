// src/utils/forgeCookies.js -------------------------------------------------
import { CookieJar }   from 'tough-cookie';
import { randomBytes } from 'crypto';

/**
 * Seed a tough-cookie jar with the mandatory Forge-of-Empires "portal_*" cookies.
 *
 *   • Values follow the on-page snippet logic
 *   • Cookies are scoped to `.forgeofempires.com`, SameSite=None, Secure
 *   • Expire 7 days from now (same as the snippet)
 *
 * @param {CookieJar} jar    – existing jar instance
 * @param {string}    region – server region prefix (default "fr")
 */
export function seedMandatoryCookies(jar, region = 'fr') {
  const DOMAIN  = '.forgeofempires.com';
  const ORIGIN  = 'https://forgeofempires.com';
  const EXPIRES = new Date(Date.now() + 7 * 24 * 60 * 60 * 1_000).toUTCString();

  /* 1 · generate the raw individual values exactly like the snippet */
  const portal_tid = `${Date.now()}-${Math.floor(Math.random() * 1e5)
    .toString()
    .padStart(5, '0')}`;
  const portal_ref_url = `https://${region}0.forgeofempires.com/`;
  const refValue       = 'master-page-login';

  /* 2 · stash them in the jar */
  const plainCookies = {
    portal_tid,
    portal_ref_url,
    portal_ref_id     : refValue,
    portal_ref_session: '1',
    ref               : refValue
  };

  for (const [k, v] of Object.entries(plainCookies)) {
    jar.setCookieSync(
      `${k}=${v}; Domain=${DOMAIN}; Path=/; Expires=${EXPIRES}; SameSite=None; Secure`,
      ORIGIN
    );
  }

  /* 3 · build the aggregator cookie (`portal_data`) */
  const portalDataValue = Object.entries(plainCookies)
    .filter(([key]) => key.startsWith('portal_'))
    .map(([k, v]) =>
      `${k}=${v.replace(/&/g, '-ampersand-').replace(/=/g, '-equals-')}`
    )
    .join('&');

  jar.setCookieSync(
    `portal_data=${portalDataValue}; Domain=${DOMAIN}; Path=/; Expires=${EXPIRES}; SameSite=None; Secure`,
    ORIGIN
  );
}

export function seedMetricsUvId(jar) {
  const DOMAIN  = '.forgeofempires.com';
  const ORIGIN  = 'https://forgeofempires.com';
  const EXPIRES = new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000).toUTCString();

  // ----- UUID-v4 generator matching UniqueIdentifierGenerator -----
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant
  const hex = [...b].map(v => v.toString(16).padStart(2, '0'));
  const uuid = [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join('')
  ].join('-');

  jar.setCookieSync(
    `metricsUvId=${uuid}; Domain=${DOMAIN}; Path=/; Expires=${EXPIRES}; SameSite=None; Secure`,
    ORIGIN
  );
}

export function seedUetCookies(jar) {
  const DOMAIN = '.forgeofempires.com';
  const ORIGIN = 'https://forgeofempires.com';

  // Microsoft uses a 32-hex GUID w/o dashes
  const guidHex = () => randomBytes(16).toString('hex');

  // Lifetimes mimic bat.js defaults
  const expiresSid = new Date(Date.now() + 24 * 60 * 60 * 1_000).toUTCString();
  const expiresVid = new Date(Date.now() + 400 * 24 * 60 * 60 * 1_000).toUTCString();

  jar.setCookieSync(
    `_uetsid=${guidHex()}; Domain=${DOMAIN}; Path=/; Expires=${expiresSid}; SameSite=None; Secure`,
    ORIGIN
  );

  jar.setCookieSync(
    `_uetvid=${guidHex()}; Domain=${DOMAIN}; Path=/; Expires=${expiresVid}; SameSite=None; Secure`,
    ORIGIN
  );
}

export function seedUrlParameters(
  jar,
  payload = { ref: 'master-page-login' }
) {
  const DOMAIN  = '.forgeofempires.com';
  const ORIGIN  = 'https://forgeofempires.com';
  const EXPIRES = new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000).toUTCString();

  const json = JSON.stringify(payload);

  jar.setCookieSync(
    `urlParameters=${json}; Domain=${DOMAIN}; Path=/; Expires=${EXPIRES}; SameSite=None; Secure`,
    ORIGIN,
    { loose: true }
  );
}

export function seedFsCr(jar, host = 'https://fr-play.forgeofempires.com') {
  const ORIGIN = host;
  const ts     = Date.now();

  jar.setCookieSync(
    `fs_cr=${ts}; Path=/`,
    ORIGIN
  );
}

export function seedStartupMicrotime(jar, host = 'https://fr-play.forgeofempires.com') {
  const DOMAIN  = '.forgeofempires.com';
  const ORIGIN  = host;
  const EXPIRES = new Date(Date.now() + 600 * 24 * 60 * 60 * 1_000).toUTCString();

  const ts = Date.now();

  jar.setCookieSync(
    `startup_microtime=${ts}; Domain=${DOMAIN}; Path=/; Expires=${EXPIRES}; SameSite=None; Secure`,
    ORIGIN,
    { loose: true }
  );
}

export function seedIgConvLastSite(jar, url) {
  const u = new URL(url);

  // 1) Build cookie value
  const cookieValue = `${u.protocol}//${u.host}${u.pathname}`;

  // 2) Compute domain the same way the snippet does
  const firstDot   = u.host.indexOf('.');
  const trimmed    = firstDot >= 0 ? u.host.slice(firstDot + 1) : u.host;
  const domainAttr = `.${trimmed}`;

  // 3) 1-year expiry
  const expires = new Date(Date.now() + 365 * 24 * 60 * 60 * 1_000).toUTCString();

  // 4) Store
  jar.setCookieSync(
    `ig_conv_last_site=${cookieValue}; Domain=${domainAttr}; Path=/; Expires=${expires}; SameSite=None; Secure`,
    url,
    { loose: true }
  );
}

export function seedAspCookies(jar, hostUrl = 'https://fr-play.forgeofempires.com/') {
  const ORIGIN = hostUrl;
  const DOMAIN = '.forgeofempires.com';

  // ---------- 1 · generate values the same way the browser does ----------
  const clickTime = Math.floor(Date.now() / 1000).toString();
  const txnId     = randomBytes(42)
    .toString('base64')
    .replace(/\+/g, 'A')
    .replace(/\//g, 'B')
    .replace(/=/g, '')
    .slice(0, 56);

  // ---------- 2 · expiry helpers ----------
  const plusDays = d =>
    new Date(Date.now() + d * 24 * 60 * 60 * 1_000).toUTCString();

  // ---------- 3 · write the cookies ----------
  jar.setCookieSync(
    `asp_click_time=${clickTime}; Domain=${DOMAIN}; Path=/; Expires=${plusDays(30)}; SameSite=None; Secure`,
    ORIGIN,
    { loose: true }
  );

  jar.setCookieSync(
    `asp_transaction_id=${txnId}; Domain=${DOMAIN}; Path=/; Expires=${plusDays(30)}; SameSite=None; Secure`,
    ORIGIN,
    { loose: true }
  );

  jar.setCookieSync(
    `adSecurity_transaction_id=${txnId}; Domain=${DOMAIN}; Path=/; Expires=${plusDays(1)}; SameSite=None; Secure`,
    ORIGIN,
    { loose: true }
  );
}