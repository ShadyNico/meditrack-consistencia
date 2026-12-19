/* MediTrack — web interface (plain JavaScript, no frameworks) */
'use strict';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour12: false }) + '.' + String(new Date(iso).getMilliseconds()).padStart(3, '0') : '');
const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { hour12: false }) : '—');
const badge = (text, cls = text) => `<span class="badge ${esc(cls)}">${esc(text)}</span>`;

const state = { medicines: [], patients: [], doctors: [], cbTimer: null };

// ------------------------------------------------------------------ AUTHENTICATION
// The browser holds only an HttpOnly session cookie (path /auth). It exchanges that session for a
// short-lived JWT (POST /auth/token) kept IN MEMORY (not localStorage, so it is not persisted) and
// sends it to the API as `Authorization: Bearer <jwt>`. Every permission is enforced on the backend.
const auth = { token: null, exp: 0, user: null, me: null };

async function fetchToken(ttlSeconds) {
  const res = await fetch('/auth/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ttlSeconds ? { ttlSeconds } : {}) });
  if (!res.ok) return null;
  return res.json();
}

async function ensureToken(force = false) {
  if (!force && auth.token && auth.exp - Date.now() / 1000 > 30) return auth.token;
  const t = await fetchToken();
  if (!t) { auth.token = null; return null; }
  auth.token = t.accessToken;
  auth.exp = Date.parse(t.expiresAt) / 1000;
  return auth.token;
}

/** Raised for GET requests answered with 401/403, so each tab can show why it is empty. */
class DeniedError extends Error {
  constructor(r) { super(r.data?.error?.message ?? `HTTP ${r.status}`); this.status = r.status; this.data = r.data; }
}

// ------------------------------------------------------------------ API
async function api(method, url, body, { token, retry = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const bearer = token === undefined ? await ensureToken() : token;
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  // Access token expired or revoked: try once with a fresh token from the session.
  if (res.status === 401 && retry && token === undefined && auth.user) {
    if (await ensureToken(true)) return api(method, url, body, { retry: false });
    showLogin('Your session has ended. Please sign in again.');
  }
  const r = { ok: res.ok, status: res.status, data, wwwAuthenticate: res.headers.get('WWW-Authenticate') };
  if (method === 'GET' && (res.status === 401 || res.status === 403) && token === undefined) throw new DeniedError(r);
  return r;
}

function toast(text, kind = '') {
  const t = $('#toast');
  t.textContent = text;
  t.className = `toast show ${kind}`;
  clearTimeout(t._h);
  t._h = setTimeout(() => (t.className = 'toast'), 3500);
}

function errorHtml(data) {
  const e = data.error ?? {};
  const details = Array.isArray(e.details) ? `<ul>${e.details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : e.details ? `<div class="mono">${esc(typeof e.details === 'string' ? e.details : JSON.stringify(e.details))}</div>` : '';
  return `<div class="msg bad"><b>${esc(e.code ?? 'ERROR')}</b>: ${esc(e.message ?? 'Unknown error')}${details}</div>`;
}

async function withBusy(btn, fn) {
  btn.disabled = true;
  try { await fn(); } finally { btn.disabled = false; }
}

// ------------------------------------------------------------------ tabs
$$('#tabs button').forEach((b) =>
  b.addEventListener('click', () => {
    $$('#tabs button').forEach((x) => x.classList.toggle('active', x === b));
    $$('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${b.dataset.tab}`));
    onTab(b.dataset.tab);
  }),
);

function onTab(tab) {
  clearInterval(state.cbTimer);
  const loaders = {
    patients: loadPatients, appointments: loadAppointmentsTab, care: loadCareTab, acid: loadDurability,
    circuit: () => { state.cbTimer = setInterval(() => refreshCircuit().catch(denied), 1000); return refreshCircuit(); },
    audit: loadAuditTab, security: loadSecurityTab,
  };
  Promise.resolve(loaders[tab]?.()).catch(denied);
}

/** Shows the backend decision (401/403) instead of failing silently. */
function denied(err) {
  if (!(err instanceof DeniedError)) { console.error(err); return; }
  clearInterval(state.cbTimer);
  const tab = $('.tab.active');
  tab.querySelector('.denied')?.remove();
  tab.insertAdjacentHTML('afterbegin', `<div class="banner bad denied">HTTP ${err.status} — ${esc(err.data?.error?.code ?? '')}<small>${esc(err.message)}${err.status === 403 ? ` · your role: ${esc(auth.user?.role)} · the backend refused the request, the UI did not hide anything` : ''}</small></div>`);
}

function goTab(tab) { $(`#tabs button[data-tab="${tab}"]`).click(); }
$$('#tabs button').forEach((b) => b.addEventListener('click', () => $$('.denied').forEach((x) => x.remove())));

// ------------------------------------------------------------------ header
async function loadHeader() {
  const h = await api('GET', '/api/health', undefined, { token: null });
  if (h.ok) $('#bootInfo').innerHTML = `App started: ${fmtDateTime(h.data.appStartedAt)}<br>PostgreSQL started: ${fmtDateTime(h.data.dbStartedAt)}`;
}

// ------------------------------------------------------------------ PATIENTS
async function loadPatients() {
  const r = await api('GET', `/api/patients?includeInactive=${$('#showInactive').checked}`);
  state.patients = r.data;
  $('#patientsTable').innerHTML = `<tr><th>#</th><th>Name</th><th>Birth date</th><th>Gender</th><th>Blood</th><th>E-mail</th><th>Status</th><th></th></tr>` +
    r.data.map((p) => `<tr class="${p.isActive ? '' : 'inactive'}">
      <td>${p.patientId}</td><td>${esc(p.fullName)}</td><td>${esc(p.dateOfBirth)}</td><td>${esc(p.gender ?? '')}</td>
      <td>${esc(p.bloodGroup ?? '')}</td><td>${esc(p.email ?? '')}</td>
      <td>${p.isActive ? badge('active', 'ok') : badge('inactive', 'bad')}</td>
      <td style="white-space:nowrap">
        <button class="link" data-edit="${p.patientId}">Edit</button>
        ${p.isActive ? `<button class="link danger" data-deactivate="${p.patientId}">Deactivate</button>` : `<button class="link" data-reactivate="${p.patientId}">Reactivate</button>`}
      </td></tr>`).join('');
}

$('#showInactive').addEventListener('change', loadPatients);

$('#patientsTable').addEventListener('click', async (ev) => {
  const t = ev.target;
  if (t.dataset.edit) {
    const p = state.patients.find((x) => x.patientId === Number(t.dataset.edit));
    const f = $('#patientForm');
    f.patientId.value = p.patientId; f.fullName.value = p.fullName; f.dateOfBirth.value = p.dateOfBirth;
    f.gender.value = p.gender ?? ''; f.bloodGroup.value = p.bloodGroup ?? ''; f.email.value = p.email ?? '';
    $('#patientFormTitle').textContent = `Edit patient #${p.patientId}`;
    $('#patientSubmit').textContent = 'Update';
  }
  if (t.dataset.deactivate) {
    if (!confirm('Deactivate (logical deletion) this patient?')) return;
    const r = await api('DELETE', `/api/patients/${t.dataset.deactivate}`);
    toast(r.ok ? 'Patient deactivated (is_active = false)' : r.data.error?.message, r.ok ? 'ok' : 'bad');
    loadPatients();
  }
  if (t.dataset.reactivate) {
    const r = await api('PATCH', `/api/patients/${t.dataset.reactivate}/reactivate`);
    toast(r.ok ? 'Patient reactivated' : r.data.error?.message, r.ok ? 'ok' : 'bad');
    loadPatients();
  }
});

function resetPatientForm() {
  $('#patientForm').reset();
  $('#patientForm').patientId.value = '';
  $('#patientFormTitle').textContent = 'Register patient';
  $('#patientSubmit').textContent = 'Save';
}
$('#patientCancel').addEventListener('click', () => { resetPatientForm(); $('#patientMsg').innerHTML = ''; });

$('#patientForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target;
  const body = { fullName: f.fullName.value, dateOfBirth: f.dateOfBirth.value, gender: f.gender.value, bloodGroup: f.bloodGroup.value, email: f.email.value };
  const id = f.patientId.value;
  const r = id ? await api('PUT', `/api/patients/${id}`, body) : await api('POST', '/api/patients', body);
  $('#patientMsg').innerHTML = r.ok ? `<div class="msg ok">Patient #${r.data.patientId} ${id ? 'updated' : 'registered'} successfully.</div>` : errorHtml(r.data);
  if (r.ok) { resetPatientForm(); loadPatients(); }
});

// ------------------------------------------------------------------ APPOINTMENTS
async function loadAppointmentsTab() {
  const [p, d] = await Promise.all([api('GET', '/api/patients'), api('GET', '/api/doctors')]);
  state.patients = p.data; state.doctors = d.data;
  $('#apptPatient').innerHTML = p.data.map((x) => `<option value="${x.patientId}">#${x.patientId} ${esc(x.fullName)}</option>`).join('');
  $('#apptDoctor').innerHTML = d.data.map((x) => `<option value="${x.doctorId}">${esc(x.fullName)} — ${esc(x.specialization)}</option>`).join('');
  const f = $('#appointmentForm');
  if (!f.appointmentDate.value) {
    const t = new Date(Date.now() + 86400000 * 5);
    f.appointmentDate.value = t.toISOString().slice(0, 10);
    f.appointmentTime.value = '10:00';
  }
  loadAppointments();
}

async function loadAppointments() {
  const status = $('#apptFilter').value;
  const r = await api('GET', `/api/appointments${status ? `?status=${status}` : ''}`);
  $('#appointmentsTable').innerHTML = `<tr><th>#</th><th>Date</th><th>Time</th><th>Patient</th><th>Doctor</th><th>Reason</th><th>Status</th><th></th></tr>` +
    r.data.map((a) => `<tr><td>${a.appointmentId}</td><td>${esc(a.appointmentDate)}</td><td>${esc(a.appointmentTime)}</td>
      <td>${esc(a.patientName)}</td><td>${esc(a.doctorName)}</td><td>${esc(a.reason ?? '')}</td><td>${badge(a.status)}</td>
      <td style="white-space:nowrap">${a.status === 'scheduled' ? `<button class="link" data-attend="${a.appointmentId}">Attend</button><button class="link danger" data-cancel="${a.appointmentId}">Cancel</button>` : ''}</td></tr>`).join('');
}
$('#apptFilter').addEventListener('change', loadAppointments);

$('#appointmentsTable').addEventListener('click', async (ev) => {
  const t = ev.target;
  if (t.dataset.cancel) {
    const r = await api('PATCH', `/api/appointments/${t.dataset.cancel}/cancel`);
    toast(r.ok ? 'Appointment cancelled' : r.data.error?.message, r.ok ? 'ok' : 'bad');
    loadAppointments();
  }
  if (t.dataset.attend) {
    state.preselect = Number(t.dataset.attend);
    goTab('care');
  }
});

$('#appointmentForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target;
  const r = await api('POST', '/api/appointments', {
    patientId: f.patientId.value, doctorId: f.doctorId.value, appointmentDate: f.appointmentDate.value,
    appointmentTime: f.appointmentTime.value.slice(0, 5), reason: f.reason.value,
  });
  $('#appointmentMsg').innerHTML = r.ok ? `<div class="msg ok">Appointment #${r.data.appointmentId} scheduled.</div>` : errorHtml(r.data);
  if (r.ok) loadAppointments();
});

// ------------------------------------------------------------------ CARE
async function loadCareTab() {
  const [a, m] = await Promise.all([api('GET', '/api/appointments?status=scheduled'), api('GET', '/api/medicines')]);
  state.medicines = m.data;
  const sel = $('#careAppointment');
  const prev = state.preselect ?? Number(sel.value);
  sel.innerHTML = a.data.map((x) => `<option value="${x.appointmentId}">#${x.appointmentId} · ${esc(x.appointmentDate)} ${esc(x.appointmentTime)} · ${esc(x.patientName)} · ${esc(x.doctorName)}</option>`).join('') || '<option value="">(no scheduled appointments)</option>';
  if (prev && a.data.some((x) => x.appointmentId === prev)) sel.value = String(prev);
  state.preselect = null;
  if (!$('#items').children.length) addItemRow(1, 10);
  else $$('#items select').forEach((s) => { const v = s.value; s.innerHTML = medicineOptions(); s.value = v; });
  loadPrescriptions();
}

function medicineOptions() {
  return state.medicines.map((m) => `<option value="${m.medicineId}">${esc(m.name)} (stock ${m.stockQuantity})</option>`).join('');
}

function addItemRow(medicineId, quantity = 1) {
  const row = document.createElement('div');
  row.className = 'item-row';
  row.innerHTML = `
    <label>Medicine<select name="medicineId">${medicineOptions()}</select></label>
    <label>Qty.<input name="quantity" type="number" value="${quantity}"></label>
    <label>Dosage<input name="dosage" value="500 mg"></label>
    <label>Times/day<input name="frequencyPerDay" type="number" value="3"></label>
    <label>Days<input name="durationDays" type="number" value="5"></label>
    <button type="button" class="link danger" title="Remove">✕</button>`;
  if (medicineId) row.querySelector('select').value = String(medicineId);
  row.querySelector('button').addEventListener('click', () => row.remove());
  $('#items').appendChild(row);
}
$('#addItem').addEventListener('click', () => addItemRow());

$('#careForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target;
  const items = $$('#items .item-row').map((row) => ({
    medicineId: Number(row.querySelector('[name=medicineId]').value),
    quantity: Number(row.querySelector('[name=quantity]').value),
    dosage: row.querySelector('[name=dosage]').value,
    frequencyPerDay: Number(row.querySelector('[name=frequencyPerDay]').value),
    durationDays: Number(row.querySelector('[name=durationDays]').value),
  }));
  const body = {
    appointmentId: Number($('#careAppointment').value), diagnosis: f.diagnosis.value, notes: f.notes.value, items,
    simulateFailure: $('#simulateFailure').checked, holdMs: Number($('#holdMs').value || 0),
  };
  $('#careResult').className = 'result';
  $('#careResult').innerHTML = `<div class="banner">Running transaction${body.holdMs ? ` (holding locks ${body.holdMs} ms)` : ''}…</div>`;
  await withBusy($('#careSubmit'), async () => {
    const r = await api('POST', '/api/care', body);
    $('#careResult').innerHTML = renderCareResult(r);
    loadCareTab();
  });
});

function renderTrace(trace) {
  if (!trace || !trace.length) return '';
  return `<ol class="trace">${trace.map((s) => {
    const cls = s.step.startsWith('COMMIT') ? 'commit' : s.step.startsWith('ROLLBACK') ? 'rollback' : s.step.includes('SIMULATED ERROR') ? 'error' : '';
    return `<li class="${cls}"><span class="t">${fmtTime(s.at)}</span><span class="tx">${esc(s.tx)}</span>${esc(s.step)}</li>`;
  }).join('')}</ol>`;
}

function renderReactions(reactions) {
  if (!reactions?.length) return '';
  return `<h3>Observer — reactions to the PRESCRIPCION_REGISTRADA event</h3><ul class="reactions">${reactions
    .map((x) => `<li class="${x.ok ? 'ok' : 'bad'}">${x.ok ? '✔' : '✖'} <b>${esc(x.observer)}</b>: ${esc(x.message)}</li>`).join('')}</ul>`;
}

function renderCareResult(r) {
  if (r.ok) {
    const d = r.data;
    return `<div class="banner ok">COMMIT ✔ Prescription #${d.prescriptionId} registered<small>Appointment #${d.appointmentId} · ${esc(d.patientName)} · ${esc(d.doctorName)}</small></div>
      ${d.proxy ? `<h3>Proxy</h3><dl class="kv"><span class="k">Intercepted by</span><span class="v">${esc(d.proxy.interceptedBy)}</span><span class="k">User / role</span><span class="v">${esc(d.proxy.user)} / ${esc(d.proxy.role)}</span><span class="k">Date and time</span><span class="v">${fmtDateTime(d.proxy.interceptedAt)}</span><span class="k">Duration</span><span class="v">${d.proxy.durationMs} ms</span></dl>` : ''}
      <h3>Transaction trace</h3>${renderTrace(d.trace)}${renderReactions(d.reactions)}`;
  }
  const rolledBack = (r.data.trace ?? []).some((s) => s.step.startsWith('ROLLBACK'));
  return `<div class="banner bad">${rolledBack ? 'ROLLBACK ✖' : `HTTP ${r.status} ✖`} ${esc(r.data.error?.code ?? '')}<small>${esc(r.data.error?.message ?? '')}</small></div>
    ${r.status === 401 || r.status === 403 ? '<p class="hint">The request was blocked before reaching the real service; the attempt is recorded in <code>audit_log</code>.</p>' : ''}
    ${errorHtml(r.data)}${renderTrace(r.data.trace)}`;
}

async function loadPrescriptions() {
  const r = await api('GET', '/api/prescriptions');
  $('#rxTable').innerHTML = `<tr><th>#</th><th>Appointment</th><th>Patient</th><th>Doctor</th><th>Diagnosis</th><th>Medicines</th><th>Created by</th><th>Date</th><th>Dispatch</th></tr>` +
    r.data.map((p) => `<tr><td>${p.prescriptionId}</td><td>${p.appointmentId}</td><td>${esc(p.patientName)}</td><td>${esc(p.doctorName)}</td>
      <td>${esc(p.diagnosis)}</td><td>${p.items.map((i) => `${esc(i.medicineName)} ×${i.quantity}`).join('<br>')}</td>
      <td>${esc(p.createdBy)}</td><td>${fmtDateTime(p.createdAt)}</td><td>${badge(p.dispatchStatus)}<br><small class="mono">${esc(p.dispatchReference ?? '')}</small></td></tr>`).join('');
}
$('#refreshRx').addEventListener('click', loadPrescriptions);

// ------------------------------------------------------------------ ACID
$$('[data-demo]').forEach((btn) => btn.addEventListener('click', () => withBusy(btn, () => runDemo(btn.dataset.demo))));

async function runDemo(kind) {
  const out = $('#acidResult');
  out.className = 'result';
  out.innerHTML = '<div class="banner">Running…</div>';
  let r;
  if (kind === 'normal') { r = await api('POST', '/api/demo/normal'); out.innerHTML = r.ok ? renderNormal(r.data) : errorHtml(r.data); }
  if (kind === 'atomicity') { r = await api('POST', '/api/demo/atomicity'); out.innerHTML = r.ok ? renderAtomicity(r.data) : errorHtml(r.data); }
  if (kind === 'consistency') { r = await api('POST', '/api/demo/consistency'); out.innerHTML = r.ok ? renderConsistency(r.data) : errorHtml(r.data); }
  if (kind.startsWith('isolation')) {
    r = await api('POST', '/api/demo/isolation', { scenario: kind === 'isolation-last' ? 'last-unit' : 'same-appointment', holdMs: 2000 });
    out.innerHTML = r.ok ? renderIsolation(r.data) : errorHtml(r.data);
  }
  loadDurability();
}

const pre = (o) => `<pre>${esc(JSON.stringify(o, null, 2))}</pre>`;

function renderNormal(d) {
  return `<div class="banner ok">Normal operation → COMMIT ✔ (prescription #${d.result.prescriptionId})</div>
    <div class="compare"><div><h4>BEFORE</h4>${pre(d.before)}</div><div><h4>AFTER</h4>${pre(d.after)}</div></div>
    <h3>Trace</h3>${renderTrace(d.result.trace)}${renderReactions(d.result.reactions)}`;
}

function renderAtomicity(d) {
  return `<div class="banner ${d.atomicityHeld ? 'ok' : 'bad'}">Atomicity ${d.atomicityHeld ? 'DEMONSTRATED ✔' : 'NOT honoured ✖'} — simulated error → ROLLBACK
      <small>${esc(d.outcome.message)}</small></div>
    <div class="explain">${esc(d.explanation)}</div>
    <div class="compare"><div><h4>BEFORE the transaction</h4>${pre(d.before)}</div><div><h4>AFTER the ROLLBACK (identical)</h4>${pre(d.after)}</div></div>
    <h3>Trace</h3>${renderTrace(d.outcome.trace)}`;
}

function renderInvariants(rep) {
  return `<table><tr><th>Rule</th><th>Violations</th></tr>${rep.invariants.map((i) => `<tr><td>${esc(i.rule)}</td><td class="${i.violations ? 'inv-bad' : 'inv-ok'}">${i.violations}</td></tr>`).join('')}</table>
    <p class="hint">Totals: ${Object.entries(rep.totals).map(([k, v]) => `${k}=${v}`).join(' · ')} — ${rep.valid ? '<b class="inv-ok">VALID STATE</b>' : '<b class="inv-bad">INVALID STATE</b>'}</p>`;
}

function renderConsistency(d) {
  return `<div class="banner ${d.consistent ? 'ok' : 'bad'}">Consistency ${d.consistent ? 'DEMONSTRATED ✔' : 'NOT honoured ✖'} — valid state → transactions → valid state</div>
    <div class="explain">${esc(d.explanation)}</div>
    <table><tr><th>Attempt</th><th>Protected rule</th><th>Rejected by</th><th>Message</th></tr>
    ${d.attempts.map((a) => `<tr><td>${esc(a.attempt)}</td><td>${esc(a.rule)}</td><td>${a.ok ? badge('NOT REJECTED', 'bad') : badge(a.rejectedBy, 'ok')}</td><td class="mono">${esc(a.message)}</td></tr>`).join('')}</table>
    <div class="compare" style="margin-top:.8rem"><div><h4>Invariants BEFORE</h4>${renderInvariants(d.before)}</div><div><h4>Invariants AFTER</h4>${renderInvariants(d.after)}</div></div>`;
}

function renderIsolation(d) {
  return `<div class="banner ${d.consistent ? 'ok' : 'bad'}">Isolation — ${esc(d.resource)}: ${d.consistent ? 'CONSISTENT result ✔ (only one client succeeded)' : 'inconsistent result ✖'}</div>
    <div class="explain">${esc(d.explanation)}</div>
    <div class="clients">${d.outcomes.map((o) => `<div class="client ${o.ok ? 'ok' : 'bad'}">
      <h3>${esc(o.client)} ${o.ok ? badge('COMMIT', 'ok') : badge('ROLLBACK', 'bad')}</h3>
      <p><b>${esc(o.message)}</b><br><span class="hint">Duration: ${o.durationMs} ms ${o.code ? `· code ${esc(o.code)}` : ''}</span></p>
      ${renderTrace(o.trace)}</div>`).join('')}</div>
    <div class="compare" style="margin-top:.8rem"><div><h4>BEFORE</h4>${pre(d.before)}</div><div><h4>AFTER</h4>${pre(d.after)}</div></div>`;
}

async function loadDurability() {
  const [h, rx] = await Promise.all([api('GET', '/api/health'), api('GET', '/api/prescriptions')]);
  const last = rx.data?.[0];
  $('#durability').innerHTML = `<span class="k">App started</span><span class="v">${fmtDateTime(h.data.appStartedAt)}</span>
    <span class="k">PostgreSQL started</span><span class="v">${fmtDateTime(h.data.dbStartedAt)}</span>
    <span class="k">Committed prescriptions</span><span class="v">${rx.data.length >= 30 ? '30+ (showing latest)' : rx.data.length}</span>
    <span class="k">Latest prescription</span><span class="v">${last ? `#${last.prescriptionId} · ${esc(last.patientName)} · ${fmtDateTime(last.createdAt)} · ${esc(last.dispatchStatus)}` : '—'}</span>`;
  $('#bootInfo').innerHTML = `App started: ${fmtDateTime(h.data.appStartedAt)}<br>PostgreSQL started: ${fmtDateTime(h.data.dbStartedAt)}`;
}
$('#refreshDurability').addEventListener('click', loadDurability);

// ------------------------------------------------------------------ CIRCUIT BREAKER
async function refreshCircuit() {
  const [c, e] = await Promise.all([api('GET', '/api/integration/circuit'), api('GET', '/api/integration/external/mode')]);
  const s = c.data;
  $('#cbState').className = `cb-state ${s.state}`;
  $('#cbState').textContent = s.state.replace('_', '-');
  const remaining = s.nextTrialAt ? Math.max(0, Math.ceil((new Date(s.nextTrialAt) - Date.now()) / 1000)) : null;
  $('#cbInfo').innerHTML = `<span class="k">Consecutive failures</span><span class="v">${s.consecutiveFailures} / ${s.failureThreshold}</span>
    <span class="k">Time in OPEN</span><span class="v">${s.openTimeoutMs / 1000} s ${remaining !== null ? `(HALF-OPEN in ${remaining} s)` : ''}</span>
    <span class="k">Successes / failures / rejected</span><span class="v">${s.totals.success} / ${s.totals.failure} / ${s.totals.rejected}</span>`;
  $('#cbHistory').innerHTML = `<tr><th>Time</th><th>Type</th><th>State</th><th>Detail</th></tr>` +
    s.history.map((h) => `<tr><td class="mono">${fmtTime(h.at)}</td><td>${esc(h.kind)}</td><td>${badge(h.state)}</td><td>${esc(h.message)}</td></tr>`).join('');
  const ext = e.data;
  $('#extInfo').innerHTML = ext.reachable
    ? `<span class="k">Reachable</span><span class="v">yes</span><span class="k">Mode</span><span class="v">${badge(ext.mode, ext.mode === 'up' ? 'ok' : ext.mode === 'down' ? 'bad' : 'warn')}</span><span class="k">Accepted orders</span><span class="v">${ext.processed}</span><span class="k">Rejected (503)</span><span class="v">${ext.rejected}</span>`
    : `<span class="k">Reachable</span><span class="v">${badge('NO (container stopped)', 'bad')}</span>`;
}

async function cbCall(n) {
  const lines = [];
  for (let i = 1; i <= n; i++) {
    const r = await api('POST', '/api/integration/test-call');
    lines.push(`<div class="msg ${r.data.ok ? 'ok' : 'bad'}">Attempt ${i} [${r.data.circuit.state}] → ${r.data.ok ? `OK tracking ${esc(r.data.receipt.reference)}` : esc(r.data.error)}</div>`);
    $('#cbCallResult').innerHTML = lines.join('');
    refreshCircuit();
  }
}
$('#cbCall').addEventListener('click', (e) => withBusy(e.target, () => cbCall(1)));
$('#cbCall5').addEventListener('click', (e) => withBusy(e.target, () => cbCall(5)));
$('#cbRetry').addEventListener('click', (e) => withBusy(e.target, async () => {
  const r = await api('POST', '/api/integration/retry-pending');
  $('#cbCallResult').innerHTML = r.data.results.length
    ? r.data.results.map((x) => `<div class="msg ${x.ok ? 'ok' : 'bad'}">Prescription #${x.prescriptionId}: ${esc(x.message)}</div>`).join('')
    : '<div class="msg ok">There are no pending prescriptions.</div>';
  refreshCircuit();
}));
$$('[data-mode]').forEach((b) => b.addEventListener('click', async () => {
  const r = await api('POST', '/api/integration/external/mode', { mode: b.dataset.mode });
  toast(r.ok ? `External service in mode "${r.data.mode}"` : r.data.error?.message, r.ok ? 'ok' : 'bad');
  refreshCircuit();
}));

// ------------------------------------------------------------------ AUDIT
async function loadAuditTab() {
  const [a, o, n, act, inv] = await Promise.all([
    api('GET', '/api/audit?limit=60'), api('GET', '/api/observers'), api('GET', '/api/notifications'), api('GET', '/api/activity'), api('GET', '/api/demo/invariants'),
  ]);
  $('#auditTable').innerHTML = `<tr><th>#</th><th>Date</th><th>Event</th><th>User</th><th>Entity</th><th>Result</th><th>Detail</th></tr>` +
    a.data.map((x) => `<tr><td>${x.auditId}</td><td class="mono">${fmtDateTime(x.createdAt)}</td><td>${esc(x.eventType)}</td><td>${esc(x.username ?? '')}</td>
      <td>${esc(x.entity ?? '')} ${x.entityId ?? ''}</td><td>${badge(x.outcome)}</td><td class="mono">${esc(x.detail ? JSON.stringify(x.detail) : '')}</td></tr>`).join('');
  $('#observers').innerHTML = o.data.map((x) => `<li>${esc(x)}</li>`).join('');
  $('#outbox').innerHTML = n.data.length ? n.data.map((m) => `<div><b>${esc(m.subject)}</b> → ${esc(m.to)}<br><span class="hint">${fmtDateTime(m.sentAt)}</span> ${esc(m.body)}</div>`).join('') : '<div class="hint">No messages since the last start.</div>';
  $('#activity').innerHTML = act.data.length ? act.data.map((l) => `<div>${esc(JSON.stringify(l))}</div>`).join('') : '<div class="hint">No activity recorded.</div>';
  $('#invariants').innerHTML = renderInvariants(inv.data);
}
$('#refreshAudit').addEventListener('click', loadAuditTab);
$('#checkInvariants').addEventListener('click', loadAuditTab);


// ================================================================== SIGN IN / SESSION
const PROVIDER_ICONS = { google: 'G', github: '', auth0: '⬢' };

function showLogin(message) {
  auth.token = null; auth.user = null;
  clearInterval(state.cbTimer);
  $('#appView').classList.add('hidden');
  $('#loginView').classList.remove('hidden');
  $('#sessionBox').innerHTML = '';
  $('#authError').innerHTML = message ? `<div class="msg bad">${esc(message)}</div>` : '';
}

async function loadLoginOptions() {
  const r = await fetch('/auth/providers').then((x) => x.json());
  $('#providerButtons').innerHTML = r.providers.length
    ? r.providers.map((p) => `<a class="provider-btn ${esc(p.name)}" href="/auth/${esc(p.name)}/login"><span class="ico">${PROVIDER_ICONS[p.name] ?? '●'}</span>Continue with ${esc(p.displayName)}<small>${p.protocol === 'oidc' ? 'OAuth 2.0 + OpenID Connect' : 'OAuth 2.0'}</small></a>`).join('')
    : '<div class="msg bad">No identity provider is configured. Fill GOOGLE_*, GITHUB_* or AUTH0_* in .env.</div>';
  $('#demoLogin').classList.toggle('hidden', !r.demoLogin);
  $('#demoUser').innerHTML = r.demoUsers.map((u) => `<option value="${esc(u.username)}">${esc(u.username)} — ${esc(u.role)}</option>`).join('');
}

$('#demoLoginBtn').addEventListener('click', async () => {
  const res = await fetch('/auth/demo/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: $('#demoUser').value }) });
  if (res.ok) startApp();
  else $('#authError').innerHTML = errorHtml(await res.json());
});

async function logout() {
  const res = await fetch('/auth/logout', { method: 'POST' });
  const d = await res.json().catch(() => ({}));
  if (d.providerLogoutUrl) { location.href = d.providerLogoutUrl; return; } // Auth0: end the IdP session too
  showLogin();
  toast('Signed out: session destroyed and tokens revoked', 'ok');
  return d;
}

function renderSessionBox() {
  const u = auth.user;
  $('#sessionBox').innerHTML = `
    ${u.picture ? `<img class="avatar" src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer">` : `<span class="avatar">${esc(u.name[0] ?? '?')}</span>`}
    <div class="who"><b>${esc(u.name)}</b><small>${esc(u.email ?? u.username)} · ${esc(u.provider)} · ${badge(u.role, u.role === 'GUEST' ? 'warn' : 'OK')}</small></div>
    <button class="ghost small light" id="logoutBtn">Sign out</button>`;
  $('#logoutBtn').addEventListener('click', logout);
}

async function startApp() {
  const me = await fetch('/auth/me');
  if (!me.ok) return showLogin();
  auth.me = await me.json();
  auth.user = auth.me.user;
  if (!(await ensureToken(true))) return showLogin('Could not obtain an access token');
  $('#loginView').classList.add('hidden');
  $('#appView').classList.remove('hidden');
  renderSessionBox();
  history.replaceState(null, '', '/');
  goTab(auth.user.role === 'GUEST' ? 'security' : 'patients');
}

// ================================================================== SECURITY & TOKENS TAB
const fmtEpoch = (s) => (typeof s === 'number' ? `${s} → ${new Date(s * 1000).toLocaleString('en-GB', { hour12: false })}` : '—');

function decodePart(part) {
  try { return JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))); } catch { return null; }
}

function jwtHtml(token) {
  const [h, p, s] = token.split('.');
  const header = decodePart(h); const payload = decodePart(p);
  const left = typeof payload?.exp === 'number' ? payload.exp - Math.floor(Date.now() / 1000) : null;
  return `<div class="jwt mono"><span class="jh">${esc(h)}</span>.<span class="jp">${esc(p)}</span>.<span class="js">${esc(s)}</span></div>
    <div class="compare">
      <div><h4><span class="dot jh"></span>Header</h4>${pre(header)}</div>
      <div><h4><span class="dot jp"></span>Payload (claims)</h4>${pre(payload)}</div>
    </div>
    <h4><span class="dot js"></span>Signature</h4>
    <p class="hint">${esc(header?.alg)}(base64url(header) + "." + base64url(payload), key) — ${header?.alg === 'HS256' ? 'HMAC-SHA256 with the server secret JWT_SECRET' : 'RSA-SHA256 with the private key of the issuer; verified with its public JWKS'}.</p>
    <dl class="kv">
      <span class="k">sub</span><span class="v">${esc(payload?.sub)} <small class="hint">subject: the authenticated user</small></span>
      <span class="k">iss</span><span class="v">${esc(payload?.iss)} <small class="hint">issuer: who signed the token</small></span>
      <span class="k">aud</span><span class="v">${esc(JSON.stringify(payload?.aud))} <small class="hint">audience: the API allowed to accept it</small></span>
      <span class="k">iat</span><span class="v">${fmtEpoch(payload?.iat)} <small class="hint">issued at</small></span>
      <span class="k">exp</span><span class="v">${fmtEpoch(payload?.exp)} <small class="hint">${left === null ? '' : left > 0 ? `expires in ${left}s` : `EXPIRED ${-left}s ago`}</small></span>
    </dl>`;
}

async function loadSecurityTab() {
  const me = await fetch('/auth/me');
  if (!me.ok) return showLogin('Session expired');
  auth.me = await me.json();
  const u = auth.me.user;
  const profile = await api('GET', '/api/profile');
  $('#meInfo').innerHTML = `<dl class="kv">
      <span class="k">Name</span><span class="v">${esc(u.name)}</span>
      <span class="k">E-mail</span><span class="v">${esc(u.email ?? '—')}</span>
      <span class="k">Picture</span><span class="v">${u.picture ? `<img class="avatar big" src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer">` : '—'}</span>
      <span class="k">Provider</span><span class="v">${esc(u.provider)}</span>
      <span class="k">User key (sub)</span><span class="v">${esc(u.userKey)}</span>
      <span class="k">Role in MediTrack</span><span class="v">${badge(u.role, u.role === 'GUEST' ? 'warn' : 'OK')}</span>
      <span class="k">Permissions (API)</span><span class="v">${profile.data.permissions.length ? profile.data.permissions.map((x) => badge(x, 'OK')).join(' ') : badge('none', 'warn')}</span>
      <span class="k">Authenticated at</span><span class="v">${fmtDateTime(u.authenticatedAt)}</span>
      <span class="k">Session cookie</span><span class="v">${esc(auth.me.session.cookie)} (HttpOnly, SameSite=Lax) · expires ${fmtDateTime(auth.me.session.expiresAt)}</span>
    </dl>
    ${u.role === 'GUEST' ? '<p class="msg bad">New federated users start as <b>GUEST</b> (no permissions). An ADMIN can assign a role below, or list your e-mail in ADMIN_EMAILS / DOCTOR_EMAILS before the first login.</p>' : ''}
    <h3>GET /api/profile <small>(protected resource, any valid token)</small></h3>${pre(profile.data)}`;

  const t = auth.me.providerTokens;
  $('#providerEvidence').innerHTML = t
    ? `<dl class="kv">
        <span class="k">Access token</span><span class="v">${esc(t.accessToken ?? '—')}</span>
        <span class="k">Token type / scope</span><span class="v">${esc(t.tokenType ?? '—')} · ${esc(t.scope ?? '—')}</span>
        <span class="k">Expires in</span><span class="v">${t.expiresIn ?? '—'} s</span>
        <span class="k">ID token</span><span class="v">${t.idToken ? esc(t.idToken.masked) : 'none (GitHub OAuth Apps do not implement OpenID Connect)'}</span>
      </dl>
      ${t.idToken ? `<h3>ID token header</h3>${pre(t.idToken.header)}<h3>ID token claims (validated: signature, iss, aud, exp, nonce)</h3>${pre(t.idToken.claims)}` : ''}
      <h3>Profile returned by the provider</h3>${pre(auth.me.profile)}`
    : '<p class="hint">Demo session: no external identity provider was used.</p>';

  $('#auth0Card').classList.toggle('dim', u.provider !== 'auth0');
  renderToken();
  loadUsers();
}

function renderToken() {
  $('#tokenView').innerHTML = auth.token ? jwtHtml(auth.token) : '<p class="hint">No token.</p>';
}

$('#refreshMe').addEventListener('click', () => loadSecurityTab().catch(denied));
$('#newToken').addEventListener('click', async () => { await ensureToken(true); renderToken(); toast('New access token issued', 'ok'); });
$('#copyToken').addEventListener('click', async () => { await navigator.clipboard.writeText(auth.token ?? ''); toast('Access token copied (use it in Postman as Bearer token)', 'ok'); });

let auth0Token = null;
$('#loadAuth0Token').addEventListener('click', async () => {
  const res = await fetch('/auth/auth0/token');
  const d = await res.json();
  if (!res.ok) { $('#auth0TokenView').innerHTML = errorHtml(d); return; }
  auth0Token = d.accessToken;
  $('#auth0TokenView').innerHTML = `<p class="hint">scope: ${esc(d.scope ?? '—')} · expires in ${d.expiresIn ?? '—'} s</p>${typeof d.claims === 'string' ? `<div class="msg bad">${esc(d.claims)}</div>` : jwtHtml(d.accessToken)}`;
});
$('#copyAuth0Token').addEventListener('click', async () => { if (auth0Token) { await navigator.clipboard.writeText(auth0Token); toast('Auth0 access token copied', 'ok'); } });
$('#useAuth0Token').addEventListener('click', async () => {
  if (!auth0Token) return toast('Load the Auth0 token first', 'bad');
  const r = await api('GET', '/api/profile', undefined, { token: auth0Token });
  addSecRow('Auth0 access token', 'GET /api/profile', r);
});

$('#inspectBtn').addEventListener('click', () => inspect($('#inspectInput').value));
$('#tamperBtn').addEventListener('click', () => {
  const [h, p, s] = auth.token.split('.');
  const payload = decodePart(p);
  payload.role = 'ADMIN'; payload.permissions = ['manage:users', 'read:audit'];
  const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  $('#inspectInput').value = `${h}.${b64}.${s}`;
  inspect($('#inspectInput').value);
});

async function inspect(token) {
  const res = await fetch('/auth/jwt/inspect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: token.trim() }) });
  const d = await res.json();
  if (!res.ok) { $('#inspectResult').innerHTML = errorHtml(d); return; }
  const v = d.verification;
  $('#inspectResult').innerHTML = `${jwtHtml(token.trim())}
    <div class="banner ${v.valid ? 'ok' : 'bad'}">Server verification: ${v.valid ? `VALID ✔ (${esc(v.verifiedBy)})` : `REJECTED ✖`}<small>${esc(v.valid ? `permissions: ${v.permissions.join(', ') || 'none'}` : `${v.reason}${v.code ? ` [${v.code}]` : ''}`)}</small></div>
    <p class="hint">${esc(d.note)}</p>`;
}

// ------------------------------------------------------------------ security test scenarios
function addSecRow(scenario, request, r) {
  const cls = r.status === 200 || r.status === 201 ? 'ok' : r.status === 401 ? 'bad' : 'warn';
  const msg = r.data?.error ? `${r.data.error.code}: ${r.data.error.message}` : r.ok ? 'OK' : '';
  $('#secResults').insertAdjacentHTML('beforeend', `<tr><td>${esc(scenario)}</td><td class="mono">${esc(request)}</td><td>${badge(String(r.status), cls)}</td><td>${esc(msg)}</td><td class="mono">${esc(r.wwwAuthenticate ?? '')}</td></tr>`);
}

const FORBIDDEN_PROBES = [
  { perm: 'read:records', method: 'GET', url: '/api/patients' },
  { perm: 'write:care', method: 'POST', url: '/api/care', body: { appointmentId: 1, diagnosis: 'x', items: [{ medicineId: 1, quantity: 1, dosage: 'x', frequencyPerDay: 1, durationDays: 1 }] } },
  { perm: 'read:audit', method: 'GET', url: '/api/audit' },
  { perm: 'manage:users', method: 'GET', url: '/api/admin/users' },
];

const SCENARIOS = {
  async none() { addSecRow('1. No token', 'GET /api/patients', await api('GET', '/api/patients', undefined, { token: null })); },
  async valid() {
    const token = await ensureToken();
    addSecRow('2. Valid token', 'GET /api/profile', await api('GET', '/api/profile', undefined, { token }));
    const perms = (await api('GET', '/api/profile', undefined, { token })).data.permissions ?? [];
    if (perms.includes('read:records')) addSecRow('2. Valid token', 'GET /api/patients', await api('GET', '/api/patients', undefined, { token }));
  },
  async invalid() {
    const [h, p, s] = (await ensureToken()).split('.');
    const payload = decodePart(p); payload.role = 'ADMIN';
    const tampered = `${h}.${btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.${s}`;
    addSecRow('3. Modified payload (role → ADMIN)', 'GET /api/profile', await api('GET', '/api/profile', undefined, { token: tampered }));
    addSecRow('3. Random string', 'GET /api/profile', await api('GET', '/api/profile', undefined, { token: 'not.a.jwt' }));
  },
  async expired() {
    const t = await fetchToken(2);
    addSecRow('4. Token with ttl=2s (fresh)', 'GET /api/profile', await api('GET', '/api/profile', undefined, { token: t.accessToken }));
    for (let i = 8; i > 0; i--) { toast(`Waiting for the token to expire (2s ttl + 5s clock tolerance)… ${i}`); await new Promise((r) => setTimeout(r, 1000)); }
    addSecRow('4. Same token after exp', 'GET /api/profile', await api('GET', '/api/profile', undefined, { token: t.accessToken }));
  },
  async forbidden() {
    const token = await ensureToken();
    const perms = (await api('GET', '/api/profile', undefined, { token })).data.permissions ?? [];
    const probe = FORBIDDEN_PROBES.find((x) => !perms.includes(x.perm));
    if (!probe) return toast(`${auth.user.role} has every permission: sign in as "recepcion" or a GUEST user to see a 403`, 'bad');
    addSecRow(`5. ${auth.user.role} without ${probe.perm}`, `${probe.method} ${probe.url}`, await api(probe.method, probe.url, probe.body, { token }));
  },
  async logout() {
    const old = await ensureToken();
    addSecRow('6. Before logout', 'GET /api/profile', await api('GET', '/api/profile', undefined, { token: old }));
    const res = await fetch('/auth/logout', { method: 'POST' });
    const d = await res.json();
    const after = await api('GET', '/api/profile', undefined, { token: old });
    addSecRow('6. Same token after logout', 'GET /api/profile', after);
    const html = $('#secResults').outerHTML;
    if (d.providerLogoutUrl) { sessionStorage.setItem('lastSecResults', html); location.href = d.providerLogoutUrl; return; }
    showLogin();
    $('#authError').innerHTML = `<div class="msg ok">Signed out. The previous access token was rejected by the API:</div><div class="table-wrap">${html}</div>`;
  },
};

$$('[data-sec]').forEach((b) => b.addEventListener('click', () => withBusy(b, () => SCENARIOS[b.dataset.sec]().catch((e) => toast(e.message, 'bad')))));

// ------------------------------------------------------------------ users and roles (ADMIN)
async function loadUsers() {
  const r = await api('GET', '/api/admin/users', undefined, { token: await ensureToken() });
  if (!r.ok) { $('#usersTable').innerHTML = `<tr><td class="hint">HTTP ${r.status} — ${esc(r.data.error?.message)} (only ADMIN has manage:users)</td></tr>`; return; }
  const roles = ['GUEST', 'RECEPCIONISTA', 'DOCTOR', 'ADMIN'];
  $('#usersTable').innerHTML = '<tr><th></th><th>User key</th><th>Name</th><th>E-mail</th><th>Provider</th><th>Logins</th><th>Last login</th><th>Role</th></tr>' +
    r.data.map((u) => `<tr><td>${u.pictureUrl ? `<img class="avatar" src="${esc(u.pictureUrl)}" alt="" referrerpolicy="no-referrer">` : ''}</td><td class="mono">${esc(u.userKey)}</td><td>${esc(u.fullName)}</td><td>${esc(u.email ?? '')}</td>
      <td>${esc(u.provider)}</td><td>${u.loginCount}</td><td>${fmtDateTime(u.lastLoginAt)}</td>
      <td><select data-role-for="${esc(u.userKey)}">${roles.map((x) => `<option ${x === u.role ? 'selected' : ''}>${x}</option>`).join('')}</select></td></tr>`).join('');
}
$('#refreshUsers').addEventListener('click', loadUsers);
$('#usersTable').addEventListener('change', async (ev) => {
  const key = ev.target.dataset.roleFor;
  if (!key) return;
  const r = await api('PATCH', `/api/admin/users/${encodeURIComponent(key)}/role`, { role: ev.target.value });
  toast(r.ok ? `Role updated to ${r.data.role}. The user gets it on the next login.` : r.data.error?.message, r.ok ? 'ok' : 'bad');
});

// ================================================================== start
(async () => {
  await loadHeader().catch(() => { $('#bootInfo').textContent = 'API unreachable'; });
  await loadLoginOptions().catch(console.error);
  const params = new URLSearchParams(location.search);
  if (params.get('authError')) { showLogin(params.get('authError')); history.replaceState(null, '', '/'); return; }
  const saved = sessionStorage.getItem('lastSecResults');
  if (saved) { sessionStorage.removeItem('lastSecResults'); showLogin(); $('#authError').innerHTML = `<div class="msg ok">Signed out (Auth0 session ended too). The previous access token was rejected:</div><div class="table-wrap">${saved}</div>`; return; }
  await startApp();
})();
