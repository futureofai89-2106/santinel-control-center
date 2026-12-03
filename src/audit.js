'use strict';

const crypto = require('node:crypto');
const { redact, pseudonymize } = require('./security');

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function hashEntry(entry) {
  return crypto.createHash('sha256').update(stable(entry)).digest('hex');
}

class AuditLog {
  constructor(secret = 'local-audit-secret') {
    this.secret = secret;
    this.entries = [];
  }

  append({ actorId, action, outcome, resourceId = null, metadata = {} }) {
    const previousHash = this.entries.at(-1)?.hash || 'GENESIS';
    const payload = Object.freeze({
      sequence: this.entries.length + 1,
      timestamp: new Date().toISOString(),
      actor: pseudonymize(actorId || 'anonymous', this.secret),
      action: String(action),
      outcome: String(outcome),
      resource: resourceId ? pseudonymize(resourceId, this.secret) : null,
      metadata: redact(metadata),
      previousHash
    });
    const entry = Object.freeze({ ...payload, hash: hashEntry(payload) });
    this.entries.push(entry);
    return entry;
  }

  verify(entries = this.entries) {
    let previousHash = 'GENESIS';
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      if (entry.sequence !== index + 1 || entry.previousHash !== previousHash) return false;
      const { hash, ...payload } = entry;
      if (hashEntry(payload) !== hash) return false;
      previousHash = hash;
    }
    return true;
  }

  query({ offset = 0, limit = 50, action } = {}) {
    const safeLimit = Math.max(1, Math.min(Number(limit) || 50, 100));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const rows = action ? this.entries.filter((entry) => entry.action === action) : this.entries;
    return { items: rows.slice(safeOffset, safeOffset + safeLimit), total: rows.length, chainValid: this.verify() };
  }

  toCSV() {
    const header = 'sequence,timestamp,actor,action,outcome,resource,hash\n';
    const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    return header + this.entries.map((entry) => [entry.sequence, entry.timestamp, entry.actor, entry.action, entry.outcome, entry.resource, entry.hash].map(quote).join(',')).join('\n');
  }
}

module.exports = { AuditLog, hashEntry, stable };