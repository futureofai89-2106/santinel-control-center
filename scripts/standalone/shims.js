'use strict';
// Browser replacements for the Node.js built-ins used by src/.
// Used only by the standalone build (scripts/build-standalone.js).

/* ---- storage: in-memory fallback when localStorage is unavailable ---- */
const memory = new Map();
const storage = {
  get(key) { try { const v = window.localStorage.getItem(key); return v === null ? memory.get(key) ?? null : v; } catch { return memory.get(key) ?? null; } },
  set(key, value) { memory.set(key, value); try { window.localStorage.setItem(key, value); } catch { /* memory only */ } }
};

/* ---- SHA-256 / HMAC-SHA-256 (synchronous, as node:crypto is) ---- */
const K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
function sha256Bytes(msg) {
  const len = msg.length, bitLen = len * 8, total = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total); buf.set(msg); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor(bitLen / 2 ** 32)); dv.setUint32(total - 4, bitLen >>> 0);
  const H = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const W = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  const out = new Uint8Array(32); const odv = new DataView(out.buffer);
  H.forEach((v, i) => odv.setUint32(i * 4, v));
  return out;
}
const utf8 = (s) => new TextEncoder().encode(String(s));
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const concat = (a, b) => { const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
function hmac(key, msg) {
  let k = utf8(key); if (k.length > 64) k = sha256Bytes(k);
  const block = new Uint8Array(64); block.set(k);
  const ipad = block.map((x) => x ^ 0x36), opad = block.map((x) => x ^ 0x5c);
  return sha256Bytes(concat(opad, sha256Bytes(concat(ipad, msg))));
}
function hasher(fn) { let data = new Uint8Array(0); const api = { update(v) { data = concat(data, utf8(v)); return api; }, digest(enc) { const b = fn(data); return enc === 'hex' ? hex(b) : b; } }; return api; }
const crypto = {
  createHash: (alg) => { if (alg !== 'sha256') throw new Error('UNSUPPORTED_HASH'); return hasher(sha256Bytes); },
  createHmac: (alg, key) => { if (alg !== 'sha256') throw new Error('UNSUPPORTED_HMAC'); return hasher((d) => hmac(key, d)); },
  randomBytes: (n) => { const b = window.crypto.getRandomValues(new Uint8Array(n)); return { toString: () => hex(b) }; },
  randomUUID: () => window.crypto.randomUUID()
};

/* ---- fs: firm data persists in browser storage; .eml outbox stays in memory ---- */
const files = new Map();
const persistent = (p) => p.startsWith('/data/');
const fs = {
  mkdirSync() {},
  readFileSync(p) { const v = persistent(p) ? storage.get(`sentinel-fs:${p}`) : files.get(p); if (v == null) throw new Error('ENOENT'); return v; },
  writeFileSync(p, data, opts = {}) { if (opts.flag === 'wx' && files.has(p)) throw new Error('EEXIST'); if (persistent(p)) storage.set(`sentinel-fs:${p}`, String(data)); else files.set(p, String(data)); },
  renameSync(from, to) { const v = fs.readFileSync(from); fs.writeFileSync(to, v); if (!persistent(from)) files.delete(from); },
  readFile(p, cb) { cb(new Error('ENOENT')); },
  outbox: files
};

/* ---- path (POSIX subset) ---- */
const norm = (p) => { const out = []; for (const part of p.split('/')) { if (!part || part === '.') continue; if (part === '..') out.pop(); else out.push(part); } return `/${out.join('/')}`; };
const path = {
  sep: '/',
  join: (...p) => norm(p.join('/')),
  resolve: (...p) => norm(p.reduce((acc, x) => (x.startsWith('/') ? x : `${acc}/${x}`), '/')),
  dirname: (p) => norm(p).replace(/\/[^/]*$/, '') || '/',
  extname: (p) => (p.match(/\.[^./]*$/) || [''])[0]
};

module.exports = { crypto, fs, path, http: { createServer() { throw new Error('NO_HTTP_IN_BROWSER'); } }, storage };
