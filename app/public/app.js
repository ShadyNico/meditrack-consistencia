/* MediTrack — interfaz web (JavaScript sin frameworks) */
'use strict';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('es-EC', { hour12: false }) + '.' + String(new Date(iso).getMilliseconds()).padStart(3, '0') : '');
const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString('es-EC', { hour12: false }) : '—');
const badge = (text, cls = text) => `<span class="badge ${esc(cls)}">${esc(text)}</span>`;

const state = { medicines: [], patients: [], doctors: [], cbTimer: null };

// ------------------------------------------------------------------ API
async function api(method, url, body) {
  const headers = { 'Content-Type': 'application/json' };
  const user = $('#userSelect').value;
  if (user) headers['X-User'] = user;
  const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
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
  return `<div class="msg bad"><b>${esc(e.code ?? 'ERROR')}</b>: ${esc(e.message ?? 'Error desconocido')}${details}</div>`;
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
  if (tab === 'patients') loadPatients();
  if (tab === 'appointments') loadAppointmentsTab();
  if (tab === 'care') loadCareTab();
  if (tab === 'acid') loadDurability();
  if (tab === 'circuit') { refreshCircuit(); state.cbTimer = setInterval(refreshCircuit, 1000); }
  if (tab === 'audit') loadAuditTab();
}

function goTab(tab) { $(`#tabs button[data-tab="${tab}"]`).click(); }

// ------------------------------------------------------------------ cabecera
async function loadHeader() {
  const users = await api('GET', '/api/users');
  $('#userSelect').innerHTML =
    users.data.map((u) => `<option value="${esc(u.username)}">${esc(u.username)} — ${esc(u.role)}</option>`).join('') +
    '<option value="intruso">intruso — (no registrado)</option><option value="">(sin usuario)</option>';
  $('#userSelect').value = 'dra.reyes';
  const h = await api('GET', '/api/health');
  if (h.ok) $('#bootInfo').innerHTML = `App iniciada: ${fmtDateTime(h.data.appStartedAt)}<br>PostgreSQL iniciado: ${fmtDateTime(h.data.dbStartedAt)}`;
}

// ------------------------------------------------------------------ PACIENTES
async function loadPatients() {
  const r = await api('GET', `/api/patients?includeInactive=${$('#showInactive').checked}`);
  state.patients = r.data;
  $('#patientsTable').innerHTML = `<tr><th>#</th><th>Nombre</th><th>Nacimiento</th><th>Gén.</th><th>Sangre</th><th>Email</th><th>Estado</th><th></th></tr>` +
    r.data.map((p) => `<tr class="${p.isActive ? '' : 'inactive'}">
      <td>${p.patientId}</td><td>${esc(p.fullName)}</td><td>${esc(p.dateOfBirth)}</td><td>${esc(p.gender ?? '')}</td>
      <td>${esc(p.bloodGroup ?? '')}</td><td>${esc(p.email ?? '')}</td>
      <td>${p.isActive ? badge('activo', 'ok') : badge('inactivo', 'bad')}</td>
      <td style="white-space:nowrap">
        <button class="link" data-edit="${p.patientId}">Editar</button>
        ${p.isActive ? `<button class="link danger" data-deactivate="${p.patientId}">Desactivar</button>` : `<button class="link" data-reactivate="${p.patientId}">Reactivar</button>`}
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
    $('#patientFormTitle').textContent = `Editar paciente #${p.patientId}`;
    $('#patientSubmit').textContent = 'Actualizar';
  }
  if (t.dataset.deactivate) {
    if (!confirm('¿Desactivar (eliminación lógica) este paciente?')) return;
    const r = await api('DELETE', `/api/patients/${t.dataset.deactivate}`);
    toast(r.ok ? 'Paciente desactivado (is_active = false)' : r.data.error?.message, r.ok ? 'ok' : 'bad');
    loadPatients();
  }
  if (t.dataset.reactivate) {
    const r = await api('PATCH', `/api/patients/${t.dataset.reactivate}/reactivate`);
    toast(r.ok ? 'Paciente reactivado' : r.data.error?.message, r.ok ? 'ok' : 'bad');
    loadPatients();
  }
});

function resetPatientForm() {
  $('#patientForm').reset();
  $('#patientForm').patientId.value = '';
  $('#patientFormTitle').textContent = 'Registrar paciente';
  $('#patientSubmit').textContent = 'Guardar';
}
$('#patientCancel').addEventListener('click', () => { resetPatientForm(); $('#patientMsg').innerHTML = ''; });

$('#patientForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target;
  const body = { fullName: f.fullName.value, dateOfBirth: f.dateOfBirth.value, gender: f.gender.value, bloodGroup: f.bloodGroup.value, email: f.email.value };
  const id = f.patientId.value;
  const r = id ? await api('PUT', `/api/patients/${id}`, body) : await api('POST', '/api/patients', body);
  $('#patientMsg').innerHTML = r.ok ? `<div class="msg ok">Paciente #${r.data.patientId} ${id ? 'actualizado' : 'registrado'} correctamente.</div>` : errorHtml(r.data);
  if (r.ok) { resetPatientForm(); loadPatients(); }
});

// ------------------------------------------------------------------ CITAS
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
  $('#appointmentsTable').innerHTML = `<tr><th>#</th><th>Fecha</th><th>Hora</th><th>Paciente</th><th>Médico</th><th>Motivo</th><th>Estado</th><th></th></tr>` +
    r.data.map((a) => `<tr><td>${a.appointmentId}</td><td>${esc(a.appointmentDate)}</td><td>${esc(a.appointmentTime)}</td>
      <td>${esc(a.patientName)}</td><td>${esc(a.doctorName)}</td><td>${esc(a.reason ?? '')}</td><td>${badge(a.status)}</td>
      <td style="white-space:nowrap">${a.status === 'scheduled' ? `<button class="link" data-attend="${a.appointmentId}">Atender</button><button class="link danger" data-cancel="${a.appointmentId}">Cancelar</button>` : ''}</td></tr>`).join('');
}
$('#apptFilter').addEventListener('change', loadAppointments);

$('#appointmentsTable').addEventListener('click', async (ev) => {
  const t = ev.target;
  if (t.dataset.cancel) {
    const r = await api('PATCH', `/api/appointments/${t.dataset.cancel}/cancel`);
    toast(r.ok ? 'Cita cancelada' : r.data.error?.message, r.ok ? 'ok' : 'bad');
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
  $('#appointmentMsg').innerHTML = r.ok ? `<div class="msg ok">Cita #${r.data.appointmentId} agendada.</div>` : errorHtml(r.data);
  if (r.ok) loadAppointments();
});

// ------------------------------------------------------------------ ATENCIÓN
async function loadCareTab() {
  const [a, m] = await Promise.all([api('GET', '/api/appointments?status=scheduled'), api('GET', '/api/medicines')]);
  state.medicines = m.data;
  const sel = $('#careAppointment');
  const prev = state.preselect ?? Number(sel.value);
  sel.innerHTML = a.data.map((x) => `<option value="${x.appointmentId}">#${x.appointmentId} · ${esc(x.appointmentDate)} ${esc(x.appointmentTime)} · ${esc(x.patientName)} · ${esc(x.doctorName)}</option>`).join('') || '<option value="">(no hay citas programadas)</option>';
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
    <label>Medicamento<select name="medicineId">${medicineOptions()}</select></label>
    <label>Cant.<input name="quantity" type="number" value="${quantity}"></label>
    <label>Dosis<input name="dosage" value="500 mg"></label>
    <label>Veces/día<input name="frequencyPerDay" type="number" value="3"></label>
    <label>Días<input name="durationDays" type="number" value="5"></label>
    <button type="button" class="link danger" title="Quitar">✕</button>`;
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
  $('#careResult').innerHTML = `<div class="banner">Ejecutando transacción${body.holdMs ? ` (reteniendo bloqueos ${body.holdMs} ms)` : ''}…</div>`;
  await withBusy($('#careSubmit'), async () => {
    const r = await api('POST', '/api/care', body);
    $('#careResult').innerHTML = renderCareResult(r);
    loadCareTab();
  });
});

function renderTrace(trace) {
  if (!trace || !trace.length) return '';
  return `<ol class="trace">${trace.map((s) => {
    const cls = s.step.startsWith('COMMIT') ? 'commit' : s.step.startsWith('ROLLBACK') ? 'rollback' : s.step.includes('ERROR SIMULADO') ? 'error' : '';
    return `<li class="${cls}"><span class="t">${fmtTime(s.at)}</span><span class="tx">${esc(s.tx)}</span>${esc(s.step)}</li>`;
  }).join('')}</ol>`;
}

function renderReactions(reactions) {
  if (!reactions?.length) return '';
  return `<h3>Observer — reacciones al evento PRESCRIPCION_REGISTRADA</h3><ul class="reactions">${reactions
    .map((x) => `<li class="${x.ok ? 'ok' : 'bad'}">${x.ok ? '✔' : '✖'} <b>${esc(x.observer)}</b>: ${esc(x.message)}</li>`).join('')}</ul>`;
}

function renderCareResult(r) {
  if (r.ok) {
    const d = r.data;
    return `<div class="banner ok">COMMIT ✔ Receta #${d.prescriptionId} registrada<small>Cita #${d.appointmentId} · ${esc(d.patientName)} · ${esc(d.doctorName)}</small></div>
      ${d.proxy ? `<h3>Proxy</h3><dl class="kv"><span class="k">Interceptado por</span><span class="v">${esc(d.proxy.interceptedBy)}</span><span class="k">Usuario / rol</span><span class="v">${esc(d.proxy.user)} / ${esc(d.proxy.role)}</span><span class="k">Fecha y hora</span><span class="v">${fmtDateTime(d.proxy.interceptedAt)}</span><span class="k">Duración</span><span class="v">${d.proxy.durationMs} ms</span></dl>` : ''}
      <h3>Traza de la transacción</h3>${renderTrace(d.trace)}${renderReactions(d.reactions)}`;
  }
  const rolledBack = (r.data.trace ?? []).some((s) => s.step.startsWith('ROLLBACK'));
  return `<div class="banner bad">${rolledBack ? 'ROLLBACK ✖' : `HTTP ${r.status} ✖`} ${esc(r.data.error?.code ?? '')}<small>${esc(r.data.error?.message ?? '')}</small></div>
    ${r.status === 401 || r.status === 403 ? '<p class="hint">El <b>Proxy</b> bloqueó la operación antes de llegar al servicio real; el intento quedó en <code>audit_log</code>.</p>' : ''}
    ${errorHtml(r.data)}${renderTrace(r.data.trace)}`;
}

async function loadPrescriptions() {
  const r = await api('GET', '/api/prescriptions');
  $('#rxTable').innerHTML = `<tr><th>#</th><th>Cita</th><th>Paciente</th><th>Médico</th><th>Diagnóstico</th><th>Medicamentos</th><th>Creada por</th><th>Fecha</th><th>Despacho</th></tr>` +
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
  out.innerHTML = '<div class="banner">Ejecutando…</div>';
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
  return `<div class="banner ok">Operación normal → COMMIT ✔ (receta #${d.result.prescriptionId})</div>
    <div class="compare"><div><h4>ANTES</h4>${pre(d.before)}</div><div><h4>DESPUÉS</h4>${pre(d.after)}</div></div>
    <h3>Traza</h3>${renderTrace(d.result.trace)}${renderReactions(d.result.reactions)}`;
}

function renderAtomicity(d) {
  return `<div class="banner ${d.atomicityHeld ? 'ok' : 'bad'}">Atomicidad ${d.atomicityHeld ? 'DEMOSTRADA ✔' : 'NO cumplida ✖'} — error simulado → ROLLBACK
      <small>${esc(d.outcome.message)}</small></div>
    <div class="explain">${esc(d.explanation)}</div>
    <div class="compare"><div><h4>ANTES de la transacción</h4>${pre(d.before)}</div><div><h4>DESPUÉS del ROLLBACK (idéntico)</h4>${pre(d.after)}</div></div>
    <h3>Traza</h3>${renderTrace(d.outcome.trace)}`;
}

function renderInvariants(rep) {
  return `<table><tr><th>Regla</th><th>Violaciones</th></tr>${rep.invariants.map((i) => `<tr><td>${esc(i.rule)}</td><td class="${i.violations ? 'inv-bad' : 'inv-ok'}">${i.violations}</td></tr>`).join('')}</table>
    <p class="hint">Totales: ${Object.entries(rep.totals).map(([k, v]) => `${k}=${v}`).join(' · ')} — ${rep.valid ? '<b class="inv-ok">ESTADO VÁLIDO</b>' : '<b class="inv-bad">ESTADO INVÁLIDO</b>'}</p>`;
}

function renderConsistency(d) {
  return `<div class="banner ${d.consistent ? 'ok' : 'bad'}">Consistencia ${d.consistent ? 'DEMOSTRADA ✔' : 'NO cumplida ✖'} — estado válido → transacciones → estado válido</div>
    <div class="explain">${esc(d.explanation)}</div>
    <table><tr><th>Intento</th><th>Regla protegida</th><th>Rechazado por</th><th>Mensaje</th></tr>
    ${d.attempts.map((a) => `<tr><td>${esc(a.attempt)}</td><td>${esc(a.rule)}</td><td>${a.ok ? badge('NO RECHAZADO', 'bad') : badge(a.rejectedBy, 'ok')}</td><td class="mono">${esc(a.message)}</td></tr>`).join('')}</table>
    <div class="compare" style="margin-top:.8rem"><div><h4>Invariantes ANTES</h4>${renderInvariants(d.before)}</div><div><h4>Invariantes DESPUÉS</h4>${renderInvariants(d.after)}</div></div>`;
}

function renderIsolation(d) {
  return `<div class="banner ${d.consistent ? 'ok' : 'bad'}">Aislamiento — ${esc(d.resource)}: ${d.consistent ? 'resultado CONSISTENTE ✔ (solo un cliente tuvo éxito)' : 'resultado inconsistente ✖'}</div>
    <div class="explain">${esc(d.explanation)}</div>
    <div class="clients">${d.outcomes.map((o) => `<div class="client ${o.ok ? 'ok' : 'bad'}">
      <h3>${esc(o.client)} ${o.ok ? badge('COMMIT', 'ok') : badge('ROLLBACK', 'bad')}</h3>
      <p><b>${esc(o.message)}</b><br><span class="hint">Duración: ${o.durationMs} ms ${o.code ? `· código ${esc(o.code)}` : ''}</span></p>
      ${renderTrace(o.trace)}</div>`).join('')}</div>
    <div class="compare" style="margin-top:.8rem"><div><h4>ANTES</h4>${pre(d.before)}</div><div><h4>DESPUÉS</h4>${pre(d.after)}</div></div>`;
}

async function loadDurability() {
  const [h, rx] = await Promise.all([api('GET', '/api/health'), api('GET', '/api/prescriptions')]);
  const last = rx.data?.[0];
  $('#durability').innerHTML = `<span class="k">App iniciada</span><span class="v">${fmtDateTime(h.data.appStartedAt)}</span>
    <span class="k">PostgreSQL iniciado</span><span class="v">${fmtDateTime(h.data.dbStartedAt)}</span>
    <span class="k">Recetas confirmadas</span><span class="v">${rx.data.length >= 30 ? '30+ (mostrando últimas)' : rx.data.length}</span>
    <span class="k">Última receta</span><span class="v">${last ? `#${last.prescriptionId} · ${esc(last.patientName)} · ${fmtDateTime(last.createdAt)} · ${esc(last.dispatchStatus)}` : '—'}</span>`;
  $('#bootInfo').innerHTML = `App iniciada: ${fmtDateTime(h.data.appStartedAt)}<br>PostgreSQL iniciado: ${fmtDateTime(h.data.dbStartedAt)}`;
}
$('#refreshDurability').addEventListener('click', loadDurability);

// ------------------------------------------------------------------ CIRCUIT BREAKER
async function refreshCircuit() {
  const [c, e] = await Promise.all([api('GET', '/api/integration/circuit'), api('GET', '/api/integration/external/mode')]);
  const s = c.data;
  $('#cbState').className = `cb-state ${s.state}`;
  $('#cbState').textContent = s.state.replace('_', '-');
  const remaining = s.nextTrialAt ? Math.max(0, Math.ceil((new Date(s.nextTrialAt) - Date.now()) / 1000)) : null;
  $('#cbInfo').innerHTML = `<span class="k">Fallos consecutivos</span><span class="v">${s.consecutiveFailures} / ${s.failureThreshold}</span>
    <span class="k">Tiempo en OPEN</span><span class="v">${s.openTimeoutMs / 1000} s ${remaining !== null ? `(HALF-OPEN en ${remaining} s)` : ''}</span>
    <span class="k">Éxitos / fallos / rechazadas</span><span class="v">${s.totals.success} / ${s.totals.failure} / ${s.totals.rejected}</span>`;
  $('#cbHistory').innerHTML = `<tr><th>Hora</th><th>Tipo</th><th>Estado</th><th>Detalle</th></tr>` +
    s.history.map((h) => `<tr><td class="mono">${fmtTime(h.at)}</td><td>${esc(h.kind)}</td><td>${badge(h.state)}</td><td>${esc(h.message)}</td></tr>`).join('');
  const ext = e.data;
  $('#extInfo').innerHTML = ext.reachable
    ? `<span class="k">Alcanzable</span><span class="v">sí</span><span class="k">Modo</span><span class="v">${badge(ext.mode, ext.mode === 'up' ? 'ok' : ext.mode === 'down' ? 'bad' : 'warn')}</span><span class="k">Órdenes aceptadas</span><span class="v">${ext.processed}</span><span class="k">Rechazadas (503)</span><span class="v">${ext.rejected}</span>`
    : `<span class="k">Alcanzable</span><span class="v">${badge('NO (contenedor detenido)', 'bad')}</span>`;
}

async function cbCall(n) {
  const lines = [];
  for (let i = 1; i <= n; i++) {
    const r = await api('POST', '/api/integration/test-call');
    lines.push(`<div class="msg ${r.data.ok ? 'ok' : 'bad'}">Intento ${i} [${r.data.circuit.state}] → ${r.data.ok ? `OK guía ${esc(r.data.receipt.reference)}` : esc(r.data.error)}</div>`);
    $('#cbCallResult').innerHTML = lines.join('');
    refreshCircuit();
  }
}
$('#cbCall').addEventListener('click', (e) => withBusy(e.target, () => cbCall(1)));
$('#cbCall5').addEventListener('click', (e) => withBusy(e.target, () => cbCall(5)));
$('#cbRetry').addEventListener('click', (e) => withBusy(e.target, async () => {
  const r = await api('POST', '/api/integration/retry-pending');
  $('#cbCallResult').innerHTML = r.data.results.length
    ? r.data.results.map((x) => `<div class="msg ${x.ok ? 'ok' : 'bad'}">Receta #${x.prescriptionId}: ${esc(x.message)}</div>`).join('')
    : '<div class="msg ok">No hay recetas pendientes de envío.</div>';
  refreshCircuit();
}));
$$('[data-mode]').forEach((b) => b.addEventListener('click', async () => {
  const r = await api('POST', '/api/integration/external/mode', { mode: b.dataset.mode });
  toast(r.ok ? `Servicio externo en modo "${r.data.mode}"` : r.data.error?.message, r.ok ? 'ok' : 'bad');
  refreshCircuit();
}));

// ------------------------------------------------------------------ AUDITORÍA
async function loadAuditTab() {
  const [a, o, n, act, inv] = await Promise.all([
    api('GET', '/api/audit?limit=60'), api('GET', '/api/observers'), api('GET', '/api/notifications'), api('GET', '/api/activity'), api('GET', '/api/demo/invariants'),
  ]);
  $('#auditTable').innerHTML = `<tr><th>#</th><th>Fecha</th><th>Evento</th><th>Usuario</th><th>Entidad</th><th>Resultado</th><th>Detalle</th></tr>` +
    a.data.map((x) => `<tr><td>${x.auditId}</td><td class="mono">${fmtDateTime(x.createdAt)}</td><td>${esc(x.eventType)}</td><td>${esc(x.username ?? '')}</td>
      <td>${esc(x.entity ?? '')} ${x.entityId ?? ''}</td><td>${badge(x.outcome)}</td><td class="mono">${esc(x.detail ? JSON.stringify(x.detail) : '')}</td></tr>`).join('');
  $('#observers').innerHTML = o.data.map((x) => `<li>${esc(x)}</li>`).join('');
  $('#outbox').innerHTML = n.data.length ? n.data.map((m) => `<div><b>${esc(m.subject)}</b> → ${esc(m.to)}<br><span class="hint">${fmtDateTime(m.sentAt)}</span> ${esc(m.body)}</div>`).join('') : '<div class="hint">Sin mensajes desde el último arranque.</div>';
  $('#activity').innerHTML = act.data.length ? act.data.map((l) => `<div>${esc(JSON.stringify(l))}</div>`).join('') : '<div class="hint">Sin actividad registrada.</div>';
  $('#invariants').innerHTML = renderInvariants(inv.data);
}
$('#refreshAudit').addEventListener('click', loadAuditTab);
$('#checkInvariants').addEventListener('click', loadAuditTab);

// ------------------------------------------------------------------ inicio
loadHeader().then(loadPatients).catch((e) => { $('#bootInfo').textContent = 'Sin conexión con la API'; console.error(e); });
