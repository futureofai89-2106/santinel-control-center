'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { AuditLog, stable, hashEntry } = require('../src/audit');

test('stable serialization sorts object keys',()=>assert.equal(stable({b:2,a:1}),'{"a":1,"b":2}'));
test('hash is deterministic',()=>assert.equal(hashEntry({a:1}),hashEntry({a:1})));
test('appends sequential entries',()=>{const log=new AuditLog();assert.equal(log.append({actorId:'a',action:'X',outcome:'OK'}).sequence,1);assert.equal(log.append({actorId:'b',action:'Y',outcome:'OK'}).sequence,2)});
test('links previous hash',()=>{const log=new AuditLog();const a=log.append({actorId:'a',action:'X',outcome:'OK'});const b=log.append({actorId:'b',action:'Y',outcome:'OK'});assert.equal(b.previousHash,a.hash)});
test('valid chain verifies',()=>{const log=new AuditLog();log.append({actorId:'a',action:'X',outcome:'OK'});assert.equal(log.verify(),true)});
test('tampering is detected',()=>{const log=new AuditLog();const a=log.append({actorId:'a',action:'X',outcome:'OK'});assert.equal(log.verify([{...a,action:'ALTERED'}]),false)});
test('reordering is detected',()=>{const log=new AuditLog();const a=log.append({actorId:'a',action:'X',outcome:'OK'});const b=log.append({actorId:'b',action:'Y',outcome:'OK'});assert.equal(log.verify([b,a]),false)});
test('sensitive metadata is redacted',()=>{const log=new AuditLog();const e=log.append({actorId:'a',action:'X',outcome:'OK',metadata:{password:'secret',email:'a@b.com'}});assert.equal(e.metadata.password,'[REDACTED_SECRET]');assert.equal(e.metadata.email,'[REDACTED_EMAIL]')});
test('actor is pseudonymized',()=>{const log=new AuditLog('key');const e=log.append({actorId:'alice',action:'X',outcome:'OK'});assert.notEqual(e.actor,'alice')});
test('query enforces maximum page size',()=>{const log=new AuditLog();for(let i=0;i<150;i++)log.append({actorId:'a',action:'X',outcome:'OK'});assert.equal(log.query({limit:1000}).items.length,100)});
test('query filters by action',()=>{const log=new AuditLog();log.append({actorId:'a',action:'X',outcome:'OK'});log.append({actorId:'a',action:'Y',outcome:'OK'});assert.equal(log.query({action:'Y'}).total,1)});
test('CSV contains expected headers',()=>{const log=new AuditLog();log.append({actorId:'a',action:'X',outcome:'OK'});assert.match(log.toCSV(),/^sequence,timestamp,actor,action,outcome,resource,hash/) });