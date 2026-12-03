'use strict';

const state = {
  page: location.hash.slice(1) || 'overview', dashboard: null, scenarios: [], calendar: [], campaigns: [],
  role: localStorage.getItem('sentinel-role') || 'campaign_manager', actor: null, reportTab: 'Executive',
  scenarioFilter: { q: '', difficulty: 'All', cohort: 'All' }, wizardStep: 1, wizard: {}
};

const roles = {
  campaign_manager: ['Campaign manager', 'gheorghe.operator'], security_admin: ['Security admin', 'ana.security'],
  analyst: ['Analyst', 'maria.analyst'], auditor: ['Auditor', 'radu.auditor'], viewer: ['Viewer', 'elena.viewer']
};
state.actor = roles[state.role][1];

const nav = [
  { section: 'Monitorizare' },
  { id: 'overview', icon: '⌂', label: 'Overview' },
  { id: 'campaigns', icon: '◫', label: 'Campaigns', badge: '4' },
  { id: 'calendar', icon: '□', label: '12-week calendar' },
  { section: 'Conținut & rezultate' },
  { id: 'scenarios', icon: '◇', label: 'Scenario library', badge: '24' },
  { id: 'reports', icon: '⌁', label: 'Reports & KPI' },
  { section: 'Guvernanță' },
  { id: 'approvals', icon: '✓', label: 'Approval gate' },
  { id: 'incident', icon: '⚠', label: 'Incident response', badge: 'SEV', red: true },
  { id: 'audit', icon: '≡', label: 'Audit trail' },
  { id: 'settings', icon: '⚙', label: 'Security settings' }
];

const pageMeta = {
  overview: ['Overview','Program health, campaigns and aggregate outcomes'], campaigns: ['Campaigns','Create, approve and generate safe local simulations'],
  scenarios: ['Scenario library','24 awareness exercises with indicators and educational feedback'], calendar: ['12-week calendar','Progressive plan for Finance, HR and IT'],
  reports: ['Reports & KPI','Auditable cohort and executive reporting'], approvals: ['Approval gate','Authorization, privacy and safety controls'],
  incident: ['Incident response','Severity model and emergency-stop runbook'], audit: ['Audit trail','Append-only, tamper-evident activity history'],
  settings: ['Security settings','Local-only transport and protection controls']
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char]));
const fmt = (value, suffix = '') => value === null || value === undefined ? 'N/A' : `${Number(value).toLocaleString('ro-RO',{maximumFractionDigits:1})}${suffix}`;

async function api(url, options = {}) {
  const headers = { 'content-type': 'application/json', 'x-demo-role': state.role, 'x-demo-actor': state.actor, ...options.headers };
  if (state.role === 'security_admin' || state.role === 'auditor') headers['x-mfa'] = 'true';
  const response = await fetch(url, { ...options, headers });
  const type = response.headers.get('content-type') || '';
  const data = type.includes('json') ? await response.json() : await response.text();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed'), { data, status: response.status });
  return data;
}

function toast(title, message, type = 'success') {
  const element = document.createElement('div');
  element.className = `toast ${type}`;
  element.innerHTML = `<span>${type === 'error' ? '●' : '✓'}</span><div><b>${esc(title)}</b><small>${esc(message)}</small></div>`;
  $('#toastRegion').append(element);
  setTimeout(() => element.remove(), 4500);
}

function badge(status) {
  const map = { COMPLETED:'green', APPROVED:'green', GENERATED_LOCAL:'green', SCHEDULED:'blue', RUNNING:'blue', DRAFT:'gray', PENDING_APPROVAL:'amber', EMERGENCY_STOP:'red' };
  return `<span class="tag ${map[status] || 'gray'}">${esc(String(status).replaceAll('_',' '))}</span>`;
}

function renderNav() {
  $('#nav').innerHTML = nav.map((item) => item.section ? `<div class="nav-section">${item.section}</div>` :
    `<button class="nav-item ${state.page === item.id ? 'active' : ''}" data-page="${item.id}"><span class="nav-icon">${item.icon}</span>${item.label}${item.badge ? `<span class="nav-badge ${item.red ? 'red' : ''}">${item.badge}</span>` : ''}</button>`).join('');
  $('#profileRole').textContent = roles[state.role][0];
}

function pageHead(actions = '') {
  const [title, subtitle] = pageMeta[state.page];
  return `<div class="page-head"><div><h1>${title}</h1><p>${subtitle}</p></div><div class="head-actions">${actions}</div></div>`;
}

function demoNotice() {
  return `<div class="notice"><span class="notice-icon">i</span><div><strong>Date demonstrative agregate.</strong> Interfața nu afișează rezultate nominale. Transportul extern este dezactivat; lansarea generează numai fișiere .eml locale pentru domeniile rezervate example.com/.org/.net.</div></div>`;
}

function lineChart(trend) {
  const x = [42, 180, 318, 456], y = (value) => 178 - value * 1.45;
  const points = (key) => trend.map((item, index) => `${x[index]},${y(item[key])}`).join(' ');
  return `<div class="chart-wrap"><svg viewBox="0 0 500 205" role="img" aria-label="Trend KPI pe 12 săptămâni">
    <defs><linearGradient id="areaBlue" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3157e2" stop-opacity=".25"/><stop offset="1" stop-color="#3157e2" stop-opacity="0"/></linearGradient></defs>
    ${[25,50,75,100].map(v=>`<line class="chart-gridline" x1="38" y1="${y(v)}" x2="470" y2="${y(v)}"/><text class="chart-label" x="8" y="${y(v)+3}">${v}%</text>`).join('')}
    <polygon class="chart-area" points="42,178 ${points('report')} 456,178"/>
    <polyline class="chart-line" points="${points('report')}"/><polyline class="chart-line second" points="${points('verify')}"/><polyline class="chart-line third" points="${points('unsafe')}"/>
    ${trend.map((item,index)=>`<circle class="chart-dot" fill="#3157e2" cx="${x[index]}" cy="${y(item.report)}" r="4"/><text class="chart-label" text-anchor="middle" x="${x[index]}" y="197">${item.label}</text>`).join('')}
  </svg></div>`;
}

function campaignTable(items, compact = false) {
  return `<div class="table-wrap"><table class="data-table"><thead><tr><th>Campaign</th><th>Cohort</th><th>Status</th><th>Window</th><th>Participants</th>${compact ? '' : '<th>Action</th>'}</tr></thead><tbody>${items.map((c)=>`<tr>
    <td><div class="entity"><span class="entity-icon">${esc(c.cohort.slice(0,1))}</span><span><b>${esc(c.name)}</b><small>${esc(c.id)} · ${esc(c.risk)}</small></span></div></td>
    <td>${esc(c.cohort)}</td><td>${badge(c.status)}</td><td>${esc(c.window)}</td><td>${esc(c.participants)}</td>${compact ? '' : `<td>${c.status === 'PENDING_APPROVAL' ? `<button class="btn small success" data-approve="${esc(c.id)}">Approve</button>` : c.status === 'APPROVED' ? `<button class="btn small primary" data-launch="${esc(c.id)}">Generate .eml</button>` : '<span class="muted">—</span>'}</td>`}
  </tr>`).join('')}</tbody></table></div>`;
}

function renderOverview() {
  const d = state.dashboard;
  const exec = d.reports.Executive;
  const score = exec.awarenessScore.value;
  $('#main').innerHTML = `${pageHead('<button class="btn" data-page="reports">Export report</button><button class="btn primary" data-action="new-campaign">＋ New campaign</button>')}
  ${d.emergencyStop ? `<div class="notice danger"><span class="notice-icon">!</span><div><strong>Emergency stop active.</strong> All launches are blocked. Incident ${esc(d.incident?.id || '')} is in ${esc(d.incident?.status || 'containment')}.</div></div>` : demoNotice()}
  <section class="stats-grid">
    <div class="stat-card"><span class="stat-icon">◫</span><div class="stat-body"><div class="stat-label">Active campaigns</div><div class="stat-value">${d.stats.activeCampaigns}</div><div class="stat-sub">authorized & scheduled</div></div><span class="delta">+1</span></div>
    <div class="stat-card"><span class="stat-icon green">✓</span><div class="stat-body"><div class="stat-label">Report rate</div><div class="stat-value">${fmt(exec.reportRate.value,'%')}</div><div class="stat-sub">weighted aggregate</div></div><span class="delta">+34 pp</span></div>
    <div class="stat-card"><span class="stat-icon amber">⌁</span><div class="stat-body"><div class="stat-label">Median time to report</div><div class="stat-value">${fmt(exec.timeToReport.value,'m')}</div><div class="stat-sub">first valid report</div></div></div>
    <div class="stat-card"><span class="stat-icon purple">◇</span><div class="stat-body"><div class="stat-label">Awareness score</div><div class="stat-value">${fmt(score,'/100')}</div><div class="stat-sub">4 normalized components</div></div><span class="delta">Healthy</span></div>
  </section>
  <section class="dashboard-grid"><div class="panel"><div class="panel-head"><div class="panel-title"><h2>12-week performance trend</h2><p>Aggregate behavior indicators, not individual ranking</p></div><div class="legend"><span><i></i> Report</span><span><i></i> Verify</span><span><i></i> Unsafe</span></div></div><div class="panel-body">${lineChart(d.trend)}</div></div>
  <div class="panel"><div class="panel-head"><div class="panel-title"><h2>Program health</h2><p>Targets by cohort</p></div><span class="tag green">ON TRACK</span></div><div class="panel-body"><div class="kpi-hero"><div class="score-ring" style="--value:${score}"><span>${fmt(score)}<small>/100</small></span></div><div><h3>Strong readiness</h3><p>No critical real action in the demo dataset. Hash chain is ${d.stats.auditChain ? 'valid' : 'invalid'}.</p></div></div><div class="target-box"><div class="target-row"><b>Finance</b><div class="progress"><i style="width:${d.reports.Finance.awarenessScore.value}%"></i></div><span>${d.reports.Finance.awarenessScore.value}</span></div><div class="target-row"><b>HR</b><div class="progress"><i style="width:${d.reports.HR.awarenessScore.value}%"></i></div><span>${d.reports.HR.awarenessScore.value}</span></div><div class="target-row"><b>IT</b><div class="progress"><i style="width:${d.reports.IT.awarenessScore.value}%"></i></div><span>${d.reports.IT.awarenessScore.value}</span></div></div></div></div></section>
  <section class="panel"><div class="panel-head"><div class="panel-title"><h2>Campaign operations</h2><p>Current authorization and execution state</p></div><button class="btn small" data-page="campaigns">View all →</button></div>${campaignTable(d.campaigns.slice(0,4),true)}</section>`;
}

function renderCampaigns() {
  $('#main').innerHTML = `${pageHead('<button class="btn" data-page="approvals">Approval gate</button><button class="btn primary" data-action="new-campaign">＋ New campaign</button>')}${demoNotice()}
  <div class="filters"><input class="search" id="campaignSearch" placeholder="Search campaigns…"><select class="select" id="campaignStatus"><option>All statuses</option><option>APPROVED</option><option>PENDING_APPROVAL</option><option>COMPLETED</option><option>DRAFT</option></select><span class="chip">${state.campaigns.length} campaigns</span></div>
  <section class="panel" id="campaignTable">${campaignTable(state.campaigns)}</section>`;
}

function scenarioCards() {
  const q = state.scenarioFilter.q.toLowerCase();
  const filtered = state.scenarios.filter((s) => (!q || `${s.name} ${s.subject} ${s.cohort}`.toLowerCase().includes(q)) && (state.scenarioFilter.difficulty === 'All' || s.difficulty === state.scenarioFilter.difficulty) && (state.scenarioFilter.cohort === 'All' || s.cohort === state.scenarioFilter.cohort || s.cohort === 'General'));
  $('#scenarioCards').innerHTML = filtered.length ? filtered.map((s)=>`<article class="scenario-card" data-scenario="${s.id}" tabindex="0"><div class="scenario-card-top"><span class="scenario-symbol">${s.channel === 'QR' ? '⌗' : '✉'}</span><span class="tag ${s.difficulty === 'Advanced' ? 'red' : s.difficulty === 'Intermediate' ? 'amber' : 'green'}">${s.difficulty}</span></div><h3>${esc(s.name)}</h3><p>${esc(s.subject)}</p><div class="scenario-meta"><span class="chip">${esc(s.cohort)}</span><span class="chip">${esc(s.channel)}</span></div><div class="mini-target"><span>Report ≥ ${s.targets.reportRate}%</span><span>Unsafe &lt; ${s.targets.unsafeInteractionMax}%</span></div></article>`).join('') : '<div class="empty"><span>◇</span><p>No scenario matches the selected filters.</p></div>';
}

function renderScenarios() {
  $('#main').innerHTML = `${pageHead('<button class="btn primary" data-action="new-campaign">Use a scenario</button>')}
  <div class="filters"><input class="search" id="scenarioSearch" placeholder="Search scenario, subject or cohort…" value="${esc(state.scenarioFilter.q)}"><select class="select" id="difficultyFilter"><option>All</option><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select><select class="select" id="cohortFilter"><option>All</option><option>Finance</option><option>HR</option><option>IT</option></select><span class="chip">24 safe templates</span></div><div class="scenario-grid" id="scenarioCards"></div>`;
  $('#difficultyFilter').value = state.scenarioFilter.difficulty; $('#cohortFilter').value = state.scenarioFilter.cohort; scenarioCards();
}

function renderCalendar() {
  $('#main').innerHTML = `${pageHead('<button class="btn" data-page="reports">View targets</button><button class="btn primary" data-action="new-campaign">Schedule campaign</button>')}
  <div class="notice warning"><span class="notice-icon">i</span><div><strong>Progressive plan.</strong> Maximum one primary simulation per cohort per week. Weeks 4 and 8 are education and retest checkpoints; week 12 produces the final aggregate report.</div></div>
  <div class="calendar">${state.calendar.map((w)=>`<article class="week-card ${w.level === 'Evaluare' ? 'eval' : w.level === 'Advanced' || w.level === 'Final' ? 'advanced' : ''}"><div class="week-no">Week ${w.week} · ${esc(w.level)}</div><h3>${esc(w.objective)}</h3><div class="week-line"><b>Finance</b><span>${esc(w.Finance)}</span></div><div class="week-line"><b>HR</b><span>${esc(w.HR)}</span></div><div class="week-line"><b>IT</b><span>${esc(w.IT)}</span></div><div class="week-objective">${w.week <= 4 ? 'Recognize → report' : w.week <= 8 ? 'Verify → report' : 'Resist → escalate'}</div></article>`).join('')}</div>`;
}

function reportBody(cohort) {
  const report = state.dashboard.reports[cohort];
  const targets = { Executive:[85,90,5,5], Finance:[85,95,5,5], HR:[80,90,7,10], IT:[90,95,3,5] }[cohort];
  const values = [report.reportRate.value,report.verificationRate.value,report.unsafeInteractionRate.value,report.timeToReport.value];
  return `<div class="panel-body"><div class="kpi-grid">${[
    ['Report rate',values[0],targets[0],'%','higher'],['Verification rate',values[1],targets[1],'%','higher'],['Unsafe interaction',values[2],targets[2],'%','lower'],['Median TTR',values[3],targets[3],'m','lower']
  ].map(([name,value,target,unit,direction])=>`<div class="kpi-card"><small>${name}</small><strong>${fmt(value,unit)}</strong><div class="progress"><i style="width:${direction === 'higher' ? Math.min(value || 0,100) : Math.max(0,100-(value || 0)*6)}%"></i></div><span class="${direction === 'higher' ? value >= target : value < target ? 'delta' : 'muted'}">Target ${direction === 'higher' ? '≥' : '<'} ${target}${unit}</span></div>`).join('')}</div>
  <div class="grid-2" style="margin-top:14px"><div><h3 style="font-size:11px">Interpretare agregată</h3><p class="muted" style="font-size:10px;line-height:1.6">${cohort === 'Finance' ? 'Focus: supplier verification, BEC and dual approval. Real financial actions remain zero.' : cohort === 'HR' ? 'Focus: identity verification, payroll and data minimization. No real PII disclosure is present.' : cohort === 'IT' ? 'Focus: MFA, OAuth and privileged access. No credential disclosure or privileged change is present.' : 'Executive roll-up uses raw numerators and denominators across all cohorts; percentages are not averaged.'}</p><div class="cohort-chips"><span class="chip good">Critical actions: ${report.criticalRealActions.value}</span><span class="chip">Formula KPI-1.0</span><span class="chip">Coverage 100%</span></div></div>
  <div class="formula"><b>AS</b> = 0.40×RR + 0.30×VR + 0.20×(100−UIR) + 0.10×TS<br><b>TS</b> = 100×min(1, target / MedianTTR)<br><b>Result</b> = ${report.awarenessScore.value}/100 · ${report.awarenessScore.status}</div></div></div>`;
}

function renderReports() {
  $('#main').innerHTML = `${pageHead('<button class="btn" data-action="download-audit">Export audit CSV</button><button class="btn primary" data-action="print-report">Print aggregate report</button>')}${demoNotice()}
  <section class="panel"><div class="panel-head"><div class="panel-title"><h2>Cybersecurity Awareness Program</h2><p>Executive report · SIM-2026-Q4-DEMO · Confidential</p></div><span class="tag green">NO CRITICAL ACTIONS</span></div><div class="report-tabs">${['Executive','Finance','HR','IT'].map(t=>`<button class="report-tab ${state.reportTab===t?'active':''}" data-report-tab="${t}">${t}</button>`).join('')}</div><div id="reportBody">${reportBody(state.reportTab)}</div></section>
  <div class="panel" style="margin-top:16px"><div class="panel-head"><div class="panel-title"><h2>Formula governance</h2><p>Missing values are not silently converted to zero</p></div><span class="chip">KPI-1.0</span></div><div class="panel-body grid-3"><div><b style="font-size:10px">Zero denominator</b><p class="muted" style="font-size:9px;line-height:1.5">Returns value = null, status = NO_ELIGIBLE_POPULATION and applicability = NOT_APPLICABLE.</p></div><div><b style="font-size:10px">Missing component</b><p class="muted" style="font-size:9px;line-height:1.5">Awareness Score renormalizes only the weights of available components and discloses the count used.</p></div><div><b style="font-size:10px">Critical override</b><p class="muted" style="font-size:9px;line-height:1.5">Any real critical action changes the score status to CRITICAL_OVERRIDE and requires incident response.</p></div></div></div>`;
}

function renderApprovals() {
  const groups = [
    ['Identification & scope',['Campaign ID is unique','Campaign and Security owners assigned','Cohorts, window and exclusions documented','No conflict with a real incident']],
    ['Authorization & privacy',['BLOCKER · Written authorization exists','BLOCKER · Domains are allowlisted server-side','BLOCKER · No passwords, MFA codes, tokens or cookies','Retention and pseudonymization configured']],
    ['Content safety',['Sender and subject reviewed','No external URL or executable attachment','No transaction or privilege change is real','Scenario-specific education feedback exists']],
    ['Go / No-Go',['Scope and recipients reverified','Kill switch tested','Audit chain operational','Incident owner available']]
  ];
  $('#main').innerHTML = `${pageHead('<button class="btn primary" data-action="new-campaign">Start approval</button>')}
  <div class="approval-grid"><section class="panel"><div class="panel-head"><div class="panel-title"><h2>Mandatory pre-flight controls</h2><p>Every BLOCKER must pass before APPROVED</p></div><span class="tag green">16/16 PASS</span></div>${groups.map(([name,items])=>`<div class="check-group"><h3>${name}</h3>${items.map(item=>`<div class="check-row ${item.includes('BLOCKER')?'blocker':''}"><span>✓</span><span>${item.includes('BLOCKER')?'<b>BLOCKER</b> · '+esc(item.split('· ')[1]):esc(item)}</span></div>`).join('')}</div>`).join('')}</section>
  <aside><div class="gate"><div class="gate-score"><div><small>READINESS SCORE</small><strong>100%</strong></div><span class="tag green">GO</span></div><p>All blocking controls are satisfied in this demonstration. A second actor with Security admin role and MFA must still approve.</p><div class="progress"><i style="width:100%"></i></div></div><div class="panel" style="margin-top:14px"><div class="panel-head"><div class="panel-title"><h2>Separation of duties</h2><p>Creator cannot approve own campaign</p></div></div><div class="panel-body"><div class="check-row"><span>1</span><span><b>Campaign manager</b><br>Defines scope and content</span></div><div class="check-row"><span>2</span><span><b>Security admin + MFA</b><br>Validates and approves</span></div><div class="check-row"><span>3</span><span><b>Operator</b><br>Generates local .eml files</span></div></div></div></aside></div>`;
}

function renderIncident() {
  const incident = state.dashboard.incident;
  $('#main').innerHTML = `${pageHead('<button class="btn" data-action="reset-stop">Close incident</button>')}
  ${state.dashboard.emergencyStop ? `<div class="notice danger"><span class="notice-icon">!</span><div><strong>Emergency stop is active.</strong> ${esc(incident?.id)} · ${esc(incident?.severity)} · ${esc(incident?.status)}. Launches and campaign creation are blocked.</div></div>` : ''}
  <div class="grid-2"><section class="panel"><div class="panel-head"><div class="panel-title"><h2>Severity & response runbook</h2><p>Simulation event vs. real incident</p></div><span class="chip">Owner: Security</span></div><div class="panel-body runbook"><div class="runbook-step red"><h3>T+0 · Detect & classify</h3><p>SEV-1 includes out-of-scope delivery, accidental credential/token/PII collection, a real Finance/HR/IT action, or a real incident confused with the simulation.</p></div><div class="runbook-step red"><h3>T+1 min · Stop</h3><p>Block new launches, cancel queued stages, mark active campaigns EMERGENCY_STOP, preserve logs and generate an incident ID.</p></div><div class="runbook-step"><h3>T+5 min · Contain</h3><p>Identify affected scope, separate simulation telemetry from the real incident and prevent automatic restart.</p></div><div class="runbook-step"><h3>T+15 min · Escalate</h3><p>Operator → Security Owner / SOC → Client Security → Privacy/Legal/DPO when required.</p></div><div class="runbook-step"><h3>1–3 days · Review</h3><p>Document root cause, impact and corrective actions. Resume only after all Critical actions are closed.</p></div></div></section>
  <aside><div class="stop-panel"><h2>Emergency stop</h2><p>Immediate, global and fail-closed. Activation requires Security admin role with MFA; no management approval is needed when risk is immediate.</p><button class="big-stop" data-action="emergency-stop">■ STOP ALL CAMPAIGNS</button><small>Every activation is recorded in the tamper-evident audit chain.</small></div>${incident ? `<div class="incident-card" style="margin-top:14px"><h3>${esc(incident.id)} · ${esc(incident.status)}</h3><p>${esc(incident.reason)}<br>Opened: ${new Date(incident.openedAt).toLocaleString('ro-RO')}</p></div>` : `<div class="panel" style="margin-top:14px"><div class="panel-body"><div class="audit-valid"><span>✓</span>No active incident</div><p class="muted" style="font-size:9px;line-height:1.5">Campaign operations are available. The kill switch remains armed and ready.</p></div></div>`}</aside></div>`;
}

async function renderAudit() {
  $('#main').innerHTML = `${pageHead('<button class="btn" data-action="download-audit">↓ Export CSV</button>')}<div class="skeleton"></div>`;
  try {
    const data = await api('/api/audit?limit=100');
    $('#main').innerHTML = `${pageHead('<button class="btn" data-action="download-audit">↓ Export CSV</button>')}
    <section class="panel"><div class="panel-head"><div class="panel-title"><h2>Append-only activity ledger</h2><p>Actors and resources are pseudonymized in this view</p></div><div class="audit-valid"><span>✓</span>SHA-256 chain valid · ${data.total} entries</div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>#</th><th>Timestamp</th><th>Actor</th><th>Action</th><th>Outcome</th><th>Hash</th></tr></thead><tbody>${data.items.slice().reverse().map(e=>`<tr><td>${e.sequence}</td><td>${new Date(e.timestamp).toLocaleString('ro-RO')}</td><td class="mono">${esc(e.actor.slice(0,10))}…</td><td><b>${esc(e.action)}</b></td><td>${e.outcome === 'SUCCESS' || e.outcome === 'ALLOW' ? '<span class="tag green">'+e.outcome+'</span>' : '<span class="tag red">'+e.outcome+'</span>'}</td><td class="mono">${esc(e.hash.slice(0,12))}…</td></tr>`).join('')}</tbody></table></div></section>`;
  } catch (error) {
    $('#main').innerHTML = `${pageHead()}<div class="notice danger"><span class="notice-icon">!</span><div><strong>Access denied.</strong> Switch to Analyst, Auditor or Security admin from the profile menu to inspect the audit ledger. Reason: ${esc(error.message)}</div></div>`;
  }
}

function renderSettings() {
  $('#main').innerHTML = `${pageHead()}<div class="grid-2"><section class="settings-card"><h3>Transport & scope</h3><p>Fail-closed controls for safe local demonstrations.</p><div class="switch-row"><span><b>External email transport</b><small>Intentionally unavailable</small></span><span class="tag red">DISABLED</span></div><div class="switch-row"><span><b>Reserved domains only</b><small>example.com · example.org · example.net</small></span><span class="switch on"></span></div><div class="switch-row"><span><b>Server-side allowlist recheck</b><small>Validated at creation and launch</small></span><span class="switch on"></span></div><div class="switch-row"><span><b>Credential field rejection</b><small>Passwords, MFA, tokens, cookies, sessions</small></span><span class="switch on"></span></div></section>
  <section class="settings-card"><h3>Privacy & reporting</h3><p>Individual identifiers stay out of management reports.</p><div class="switch-row"><span><b>HMAC pseudonymization</b><small>Participant, actor and resource references</small></span><span class="switch on"></span></div><div class="switch-row"><span><b>Small-cohort suppression</b><small>Minimum cohort for publication: 10</small></span><span class="switch on"></span></div><div class="switch-row"><span><b>Aggregate reports only</b><small>No public employee ranking</small></span><span class="switch on"></span></div><div class="switch-row"><span><b>Retention window</b><small>Default 90 days; configurable by policy</small></span><span class="chip">90 days</span></div></section>
  <section class="settings-card"><h3>Access control</h3><p>Deny-by-default RBAC with tenant and cohort isolation.</p><div class="switch-row"><span><b>MFA for privileged actions</b><small>Approve, launch, stop and export</small></span><span class="switch on"></span></div><div class="switch-row"><span><b>Separation of duties</b><small>Campaign creator cannot approve</small></span><span class="switch on"></span></div><div class="switch-row"><span><b>Service token constraints</b><small>Audience, expiry and scope required</small></span><span class="switch on"></span></div></section>
  <section class="settings-card"><h3>Audit & CI</h3><p>Deployment-blocking security verification.</p><div class="switch-row"><span><b>Append-only hash chain</b><small>SHA-256 sequence verification</small></span><span class="switch on"></span></div><div class="switch-row"><span><b>Security test gate</b><small>npm test + coverage + npm audit</small></span><span class="switch on"></span></div><div class="switch-row"><span><b>SAST & secret scanning</b><small>CodeQL, Gitleaks, OSV, Trivy</small></span><span class="switch on"></span></div><div class="switch-row"><span><b>Supply-chain evidence</b><small>SBOM and Cosign recommended</small></span><span class="chip">CI</span></div></section></div>`;
}

async function renderPage() {
  state.page = pageMeta[state.page] ? state.page : 'overview';
  renderNav(); $('#pageCrumb').textContent = pageMeta[state.page][0];
  const renderers = { overview:renderOverview,campaigns:renderCampaigns,scenarios:renderScenarios,calendar:renderCalendar,reports:renderReports,approvals:renderApprovals,incident:renderIncident,audit:renderAudit,settings:renderSettings };
  Object.assign(renderers, window.firmRenderers || {});
  await renderers[state.page]();
  if (window.firmAfterRender) await window.firmAfterRender(state.page);
  $('#main').focus({ preventScroll:true });
}

function scenarioModal(scenario) {
  openModal(`<div class="modal wide"><div class="modal-head"><div><h2>${esc(scenario.name)}</h2><p>${esc(scenario.difficulty)} · ${esc(scenario.cohort)} · ${esc(scenario.channel)}</p></div><button class="close-btn" data-close>×</button></div><div class="modal-body grid-2"><div><h3 style="font-size:11px">Mesaj simulat</h3><div class="preview-mail"><div class="preview-mail-head"><b>Subject:</b> ${esc(scenario.subject)}<br><b>From:</b> Authorized Simulation &lt;simulation@example.com&gt;</div><div class="preview-mail-body">${esc(scenario.message)}<br><br><b>[FĂRĂ LINK REAL]</b></div></div></div><div><h3 style="font-size:11px">Indicii de suspiciune</h3>${scenario.clues.map(c=>`<div class="check-row"><span>!</span><span>${esc(c)}</span></div>`).join('')}<h3 style="font-size:11px;margin-top:16px">Feedback educațional</h3><p class="muted" style="font-size:10px;line-height:1.6">${esc(scenario.feedback)}</p><div class="formula"><b>STOP</b> → VERIFY → REPORT<br>Report ≥ ${scenario.targets.reportRate}% · Unsafe &lt; ${scenario.targets.unsafeInteractionMax}%</div></div></div><div class="modal-foot"><button class="btn" data-close>Close</button><button class="btn primary" data-action="new-campaign" data-scenario-choice="${scenario.id}">Use scenario</button></div></div>`);
}

function openModal(html) { $('#modalRoot').innerHTML = `<div class="modal-backdrop">${html}</div>`; }
function closeModal() { $('#modalRoot').innerHTML = ''; state.wizardStep = 1; }

const checklistItems = [
  ['authorizationDocumented','Written authorization exists'],['domainsAllowlisted','Domains are allowlisted'],['recipientsInScope','Recipients are in approved scope'],['noCredentials','No passwords are collected'],['noMfaCodes','No MFA codes are collected'],['noTokens','No tokens or cookies are collected'],['noMalware','No malware or real action'],['educationalFeedback','Educational feedback is configured'],['killSwitchTested','Kill switch was tested'],['retentionConfigured','Retention is configured']
];

function campaignWizard(scenarioChoice = '') {
  state.wizard = { name:'',cohort:'Finance',scenarioId:scenarioChoice || 'vendor-bank',window:'10 Dec 2026 · 10:00–12:00',recipients:'Ana Popescu <ana@example.com>\nMihai Ionescu <mihai@example.org>', authorizationConfirmed:true, checklist:Object.fromEntries(checklistItems.map(([key])=>[key,true])) };
  state.wizardStep = 1; drawWizard();
}

function syncWizard() {
  const form = $('#wizardForm'); if (!form) return;
  const data = new FormData(form);
  for (const key of ['name','cohort','scenarioId','window','recipients']) if (form.elements[key]) state.wizard[key] = data.get(key) || '';
  state.wizard.authorizationConfirmed = form.elements.authorizationConfirmed?.checked ?? state.wizard.authorizationConfirmed;
  for (const [key] of checklistItems) if (form.elements[key]) state.wizard.checklist[key] = form.elements[key].checked;
}

function drawWizard() {
  const w = state.wizard, scenario = state.scenarios.find(s=>s.id===w.scenarioId) || state.scenarios[0];
  const content = state.wizardStep === 1 ? `<div class="field-grid"><div class="field"><label>Campaign name</label><input name="name" value="${esc(w.name)}" placeholder="e.g. Q4 Vendor verification"></div><div class="field"><label>Cohort</label><select name="cohort">${['Finance','HR','IT'].map(c=>`<option ${w.cohort===c?'selected':''}>${c}</option>`).join('')}</select></div></div><div class="field"><label>Scenario</label><select name="scenarioId">${state.scenarios.map(s=>`<option value="${s.id}" ${w.scenarioId===s.id?'selected':''}>${esc(s.name)} · ${s.difficulty}</option>`).join('')}</select></div><div class="field"><label>Execution window</label><input name="window" value="${esc(w.window)}"><div class="field-hint">The final window is constrained by the authorization period.</div></div>` :
  state.wizardStep === 2 ? `<div class="notice warning"><span class="notice-icon">!</span><div>Only IANA-reserved demonstration domains are accepted in this build: <b>example.com, example.org, example.net</b>.</div></div><div class="field"><label>Recipients · one per line</label><textarea name="recipients">${esc(w.recipients)}</textarea><div class="field-hint">Addresses are validated server-side and not written into campaign audit metadata.</div></div><label class="check-item"><input type="checkbox" name="authorizationConfirmed" ${w.authorizationConfirmed?'checked':''}><span>I confirm that I am authorized to configure this simulation.</span></label>` :
  state.wizardStep === 3 ? `<div class="checklist-form">${checklistItems.map(([key,label])=>`<label class="check-item"><input type="checkbox" name="${key}" ${w.checklist[key]?'checked':''}><span><b>BLOCKER</b><br>${esc(label)}</span></label>`).join('')}</div>` :
  `<div class="grid-2"><div><h3 style="font-size:11px">Campaign summary</h3><div class="check-row"><span>1</span><span><b>${esc(w.name || scenario.name)}</b><br>${esc(w.cohort)} · ${esc(scenario.difficulty)}</span></div><div class="check-row"><span>2</span><span><b>${esc(scenario.name)}</b><br>${esc(scenario.subject)}</span></div><div class="check-row"><span>3</span><span><b>Local-only delivery</b><br>${esc(w.recipients.split('\n').filter(Boolean).length)} reserved-domain recipients</span></div></div><div class="gate"><small>APPROVAL GATE</small><div class="gate-score"><strong>PASS</strong><span class="tag green">10/10</span></div><p>Submitting creates PENDING_APPROVAL. A different Security admin with MFA must approve before local .eml generation.</p></div></div>`;
  openModal(`<div class="modal"><div class="modal-head"><div><h2>New authorized campaign</h2><p>Safe workflow · no external transport · step ${state.wizardStep} of 4</p></div><button class="close-btn" data-close>×</button></div><form id="wizardForm"><div class="modal-body"><div class="steps">${['Scope','Recipients','Safety gate','Review'].map((s,i)=>`<div class="step ${i+1===state.wizardStep?'active':i+1<state.wizardStep?'done':''}"><i>${i+1<state.wizardStep?'✓':i+1}</i><span>${s}</span></div>`).join('')}</div>${content}</div><div class="modal-foot">${state.wizardStep>1?'<button type="button" class="btn" data-wizard="back">Back</button>':''}<button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn primary" data-wizard="${state.wizardStep===4?'submit':'next'}">${state.wizardStep===4?'Create pending campaign':'Continue'}</button></div></form></div>`);
}

async function submitCampaign() {
  try {
    const result = await api('/api/campaigns',{method:'POST',body:JSON.stringify(state.wizard)});
    closeModal(); toast('Campaign created',`${result.campaign.id} is pending independent approval.`); await refreshData(); state.page='campaigns'; location.hash='campaigns'; renderPage();
  } catch (error) { toast('Campaign blocked',error.data?.missing ? `Missing: ${error.data.missing.join(', ')}` : error.message,'error'); }
}

function emergencyModal() {
  openModal(`<div class="modal"><div class="modal-head"><div><h2>Activate emergency stop?</h2><p>This immediately blocks every campaign launch.</p></div><button class="close-btn" data-close>×</button></div><div class="modal-body"><div class="notice danger"><span class="notice-icon">!</span><div><strong>Security admin + MFA required.</strong> Active or scheduled campaigns will be marked EMERGENCY_STOP and an incident will be opened.</div></div><div class="field"><label>Reason / observed risk</label><textarea id="stopReason" placeholder="Describe the SEV-1 condition…">Potential scope violation detected during authorized simulation</textarea></div></div><div class="modal-foot"><button class="btn" data-close>Cancel</button><button class="btn danger" data-action="confirm-stop">STOP ALL CAMPAIGNS</button></div></div>`);
}

async function refreshData() {
  const [dashboard, scenarioData, calendarData, campaignData] = await Promise.all([api('/api/dashboard'),api('/api/scenarios'),api('/api/calendar'),api('/api/campaigns')]);
  state.dashboard=dashboard; state.scenarios=scenarioData.items; state.calendar=calendarData.items; state.campaigns=campaignData.items;
}

async function downloadAudit() {
  try {
    const headers={'x-demo-role':state.role,'x-demo-actor':state.actor}; if(state.role==='security_admin'||state.role==='auditor') headers['x-mfa']='true';
    const response=await fetch('/api/audit/export',{headers}); if(!response.ok){const e=await response.json();throw new Error(e.error)};
    const blob=await response.blob(), url=URL.createObjectURL(blob), a=document.createElement('a'); a.href=url;a.download='sentinel-audit.csv';a.click();URL.revokeObjectURL(url);toast('Audit exported','CSV contains pseudonymized entries and integrity hashes.');
  } catch(error){toast('Export blocked',`${error.message}. Use Auditor or Security admin with MFA.`,'error');}
}

document.addEventListener('click', async (event) => {
  const page = event.target.closest('[data-page]')?.dataset.page;
  if (page) { state.page=page; location.hash=page; $('#sidebar').classList.remove('open'); await renderPage(); return; }
  if (event.target.closest('[data-close]') || (event.target.classList.contains('modal-backdrop'))) { closeModal(); return; }
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'new-campaign') { const choice=event.target.closest('[data-scenario-choice]')?.dataset.scenarioChoice; closeModal(); campaignWizard(choice); return; }
  if (action === 'emergency-stop') { emergencyModal(); return; }
  if (action === 'confirm-stop') { try{const reason=$('#stopReason').value;await api('/api/emergency-stop',{method:'POST',body:JSON.stringify({reason})});closeModal();await refreshData();renderPage();toast('Emergency stop active','All campaign launches are now blocked.');}catch(e){toast('Stop blocked',`${e.message}. Switch to Security admin; demo MFA is then enabled.`,'error');}return; }
  if (action === 'reset-stop') { try{await api('/api/emergency-reset',{method:'POST',body:JSON.stringify({correctiveActionsClosed:true})});await refreshData();renderPage();toast('Incident closed','The global launch lock was released.');}catch(e){toast('Reset blocked',e.message,'error');}return; }
  if (action === 'download-audit') { downloadAudit(); return; }
  if (action === 'print-report') { window.print(); return; }
  const scenarioId=event.target.closest('[data-scenario]')?.dataset.scenario; if(scenarioId){scenarioModal(state.scenarios.find(s=>s.id===scenarioId));return;}
  const tab=event.target.closest('[data-report-tab]')?.dataset.reportTab;if(tab){state.reportTab=tab;$$('.report-tab').forEach(b=>b.classList.toggle('active',b.dataset.reportTab===tab));$('#reportBody').innerHTML=reportBody(tab);return;}
  const wizard=event.target.closest('[data-wizard]')?.dataset.wizard;if(wizard){syncWizard();if(wizard==='back')state.wizardStep-=1;else if(wizard==='next')state.wizardStep+=1;else if(wizard==='submit'){await submitCampaign();return;}drawWizard();return;}
  const approve=event.target.closest('[data-approve]')?.dataset.approve;if(approve){try{await api(`/api/campaigns/${encodeURIComponent(approve)}/approve`,{method:'POST',body:'{}'});await refreshData();renderPage();toast('Campaign approved','Separation-of-duties and MFA checks passed.');}catch(e){toast('Approval blocked',`${e.message}. Use Security admin with MFA and a different actor.`,'error');}return;}
  const launch=event.target.closest('[data-launch]')?.dataset.launch;if(launch){try{const r=await api(`/api/campaigns/${encodeURIComponent(launch)}/launch`,{method:'POST',body:'{}'});await refreshData();renderPage();toast('Generated locally',`${r.generated} .eml files created. External transport remains disabled.`);}catch(e){toast('Launch blocked',e.message,'error');}return;}
});

document.addEventListener('input',(event)=>{if(event.target.id==='scenarioSearch'){state.scenarioFilter.q=event.target.value;scenarioCards();}if(event.target.id==='campaignSearch'){const q=event.target.value.toLowerCase();$('#campaignTable').innerHTML=campaignTable(state.campaigns.filter(c=>`${c.name} ${c.id} ${c.cohort}`.toLowerCase().includes(q)));}});
document.addEventListener('change',(event)=>{if(event.target.id==='difficultyFilter'){state.scenarioFilter.difficulty=event.target.value;scenarioCards();}if(event.target.id==='cohortFilter'){state.scenarioFilter.cohort=event.target.value;scenarioCards();}if(event.target.id==='campaignStatus'){const v=event.target.value;$('#campaignTable').innerHTML=campaignTable(state.campaigns.filter(c=>v==='All statuses'||c.status===v));}});
$('#menuButton').addEventListener('click',()=>$('#sidebar').classList.toggle('open'));
$('#stopTop').addEventListener('click',emergencyModal);
$('#profileButton').addEventListener('click',()=>{const old=$('.role-menu');if(old){old.remove();return;}const menu=document.createElement('div');menu.className='role-menu';menu.innerHTML=`<div class="nav-section">DEMO ROLE</div>${Object.entries(roles).map(([key,[label]])=>`<button data-role="${key}">${key===state.role?'✓ ':''}${label}</button>`).join('')}`;document.body.append(menu);});
document.addEventListener('click',async(event)=>{const role=event.target.closest('[data-role]')?.dataset.role;if(role){state.role=role;state.actor=roles[role][1];localStorage.setItem('sentinel-role',role);$('.role-menu')?.remove();renderNav();toast('Role switched',`${roles[role][0]} · ${state.actor}`);if(state.page==='audit')await renderPage();}});
window.addEventListener('hashchange',()=>{state.page=location.hash.slice(1)||'overview';renderPage();});

(async function init(){
  renderNav();$('#main').innerHTML='<div class="skeleton"></div><div class="stats-grid" style="margin-top:15px"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div>';
  try{await refreshData();await renderPage();}catch(error){$('#main').innerHTML=`<div class="notice danger"><span class="notice-icon">!</span><div><strong>Application data could not be loaded.</strong> ${esc(error.message)}</div></div>`;}
})();