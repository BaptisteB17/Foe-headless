// src/utils/md5.js
import { createHash } from 'node:crypto';

/**
 * Compute the MD5 hex digest of a UTF-8 string.
 * @param {string} input
 * @returns {string} lowercase hex, e.g. "5d41402abc4b2a76b9719d911017c592"
 */
export function md5(input) {
  return createHash('md5')
    .update(input, 'utf8')
    .digest('hex');
}