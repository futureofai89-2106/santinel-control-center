'use strict';

const crypto = require('node:crypto');

const FORBIDDEN_KEYS = /(^|_)(password|passwd|pwd|mfa_code|otp|access_token|refresh_token|token|cookie|session_id|credit_card|cvv|secret)($|_)/i;
const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE = /(?<!\w)(?:\+?\d[\d .()-]{7,}\d)(?!\w)/g;
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const JWT = /\beyJ[a-zA-Z0-9_-]{6,}\.[a-zA-Z0-9_-]{6,}\.[a-zA-Z0-9_-]{6,}\b/g;
const BIDI = /[\u202A-\u202E\u2066-\u2069]/g;

function assertSafeShape(value, options = {}) {
  const maxDepth = options.maxDepth ?? 8;
  const maxKeys = options.maxKeys ?? 200;
  const seen = new WeakSet();
  let keys = 0;

  function visit(node, depth, path) {
    if (depth > maxDepth) throw new Error('PAYLOAD_TOO_DEEP');
    if (node === null || typeof node !== 'object') return;
    if (seen.has(node)) throw new Error('CYCLIC_PAYLOAD');
    seen.add(node);
    const proto = Object.getPrototypeOf(node);
    if (proto !== Object.prototype && proto !== Array.prototype && proto !== null) {
      throw new Error('UNSAFE_PROTOTYPE');
    }
    for (const key of Object.keys(node)) {
      keys += 1;
      if (keys > maxKeys) throw new Error('PAYLOAD_TOO_LARGE');
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw new Error('PROTOTYPE_POLLUTION_KEY');
      if (FORBIDDEN_KEYS.test(key)) throw new Error(`FORBIDDEN_FIELD:${path}${key}`);
      visit(node[key], depth + 1, `${path}${key}.`);
    }
    seen.delete(node);
  }
  visit(value, 0, '');
  return true;
}

function sanitizeText(value, maxLength = 2000) {
  if (typeof value !== 'string') return '';
  return value.replace(BIDI, '').replace(/[\u0000-\u001F]/g, '').trim().slice(0, maxLength);
}

function redact(value) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value
      .replace(JWT, '[REDACTED_JWT]')
      .replace(EMAIL, '[REDACTED_EMAIL]')
      .replace(IPV4, '[REDACTED_IP]')
      .replace(PHONE, '[REDACTED_PHONE]');
  }
  if (Array.isArray(value)) return value.map(redact);
  if (typeof value === 'object') {
    const output = {};
    for (const [key, item] of Object.entries(value)) {
      output[key] = FORBIDDEN_KEYS.test(key) ? '[REDACTED_SECRET]' : redact(item);
    }
    return output;
  }
  return value;
}

function pseudonymize(value, secret = process.env.PSEUDONYM_KEY || 'local-demo-key-change-me') {
  return crypto.createHmac('sha256', secret).update(String(value)).digest('hex').slice(0, 20);
}

function parseMailbox(input) {
  const text = sanitizeText(input, 320);
  const match = text.match(/^(?:([^<>]+)\s*)?<([^<>\s]+@[^<>\s]+)>$|^([^<>\s]+@[^<>\s]+)$/);
  if (!match) return null;
  const email = (match[2] || match[3]).toLowerCase();
  const name = sanitizeText(match[1] || '', 80);
  return { name, email };
}

function validateRecipients(lines, allowedDomains) {
  const domains = new Set(allowedDomains.map((d) => d.toLowerCase()));
  const items = Array.isArray(lines) ? lines : String(lines || '').split(/[\n,;]+/);
  const recipients = [];
  for (const line of items) {
    if (!String(line).trim()) continue;
    const parsed = parseMailbox(String(line).trim());
    if (!parsed) throw new Error('INVALID_RECIPIENT');
    const domain = parsed.email.split('@')[1];
    if (!domains.has(domain)) throw new Error(`DOMAIN_NOT_ALLOWED:${domain}`);
    recipients.push(parsed);
  }
  if (!recipients.length) throw new Error('RECIPIENTS_REQUIRED');
  if (recipients.length > 250) throw new Error('RECIPIENT_LIMIT_EXCEEDED');
  return recipients;
}

module.exports = { assertSafeShape, sanitizeText, redact, pseudonymize, parseMailbox, validateRecipients, FORBIDDEN_KEYS };