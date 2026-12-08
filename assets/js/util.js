/* Utilidades compartidas: API, modal, toast, formato y etiquetas. */
'use strict';

const App = {
  state: { zonas: [], usuario: null, usuarios: [], mapa: null, drogas: null },
};

const CSRF = document.querySelector('meta[name="csrf-token"]').content;

async function api(path, { method = 'GET', body, params } = {}) {
  let url = 'api/' + path;
  if (params) {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null));
    if ([...qs].length) url += (url.includes('?') ? '&' : '?') + qs;
  }
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': CSRF },
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  if (res.status === 401) { location.href = 'login.php'; throw new Error('Sesión expirada'); }
  let data;
  try { data = await res.json(); } catch { throw new Error('Respuesta inválida del servidor'); }
  if (!res.ok) throw new Error(data.error || 'Error ' + res.status);
  return data;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toast(msg, type = 'ok') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast ' + type;
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.add('hidden'), 3500);
}

function openModal(title, html, { wide = false } = {}) {
  const m = document.getElementById('modal');
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML = html;
  m.querySelector('.modal').classList.toggle('wide', wide);
  m.classList.remove('hidden');
  return document.getElementById('modalBody');
}
function closeModal() { document.getElementById('modal').classList.add('hidden'); }

/* ---------- Fechas ---------- */
const pad = n => String(n).padStart(2, '0');
function toISODate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function parseDT(s) { return s ? new Date(String(s).replace(' ', 'T')) : null; }
function fmtDate(s) {
  const d = parseDT(s); if (!d) return '—';
  return d.toLocaleDateString('es-AR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
}
function fmtDateTime(s) {
  const d = parseDT(s); if (!d) return '—';
  return d.toLocaleDateString('es-AR', { weekday: 'short', day: '2-digit', month: 'short' }) + ' ' +
    d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
}
function fmtTime(s) { const d = parseDT(s); return d ? d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : ''; }
function daysAgo(s) {
  const d = parseDT(s); if (!d) return null;
  const a = new Date(); a.setHours(0, 0, 0, 0); d.setHours(0, 0, 0, 0);
  return Math.round((a - d) / 86400000);
}
function toInputDT(s) { const d = parseDT(s) || new Date(); return `${toISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function money(n) { return n == null || n === '' ? '—' : Number(n).toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }); }

/* ---------- Etiquetas de los ENUM ---------- */
const L = {
  establecimiento: { veterinaria: 'Veterinaria', clinica: 'Clínica veterinaria', hospital: 'Hospital veterinario' },
  tipo_vet: { pequenos: 'Pequeños animales', grandes: 'Grandes animales', mixta: 'Mixta', hospital: 'Hospital / 24 h', petshop: 'Pet shop con consultorio', otro: 'Otro' },
  categoria: { A: 'A · Potencial alto', B: 'B · Potencial medio', C: 'C · Potencial bajo' },
  estado_vet: { prospecto: 'Prospecto', activo: 'Cliente activo', inactivo: 'Inactivo', perdido: 'Perdido' },
  estado_visita: { programada: 'Programada', realizada: 'Visitada', no_realizada: 'No visitada', cancelada: 'Cancelada' },
  tipo_visita: { presencial: 'Presencial', telefonica: 'Telefónica', whatsapp: 'WhatsApp', email: 'Email', videollamada: 'Videollamada' },
  resultado: { acepto: 'Aceptó', no_acepto: 'No aceptó', lo_pensara: 'Lo va a pensar', sin_propuesta: 'Sin propuesta' },
  accion_droga: { presentada: 'Presentada', propuesta: 'Le propuse', aceptada: 'Aceptó', rechazada: 'Rechazó', muestra: 'Dejé muestra' },
};
const MOTIVOS_NO = ['Cerrado', 'No estaba el veterinario', 'No me atendieron', 'Sin turno / muy ocupado', 'Pidió reprogramar', 'Otro'];

function optionsHTML(map, selected, { empty } = {}) {
  let h = empty !== undefined ? `<option value="">${esc(empty)}</option>` : '';
  for (const [k, v] of Object.entries(map)) h += `<option value="${esc(k)}" ${String(selected) === k ? 'selected' : ''}>${esc(v)}</option>`;
  return h;
}
function zonaOptions(selected, empty = 'Elegir zona…') {
  return optionsHTML(Object.fromEntries(App.state.zonas.map(z => [String(z.id), z.nombre])), selected ?? '', { empty });
}
function zonaChip(nombre, color) {
  return nombre ? `<span class="chip" style="--c:${esc(color || '#64748b')}">${esc(nombre)}</span>` : '<span class="chip muted-chip">Sin zona</span>';
}
function pill(text, kind) { return `<span class="pill ${kind || ''}">${esc(text)}</span>`; }
function resultadoPill(r) {
  if (!r) return '';
  const k = { acepto: 'ok', no_acepto: 'danger', lo_pensara: 'warn', sin_propuesta: '' }[r];
  return pill(L.resultado[r], k);
}
function estadoVisitaPill(e) {
  const k = { programada: 'info', realizada: 'ok', no_realizada: 'danger', cancelada: '' }[e];
  return pill(L.estado_visita[e], k);
}

/** Lee un formulario a objeto (checkbox -> 1/0). */
function formData(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') o[el.name] = el.checked ? 1 : 0;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value;
  }
  return o;
}

async function loadDrogas(force = false) {
  if (!App.state.drogas || force) App.state.drogas = await api('drogas.php');
  return App.state.drogas;
}
