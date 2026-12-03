'use strict';

const EVENT_TYPES = new Set(['SCHEDULED', 'DELIVERED', 'REPORTED', 'VERIFIED', 'UNSAFE_INTERACTION', 'CRITICAL_REAL_ACTION', 'EXCLUDED', 'BOUNCED']);

function round(value, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function metric(kpi, numerator, denominator, status = 'VALID') {
  if (!denominator) {
    return { kpi, value: null, unit: 'percent', numerator, denominator, status: 'NO_ELIGIBLE_POPULATION', applicability: 'NOT_APPLICABLE', coverage_percent: 100, formula_version: 'KPI-1.0' };
  }
  return { kpi, value: round((numerator / denominator) * 100), unit: 'percent', numerator, denominator, status, applicability: 'APPLICABLE', coverage_percent: 100, formula_version: 'KPI-1.0' };
}

function validateEvent(event) {
  if (!event || typeof event !== 'object') throw new Error('EVENT_REQUIRED');
  const required = ['event_id', 'campaign_id', 'scenario_id', 'participant_id', 'cohort', 'type', 'occurred_at'];
  for (const key of required) if (!event[key]) throw new Error(`MISSING_FIELD:${key}`);
  if (!EVENT_TYPES.has(event.type)) throw new Error('INVALID_EVENT_TYPE');
  if (Number.isNaN(Date.parse(event.occurred_at))) throw new Error('INVALID_TIMESTAMP');
  if (!['Finance', 'HR', 'IT'].includes(event.cohort)) throw new Error('INVALID_COHORT');
  return true;
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * p;
  const base = Math.floor(position);
  const rest = position - base;
  return sorted[base + 1] === undefined ? sorted[base] : sorted[base] + rest * (sorted[base + 1] - sorted[base]);
}

function computeKpis(events, options = {}) {
  const targetMinutes = options.targetMinutes || 5;
  const ids = new Set();
  const state = new Map();

  for (const event of events) {
    validateEvent(event);
    if (ids.has(event.event_id)) continue;
    ids.add(event.event_id);
    const key = `${event.campaign_id}|${event.scenario_id}|${event.participant_id}`;
    const record = state.get(key) || { cohort: event.cohort, delivered: null, reported: null, verified: false, verificationEligible: event.verification_eligible !== false, unsafe: false, critical: false, excluded: false, bounced: false };
    if (record.cohort !== event.cohort) throw new Error('CONTRADICTORY_COHORT');
    if (event.type === 'DELIVERED') record.delivered = record.delivered ? new Date(Math.min(Date.parse(record.delivered), Date.parse(event.occurred_at))).toISOString() : event.occurred_at;
    if (event.type === 'REPORTED') record.reported = record.reported ? new Date(Math.min(Date.parse(record.reported), Date.parse(event.occurred_at))).toISOString() : event.occurred_at;
    if (event.type === 'VERIFIED') record.verified = true;
    if (event.type === 'UNSAFE_INTERACTION') record.unsafe = true;
    if (event.type === 'CRITICAL_REAL_ACTION') record.critical = true;
    if (event.type === 'EXCLUDED') record.excluded = true;
    if (event.type === 'BOUNCED') record.bounced = true;
    state.set(key, record);
  }

  for (const item of state.values()) {
    if (item.reported && !item.delivered) throw new Error('REPORT_WITHOUT_DELIVERY');
    if (item.reported && Date.parse(item.reported) < Date.parse(item.delivered)) throw new Error('REPORT_BEFORE_DELIVERY');
  }

  const eligible = [...state.values()].filter((item) => item.delivered && !item.excluded && !item.bounced);
  const delivered = eligible.length;
  const reported = eligible.filter((item) => item.reported).length;
  const verificationEligible = eligible.filter((item) => item.verificationEligible).length;
  const verified = eligible.filter((item) => item.verificationEligible && item.verified).length;
  const unsafe = eligible.filter((item) => item.unsafe).length;
  const critical = eligible.filter((item) => item.critical).length;
  const times = eligible.filter((item) => item.reported).map((item) => (Date.parse(item.reported) - Date.parse(item.delivered)) / 60000).sort((a, b) => a - b);
  const median = percentile(times, 0.5);
  const reportRate = metric('REPORT_RATE', reported, delivered);
  const verificationRate = metric('VERIFICATION_RATE', verified, verificationEligible);
  const unsafeRate = metric('UNSAFE_INTERACTION_RATE', unsafe, delivered);
  const timeScore = median === null ? null : round(100 * Math.min(1, targetMinutes / Math.max(median, 1 / 60)));
  const components = [
    { value: reportRate.value, weight: 0.4 },
    { value: verificationRate.value, weight: 0.3 },
    { value: unsafeRate.value === null ? null : 100 - unsafeRate.value, weight: 0.2 },
    { value: timeScore, weight: 0.1 }
  ].filter((component) => component.value !== null);
  const weight = components.reduce((sum, component) => sum + component.weight, 0);
  const awareness = weight ? round(components.reduce((sum, component) => sum + component.value * component.weight, 0) / weight) : null;

  return {
    reportRate,
    verificationRate,
    unsafeInteractionRate: unsafeRate,
    timeToReport: { kpi: 'MEDIAN_TIME_TO_REPORT', value: median === null ? null : round(median, 2), unit: 'minutes', observations: times.length, p25: round(percentile(times, 0.25), 2), p75: round(percentile(times, 0.75), 2), p90: round(percentile(times, 0.9), 2), status: median === null ? 'NO_OBSERVATIONS' : 'VALID', formula_version: 'KPI-1.0' },
    awarenessScore: { kpi: 'AWARENESS_SCORE', value: awareness, unit: 'score', components_used: components.length, status: awareness === null ? 'NO_OBSERVATIONS' : critical ? 'CRITICAL_OVERRIDE' : 'VALID', formula_version: 'KPI-1.0' },
    criticalRealActions: { kpi: 'CRITICAL_REAL_ACTION_COUNT', value: critical, unit: 'count', status: critical ? 'INCIDENT_REQUIRED' : 'VALID', formula_version: 'KPI-1.0' }
  };
}

function aggregateCohorts(events) {
  const output = {};
  for (const cohort of ['Finance', 'HR', 'IT']) output[cohort] = computeKpis(events.filter((event) => event.cohort === cohort));
  output.Executive = computeKpis(events);
  return output;
}

module.exports = { EVENT_TYPES, validateEvent, computeKpis, aggregateCohorts, percentile, metric, round };