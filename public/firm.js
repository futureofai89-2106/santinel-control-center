'use strict';
// Client services module (merged from Citadela Cyber Console).
// Pages: clients, engagements (authorization → testing → report), remediation,
// incident register (NIS2 / GDPR deadlines), test catalog, quick assessment, academy.
(function () {
  const F = window.FIRM;
  const { SEV, CATS, TESTS, TEST_COUNT, PACKS, FUNCS, QS, ANS, MODS, CERTS, TOOLS, LABS } = F;
  const DUE_DAYS = { C: 7, H: 30, M: 90, L: 180 };
  const SEV_VAR = { C: 'red', H: 'amber', M: '#c9a20f', L: 'blue' };
  const sevColor = (k) => (SEV_VAR[k].startsWith('#') ? SEV_VAR[k] : `var(--${SEV_VAR[k]})`);
  const SECTORS = ['Administrație publică', 'Bancar & financiar', 'Energie & utilități', 'Sănătate', 'Transport & logistică', 'Producție / industrie', 'Retail & e-commerce', 'IT & software', 'Telecomunicații', 'Educație', 'Servicii profesionale', 'Altul'];
  const SIZES = ['1–9 angajați', '10–49 angajați', '50–249 angajați', '250+ angajați'];
  const INC_TYPES = ['Ransomware', 'Phishing / cont compromis', 'Scurgere de date', 'Malware', 'Acces neautorizat', 'DDoS', 'Fraudă BEC / plată', 'Altul'];
  const INC_ST = { deschis: ['Deschis', 'red'], izolat: ['Izolat', 'amber'], eradicat: ['Eradicat', 'blue'], inchis: ['Închis', 'green'] };
  const ENG_ST = { oferta: ['Ofertare', 'gray'], autorizat: ['Autorizat', 'blue'], testare: ['În testare', 'amber'], raportat: ['Raportat', 'green'] };
  const gradeTxt = { A: 'Robust', B: 'Bun, cu lacune', C: 'Vulnerabil', D: 'Risc ridicat' };

  const F_STATE = { loaded: false, clients: [], engagements: [], incidents: [], client: null, editClient: false, newClient: false, eng: null, newEng: null, tab: 'auth', open: {}, openOnly: true, newInc: false, catQ: '', catF: 'all', evalClient: null, mod: null, lesson: 0, quiz: {}, confirm: null };
  let progress = { done: {}, quiz: {} };
  try { progress = JSON.parse(localStorage.getItem('sentinel-academy') || 'null') || progress; } catch { /* storage unavailable */ }
  const saveProgress = () => { try { localStorage.setItem('sentinel-academy', JSON.stringify(progress)); } catch { /* ignore */ } };

  /* ---------- navigation ---------- */
  const PAGES = {
    clients: ['Clienți', 'Portofoliul de clienți, evaluări și proiecte', '◎'],
    engagements: ['Proiecte de testare', 'Autorizare → testare → raport, pentru fiecare client', '▣'],
    remediation: ['Remedieri', 'Constatări deschise și termene de remediere după severitate', '↻'],
    registry: ['Registru incidente', 'Incidentele clienților și termenele de raportare NIS2 / GDPR', '⚑'],
    catalog: ['Catalog teste', `${TEST_COUNT} servicii de securitate, cu standard, durată și verificări`, '☰'],
    assessment: ['Evaluare rapidă', 'Chestionar de maturitate NIST CSF 2.0, cu teste recomandate', '◔'],
    academy: ['Academie', 'Lecții, teste, laboratoare și certificări', '✎']
  };
  const at = nav.findIndex((item) => item.section === 'Guvernanță');
  nav.splice(at < 0 ? nav.length : at, 0, { section: 'Servicii clienți' }, ...Object.entries(PAGES).map(([id, [label, , icon]]) => ({ id, icon, label })));
  for (const [id, [title, sub]] of Object.entries(PAGES)) pageMeta[id] = [title, sub];

  /* ---------- helpers ---------- */
  const canWrite = () => ['analyst', 'campaign_manager', 'security_admin'].includes(state.role);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const fmtDate = (ts) => (ts ? new Date(ts).toLocaleDateString('ro-RO', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
  const tag = (label, color) => `<span class="tag ${color}">${esc(label)}</span>`;
  const sevTag = (k) => `<span class="sev ${k}">${SEV[k].l}</span>`;
  const exTag = (o) => (o.example ? '<span class="ex-tag">exemplu</span>' : '');
  const clientName = (id) => F_STATE.clients.find((c) => c.id === id)?.name || 'Client șters';
  const getEng = (id) => F_STATE.engagements.find((e) => e.id === id);
  const head = (title, sub, actions = '') => `<div class="page-head"><div><h1>${title}</h1><p>${sub}</p></div><div class="head-actions">${actions}</div></div>`;
  const statCard = (label, value, sub, icon = '◫', color = '') => `<div class="stat-card"><span class="stat-icon ${color}">${icon}</span><div class="stat-body"><div class="stat-label">${label}</div><div class="stat-value">${value}</div>${sub ? `<div class="stat-sub">${sub}</div>` : ''}</div></div>`;
  const panel = (title, sub, body, actions = '') => `<div class="panel firm-section"><div class="panel-head"><div class="panel-title"><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div><div class="row">${actions}</div></div>${body}</div>`;
  const readOnlyNote = () => (canWrite() ? '' : `<div class="notice warning"><span class="notice-icon">i</span><div>Rolul <b>${esc(roles[state.role][0])}</b> are acces doar de citire la datele clienților. Schimbați rolul din profil pentru a edita.</div></div>`);

  async function load() {
    const data = await api('/api/firm');
    Object.assign(F_STATE, { clients: data.clients, engagements: data.engagements, incidents: data.incidents, loaded: true });
  }
  const timers = {};
  function save(collection, doc, delay = 0) {
    clearTimeout(timers[doc.id]);
    timers[doc.id] = setTimeout(async () => {
      try {
        const saved = await api(`/api/firm/${collection}/${encodeURIComponent(doc.id)}`, { method: 'PUT', body: JSON.stringify(doc) });
        Object.assign(doc, saved);
      } catch (error) {
        toast('Nu am putut salva', error.message, 'error');
        await load(); await renderPage();
      }
    }, delay);
  }
  async function del(collection, id) {
    try { await api(`/api/firm/${collection}/${encodeURIComponent(id)}`, { method: 'DELETE' }); } catch (error) { toast('Nu am putut șterge', error.message, 'error'); }
    await load();
  }

  /* ---------- scoring ---------- */
  function stats(e) {
    let wp = 0, wt = 0, done = 0, total = 0;
    const cnt = { C: 0, H: 0, M: 0, L: 0 }, findings = [];
    for (const tid of e.tests || []) {
      const t = TESTS[tid]; if (!t) continue;
      t.items.forEach((it, i) => {
        total++;
        const r = e.results?.[tid]?.[`i${i}`];
        if (!r || !r.s) return;
        done++;
        if (r.s === 'na') return;
        const sv = r.sev || it.sv, w = SEV[sv].w;
        wt += w;
        if (r.s === 'pass' || r.fixed) wp += w;
        if (r.s === 'fail') { if (!r.fixed) cnt[sv]++; findings.push({ t, it, i, sv, note: r.note || '', fixed: !!r.fixed, at: r.at || e.createdAt || Date.now() }); }
      });
    }
    const order = { C: 0, H: 1, M: 2, L: 3 };
    findings.sort((a, b) => (a.fixed - b.fixed) || order[a.sv] - order[b.sv]);
    return { score: wt ? Math.round((100 * wp) / wt) : null, cnt, done, total, findings, open: cnt.C + cnt.H + cnt.M + cnt.L };
  }
  const grade = (s) => (s == null ? '' : s >= 85 ? 'A' : s >= 70 ? 'B' : s >= 50 ? 'C' : 'D');
  const gradeBadge = (s, big) => (s == null ? `<span class="grade${big ? ' big' : ''}">–</span>` : `<span class="grade ${grade(s)}${big ? ' big' : ''}" title="${s}/100 · ${gradeTxt[grade(s)]}">${grade(s)}</span>`);
  const authOk = (e) => { const a = e.auth || {}; return !!(a.signer && a.date && a.scope && a.window && a.emergency && a.c1 && a.c2 && a.c3); };
  const engStatus = (e) => (e.status === 'raportat' ? 'raportat' : !authOk(e) ? 'oferta' : stats(e).done ? 'testare' : 'autorizat');
  function assess(a) {
    if (!a?.answers) return null;
    const by = {}; let tot = 0, max = 0;
    QS.forEach((q, i) => { const v = a.answers[i]; const p = (ANS.find((x) => x[0] === v) || [0, 0, 0])[2]; by[q[0]] = by[q[0]] || { p: 0, m: 0 }; by[q[0]].p += p; by[q[0]].m += 2; if (v) { tot += p; max += 2; } });
    return { total: max ? Math.round((100 * tot) / max) : null, by };
  }
  function recommended(a) {
    const rec = {};
    QS.forEach((q, i) => { const v = a?.answers?.[i]; if (v && v !== 'y') q[2].forEach((t) => { rec[t] = (rec[t] || 0) + (v === 'p' ? 1 : 2); }); });
    return Object.entries(rec).sort((x, y) => y[1] - x[1]).map((x) => x[0]);
  }
  function allFindings() {
    const out = [];
    for (const e of F_STATE.engagements) for (const f of stats(e).findings) { const due = f.at + DUE_DAYS[f.sv] * 864e5; out.push({ ...f, e, due, late: !f.fixed && due < Date.now() }); }
    const o = { C: 0, H: 1, M: 2, L: 3 };
    return out.sort((a, b) => (a.fixed - b.fixed) || (b.late - a.late) || (a.due - b.due) || (o[a.sv] - o[b.sv]));
  }
  const dueTxt = (ms) => { const d = Math.round((ms - Date.now()) / 864e5); return d < 0 ? `întârziat ${-d} z` : d === 0 ? 'azi' : `în ${d} z`; };
  function incDeadlines(i) {
    const t = Date.parse(i.detectedAt || '') || i.createdAt || Date.now(), r = i.rep || {}, d = [];
    if (i.nis2) d.push({ k: 'early', l: 'Avertizare timpurie DNSC', at: t + 24 * 36e5, done: !!r.early }, { k: 'notif', l: 'Notificare incident DNSC', at: t + 72 * 36e5, done: !!r.notif }, { k: 'final', l: 'Raport final DNSC', at: t + 30 * 864e5, done: !!r.final });
    if (i.gdpr) d.push({ k: 'anspdcp', l: 'Notificare ANSPDCP (GDPR)', at: t + 72 * 36e5, done: !!r.anspdcp });
    return d;
  }
  const hoursTxt = (ts) => { const h = Math.round((ts - Date.now()) / 36e5); if (h < 0) return `depășit cu ${-h < 48 ? `${-h} h` : `${Math.round(-h / 24)} z`}`; return h < 48 ? `în ${h} h` : `în ${Math.round(h / 24)} z`; };
  function sevBar(cnt) {
    const tot = cnt.C + cnt.H + cnt.M + cnt.L;
    const seg = (k) => (cnt[k] ? `<span style="width:${(100 * cnt[k]) / tot}%;background:${sevColor(k)}"></span>` : '');
    return `<div class="sevbar">${tot ? seg('C') + seg('H') + seg('M') + seg('L') : ''}</div><div class="sev-legend">${['C', 'H', 'M', 'L'].map((k) => `<span><i style="background:${sevColor(k)}"></i>${SEV[k].l} <b>${cnt[k]}</b></span>`).join('')}</div>`;
  }

  /* ---------- clients ---------- */
  function engTable(list) {
    if (!list.length) return '<div class="empty">Niciun proiect încă.</div>';
    return `<div class="table-wrap"><table class="data-table"><thead><tr><th>Proiect</th><th>Client</th><th>Stare</th><th>Progres</th><th>Constatări deschise</th><th>Scor</th></tr></thead><tbody>${list.map((e) => {
      const s = stats(e), st = ENG_ST[engStatus(e)], pct = s.total ? Math.round((100 * s.done) / s.total) : 0;
      return `<tr class="click-row" data-firm="openEng" data-id="${esc(e.id)}"><td><div class="entity"><span class="entity-icon">${esc(clientName(e.clientId).slice(0, 1))}</span><span><b>${esc(e.title)}${exTag(e)}</b><small>${(e.tests || []).length} teste · ${fmtDate(e.createdAt)}</small></span></div></td><td>${esc(clientName(e.clientId))}</td><td>${tag(st[0], st[1])}</td><td style="min-width:110px"><div class="progress"><i style="width:${pct}%"></i></div><small class="muted">${pct}%</small></td><td>${s.cnt.C ? sevTag('C') + ` ${s.cnt.C} ` : ''}${s.cnt.H ? sevTag('H') + ` ${s.cnt.H}` : ''}${!s.cnt.C && !s.cnt.H ? `<span class="muted">${s.open}</span>` : ''}</td><td>${gradeBadge(s.score)}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  }
  function clientForm(c = {}) {
    return panel(c.id ? 'Editează clientul' : 'Client nou', 'Datele de identificare și contact', `<form class="panel-body" data-firm-form="client" data-id="${esc(c.id || '')}"><div class="field-grid">
      <div class="field"><label for="fc-name">Denumire firmă *</label><input id="fc-name" name="name" required value="${esc(c.name || '')}"></div>
      <div class="field"><label for="fc-cui">CUI</label><input id="fc-cui" name="cui" value="${esc(c.cui || '')}"></div>
      <div class="field"><label for="fc-sector">Sector</label><select id="fc-sector" name="sector">${SECTORS.map((s) => `<option ${c.sector === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="field"><label for="fc-size">Mărime</label><select id="fc-size" name="size">${SIZES.map((s) => `<option ${c.size === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="field"><label for="fc-contact">Persoană de contact</label><input id="fc-contact" name="contact" value="${esc(c.contact || '')}"></div>
      <div class="field"><label for="fc-email">E-mail</label><input id="fc-email" type="email" name="email" value="${esc(c.email || '')}"></div>
      <div class="field"><label for="fc-phone">Telefon</label><input id="fc-phone" name="phone" value="${esc(c.phone || '')}"></div></div>
      <div class="field"><label for="fc-notes">Note</label><textarea id="fc-notes" name="notes">${esc(c.notes || '')}</textarea></div>
      <div class="row"><button class="btn primary" type="submit">Salvează clientul</button><button class="btn" type="button" data-firm="cancelClient">Renunță</button></div></form>`);
  }
  function funcBars(a) {
    return Object.keys(FUNCS).map((k) => { const b = a.by[k] || { p: 0, m: 1 }; const p = Math.round((100 * b.p) / b.m); return `<div class="fbar"><span>${FUNCS[k]}</span><div class="progress" style="margin:0"><i style="width:${p}%;background:var(--${p >= 70 ? 'green' : p >= 45 ? 'amber' : 'red'})"></i></div><b style="text-align:right">${p}%</b></div>`; }).join('');
  }
  function renderClients() {
    const c = F_STATE.client && F_STATE.clients.find((x) => x.id === F_STATE.client);
    if (c) {
      if (F_STATE.editClient) { $('#main').innerHTML = head(esc(c.name), 'Editare client', '<button class="btn" data-firm="cancelClient">← Înapoi</button>') + clientForm(c); return; }
      const a = assess(c.assessment), rec = recommended(c.assessment).slice(0, 6), engs = F_STATE.engagements.filter((e) => e.clientId === c.id);
      $('#main').innerHTML = head(esc(c.name) + exTag(c), [c.sector, c.size, c.cui].filter(Boolean).map(esc).join(' · '), `<button class="btn" data-firm="backClients">← Clienți</button>${canWrite() ? `<button class="btn" data-firm="editClient">Editează</button><button class="btn primary" data-firm="newEng" data-client="${esc(c.id)}">＋ Proiect nou</button>` : ''}`) + readOnlyNote() +
        `<section class="grid-2">${panel('Contact', '', `<div class="panel-body" style="font-size:11px;line-height:1.9"><div><span class="muted">Persoană:</span> ${esc(c.contact || '—')}</div><div><span class="muted">E-mail:</span> ${esc(c.email || '—')}</div><div><span class="muted">Telefon:</span> ${esc(c.phone || '—')}</div>${c.notes ? `<p class="muted">${esc(c.notes)}</p>` : ''}</div>`)}
        ${panel('Evaluare rapidă', 'NIST CSF 2.0 · 18 întrebări', `<div class="panel-body">${a && a.total != null ? `<div class="row" style="gap:16px;align-items:center"><span class="grade big ${grade(a.total)}">${a.total}</span><div style="flex:1;min-width:180px">${funcBars(a)}</div></div>${rec.length ? `<div class="row" style="margin-top:12px">${rec.map((t) => `<span class="chip">${esc(TESTS[t].n)}</span>`).join('')}</div>` : ''}` : '<p class="muted" style="font-size:11px">Parcurgeți chestionarul cu clientul la prima întâlnire.</p>'}</div>`, `<button class="btn small" data-firm="evalFor" data-id="${esc(c.id)}">${a ? 'Reia' : 'Începe'}</button>`)}</section>
        ${panel('Proiecte', `${engs.length} proiecte`, engTable(engs))}
        ${canWrite() ? `<div class="row firm-section"><button class="btn danger small" data-firm="delClient" data-id="${esc(c.id)}">${F_STATE.confirm === c.id ? 'Confirmă ștergerea clientului, proiectelor și incidentelor lui' : 'Șterge clientul'}</button></div>` : ''}`;
      return;
    }
    const list = [...F_STATE.clients].sort((a, b) => a.name.localeCompare(b.name));
    $('#main').innerHTML = pageHead(canWrite() && !F_STATE.newClient ? '<button class="btn primary" data-firm="newClient">＋ Client nou</button>' : '') + readOnlyNote() + (F_STATE.newClient ? clientForm() : '') +
      panel('Portofoliu', `${list.length} clienți`, list.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Client</th><th>Sector</th><th>Mărime</th><th>Evaluare</th><th>Proiecte</th><th>Incidente active</th></tr></thead><tbody>${list.map((x) => { const a = assess(x.assessment); return `<tr class="click-row" data-firm="openClient" data-id="${esc(x.id)}"><td><div class="entity"><span class="entity-icon">${esc(x.name.slice(0, 1))}</span><span><b>${esc(x.name)}${exTag(x)}</b><small>${esc(x.cui || '')}</small></span></div></td><td>${esc(x.sector || '—')}</td><td>${esc(x.size || '—')}</td><td>${a?.total != null ? tag(`${a.total}/100`, a.total >= 70 ? 'green' : a.total >= 45 ? 'amber' : 'red') : '<span class="muted">—</span>'}</td><td>${F_STATE.engagements.filter((e) => e.clientId === x.id).length}</td><td>${F_STATE.incidents.filter((i) => i.clientId === x.id && i.status !== 'inchis').length}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="empty">Niciun client. Adăugați primul client.</div>');
  }

  /* ---------- engagements ---------- */
  function renderEngagements() {
    if (F_STATE.newEng) return renderNewEng();
    const e = F_STATE.eng && getEng(F_STATE.eng);
    if (e) return renderEng(e);
    const counts = Object.keys(ENG_ST).map((k) => F_STATE.engagements.filter((x) => engStatus(x) === k).length);
    $('#main').innerHTML = pageHead(canWrite() ? '<button class="btn primary" data-firm="newEng">＋ Proiect nou</button>' : '') + readOnlyNote() +
      `<section class="stats-grid">${statCard('Ofertare', counts[0], 'așteaptă autorizare', '✎')}${statCard('Autorizate', counts[1], 'gata de testare', '✓', 'green')}${statCard('În testare', counts[2], 'verificări în curs', '⌁', 'amber')}${statCard('Raportate', counts[3], 'livrate clientului', '◇', 'purple')}</section>` +
      panel('Toate proiectele', '', engTable([...F_STATE.engagements].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))));
  }
  function renderNewEng() {
    const n = F_STATE.newEng;
    if (!F_STATE.clients.length) { $('#main').innerHTML = pageHead('<button class="btn" data-firm="cancelEng">Renunță</button>') + '<div class="empty">Adăugați mai întâi un client.</div>'; return; }
    const c = F_STATE.clients.find((x) => x.id === n.clientId);
    $('#main').innerHTML = head('Proiect nou', 'Alegeți clientul și testele. Autorizarea se completează în pasul următor.', '<button class="btn" data-firm="cancelEng">Renunță</button>') +
      `<form class="panel" data-firm-form="eng"><div class="panel-body"><div class="field-grid"><div class="field"><label for="fe-client">Client *</label><select id="fe-client" name="clientId">${F_STATE.clients.map((x) => `<option value="${esc(x.id)}" ${n.clientId === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div><div class="field"><label for="fe-title">Denumire proiect *</label><input id="fe-title" name="title" required value="${esc(n.title || '')}" placeholder="ex. Pentest anual 2027"></div></div>
      <div class="field"><label>Pachete rapide</label><div class="row">${PACKS.map((p) => `<button type="button" class="btn small" data-firm="pack" data-pack="${p.id}">${p.n}</button>`).join('')}${c?.assessment ? '<button type="button" class="btn small" data-firm="packRec">Din evaluarea rapidă</button>' : ''}</div></div>
      <div class="field"><label>Teste selectate: ${n.tests.length}</label></div>
      ${CATS.map((cat) => `<div class="check-group" style="padding-left:0;padding-right:0"><h3>${cat.n}</h3><div class="checklist-form" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px">${cat.tests.map((t) => `<label class="check-item" for="ft-${t.id}"><input type="checkbox" id="ft-${t.id}" data-firm-test="${t.id}" ${n.tests.includes(t.id) ? 'checked' : ''}><span><b>${esc(t.n)}</b><br>${esc(t.t)}</span></label>`).join('')}</div></div>`).join('')}
      <div class="row" style="margin-top:14px"><button class="btn primary" type="submit" ${n.tests.length ? '' : 'disabled'}>Creează proiectul</button></div></div></form>`;
  }
  function renderEng(e) {
    const s = stats(e), st = ENG_ST[engStatus(e)], ok = authOk(e);
    const tabs = [['auth', `1 · Autorizare${ok ? ' ✓' : ''}`], ['test', '2 · Testare'], ['report', '3 · Raport']];
    const body = F_STATE.tab === 'auth' ? authView(e) : F_STATE.tab === 'test' ? (ok ? testView(e) : lockView()) : reportView(e, s);
    $('#main').innerHTML = head(esc(e.title) + exTag(e), `${esc(clientName(e.clientId))} · ${(e.tests || []).length} teste · ${s.done}/${s.total} verificări`, `${tag(st[0], st[1])}<button class="btn" data-firm="backEng">← Proiecte</button>`) + readOnlyNote() +
      `<section class="stats-grid">${statCard('Scor', s.score == null ? '–' : `${s.score}/100`, s.score == null ? 'fără rezultate' : gradeTxt[grade(s.score)], '◇', 'purple')}${statCard('Critice', s.cnt.C, 'remediere ≤ 7 zile', '!', '')}${statCard('Ridicate', s.cnt.H, 'remediere ≤ 30 zile', '▲', 'amber')}${statCard('Medii / scăzute', s.cnt.M + s.cnt.L, '', '●', 'green')}</section>
      <div class="panel"><div class="report-tabs">${tabs.map(([k, l]) => `<button class="report-tab ${F_STATE.tab === k ? 'active' : ''}" data-firm="tab" data-tab="${k}">${l}</button>`).join('')}</div></div>${body}`;
  }
  function authView(e) {
    const a = e.auth || {}, ok = authOk(e), dis = canWrite() ? '' : 'disabled';
    return `<form class="panel firm-section" data-firm-form="auth" data-id="${esc(e.id)}"><div class="panel-head"><div class="panel-title"><h2>Autorizare și Rules of Engagement</h2><p>Testarea fără acordul scris al proprietarului sistemelor este infracțiune (Codul Penal, art. 360–365). Serverul blochează rezultatele până la completare.</p></div>${tag(ok ? 'AUTORIZAT' : 'INCOMPLET', ok ? 'green' : 'amber')}</div><div class="panel-body">
      <div class="field-grid"><div class="field"><label for="fa-signer">Semnatar (nume, funcție) *</label><input id="fa-signer" name="signer" value="${esc(a.signer || '')}" ${dis}></div><div class="field"><label for="fa-date">Data semnării *</label><input type="date" id="fa-date" name="date" value="${esc(a.date || '')}" ${dis}></div>
      <div class="field"><label for="fa-window">Fereastră de testare *</label><input id="fa-window" name="window" value="${esc(a.window || '')}" placeholder="ex. 10–21 martie, 22:00–06:00" ${dis}></div><div class="field"><label for="fa-emerg">Contact de urgență (oprire test) *</label><input id="fa-emerg" name="emergency" value="${esc(a.emergency || '')}" ${dis}></div>
      <div class="field"><label for="fa-scope">În scope: IP-uri, domenii, aplicații *</label><textarea id="fa-scope" name="scope" ${dis}>${esc(a.scope || '')}</textarea></div><div class="field"><label for="fa-out">În afara scope-ului</label><textarea id="fa-out" name="out" ${dis}>${esc(a.out || '')}</textarea></div></div>
      <div class="checklist-form" style="display:grid;gap:8px">${[['c1', 'Contractul și scrisoarea de autorizare sunt semnate de un reprezentant legal al clientului.'], ['c2', 'Clientul deține activele din scope sau are acordul proprietarilor (cloud, hosting, furnizori).'], ['c3', 'Metodele interzise (DoS, inginerie socială etc.) și tratarea datelor colectate sunt agreate în scris.']].map(([k, l]) => `<label class="check-item" for="fa-${k}"><input type="checkbox" id="fa-${k}" name="${k}" ${a[k] ? 'checked' : ''} ${dis}><span><b>OBLIGATORIU</b><br>${l}</span></label>`).join('')}</div>
      ${canWrite() ? `<div class="row" style="margin-top:14px"><button class="btn primary" type="submit">Salvează autorizarea</button>${ok ? '<button class="btn" type="button" data-firm="tab" data-tab="test">Mergi la testare →</button>' : ''}<button class="btn danger small" type="button" data-firm="delEng" data-id="${esc(e.id)}" style="margin-left:auto">${F_STATE.confirm === e.id ? 'Confirmă ștergerea' : 'Șterge proiectul'}</button></div>` : ''}</div></form>`;
  }
  const lockView = () => '<div class="lockbox firm-section"><b>Testarea este blocată.</b><p>Completați autorizarea scrisă și Rules of Engagement în pasul 1. Este protecția firmei voastre și a clientului.</p><button class="btn small" data-firm="tab" data-tab="auth">Completează autorizarea</button></div>';
  function testView(e) {
    const dis = canWrite() ? '' : 'disabled';
    return `<div class="firm-section">${(e.tests || []).map((tid) => {
      const t = TESTS[tid]; if (!t) return '';
      const res = e.results?.[tid] || {}, done = t.items.filter((_, i) => res[`i${i}`]?.s).length, fails = t.items.filter((_, i) => res[`i${i}`]?.s === 'fail').length;
      return `<details class="panel tblock" data-tid="${t.id}" ${F_STATE.open[t.id] ? 'open' : ''}><summary class="panel-head"><div class="panel-title"><h2>${esc(t.n)}</h2><p>${esc(t.s)} · ${esc(t.t)}</p></div><div class="row"><span class="chip">${done}/${t.items.length}</span>${fails ? tag(`${fails} probleme`, 'red') : ''}</div></summary>${t.items.map((it, i) => {
        const r = res[`i${i}`] || {}, sv = r.sev || it.sv;
        return `<div class="titem"><div>${esc(it.txt)} ${sevTag(it.sv)}</div><div class="seg">${[['pass', 'Trecut'], ['fail', 'Problemă'], ['na', 'N/A']].map(([k, l]) => `<button type="button" class="${k} ${r.s === k ? 'on' : ''}" aria-pressed="${r.s === k}" data-firm="mark" data-eng="${esc(e.id)}" data-tid="${t.id}" data-i="${i}" data-s="${k}" ${dis}>${l}</button>`).join('')}</div>${r.s === 'fail' ? `<div class="note"><select class="select" id="fsv-${t.id}-${i}" aria-label="Severitate" data-firm-sev data-eng="${esc(e.id)}" data-tid="${t.id}" data-i="${i}" ${dis}>${Object.keys(SEV).map((k) => `<option value="${k}" ${sv === k ? 'selected' : ''}>${SEV[k].l}</option>`).join('')}</select><input id="fnt-${t.id}-${i}" placeholder="Detalii, dovezi, sisteme afectate" value="${esc(r.note || '')}" data-firm-note data-eng="${esc(e.id)}" data-tid="${t.id}" data-i="${i}" ${dis}></div>` : ''}</div>`;
      }).join('')}</details>`;
    }).join('')}<button class="btn primary" data-firm="tab" data-tab="report">Vezi raportul →</button></div>`;
  }
  function reportText(e, s) {
    const c = F_STATE.clients.find((x) => x.id === e.clientId) || {}, a = e.auth || {};
    let t = `RAPORT DE EVALUARE A SECURITĂȚII CIBERNETICE\n${'='.repeat(46)}\nClient: ${c.name || ''}${c.cui ? ` (${c.cui})` : ''}\nProiect: ${e.title}\nData raportului: ${new Date().toLocaleDateString('ro-RO')}\nAutorizare: ${a.signer || '-'}, semnată la ${a.date || '-'}\nFereastră de testare: ${a.window || '-'}\n\n1. REZUMAT EXECUTIV\nScor general: ${s.score == null ? 'n/a' : `${s.score}/100 (${gradeTxt[grade(s.score)]})`}\nConstatări deschise: ${s.cnt.C} critice, ${s.cnt.H} ridicate, ${s.cnt.M} medii, ${s.cnt.L} scăzute.\nVerificări efectuate: ${s.done} din ${s.total}.\n\n2. SCOPE ȘI METODOLOGIE\nÎn scope: ${a.scope || '-'}\nÎn afara scope-ului: ${a.out || '-'}\nTeste efectuate:\n${(e.tests || []).map((id) => (TESTS[id] ? `  - ${TESTS[id].n} (${TESTS[id].s})` : '')).join('\n')}\n\n3. CONSTATĂRI\n`;
    if (!s.findings.length) t += 'Nu au fost identificate probleme în verificările efectuate.\n';
    s.findings.forEach((f, i) => { t += `\n[${i + 1}] ${SEV[f.sv].l.toUpperCase()}${f.fixed ? ' (REMEDIAT)' : ''} – ${f.it.txt}\n    Test: ${f.t.n}\n${f.note ? `    Detalii: ${f.note}\n` : ''}    Termen recomandat: ${SEV[f.sv].fix}\n`; });
    return `${t}\n4. PAȘI URMĂTORI\n- Remedierea constatărilor critice și ridicate conform termenelor de mai sus.\n- Retestare după remediere pentru confirmarea închiderii.\n- Reevaluare periodică (cel puțin anual sau la schimbări majore).\n`;
  }
  function reportView(e, s) {
    return `<section class="grid-2 firm-section">${panel('Rezumat executiv', '', `<div class="panel-body"><div class="row" style="gap:16px">${gradeBadge(s.score, true)}<div><div class="stat-value">${s.score == null ? '–' : `${s.score}/100`}</div><div class="stat-sub">${s.score == null ? 'Marcați verificări în pasul 2' : gradeTxt[grade(s.score)]}</div></div></div><div style="margin-top:14px">${sevBar(s.cnt)}</div></div>`)}
      ${panel('Livrare', 'Text pentru șablonul firmei sau fișier .html', `<div class="panel-body row"><button class="btn" data-firm="copyReport" data-id="${esc(e.id)}">Copiază textul</button><button class="btn" data-firm="dlReport" data-id="${esc(e.id)}">Descarcă .html</button>${canWrite() ? `<button class="btn primary" data-firm="finish" data-id="${esc(e.id)}">${e.status === 'raportat' ? 'Redeschide proiectul' : 'Marchează ca raportat'}</button>` : ''}</div>`)}</section>
      ${panel(`Constatări (${s.findings.length})`, '', s.findings.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Severitate</th><th>Constatare</th><th>Test</th><th>Termen</th></tr></thead><tbody>${s.findings.map((f) => `<tr><td>${sevTag(f.sv)} ${f.fixed ? tag('Remediat', 'green') : ''}</td><td>${esc(f.it.txt)}${f.note ? `<br><small class="muted">${esc(f.note)}</small>` : ''}</td><td>${esc(f.t.n)}</td><td>${SEV[f.sv].fix}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nicio problemă marcată încă.</div>')}
      ${panel('Previzualizare text', '', `<div class="panel-body"><pre class="report-pre" id="firmReportTxt">${esc(reportText(e, s))}</pre></div>`)}`;
  }

  /* ---------- remediation ---------- */
  function renderRemediation() {
    const all = allFindings(), open = all.filter((f) => !f.fixed), late = open.filter((f) => f.late), list = F_STATE.openOnly ? open : all;
    $('#main').innerHTML = pageHead(`<label class="check-item" for="fr-open" style="padding:7px 10px"><input type="checkbox" id="fr-open" data-firm-openonly ${F_STATE.openOnly ? 'checked' : ''}><span>Doar deschise</span></label>`) + readOnlyNote() +
      `<section class="stats-grid">${statCard('Deschise', open.length, 'toate proiectele', '↻')}${statCard('Întârziate', late.length, 'termen depășit', '!', late.length ? 'amber' : 'green')}${statCard('Critice deschise', open.filter((f) => f.sv === 'C').length, `termen ${DUE_DAYS.C} zile`, '▲', 'purple')}${statCard('Remediate', all.length - open.length, 'confirmate', '✓', 'green')}</section>` +
      panel('Tracker de remediere', `Termene de la data constatării: critic ${DUE_DAYS.C} z, ridicat ${DUE_DAYS.H} z, mediu ${DUE_DAYS.M} z, scăzut ${DUE_DAYS.L} z`, list.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Severitate</th><th>Constatare</th><th>Client · proiect</th><th>Termen</th><th></th></tr></thead><tbody>${list.map((f) => `<tr><td>${sevTag(f.sv)}</td><td><b>${esc(f.it.txt)}</b>${f.note ? `<br><small class="muted">${esc(f.note)}</small>` : ''}<br><small class="muted">${esc(f.t.n)}</small></td><td>${esc(clientName(f.e.clientId))}<br><small class="muted">${esc(f.e.title)}</small></td><td>${fmtDate(f.due)}<br>${f.fixed ? tag('remediat', 'green') : tag(dueTxt(f.due), f.late ? 'red' : 'gray')}</td><td>${canWrite() ? `<button class="btn small ${f.fixed ? '' : 'success'}" data-firm="fix" data-eng="${esc(f.e.id)}" data-tid="${f.t.id}" data-i="${f.i}">${f.fixed ? 'Redeschide' : 'Marchează remediat'}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nicio constatare deschisă.</div>');
  }

  /* ---------- incident register ---------- */
  function incForm() {
    const now = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    return panel('Incident nou', 'Termenele legale se calculează de la momentul detectării', `<form class="panel-body" data-firm-form="inc"><div class="field-grid">
      <div class="field"><label for="fi-title">Descriere scurtă *</label><input id="fi-title" name="title" required></div>
      <div class="field"><label for="fi-client">Client *</label><select id="fi-client" name="clientId">${F_STATE.clients.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="fi-type">Tip</label><select id="fi-type" name="type">${INC_TYPES.map((t) => `<option>${t}</option>`).join('')}</select></div>
      <div class="field"><label for="fi-sev">Severitate</label><select id="fi-sev" name="sev">${Object.keys(SEV).map((k) => `<option value="${k}" ${k === 'H' ? 'selected' : ''}>${SEV[k].l}</option>`).join('')}</select></div>
      <div class="field"><label for="fi-at">Detectat la *</label><input type="datetime-local" id="fi-at" name="detectedAt" value="${now}"></div></div>
      <div class="checklist-form" style="display:grid;gap:8px;margin-bottom:13px"><label class="check-item" for="fi-nis2"><input type="checkbox" id="fi-nis2" name="nis2"><span><b>NIS2</b><br>Incident semnificativ: DNSC în 24h, 72h și o lună</span></label><label class="check-item" for="fi-gdpr"><input type="checkbox" id="fi-gdpr" name="gdpr"><span><b>GDPR</b><br>Afectează date personale: ANSPDCP în 72h</span></label></div>
      <div class="field"><label for="fi-notes">Note</label><textarea id="fi-notes" name="notes"></textarea></div>
      <div class="row"><button class="btn primary" type="submit">Înregistrează incidentul</button><button class="btn" type="button" data-firm="cancelInc">Renunță</button></div></form>`);
  }
  function renderRegistry() {
    const list = [...F_STATE.incidents].sort((a, b) => ((a.status === 'inchis') - (b.status === 'inchis')) || (Date.parse(b.detectedAt) || 0) - (Date.parse(a.detectedAt) || 0));
    const active = list.filter((i) => i.status !== 'inchis'), dl = active.flatMap((i) => incDeadlines(i).filter((d) => !d.done)), over = dl.filter((d) => d.at < Date.now());
    $('#main').innerHTML = pageHead(canWrite() && !F_STATE.newInc && F_STATE.clients.length ? '<button class="btn primary" data-firm="newInc">＋ Incident nou</button>' : '') + readOnlyNote() +
      '<div class="notice"><span class="notice-icon">i</span><div>Acest registru urmărește incidentele <b>clienților</b>. Pentru incidentele din simulările Sentinel folosiți pagina <b>Incident response</b>.</div></div>' +
      `<section class="stats-grid">${statCard('Incidente active', active.length, '', '⚑')}${statCard('Raportări în curs', dl.length, 'DNSC / ANSPDCP', '⌁', 'amber')}${statCard('Termene depășite', over.length, '', '!', over.length ? 'amber' : 'green')}${statCard('Închise', list.length - active.length, '', '✓', 'green')}</section>` +
      (F_STATE.newInc ? incForm() : '') +
      (list.length ? list.map((i) => {
        const st = INC_ST[i.status] || INC_ST.deschis, d = incDeadlines(i);
        return panel(esc(i.title) + exTag(i), `${esc(clientName(i.clientId))} · ${esc(i.type || '')} · detectat ${esc((i.detectedAt || '').replace('T', ' '))}`, `${d.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Raportare</th><th>Termen</th><th>Stare</th><th></th></tr></thead><tbody>${d.map((x) => `<tr><td>${x.l}</td><td>${new Date(x.at).toLocaleString('ro-RO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>${x.done ? tag('Trimis', 'green') : tag(hoursTxt(x.at), x.at < Date.now() ? 'red' : 'amber')}</td><td>${canWrite() ? `<button class="btn small" data-firm="incRep" data-id="${esc(i.id)}" data-k="${x.k}">${x.done ? 'Anulează' : 'Marchează trimis'}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="panel-body muted" style="font-size:11px">Fără obligații de raportare bifate.</div>'}${i.notes ? `<div class="panel-body" style="font-size:11px;border-top:1px solid #eef0f4">${esc(i.notes)}</div>` : ''}${canWrite() ? `<div class="panel-body row" style="border-top:1px solid #eef0f4"><button class="btn danger small" data-firm="delInc" data-id="${esc(i.id)}">${F_STATE.confirm === i.id ? 'Confirmă ștergerea' : 'Șterge'}</button></div>` : ''}`,
          `${sevTag(i.sev || 'M')}${canWrite() ? `<select class="select" id="fis-${esc(i.id)}" aria-label="Stare incident" data-firm-incstatus data-id="${esc(i.id)}">${Object.keys(INC_ST).map((k) => `<option value="${k}" ${i.status === k ? 'selected' : ''}>${INC_ST[k][0]}</option>`).join('')}</select>` : tag(st[0], st[1])}`);
      }).join('') : '<div class="empty firm-section">Niciun incident înregistrat.</div>');
  }

  /* ---------- catalog ---------- */
  function renderCatalog() {
    const q = F_STATE.catQ.toLowerCase();
    const cats = CATS.filter((c) => F_STATE.catF === 'all' || c.id === F_STATE.catF).map((c) => ({ ...c, tests: c.tests.filter((t) => !q || `${t.n} ${t.d} ${t.s} ${t.items.map((i) => i.txt).join(' ')}`.toLowerCase().includes(q)) })).filter((c) => c.tests.length);
    $('#main').innerHTML = pageHead() + `<div class="filters"><input class="search" id="firmCatQ" placeholder="Caută: phishing, NIS2, Kubernetes…" value="${esc(F_STATE.catQ)}"><select class="select" id="firmCatF"><option value="all">Toate categoriile</option>${CATS.map((c) => `<option value="${c.id}" ${F_STATE.catF === c.id ? 'selected' : ''}>${c.n} (${c.tests.length})</option>`).join('')}</select><span class="chip">${TEST_COUNT} teste</span></div>` +
      (cats.length ? cats.map((c) => `<h2 class="cat-title">${c.n}</h2><p class="cat-desc">${c.d}</p><div class="cat-grid">${c.tests.map((t) => `<article class="tcard"><h3>${esc(t.n)}</h3><span class="muted">${esc(t.d)}</span><div class="row"><span class="chip good">${esc(t.s)}</span><span class="chip">${esc(t.t)}</span></div><details><summary>${t.items.length} verificări</summary><ul>${t.items.map((i) => `<li><span>${esc(i.txt)}</span>${sevTag(i.sv)}</li>`).join('')}</ul></details>${canWrite() ? `<div><button class="btn small" data-firm="newEng" data-test="${t.id}">Adaugă într-un proiect</button></div>` : ''}</article>`).join('')}</div>`).join('') : '<div class="empty">Niciun test nu corespunde căutării.</div>');
  }

  /* ---------- quick assessment ---------- */
  function renderAssessment() {
    const c = F_STATE.clients.find((x) => x.id === F_STATE.evalClient);
    const pick = `<div class="filters"><select class="select" id="firmEvalClient"><option value="">Alegeți clientul…</option>${F_STATE.clients.map((x) => `<option value="${esc(x.id)}" ${F_STATE.evalClient === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>`;
    if (!c) { $('#main').innerHTML = pageHead() + readOnlyNote() + pick + '<div class="empty">Alegeți un client. Durează 5 minute la prima întâlnire și arată ce teste să propuneți.</div>'; return; }
    const ans = c.assessment?.answers || {}, a = assess(c.assessment), rec = recommended(c.assessment), dis = canWrite() ? '' : 'disabled';
    $('#main').innerHTML = pageHead() + readOnlyNote() + pick + `<section class="dashboard-grid" style="align-items:start"><div>${Object.keys(FUNCS).map((k) => panel(FUNCS[k], '', QS.map((q, i) => (q[0] !== k ? '' : `<div class="q-row"><span>${esc(q[1])}</span><div class="seg">${ANS.map(([v, l]) => `<button type="button" class="${v === 'y' ? 'pass' : v === 'n' ? 'fail' : 'na'} ${ans[i] === v ? 'on' : ''}" aria-pressed="${ans[i] === v}" data-firm="ans" data-i="${i}" data-v="${v}" ${dis}>${l}</button>`).join('')}</div></div>`)).join(''))).join('')}</div>
      ${panel('Rezultat', `Răspunsuri: ${Object.keys(ans).length}/${QS.length}`, `<div class="panel-body">${a?.total != null ? `<div class="row" style="gap:14px;margin-bottom:14px"><span class="grade big ${grade(a.total)}">${a.total}</span><div><b>${gradeTxt[grade(a.total)]}</b><div class="stat-sub">scor de maturitate din 100</div></div></div>${funcBars(a)}<div class="field" style="margin-top:14px"><label>Teste recomandate (${rec.length})</label><div class="row">${rec.map((t) => `<span class="chip">${esc(TESTS[t].n)}</span>`).join('') || '<span class="muted">Niciunul</span>'}</div></div>${rec.length && canWrite() ? `<button class="btn primary" data-firm="newEng" data-client="${esc(c.id)}" data-rec="1">Creează proiect cu aceste teste</button>` : ''}` : '<p class="muted" style="font-size:11px">Răspundeți la întrebări pentru a vedea scorul.</p>'}</div>`)}</section>`;
  }

  /* ---------- academy ---------- */
  function renderAcademy() {
    const m = F_STATE.mod && MODS.find((x) => x.id === F_STATE.mod);
    if (m) {
      const L = F_STATE.lesson, isQuiz = L >= m.ls.length;
      const side = panel('Lecții', m.lvl, `<div class="panel-body" style="display:flex;flex-direction:column;gap:6px">${m.ls.map((l, i) => `<button class="btn ${i === L ? 'primary' : ''}" style="justify-content:flex-start" data-firm="lesson" data-i="${i}">${progress.done[m.id + i] ? '✓' : '○'} ${esc(l[0])}</button>`).join('')}<button class="btn ${isQuiz ? 'primary' : ''}" style="justify-content:flex-start" data-firm="lesson" data-i="${m.ls.length}">◆ Test final</button></div>`);
      let main;
      if (!isQuiz) { const l = m.ls[L]; main = panel(`Lecția ${L + 1} din ${m.ls.length}`, '', `<div class="panel-body lesson"><h2>${esc(l[0])}</h2><p>${esc(l[1])}</p><button class="btn primary" data-firm="doneLesson" data-i="${L}">${L + 1 < m.ls.length ? 'Am înțeles, lecția următoare' : 'Am înțeles, mergi la test'}</button></div>`); }
      else {
        const qs = F_STATE.quiz[m.id] || {}, all = m.qz.every((_, i) => qs[i] != null), score = m.qz.filter((q, i) => qs[i] === q[2]).length;
        main = panel('Test final', 'Verifică ce ai reținut', `<div class="panel-body lesson">${m.qz.map((q, i) => `<div style="margin-bottom:12px"><b>${i + 1}. ${esc(q[0])}</b>${q[1].map((o, j) => `<button class="opt ${qs[i] != null ? (j === q[2] ? 'ok' : qs[i] === j ? 'bad' : '') : ''}" data-firm="quiz" data-q="${i}" data-o="${j}" ${qs[i] != null ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</div>`).join('')}${all ? `<p><b>Rezultat: ${score}/${m.qz.length}</b></p><button class="btn" data-firm="retryQuiz">Reia testul</button>` : ''}</div>`);
      }
      $('#main').innerHTML = head(esc(m.n), `${m.lvl} · ${m.min} min`, '<button class="btn" data-firm="backMods">← Module</button>') + `<section class="dashboard-grid" style="grid-template-columns:minmax(0,1fr) minmax(0,2fr);align-items:start">${side}${main}</section>`;
      return;
    }
    const totalL = MODS.reduce((s, x) => s + x.ls.length, 0), doneL = Object.values(progress.done).filter(Boolean).length;
    $('#main').innerHTML = pageHead(`<span class="chip">Progres: ${doneL}/${totalL} lecții</span>`) +
      `<div class="mod-grid">${MODS.map((x) => { const d = x.ls.filter((_, i) => progress.done[x.id + i]).length, qz = progress.quiz[x.id]; return `<button class="mod-card" data-firm="openMod" data-id="${x.id}"><div class="row" style="justify-content:space-between">${tag(x.lvl, x.lvl === 'Avansat' ? 'red' : x.lvl === 'Intermediar' ? 'blue' : 'gray')}<small class="muted">${x.min} min</small></div><h3>${x.n}</h3><div class="progress"><i style="width:${(100 * d) / x.ls.length}%"></i></div><small class="muted">${d}/${x.ls.length} lecții${qz != null ? ` · test ${qz}/${x.qz.length}` : ''}</small></button>`; }).join('')}</div>` +
      panel('Laboratoare practice', 'Se deschid într-un tab nou', `<div class="panel-body res-grid">${LABS.map((l) => `<a href="${l[1]}" target="_blank" rel="noopener noreferrer"><b>${l[0]} ↗</b><small>${l[2]}</small></a>`).join('')}</div>`) +
      `<section class="grid-2">${panel('Certificări recomandate', '', `<div class="panel-body res-grid">${CERTS.map((c) => `<div><b>${c[0]}</b><small>${c[1]}</small></div>`).join('')}</div>`)}${panel('Trusa de instrumente', '', `<div class="panel-body res-grid">${TOOLS.map((c) => `<div><b>${c[0]}</b><small>${c[1]}</small></div>`).join('')}</div>`)}</section>`;
  }

  /* ---------- overview extension ---------- */
  function overviewExtra() {
    const tot = { C: 0, H: 0, M: 0, L: 0 };
    F_STATE.engagements.forEach((e) => { const s = stats(e); for (const k in tot) tot[k] += s.cnt[k]; });
    const open = allFindings().filter((f) => !f.fixed), late = open.filter((f) => f.late);
    const dl = F_STATE.incidents.filter((i) => i.status !== 'inchis').flatMap((i) => incDeadlines(i).filter((d) => !d.done).map((d) => ({ ...d, i }))).sort((a, b) => a.at - b.at);
    const el = document.createElement('section');
    el.className = 'firm-section';
    el.innerHTML = `<h2 class="cat-title">Servicii clienți</h2><section class="stats-grid">${statCard('Clienți', F_STATE.clients.length, `${F_STATE.engagements.filter((e) => engStatus(e) !== 'raportat').length} proiecte active`, '◎')}${statCard('Constatări deschise', open.length, `${tot.C} critice · ${tot.H} ridicate`, '!', 'amber')}${statCard('Remedieri întârziate', late.length, 'peste termen', '↻', late.length ? 'amber' : 'green')}${statCard('Raportări incidente', dl.length, `${dl.filter((d) => d.at < Date.now()).length} depășite`, '⚑', 'purple')}</section>
      <section class="grid-2">${panel('Constatări pe severitate', 'Toate proiectele clienților', `<div class="panel-body">${sevBar(tot)}</div>`, '<button class="btn small" data-page="remediation">Remedieri →</button>')}${panel('Următoarele termene legale', 'NIS2 (DNSC) și GDPR (ANSPDCP)', dl.length ? `<div class="panel-body">${dl.slice(0, 4).map((d) => `<div class="row" style="justify-content:space-between;font-size:11px;padding:5px 0"><span>${esc(d.l)} · ${esc(d.i.title)}</span>${tag(hoursTxt(d.at), d.at < Date.now() ? 'red' : 'amber')}</div>`).join('')}</div>` : '<div class="panel-body muted" style="font-size:11px">Niciun termen în curs.</div>', '<button class="btn small" data-page="registry">Registru →</button>')}</section>`;
    $('#main').append(el);
  }

  /* ---------- wiring ---------- */
  const RENDER = { clients: renderClients, engagements: renderEngagements, remediation: renderRemediation, registry: renderRegistry, catalog: renderCatalog, assessment: renderAssessment, academy: renderAcademy };
  window.firmRenderers = Object.fromEntries(Object.entries(RENDER).map(([k, fn]) => [k, async () => { if (!F_STATE.loaded) await load(); fn(); }]));
  window.firmAfterRender = async (page) => {
    if (page !== 'overview') return;
    try { if (!F_STATE.loaded) await load(); overviewExtra(); } catch { /* role without access: skip */ }
  };
  const go = (page) => { F_STATE.confirm = null; if (location.hash.slice(1) === page) renderPage(); else location.hash = page; };
  const rerender = () => renderPage();
  function startEng({ client, tests = [] }) { F_STATE.newEng = { clientId: client || F_STATE.clients[0]?.id || '', title: '', tests }; F_STATE.eng = null; go('engagements'); }
  function syncEngForm() { const f = $('form[data-firm-form="eng"]'); if (f) { F_STATE.newEng.clientId = f.clientId.value; F_STATE.newEng.title = f.title.value; } }

  document.addEventListener('click', (event) => {
    if (event.target.closest('.nav-item')) Object.assign(F_STATE, { client: null, editClient: false, newClient: false, eng: null, newEng: null, newInc: false, mod: null, confirm: null });
  }, true);
  document.addEventListener('click', async (event) => {
    const el = event.target.closest('[data-firm]');
    if (!el) return;
    const act = el.dataset.firm, id = el.dataset.id;
    switch (act) {
      case 'newClient': F_STATE.newClient = true; return rerender();
      case 'cancelClient': F_STATE.newClient = false; F_STATE.editClient = false; return rerender();
      case 'openClient': F_STATE.client = id; F_STATE.editClient = false; return go('clients');
      case 'backClients': F_STATE.client = null; return rerender();
      case 'editClient': F_STATE.editClient = true; return rerender();
      case 'delClient': if (F_STATE.confirm !== id) { F_STATE.confirm = id; return rerender(); } await del('clients', id); F_STATE.client = null; F_STATE.confirm = null; toast('Client șters', ''); return rerender();
      case 'newEng': { let tests = []; if (el.dataset.test) tests = [el.dataset.test]; if (el.dataset.rec) tests = recommended(F_STATE.clients.find((x) => x.id === el.dataset.client)?.assessment); return startEng({ client: el.dataset.client, tests }); }
      case 'cancelEng': F_STATE.newEng = null; return rerender();
      case 'pack': syncEngForm(); F_STATE.newEng.tests = [...new Set([...F_STATE.newEng.tests, ...PACKS.find((p) => p.id === el.dataset.pack).tests])]; return rerender();
      case 'packRec': syncEngForm(); F_STATE.newEng.tests = [...new Set([...F_STATE.newEng.tests, ...recommended(F_STATE.clients.find((x) => x.id === F_STATE.newEng.clientId)?.assessment)])]; return rerender();
      case 'openEng': { const e = getEng(id); F_STATE.eng = id; F_STATE.newEng = null; F_STATE.open = {}; F_STATE.tab = e && authOk(e) ? 'test' : 'auth'; return go('engagements'); }
      case 'backEng': F_STATE.eng = null; return rerender();
      case 'tab': F_STATE.tab = el.dataset.tab; return rerender();
      case 'delEng': if (F_STATE.confirm !== id) { F_STATE.confirm = id; return rerender(); } await del('engagements', id); F_STATE.eng = null; F_STATE.confirm = null; toast('Proiect șters', ''); return rerender();
      case 'mark': {
        const e = getEng(el.dataset.eng); if (!e) return;
        e.results = e.results || {}; const r = (e.results[el.dataset.tid] = e.results[el.dataset.tid] || {}), k = `i${el.dataset.i}`, cur = r[k] || {};
        r[k] = cur.s === el.dataset.s ? {} : { ...cur, s: el.dataset.s, at: el.dataset.s === 'fail' ? cur.at || Date.now() : undefined };
        if (r[k].s !== 'fail') delete r[k].fixed;
        F_STATE.open[el.dataset.tid] = true; save('engagements', e, 400); return rerender();
      }
      case 'fix': { const e = getEng(el.dataset.eng), r = e?.results?.[el.dataset.tid]?.[`i${el.dataset.i}`]; if (!r) return; r.fixed = !r.fixed; save('engagements', e); toast(r.fixed ? 'Marcat ca remediat' : 'Redeschis', ''); return rerender(); }
      case 'finish': { const e = getEng(id); e.status = e.status === 'raportat' ? '' : 'raportat'; save('engagements', e); toast(e.status ? 'Proiect raportat' : 'Proiect redeschis', ''); return rerender(); }
      case 'copyReport': { const e = getEng(id), t = reportText(e, stats(e)); try { await navigator.clipboard.writeText(t); toast('Raport copiat', ''); } catch { const p = $('#firmReportTxt'), rg = document.createRange(); rg.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(rg); toast('Text selectat', 'Apăsați Ctrl+C'); } return; }
      case 'dlReport': {
        const e = getEng(id), t = reportText(e, stats(e));
        const html = `<!doctype html><meta charset="utf-8"><title>${esc(e.title)}</title><body style="font-family:system-ui,sans-serif;max-width:820px;margin:40px auto;padding:0 16px"><pre style="white-space:pre-wrap;font:14px/1.55 ui-monospace,monospace">${esc(t)}</pre></body>`;
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
        a.download = `${`raport-${clientName(e.clientId)}-${e.title}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 70)}.html`;
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); return;
      }
      case 'newInc': F_STATE.newInc = true; return rerender();
      case 'cancelInc': F_STATE.newInc = false; return rerender();
      case 'incRep': { const i = F_STATE.incidents.find((x) => x.id === id); if (!i) return; i.rep = i.rep || {}; i.rep[el.dataset.k] = !i.rep[el.dataset.k]; save('incidents', i); return rerender(); }
      case 'delInc': if (F_STATE.confirm !== id) { F_STATE.confirm = id; return rerender(); } await del('incidents', id); F_STATE.confirm = null; toast('Incident șters', ''); return rerender();
      case 'evalFor': F_STATE.evalClient = id; return go('assessment');
      case 'ans': { const c = F_STATE.clients.find((x) => x.id === F_STATE.evalClient); if (!c) return; c.assessment = c.assessment || { answers: {} }; c.assessment.answers[el.dataset.i] = el.dataset.v; c.assessment.date = Date.now(); save('clients', c, 400); return rerender(); }
      case 'openMod': F_STATE.mod = id; F_STATE.lesson = 0; return rerender();
      case 'backMods': F_STATE.mod = null; return rerender();
      case 'lesson': F_STATE.lesson = Number(el.dataset.i); return rerender();
      case 'doneLesson': progress.done[F_STATE.mod + el.dataset.i] = true; saveProgress(); F_STATE.lesson = Number(el.dataset.i) + 1; return rerender();
      case 'quiz': { const m = MODS.find((x) => x.id === F_STATE.mod), qs = (F_STATE.quiz[m.id] = F_STATE.quiz[m.id] || {}); qs[el.dataset.q] = Number(el.dataset.o); if (m.qz.every((_, i) => qs[i] != null)) { progress.quiz[m.id] = m.qz.filter((q, i) => qs[i] === q[2]).length; saveProgress(); } return rerender(); }
      case 'retryQuiz': F_STATE.quiz[F_STATE.mod] = {}; return rerender();
      default:
    }
  });
  document.addEventListener('change', (event) => {
    const el = event.target;
    if (el.dataset.firmTest) { syncEngForm(); const t = F_STATE.newEng.tests, i = t.indexOf(el.dataset.firmTest); if (el.checked && i < 0) t.push(el.dataset.firmTest); if (!el.checked && i >= 0) t.splice(i, 1); return rerender(); }
    if (el.id === 'fe-client' && F_STATE.newEng) { syncEngForm(); return rerender(); }
    if (el.id === 'firmCatF') { F_STATE.catF = el.value; return rerender(); }
    if (el.id === 'firmEvalClient') { F_STATE.evalClient = el.value || null; return rerender(); }
    if (el.dataset.firmOpenonly !== undefined) { F_STATE.openOnly = el.checked; return rerender(); }
    if (el.dataset.firmIncstatus !== undefined) { const i = F_STATE.incidents.find((x) => x.id === el.dataset.id); if (i) { i.status = el.value; save('incidents', i); rerender(); } return; }
    if (el.dataset.firmSev !== undefined || el.dataset.firmNote !== undefined) {
      const e = getEng(el.dataset.eng), r = e?.results?.[el.dataset.tid]?.[`i${el.dataset.i}`]; if (!r) return;
      if (el.dataset.firmSev !== undefined) { r.sev = el.value; save('engagements', e); rerender(); } else { r.note = el.value.slice(0, 500); save('engagements', e); }
    }
  });
  let searchTimer;
  document.addEventListener('input', (event) => {
    if (event.target.id !== 'firmCatQ') return;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => { F_STATE.catQ = event.target.value; await rerender(); const i = $('#firmCatQ'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250);
  });
  document.addEventListener('toggle', (event) => { const d = event.target; if (d.matches?.('details.tblock')) F_STATE.open[d.dataset.tid] = d.open; }, true);
  document.addEventListener('submit', (event) => {
    const f = event.target, kind = f.dataset.firmForm;
    if (!kind) return;
    event.preventDefault();
    if (kind === 'client') {
      const d = Object.fromEntries(new FormData(f));
      if (!d.name.trim()) return toast('Completați denumirea firmei', '', 'error');
      let c = f.dataset.id && F_STATE.clients.find((x) => x.id === f.dataset.id);
      if (c) { Object.assign(c, d); delete c.example; } else { c = { id: uid(), ...d }; F_STATE.clients.push(c); }
      save('clients', c); F_STATE.newClient = false; F_STATE.editClient = false; F_STATE.client = c.id; toast('Client salvat', c.name); return rerender();
    }
    if (kind === 'eng') {
      syncEngForm(); const n = F_STATE.newEng;
      if (!n.title.trim()) return toast('Dați un nume proiectului', '', 'error');
      const e = { id: uid(), clientId: n.clientId, title: n.title.trim(), tests: n.tests, status: '', auth: {}, results: {}, createdAt: Date.now() };
      F_STATE.engagements.push(e); save('engagements', e); F_STATE.newEng = null; F_STATE.eng = e.id; F_STATE.tab = 'auth'; toast('Proiect creat', 'Completați autorizarea.'); return rerender();
    }
    if (kind === 'auth') {
      const e = getEng(f.dataset.id), d = new FormData(f), a = {};
      for (const k of ['signer', 'date', 'window', 'scope', 'out', 'emergency']) a[k] = String(d.get(k) || '').trim();
      for (const k of ['c1', 'c2', 'c3']) a[k] = !!d.get(k);
      e.auth = a; save('engagements', e); toast(authOk(e) ? 'Autorizare completă' : 'Salvat', authOk(e) ? 'Testarea este deblocată.' : 'Mai sunt câmpuri de completat.'); return rerender();
    }
    if (kind === 'inc') {
      const d = new FormData(f), title = String(d.get('title') || '').trim();
      if (!title) return toast('Descrieți incidentul', '', 'error');
      const i = { id: uid(), clientId: String(d.get('clientId')), title, type: String(d.get('type')), sev: String(d.get('sev')), detectedAt: String(d.get('detectedAt') || ''), nis2: !!d.get('nis2'), gdpr: !!d.get('gdpr'), notes: String(d.get('notes') || ''), status: 'deschis', rep: {}, createdAt: Date.now() };
      F_STATE.incidents.push(i); save('incidents', i); F_STATE.newInc = false; toast('Incident înregistrat', title); return rerender();
    }
  });
})();
