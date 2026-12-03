'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer, createState } = require('../src/server');
const { FirmStore, cleanEngagement, authComplete } = require('../src/firm');
const { TESTS, TEST_COUNT } = require('../public/firm-data');

const AUTH = { signer: 'CEO', date: '2026-12-01', window: '1–5 dec', scope: 'app.example.com', emergency: 'IT', c1: true, c2: true, c3: true };

async function withServer(fn) {
  const server = createServer(createState());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const call = (path, { role = 'campaign_manager', method = 'GET', body } = {}) => fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'content-type': 'application/json', 'x-demo-role': role }, body: body && JSON.stringify(body) });
  try { await fn(call); } finally { await new Promise((r) => server.close(r)); }
}

test('catalog exposes all test definitions', () => { assert.equal(Object.keys(TESTS).length, TEST_COUNT); assert.ok(TEST_COUNT >= 50); });
test('authorization requires every field and confirmation', () => { assert.equal(authComplete(AUTH), true); assert.equal(authComplete({ ...AUTH, c3: false }), false); assert.equal(authComplete({ ...AUTH, scope: '' }), false); });
test('results are rejected before authorization', () => {
  assert.throws(() => cleanEngagement({ title: 'P', tests: ['web'], auth: {}, results: { web: { i0: { s: 'fail' } } } }), /AUTHORIZATION_REQUIRED_BEFORE_TESTING/);
});
test('results are accepted after authorization and unknown tests dropped', () => {
  const e = cleanEngagement({ title: 'P', tests: ['web', 'nope'], auth: AUTH, results: { web: { i0: { s: 'fail', sev: 'C', note: 'x' }, i1: { s: 'bogus' } } } }, new Set(Object.keys(TESTS)));
  assert.deepEqual(e.tests, ['web']);
  assert.equal(e.results.web.i0.sev, 'C');
  assert.equal(e.results.web.i1, undefined);
});
test('store seeds example data and cascades client deletion', () => {
  const store = new FirmStore();
  assert.equal(store.list().clients.length, 1);
  store.remove('clients', 'exemplu-client');
  const l = store.list();
  assert.equal(l.engagements.length + l.incidents.length, 0);
});
test('viewer can read but not write client data', async () => withServer(async (call) => {
  assert.equal((await call('/api/firm', { role: 'viewer' })).status, 200);
  assert.equal((await call('/api/firm/clients/abc', { role: 'viewer', method: 'PUT', body: { name: 'X' } })).status, 403);
}));
test('engagement for unknown client is rejected', async () => withServer(async (call) => {
  const r = await call('/api/firm/engagements/e1', { method: 'PUT', body: { title: 'T', clientId: 'missing', tests: ['web'] } });
  assert.equal(r.status, 400);
}));
test('API blocks results without authorization and audits writes', async () => withServer(async (call) => {
  assert.equal((await call('/api/firm/clients/c1', { method: 'PUT', body: { name: 'Acme' } })).status, 201);
  const blocked = await call('/api/firm/engagements/e1', { method: 'PUT', body: { title: 'T', clientId: 'c1', tests: ['web'], results: { web: { i0: { s: 'pass' } } } } });
  assert.equal(blocked.status, 409);
  const ok = await call('/api/firm/engagements/e1', { method: 'PUT', body: { title: 'T', clientId: 'c1', tests: ['web'], auth: AUTH, results: { web: { i0: { s: 'pass' } } } } });
  assert.equal(ok.status, 201);
  const audit = await (await call('/api/audit?limit=200', { role: 'analyst' })).json();
  const actions = JSON.stringify(audit);
  assert.match(actions, /FIRM_CLIENTS_CREATED/);
  assert.match(actions, /FIRM_ENGAGEMENTS_REJECTED/);
}));
test('forbidden secret fields are rejected', async () => withServer(async (call) => {
  const r = await call('/api/firm/clients/c2', { method: 'PUT', body: { name: 'Acme', password: 'x' } });
  assert.equal(r.status, 400);
}));
