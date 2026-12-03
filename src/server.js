'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { scenarios, calendar } = require('./scenarios');
const { aggregateCohorts, computeKpis } = require('./kpi');
const { assertSafeShape, sanitizeText, validateRecipients, pseudonymize } = require('./security');
const { authorize, sessionFromHeaders } = require('./access');
const { AuditLog } = require('./audit');
const { FirmStore } = require('./firm');
const { TESTS: CATALOG } = require('../public/firm-data');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const OUTBOX = path.join(ROOT, 'outbox');
const RESERVED_DOMAINS = ['example.com', 'example.org', 'example.net'];
const MAX_BODY = 1024 * 1024;

function id(prefix) {
  return `${prefix}-${new Date().getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function demoEvents() {
  const config = {
    Finance: { delivered: 100, reported: 87, verified: 96, unsafe: 4, median: 4.16 },
    HR: { delivered: 100, reported: 82, verified: 91, unsafe: 6, median: 7.42 },
    IT: { delivered: 100, reported: 93, verified: 97, unsafe: 2, median: 3.33 }
  };
  const events = [];
  for (const [cohort, values] of Object.entries(config)) {
    for (let index = 0; index < values.delivered; index += 1) {
      const base = Date.parse('2026-10-01T08:00:00Z') + index * 60000;
      const common = { campaign_id: 'SIM-2026-Q4-DEMO', scenario_id: `${cohort.toLowerCase()}-demo`, participant_id: pseudonymize(`${cohort}-${index}`), cohort, verification_eligible: true };
      events.push({ ...common, event_id: `${cohort}-D-${index}`, type: 'DELIVERED', occurred_at: new Date(base).toISOString() });
      if (index < values.reported) events.push({ ...common, event_id: `${cohort}-R-${index}`, type: 'REPORTED', occurred_at: new Date(base + values.median * 60000 + ((index % 5) - 2) * 10000).toISOString() });
      if (index < values.verified) events.push({ ...common, event_id: `${cohort}-V-${index}`, type: 'VERIFIED', occurred_at: new Date(base + 120000).toISOString() });
      if (index < values.unsafe) events.push({ ...common, event_id: `${cohort}-U-${index}`, type: 'UNSAFE_INTERACTION', occurred_at: new Date(base + 30000).toISOString() });
    }
  }
  return events;
}

function initialCampaigns() {
  return [
    { id: 'SIM-2026-Q4-012', name: 'Vendor trust drill', cohort: 'Finance', scenarioId: 'vendor-bank', status: 'SCHEDULED', window: '8–11 Dec', participants: 124, risk: 'Intermediate', createdBy: 'ana.manager', authorizationStatus: 'VALID', authorizationExpiresAt: '2027-01-31T23:59:59Z' },
    { id: 'SIM-2026-Q4-011', name: 'MFA resilience', cohort: 'IT', scenarioId: 'mfa-fatigue', status: 'APPROVED', window: '5 Dec · 10:00', participants: 86, risk: 'Intermediate', createdBy: 'gheorghe.operator', authorizationStatus: 'VALID', authorizationExpiresAt: '2027-01-31T23:59:59Z' },
    { id: 'SIM-2026-Q4-010', name: 'Data minimization', cohort: 'HR', scenarioId: 'pii-request', status: 'DRAFT', window: 'Not set', participants: 48, risk: 'Advanced', createdBy: 'gheorghe.operator', authorizationStatus: 'PENDING', authorizationExpiresAt: null },
    { id: 'SIM-2026-Q4-009', name: 'Quarterly baseline', cohort: 'All', scenarioId: 'security-alert', status: 'COMPLETED', window: '24 Nov', participants: 300, risk: 'Beginner', createdBy: 'ana.manager', authorizationStatus: 'VALID', authorizationExpiresAt: '2026-12-31T23:59:59Z' }
  ];
}

function createState(options = {}) {
  const audit = new AuditLog();
  audit.append({ actorId: 'system', action: 'SYSTEM_START', outcome: 'SUCCESS', metadata: { mode: 'LOCAL_SAFE' } });
  audit.append({ actorId: 'ana.manager', action: 'CAMPAIGN_APPROVED', outcome: 'SUCCESS', resourceId: 'SIM-2026-Q4-011', metadata: { cohort: 'IT' } });
  audit.append({ actorId: 'gheorghe.operator', action: 'REPORT_EXPORTED', outcome: 'SUCCESS', resourceId: 'SIM-2026-Q4-009', metadata: { format: 'aggregate' } });
  const firm = new FirmStore({ file: options.firmFile || null, catalogIds: new Set(Object.keys(CATALOG)) });
  return { campaigns: initialCampaigns(), events: demoEvents(), audit, emergencyStop: false, incident: null, firm };
}

function json(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(data), 'cache-control': 'no-store' });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body) > MAX_BODY) reject(Object.assign(new Error('PAYLOAD_TOO_LARGE'), { status: 413 }));
    });
    req.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}); } catch { reject(Object.assign(new Error('INVALID_JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function requireAccess(state, req, res, action, resource = {}) {
  const session = sessionFromHeaders(req.headers);
  const decision = authorize(session, action, resource);
  state.audit.append({ actorId: session.actorId, action: `ACCESS_${action}`, outcome: decision.allowed ? 'ALLOW' : 'DENY', resourceId: resource.id, metadata: { reason: decision.reason, role: session.role } });
  if (!decision.allowed) {
    json(res, decision.reason === 'MFA_REQUIRED' ? 401 : 403, { error: decision.reason });
    return null;
  }
  return session;
}

function approvalChecklist(body) {
  const required = ['authorizationDocumented', 'domainsAllowlisted', 'recipientsInScope', 'noCredentials', 'noMfaCodes', 'noTokens', 'noMalware', 'educationalFeedback', 'killSwitchTested', 'retentionConfigured'];
  return { required, complete: required.every((key) => body.checklist?.[key] === true), missing: required.filter((key) => body.checklist?.[key] !== true) };
}

function createEml(campaign, scenario, recipient) {
  const safeName = recipient.name || 'Participant';
  const content = [
    `From: Sentinel Lab <simulation@example.com>`,
    `To: ${safeName} <${recipient.email}>`,
    `Subject: ${scenario.subject}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@example.com>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'X-Sentinel-Simulation: authorized-local-only',
    '',
    `Bună ${safeName},`,
    '',
    scenario.message,
    '',
    '[ACȚIUNE SIMULATĂ ELIMINATĂ — NU EXISTĂ LINK EXTERN]',
    '',
    'Acest mesaj a fost generat local. Nu răspunde și nu introduce date reale.',
    '',
    `Campaign: ${campaign.id}`
  ].join('\r\n');
  return content;
}

function dashboardPayload(state) {
  const reports = aggregateCohorts(state.events);
  return {
    generatedAt: new Date().toISOString(),
    mode: 'DEMO_AGGREGATE',
    transport: 'LOCAL_EML_ONLY',
    emergencyStop: state.emergencyStop,
    incident: state.incident,
    stats: { activeCampaigns: state.campaigns.filter((c) => ['APPROVED', 'SCHEDULED', 'RUNNING'].includes(c.status)).length, scenarios: scenarios.length, cohorts: 3, auditChain: state.audit.verify() },
    reports,
    trend: [
      { label: 'S1', report: 54, verify: 61, unsafe: 18 },
      { label: 'S4', report: 65, verify: 72, unsafe: 13 },
      { label: 'S8', report: 77, verify: 84, unsafe: 8 },
      { label: 'S12', report: 88, verify: 95, unsafe: 4 }
    ],
    campaigns: state.campaigns
  };
}

async function handleApi(state, req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/dashboard') return json(res, 200, dashboardPayload(state));
  if (req.method === 'GET' && url.pathname === '/api/scenarios') return json(res, 200, { items: scenarios, total: scenarios.length });
  if (req.method === 'GET' && url.pathname === '/api/calendar') return json(res, 200, { items: calendar });
  if (req.method === 'GET' && url.pathname === '/api/campaigns') return json(res, 200, { items: state.campaigns });
  if (req.method === 'GET' && url.pathname === '/api/audit') {
    const session = requireAccess(state, req, res, 'audit:read');
    if (!session) return;
    return json(res, 200, state.audit.query({ offset: url.searchParams.get('offset'), limit: url.searchParams.get('limit'), action: url.searchParams.get('action') }));
  }
  if (req.method === 'GET' && url.pathname === '/api/audit/export') {
    const session = requireAccess(state, req, res, 'audit:export');
    if (!session) return;
    const csv = state.audit.toCSV();
    res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="sentinel-audit.csv"', 'cache-control': 'no-store' });
    return res.end(csv);
  }
  if (req.method === 'POST' && url.pathname === '/api/kpi/compute') {
    const session = requireAccess(state, req, res, 'report:compute');
    if (!session) return;
    const body = await readBody(req);
    assertSafeShape(body);
    return json(res, 200, computeKpis(body.events || [], { targetMinutes: body.targetMinutes }));
  }
  if (req.method === 'POST' && url.pathname === '/api/campaigns') {
    const session = requireAccess(state, req, res, 'campaign:create');
    if (!session) return;
    const body = await readBody(req);
    assertSafeShape(body);
    if (state.emergencyStop) return json(res, 423, { error: 'EMERGENCY_STOP_ACTIVE' });
    const scenario = scenarios.find((item) => item.id === body.scenarioId);
    if (!scenario) return json(res, 400, { error: 'SCENARIO_NOT_FOUND' });
    if (!['Finance', 'HR', 'IT'].includes(body.cohort)) return json(res, 400, { error: 'INVALID_COHORT' });
    if (body.authorizationConfirmed !== true) return json(res, 400, { error: 'AUTHORIZATION_CONFIRMATION_REQUIRED' });
    const check = approvalChecklist(body);
    if (!check.complete) return json(res, 400, { error: 'APPROVAL_GATE_INCOMPLETE', missing: check.missing });
    let recipients;
    try { recipients = validateRecipients(body.recipients || '', RESERVED_DOMAINS); } catch (error) { return json(res, 400, { error: error.message }); }
    const campaign = {
      id: id('SIM'),
      name: sanitizeText(body.name, 100) || scenario.name,
      cohort: body.cohort,
      scenarioId: scenario.id,
      status: 'PENDING_APPROVAL',
      window: sanitizeText(body.window, 80) || 'Not set',
      participants: recipients.length,
      risk: scenario.difficulty,
      createdBy: session.actorId,
      authorizationStatus: 'VALID',
      authorizationExpiresAt: body.authorizationExpiresAt || '2027-01-31T23:59:59Z',
      recipientRefs: recipients.map((item) => ({ ...item, participantId: pseudonymize(item.email) }))
    };
    state.campaigns.unshift(campaign);
    state.audit.append({ actorId: session.actorId, action: 'CAMPAIGN_CREATED', outcome: 'SUCCESS', resourceId: campaign.id, metadata: { cohort: campaign.cohort, scenarioId: campaign.scenarioId, participantCount: campaign.participants } });
    return json(res, 201, { campaign: { ...campaign, recipientRefs: undefined }, gate: 'PASSED', note: 'Aprobarea de către un al doilea actor este obligatorie.' });
  }

  if (req.method === 'GET' && url.pathname === '/api/firm') {
    const session = requireAccess(state, req, res, 'firm:read');
    if (!session) return;
    return json(res, 200, state.firm.list());
  }
  const firmMatch = url.pathname.match(/^\/api\/firm\/(clients|engagements|incidents)\/([A-Za-z0-9_-]{1,64})$/);
  if (firmMatch && (req.method === 'PUT' || req.method === 'DELETE')) {
    const [, collection, docId] = firmMatch;
    const session = requireAccess(state, req, res, 'firm:write', { id: docId });
    if (!session) return;
    if (req.method === 'DELETE') {
      const removed = state.firm.remove(collection, docId);
      state.audit.append({ actorId: session.actorId, action: `FIRM_${collection.toUpperCase()}_DELETED`, outcome: removed ? 'SUCCESS' : 'NOT_FOUND', resourceId: docId });
      return json(res, removed ? 200 : 404, { removed });
    }
    const body = await readBody(req);
    let result;
    try { result = state.firm.upsert(collection, docId, body); } catch (error) {
      state.audit.append({ actorId: session.actorId, action: `FIRM_${collection.toUpperCase()}_REJECTED`, outcome: 'DENY', resourceId: docId, metadata: { reason: error.message } });
      return json(res, error.status || 400, { error: error.message });
    }
    state.audit.append({ actorId: session.actorId, action: `FIRM_${collection.toUpperCase()}_${result.created ? 'CREATED' : 'UPDATED'}`, outcome: 'SUCCESS', resourceId: docId });
    return json(res, result.created ? 201 : 200, result.doc);
  }

  const actionMatch = url.pathname.match(/^\/api\/campaigns\/([^/]+)\/(approve|launch)$/);
  if (req.method === 'POST' && actionMatch) {
    const campaign = state.campaigns.find((item) => item.id === decodeURIComponent(actionMatch[1]));
    if (!campaign) return json(res, 404, { error: 'CAMPAIGN_NOT_FOUND' });
    const action = actionMatch[2];
    const permission = action === 'approve' ? 'campaign:approve' : 'campaign:launch';
    const session = requireAccess(state, req, res, permission, campaign);
    if (!session) return;
    if (state.emergencyStop) return json(res, 423, { error: 'EMERGENCY_STOP_ACTIVE' });
    if (action === 'approve') {
      if (campaign.status !== 'PENDING_APPROVAL') return json(res, 409, { error: 'INVALID_CAMPAIGN_STATE' });
      campaign.status = 'APPROVED';
      campaign.approvedBy = session.actorId;
      state.audit.append({ actorId: session.actorId, action: 'CAMPAIGN_APPROVED', outcome: 'SUCCESS', resourceId: campaign.id, metadata: { separationOfDuties: true } });
      return json(res, 200, { campaign: { ...campaign, recipientRefs: undefined } });
    }
    if (campaign.status !== 'APPROVED') return json(res, 409, { error: 'CAMPAIGN_NOT_APPROVED' });
    const scenario = scenarios.find((item) => item.id === campaign.scenarioId);
    fs.mkdirSync(OUTBOX, { recursive: true });
    for (const recipient of campaign.recipientRefs || []) {
      const filename = `${campaign.id}-${recipient.participantId}.eml`;
      fs.writeFileSync(path.join(OUTBOX, filename), createEml(campaign, scenario, recipient), { flag: 'wx', mode: 0o600 });
    }
    campaign.status = 'GENERATED_LOCAL';
    campaign.generatedAt = new Date().toISOString();
    state.audit.append({ actorId: session.actorId, action: 'LOCAL_MESSAGES_GENERATED', outcome: 'SUCCESS', resourceId: campaign.id, metadata: { count: campaign.participants, externalTransport: false } });
    return json(res, 200, { campaign: { ...campaign, recipientRefs: undefined }, generated: campaign.participants, transport: 'LOCAL_EML_ONLY' });
  }

  if (req.method === 'POST' && url.pathname === '/api/emergency-stop') {
    const session = requireAccess(state, req, res, 'emergency:stop');
    if (!session) return;
    const body = await readBody(req);
    assertSafeShape(body);
    state.emergencyStop = true;
    state.incident = { id: id('INC-SIM'), severity: 'SEV-1', status: 'CONTAINMENT', reason: sanitizeText(body.reason, 300) || 'Operator initiated emergency stop', openedAt: new Date().toISOString() };
    for (const campaign of state.campaigns) if (['APPROVED', 'SCHEDULED', 'RUNNING'].includes(campaign.status)) campaign.status = 'EMERGENCY_STOP';
    state.audit.append({ actorId: session.actorId, action: 'EMERGENCY_STOP', outcome: 'SUCCESS', resourceId: state.incident.id, metadata: { reason: state.incident.reason } });
    return json(res, 200, { emergencyStop: true, incident: state.incident });
  }

  if (req.method === 'POST' && url.pathname === '/api/emergency-reset') {
    const session = requireAccess(state, req, res, 'emergency:reset');
    if (!session) return;
    const body = await readBody(req);
    assertSafeShape(body);
    if (!body.correctiveActionsClosed) return json(res, 400, { error: 'CRITICAL_ACTIONS_STILL_OPEN' });
    state.emergencyStop = false;
    if (state.incident) state.incident.status = 'CLOSED';
    state.audit.append({ actorId: session.actorId, action: 'EMERGENCY_RESET', outcome: 'SUCCESS', resourceId: state.incident?.id, metadata: { correctiveActionsClosed: true } });
    return json(res, 200, { emergencyStop: false, incident: state.incident });
  }
  return json(res, 404, { error: 'NOT_FOUND' });
}

function serveStatic(req, res, url) {
  const requested = url.pathname === '/' ? '/index.html' : url.pathname;
  const filePath = path.resolve(PUBLIC, `.${requested}`);
  if (!filePath.startsWith(`${PUBLIC}${path.sep}`)) return json(res, 403, { error: 'FORBIDDEN' });
  fs.readFile(filePath, (error, data) => {
    if (error) return json(res, 404, { error: 'NOT_FOUND' });
    const extension = path.extname(filePath);
    const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
    res.writeHead(200, {
      'content-type': types[extension] || 'application/octet-stream',
      'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'permissions-policy': 'camera=(), microphone=(), geolocation=()',
      'cache-control': extension === '.html' ? 'no-store' : 'public, max-age=300'
    });
    res.end(data);
  });
}

function createServer(state = createState()) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) await handleApi(state, req, res, url);
      else serveStatic(req, res, url);
    } catch (error) {
      state.audit.append({ actorId: sessionFromHeaders(req.headers).actorId, action: 'REQUEST_ERROR', outcome: 'FAILURE', metadata: { message: error.message } });
      if (!res.headersSent) json(res, error.status || 400, { error: error.message || 'REQUEST_FAILED' });
      else res.end();
    }
  });
}

if (require.main === module) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 4173);
  createServer(createState({ firmFile: process.env.SENTINEL_FIRM_FILE || path.join(ROOT, 'data', 'firm.json') })).listen(port, host, () => console.log(`Sentinel Control Center: http://${host}:${port}`));
}

module.exports = { createServer, createState, handleApi, approvalChecklist, createEml, demoEvents, dashboardPayload, RESERVED_DOMAINS };