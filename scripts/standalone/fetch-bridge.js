'use strict';
// Routes the app's fetch('/api/...') calls to the real Sentinel request handler,
// running in the browser. Everything else goes to the normal network fetch.
const { createState, handleApi } = require('../../src/server.js');
const { sessionFromHeaders } = require('../../src/access.js');

const state = createState({ firmFile: '/data/firm.json' });
const realFetch = window.fetch ? window.fetch.bind(window) : null;

function lowerHeaders(h) {
  const out = {};
  if (!h) return out;
  if (typeof h.forEach === 'function' && !Array.isArray(h)) h.forEach((v, k) => { out[k.toLowerCase()] = v; });
  else for (const [k, v] of Object.entries(h)) out[k.toLowerCase()] = String(v);
  return out;
}

async function callApi(url, options) {
  // Yield to the event loop first, like a network call, so later scripts finish loading.
  await new Promise((r) => setTimeout(r, 0));
  const body = options.body == null ? '' : String(options.body);
  const listeners = {};
  const req = {
    method: (options.method || 'GET').toUpperCase(),
    headers: lowerHeaders(options.headers),
    setEncoding() {},
    on(event, cb) { listeners[event] = cb; if (event === 'end') queueMicrotask(() => { if (body && listeners.data) listeners.data(body); listeners.end(); }); return req; }
  };
  let status = 200, headers = {}, payload = '';
  const done = new Promise((resolve) => {
    const res = {
      headersSent: false,
      writeHead(s, h) { status = s; headers = h || {}; res.headersSent = true; },
      end(data) { payload = data == null ? '' : data; resolve(); }
    };
    handleApi(state, req, res, url).catch((error) => {
      state.audit.append({ actorId: sessionFromHeaders(req.headers).actorId, action: 'REQUEST_ERROR', outcome: 'FAILURE', metadata: { message: error.message } });
      if (!res.headersSent) { status = error.status || 400; headers = { 'content-type': 'application/json; charset=utf-8' }; payload = JSON.stringify({ error: error.message || 'REQUEST_FAILED' }); }
      resolve();
    });
  });
  await done;
  return new Response(payload, { status, headers });
}

window.fetch = function sentinelFetch(input, options = {}) {
  const raw = typeof input === 'string' ? input : input.url;
  const url = new URL(raw, 'http://sentinel.local');
  if (url.pathname.startsWith('/api/') && (url.host === 'sentinel.local' || raw.startsWith('/'))) return callApi(url, options);
  if (!realFetch) return Promise.reject(new Error('fetch unavailable'));
  return realFetch(input, options);
};
window.sentinelStandalone = { state, outbox: require('./shims.js').fs.outbox };
