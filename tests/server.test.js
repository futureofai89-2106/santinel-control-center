'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer, createState, approvalChecklist, createEml } = require('../src/server');

test('approval gate identifies missing blockers',()=>{const r=approvalChecklist({checklist:{}});assert.equal(r.complete,false);assert.equal(r.missing.length,10)});
test('approval gate passes all blockers',()=>{const checklist=Object.fromEntries(approvalChecklist({checklist:{}}).required.map(k=>[k,true]));assert.equal(approvalChecklist({checklist}).complete,true)});
test('EML contains no external link',()=>{const text=createEml({id:'SIM-1'},{subject:'Test',message:'Safe'}, {name:'Ana',email:'ana@example.com'});assert.doesNotMatch(text,/https?:\/\//);assert.match(text,/X-Sentinel-Simulation/)});
test('dashboard endpoint responds',async()=>{const server=createServer(createState());await new Promise(r=>server.listen(0,'127.0.0.1',r));const {port}=server.address();const response=await fetch(`http://127.0.0.1:${port}/api/dashboard`);assert.equal(response.status,200);const body=await response.json();assert.equal(body.stats.scenarios,24);await new Promise(r=>server.close(r));});
test('static page has security headers',async()=>{const server=createServer(createState());await new Promise(r=>server.listen(0,'127.0.0.1',r));const {port}=server.address();const response=await fetch(`http://127.0.0.1:${port}/`);assert.equal(response.status,200);assert.match(response.headers.get('content-security-policy'),/default-src/);await new Promise(r=>server.close(r));});