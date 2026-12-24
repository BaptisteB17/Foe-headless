// src/utils/md5.js
import { TextEncoder } from 'util';

const T = new Array(64);
for (let i = 0; i < 64; i++) {
    T[i] = (Math.abs(Math.sin(i + 1)) * 0x100000000) | 0;
}

class RW {
    static md5(input) {
        const instance = new RW();
        return instance.hex(instance.doEncode(RW.str2blks(input)));
    }

    static str2blks(str) {
        const bytes = new TextEncoder().encode(str);
        const blockCount = ((bytes.length + 8) >> 6) + 1;
        const blocks = new Array(blockCount * 16).fill(0);

        for (let i = 0; i < bytes.length; i++) {
        blocks[i >> 2] |= bytes[i] << ((i % 4) * 8);
        }
        blocks[bytes.length >> 2] |= 0x80 << ((bytes.length % 4) * 8);
        blocks[blockCount * 16 - 2] = bytes.length * 8;

        return blocks;
    }

    hex(input) {
        const hexChars = "0123456789abcdef";
        let output = "";
        for (const num of input) {
        for (let shift = 0; shift < 32; shift += 8) {
            const byte = (num >> shift) & 0xff;
            output += hexChars[byte >> 4] + hexChars[byte & 0xf];
        }
        }
        return output;
    }

    bitOR(a, b)  { return (a >>> 1 | b >>> 1) << 1 | (a & 1) | (b & 1); }
    bitXOR(a, b) { return (a >>> 1 ^ b >>> 1) << 1 | (a & 1) ^ (b & 1); }
    bitAND(a, b) { return (a >>> 1 & b >>> 1) << 1 | (a & 1) & (b & 1); }

    addme(a, b) {
        const low  =  (a & 0xffff) + (b & 0xffff);
        const high = (a >>> 16) + (b >>> 16) + (low >>> 16);
        return (high << 16) | (low & 0xffff);
    }

    rol(a, b) {
        return (a << b) | (a >>> (32 - b));
    }

    cmn(a, b, c, d, e, f) {
        return this.addme(
        this.rol(
            this.addme(this.addme(b, a), this.addme(d, f)),
            e
        ),
        c
        );
    }

    ff(a, b, c, d, e, f, k) {
        return this.cmn(this.bitOR(this.bitAND(b, c), this.bitAND(~b, d)), a, b, e, f, k);
    }
    gg(a, b, c, d, e, f, k) {
        return this.cmn(this.bitOR(this.bitAND(b, d), this.bitAND(c, ~d)), a, b, e, f, k);
    }
    hh(a, b, c, d, e, f, k) {
        return this.cmn(this.bitXOR(this.bitXOR(b, c), d), a, b, e, f, k);
    }
    ii(a, b, c, d, e, f, k) {
        return this.cmn(this.bitXOR(c, this.bitOR(b, ~d)), a, b, e, f, k);
    }

    doEncode(a) {
        for (var b = 1732584193, c = -271733879, d = -1732584194, e = 271733878, f = 0; f < a.length; ) {
            var k = b
                , t = c
                , v = d
                , A = e;

            b = this.ff(b, c, d, e, a[f], 7, -680876936);
            e = this.ff(e, b, c, d, a[f + 1], 12, -389564586);
            d = this.ff(d, e, b, c, a[f + 2], 17, 606105819);
            c = this.ff(c, d, e, b, a[f + 3], 22, -1044525330);
            b = this.ff(b, c, d, e, a[f + 4], 7, -176418897);
            e = this.ff(e, b, c, d, a[f + 5], 12, 1200080426);
            d = this.ff(d, e, b, c, a[f + 6], 17, -1473231341);
            c = this.ff(c, d, e, b, a[f + 7], 22, -45705983);
            b = this.ff(b, c, d, e, a[f + 8], 7, 1770035416);
            e = this.ff(e, b, c, d, a[f + 9], 12, -1958414417);
            d = this.ff(d, e, b, c, a[f + 10], 17, -42063);
            c = this.ff(c, d, e, b, a[f + 11], 22, -1990404162);
            b = this.ff(b, c, d, e, a[f + 12], 7, 1804603682);
            e = this.ff(e, b, c, d, a[f + 13], 12, -40341101);
            d = this.ff(d, e, b, c, a[f + 14], 17, -1502002290);
            c = this.ff(c, d, e, b, a[f + 15], 22, 1236535329);
            b = this.gg(b, c, d, e, a[f + 1], 5, -165796510);
            e = this.gg(e, b, c, d, a[f + 6], 9, -1069501632);
            d = this.gg(d, e, b, c, a[f + 11], 14, 643717713);
            c = this.gg(c, d, e, b, a[f], 20, -373897302);
            b = this.gg(b, c, d, e, a[f + 5], 5, -701558691);
            e = this.gg(e, b, c, d, a[f + 10], 9, 38016083);
            d = this.gg(d, e, b, c, a[f + 15], 14, -660478335);
            c = this.gg(c, d, e, b, a[f + 4], 20, -405537848);
            b = this.gg(b, c, d, e, a[f + 9], 5, 568446438);
            e = this.gg(e, b, c, d, a[f + 14], 9, -1019803690);
            d = this.gg(d, e, b, c, a[f + 3], 14, -187363961);
            c = this.gg(c, d, e, b, a[f + 8], 20, 1163531501);
            b = this.gg(b, c, d, e, a[f + 13], 5, -1444681467);
            e = this.gg(e, b, c, d, a[f + 2], 9, -51403784);
            d = this.gg(d, e, b, c, a[f + 7], 14, 1735328473);
            c = this.gg(c, d, e, b, a[f + 12], 20, -1926607734);
            b = this.hh(b, c, d, e, a[f + 5], 4, -378558);
            e = this.hh(e, b, c, d, a[f + 8], 11, -2022574463);
            d = this.hh(d, e, b, c, a[f + 11], 16, 1839030562);
            c = this.hh(c, d, e, b, a[f + 14], 23, -35309556);
            b = this.hh(b, c, d, e, a[f + 1], 4, -1530992060);
            e = this.hh(e, b, c, d, a[f + 4], 11, 1272893353);
            d = this.hh(d, e, b, c, a[f + 7], 16, -155497632);
            c = this.hh(c, d, e, b, a[f + 10], 23, -1094730640);
            b = this.hh(b, c, d, e, a[f + 13], 4, 681279174);
            e = this.hh(e, b, c, d, a[f], 11, -358537222);
            d = this.hh(d, e, b, c, a[f + 3], 16, -722521979);
            c = this.hh(c, d, e, b, a[f + 6], 23, 76029189);
            b = this.hh(b, c, d, e, a[f + 9], 4, -640364487);
            e = this.hh(e, b, c, d, a[f + 12], 11, -421815835);
            d = this.hh(d, e, b, c, a[f + 15], 16, 530742520);
            c = this.hh(c, d, e, b, a[f + 2], 23, -995338651);
            b = this.ii(b, c, d, e, a[f], 6, -198630844);
            e = this.ii(e, b, c, d, a[f + 7], 10, 1126891415);
            d = this.ii(d, e, b, c, a[f + 14], 15, -1416354905);
            c = this.ii(c, d, e, b, a[f + 5], 21, -57434055);
            b = this.ii(b, c, d, e, a[f + 12], 6, 1700485571);
            e = this.ii(e, b, c, d, a[f + 3], 10, -1894986606);
            d = this.ii(d, e, b, c, a[f + 10], 15, -1051523);
            c = this.ii(c, d, e, b, a[f + 1], 21, -2054922799);
            b = this.ii(b, c, d, e, a[f + 8], 6, 1873313359);
            e = this.ii(e, b, c, d, a[f + 15], 10, -30611744);
            d = this.ii(d, e, b, c, a[f + 6], 15, -1560198380);
            c = this.ii(c, d, e, b, a[f + 13], 21, 1309151649);
            b = this.ii(b, c, d, e, a[f + 4], 6, -145523070);
            e = this.ii(e, b, c, d, a[f + 11], 10, -1120210379);
            d = this.ii(d, e, b, c, a[f + 2], 15, 718787259);
            c = this.ii(c, d, e, b, a[f + 9], 21, -343485551);
            b = this.addme(b, k);
            c = this.addme(c, t);
            d = this.addme(d, v);
            e = this.addme(e, A);
            f += 16
        }
        return [b, c, d, e];
    }
}

export { RW };

export function md5(input) {
    return RW.md5(input);
}
