// src/utils/browserProfile.js
// ----------------------------------------------------------------------------
//  Consistent browser fingerprint headers shared across HTTP and WebSocket.
//  Uses Firefox (no Sec-CH-UA* client hints required) matching fr5_1859.har,
//  and derives Accept-Language from the configured region.
// ----------------------------------------------------------------------------

export const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0';

const ACCEPT_LANGUAGE_BY_REGION = {
  fr : 'fr,fr-FR;q=0.9,en-US;q=0.8,en;q=0.7',
  de : 'de,de-DE;q=0.9,en-US;q=0.8,en;q=0.7',
  en : 'en-GB,en-US;q=0.9,en;q=0.8',
  us : 'en-US,en;q=0.9',
  es : 'es,es-ES;q=0.9,en-US;q=0.8,en;q=0.7',
  it : 'it,it-IT;q=0.9,en-US;q=0.8,en;q=0.7',
  nl : 'nl,nl-NL;q=0.9,en-US;q=0.8,en;q=0.7',
  pt : 'pt-PT,pt;q=0.9,en-US;q=0.8,en;q=0.7',
  br : 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
  pl : 'pl,pl-PL;q=0.9,en-US;q=0.8,en;q=0.7',
  ru : 'ru,ru-RU;q=0.9,en-US;q=0.8,en;q=0.7',
  se : 'sv-SE,sv;q=0.9,en-US;q=0.8,en;q=0.7',
  dk : 'da-DK,da;q=0.9,en-US;q=0.8,en;q=0.7',
  no : 'nb-NO,nb;q=0.9,en-US;q=0.8,en;q=0.7',
  fi : 'fi-FI,fi;q=0.9,en-US;q=0.8,en;q=0.7',
  tr : 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7'
};

export function resolveBrowserProfile(cfg = {}) {
  const region = String(cfg.region || 'fr').toLowerCase();
  return {
    userAgent     : cfg.userAgent || DEFAULT_USER_AGENT,
    acceptLanguage: cfg.acceptLanguage || ACCEPT_LANGUAGE_BY_REGION[region] || 'en-GB,en-US;q=0.9,en;q=0.8'
  };
}
