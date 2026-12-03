'use strict';

const PERMISSIONS = Object.freeze({
  viewer: ['dashboard:read', 'campaign:read', 'report:read', 'firm:read'],
  analyst: ['dashboard:read', 'campaign:read', 'report:read', 'report:compute', 'audit:read', 'firm:read', 'firm:write'],
  campaign_manager: ['dashboard:read', 'campaign:read', 'campaign:create', 'campaign:launch', 'report:read', 'firm:read', 'firm:write'],
  security_admin: ['dashboard:read', 'campaign:read', 'campaign:approve', 'campaign:launch', 'emergency:stop', 'emergency:reset', 'audit:read', 'audit:export', 'report:read', 'firm:read', 'firm:write'],
  auditor: ['dashboard:read', 'campaign:read', 'report:read', 'audit:read', 'audit:export', 'firm:read'],
  service_ingestor: ['event:ingest']
});

const PRIVILEGED = new Set(['campaign:approve', 'campaign:launch', 'emergency:stop', 'emergency:reset', 'audit:export']);

function authorize(context, action, resource = {}) {
  if (!context || !PERMISSIONS[context.role]) return { allowed: false, reason: 'UNKNOWN_ROLE' };
  if (!PERMISSIONS[context.role].includes(action)) return { allowed: false, reason: 'PERMISSION_DENIED' };
  if (resource.tenantId && context.tenantId !== resource.tenantId) return { allowed: false, reason: 'TENANT_MISMATCH' };
  if (resource.cohort && context.cohorts && !context.cohorts.includes(resource.cohort)) return { allowed: false, reason: 'COHORT_OUT_OF_SCOPE' };
  if (PRIVILEGED.has(action) && !context.mfa) return { allowed: false, reason: 'MFA_REQUIRED' };
  if (action === 'campaign:approve' && resource.createdBy && resource.createdBy === context.actorId) {
    return { allowed: false, reason: 'SEPARATION_OF_DUTIES' };
  }
  if (resource.authorizationStatus && resource.authorizationStatus !== 'VALID') {
    return { allowed: false, reason: 'AUTHORIZATION_NOT_VALID' };
  }
  if (resource.authorizationExpiresAt && Date.parse(resource.authorizationExpiresAt) <= Date.now()) {
    return { allowed: false, reason: 'AUTHORIZATION_EXPIRED' };
  }
  return { allowed: true, reason: 'ALLOW' };
}

function sessionFromHeaders(headers = {}) {
  const role = headers['x-demo-role'] || 'campaign_manager';
  return {
    actorId: headers['x-demo-actor'] || (role === 'security_admin' ? 'ana.security' : 'gheorghe.operator'),
    role,
    tenantId: 'tenant-demo',
    cohorts: ['Finance', 'HR', 'IT'],
    mfa: String(headers['x-mfa'] || '').toLowerCase() === 'true'
  };
}

module.exports = { PERMISSIONS, PRIVILEGED, authorize, sessionFromHeaders };