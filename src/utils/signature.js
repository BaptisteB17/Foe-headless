import { md5 }                 from './MD5.js';
import { state }               from '../stateStore.js';
import { TextDecoder }         from 'util';

const utf8 = new TextDecoder();


export function buildSignature(body) {
    const payload  = typeof body === 'string' ? body : utf8.decode(body);
    const combined = state.worldCatalogHash + state.signatureSalt + payload;
    return md5(combined).substring(1, 11);
}