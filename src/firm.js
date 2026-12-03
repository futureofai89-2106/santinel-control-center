'use strict';

// Client services module (merged from Citadela Cyber Console):
// clients, authorized test engagements, remediation and incident register.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { assertSafeShape, sanitizeText } = require('./security');

const COLLECTIONS = ['clients', 'engagements', 'incidents'];
const RESULT_STATES = new Set(['pass', 'fail', 'na']);
const SEVERITIES = new Set(['C', 'H', 'M', 'L']);
const INCIDENT_STATES = new Set(['deschis', 'izolat', 'eradicat', 'inchis']);
const ID = /^[A-Za-z0-9_-]{1,64}$/;

function newId() {
  return `${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
}

function text(value, max = 2000) {
  return sanitizeText(typeof value === 'string' ? value : '', max);
}

function authComplete(auth = {}) {
  return Boolean(auth.signer && auth.date && auth.scope && auth.window && auth.emergency && auth.c1 && auth.c2 && auth.c3);
}

function cleanClient(body) {
  if (!text(body.name, 200)) throw Object.assign(new Error('CLIENT_NAME_REQUIRED'), { status: 400 });
  const out = {};
  for (const [key, max] of [['name', 200], ['cui', 40], ['sector', 80], ['size', 40], ['contact', 120], ['email', 160], ['phone', 40], ['notes', 2000]]) out[key] = text(body[key], max);
  if (body.assessment && typeof body.assessment === 'object') {
    const answers = {};
    for (const [key, value] of Object.entries(body.assessment.answers || {})) {
      if (/^\d{1,2}$/.test(key) && ['y', 'p', 'n', 'u'].includes(value)) answers[key] = value;
    }
    out.assessment = { answers, date: Number(body.assessment.date) || Date.now() };
  }
  return out;
}

function cleanEngagement(body, catalogIds) {
  const title = text(body.title, 200);
  if (!title) throw Object.assign(new Error('ENGAGEMENT_TITLE_REQUIRED'), { status: 400 });
  const tests = Array.isArray(body.tests) ? [...new Set(body.tests.filter((t) => typeof t === 'string' && (!catalogIds || catalogIds.has(t))))].slice(0, 80) : [];
  if (!tests.length) throw Object.assign(new Error('ENGAGEMENT_TESTS_REQUIRED'), { status: 400 });
  const a = body.auth || {};
  const auth = {};
  for (const [key, max] of [['signer', 200], ['date', 10], ['window', 200], ['scope', 2000], ['out', 2000], ['emergency', 200]]) auth[key] = text(a[key], max);
  for (const key of ['c1', 'c2', 'c3']) auth[key] = a[key] === true;
  const results = {};
  for (const tid of tests) {
    const block = body.results && body.results[tid];
    if (!block || typeof block !== 'object') continue;
    for (const [key, r] of Object.entries(block)) {
      if (!/^i\d{1,2}$/.test(key) || !r || !RESULT_STATES.has(r.s)) continue;
      const item = { s: r.s };
      if (r.s === 'fail') {
        if (SEVERITIES.has(r.sev)) item.sev = r.sev;
        if (r.note) item.note = text(r.note, 500);
        if (r.fixed === true) item.fixed = true;
        item.at = Number(r.at) || Date.now();
      }
      (results[tid] = results[tid] || {})[key] = item;
    }
  }
  const hasResults = Object.keys(results).length > 0;
  if (hasResults && !authComplete(auth)) throw Object.assign(new Error('AUTHORIZATION_REQUIRED_BEFORE_TESTING'), { status: 409 });
  return { title, clientId: text(body.clientId, 64), tests, auth, results, status: body.status === 'raportat' ? 'raportat' : '' };
}

function cleanIncident(body) {
  const title = text(body.title, 300);
  if (!title) throw Object.assign(new Error('INCIDENT_TITLE_REQUIRED'), { status: 400 });
  const rep = {};
  for (const key of ['early', 'notif', 'final', 'anspdcp']) if (body.rep && body.rep[key] === true) rep[key] = true;
  return {
    title,
    clientId: text(body.clientId, 64),
    type: text(body.type, 80),
    sev: SEVERITIES.has(body.sev) ? body.sev : 'M',
    detectedAt: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(body.detectedAt || '') ? body.detectedAt.slice(0, 16) : new Date().toISOString().slice(0, 16),
    nis2: body.nis2 === true,
    gdpr: body.gdpr === true,
    status: INCIDENT_STATES.has(body.status) ? body.status : 'deschis',
    notes: text(body.notes, 2000),
    rep
  };
}

class FirmStore {
  constructor({ file = null, catalogIds = null } = {}) {
    this.file = file;
    this.catalogIds = catalogIds;
    this.data = { clients: {}, engagements: {}, incidents: {} };
    if (file) {
      try { this.data = { ...this.data, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* first run */ }
    }
    if (!Object.keys(this.data.clients).length) this.seed();
  }

  seed() {
    const now = Date.now();
    const cid = 'exemplu-client';
    this.data.clients[cid] = { name: 'Exemplu Logistic SRL', cui: 'RO00000000', sector: 'Transport & logistică', size: '50–249 angajați', contact: 'Persoană de contact', email: 'contact@example.com', phone: '', notes: 'Client demonstrativ. Îl puteți șterge.', example: true, createdAt: now - 9 * 864e5, updatedAt: now, assessment: { answers: { 0: 'p', 1: 'n', 2: 'y', 3: 'p', 4: 'n', 5: 'n', 6: 'p', 7: 'y', 8: 'n', 9: 'p', 10: 'p', 11: 'n', 12: 'y', 13: 'n', 14: 'n', 15: 'n', 16: 'n', 17: 'n' }, date: now - 8 * 864e5 } };
    this.data.engagements['exemplu-proiect'] = { clientId: cid, title: 'Audit inițial perimetru și e-mail', tests: ['vscan-ext', 'email', 'm365', 'phishing'], status: '', example: true, createdAt: now - 6 * 864e5, updatedAt: now,
      auth: { signer: 'Director general (exemplu)', date: new Date(now - 6 * 864e5).toISOString().slice(0, 10), window: 'Luni–vineri, 09:00–18:00', scope: 'exemplu.example.com, 203.0.113.10–20', out: 'Sisteme ale furnizorului de hosting', emergency: 'Responsabil IT (exemplu)', c1: true, c2: true, c3: true },
      results: { 'vscan-ext': { i0: { s: 'pass' }, i1: { s: 'fail', note: 'Server VPN cu CVE critic nepatch-uit', at: now - 5 * 864e5 }, i2: { s: 'fail', at: now - 5 * 864e5 }, i3: { s: 'pass' } }, email: { i0: { s: 'pass' }, i1: { s: 'fail', at: now - 4 * 864e5 }, i2: { s: 'fail', note: 'DMARC p=none', at: now - 4 * 864e5 }, i3: { s: 'na' }, i4: { s: 'fail', at: now - 4 * 864e5 } }, m365: { i0: { s: 'fail', sev: 'C', note: '12 conturi fără MFA', at: now - 3 * 864e5 }, i1: { s: 'pass' } } } };
    this.data.incidents['exemplu-incident'] = { clientId: cid, title: 'Cont de e-mail compromis, reguli de forwarding extern', type: 'Phishing / cont compromis', sev: 'H', detectedAt: new Date(now - 30 * 36e5).toISOString().slice(0, 16), nis2: true, gdpr: true, status: 'izolat', notes: 'Parolă resetată, sesiuni revocate, regula de forwarding ștearsă.', rep: { early: true }, example: true, createdAt: now - 30 * 36e5, updatedAt: now };
  }

  persist() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file);
  }

  list() {
    const out = {};
    for (const name of COLLECTIONS) out[name] = Object.entries(this.data[name]).map(([id, doc]) => ({ id, ...doc }));
    return out;
  }

  upsert(collection, id, body) {
    if (!COLLECTIONS.includes(collection)) throw Object.assign(new Error('UNKNOWN_COLLECTION'), { status: 404 });
    if (!ID.test(id)) throw Object.assign(new Error('INVALID_ID'), { status: 400 });
    assertSafeShape(body, { maxDepth: 6, maxKeys: 4000 });
    const clean = collection === 'clients' ? cleanClient(body) : collection === 'engagements' ? cleanEngagement(body, this.catalogIds) : cleanIncident(body);
    if (collection !== 'clients' && !this.data.clients[clean.clientId]) throw Object.assign(new Error('CLIENT_NOT_FOUND'), { status: 400 });
    const previous = this.data[collection][id];
    const doc = { ...clean, createdAt: previous?.createdAt || Date.now(), updatedAt: Date.now() };
    this.data[collection][id] = doc;
    this.persist();
    return { id, created: !previous, doc: { id, ...doc } };
  }

  remove(collection, id) {
    if (!COLLECTIONS.includes(collection)) throw Object.assign(new Error('UNKNOWN_COLLECTION'), { status: 404 });
    if (!this.data[collection][id]) return false;
    delete this.data[collection][id];
    if (collection === 'clients') {
      for (const name of ['engagements', 'incidents']) {
        for (const [key, doc] of Object.entries(this.data[name])) if (doc.clientId === id) delete this.data[name][key];
      }
    }
    this.persist();
    return true;
  }
}

module.exports = { FirmStore, authComplete, cleanEngagement, cleanIncident, cleanClient, newId, COLLECTIONS };
