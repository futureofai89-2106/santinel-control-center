'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const nodeCrypto = require('node:crypto');
const { build } = require('../scripts/build-standalone');

// Shims expect browser globals; provide the minimum Node equivalents.
globalThis.window = globalThis.window || { crypto: globalThis.crypto };
const { crypto: shim, path } = require('../scripts/standalone/shims');

test('browser SHA-256 matches node:crypto', () => {
  for (const s of ['', 'abc', 'Sentinel · ăîșț', 'x'.repeat(1000)]) {
    assert.equal(shim.createHash('sha256').update(s).digest('hex'), nodeCrypto.createHash('sha256').update(s).digest('hex'));
  }
});
test('browser HMAC-SHA-256 matches node:crypto', () => {
  for (const [k, v] of [['key', 'value'], ['local-demo-key-change-me', 'Finance-1'], ['k'.repeat(100), 'long key']]) {
    assert.equal(shim.createHmac('sha256', k).update(v).digest('hex'), nodeCrypto.createHmac('sha256', k).update(v).digest('hex'));
  }
});
test('path shim resolves like POSIX', () => {
  assert.equal(path.join('/a/b', '../c', 'd.js'), '/a/c/d.js');
  assert.equal(path.dirname('/data/firm.json'), '/data');
  assert.equal(path.extname('/x/y.eml'), '.eml');
});
test('standalone build inlines app, client services and request handler', () => {
  const html = build({ fragment: false });
  assert.match(html, /<title>Sentinel Control Center<\/title>/);
  assert.match(html, /handleApi/);
  assert.match(html, /firmRenderers/);
  assert.doesNotMatch(html, /<script src=/);
});
