/* Vistas de la aplicación (una función por pantalla). */
'use strict';

/* Exportar la lista de veterinarias a un archivo que abre directo en Excel
   (CSV con separador ";" y BOM UTF-8, como lo espera Excel en español). */
function exportVetsCSV(rows) {
  const tel = s => {
    // Teléfonos como texto (="...") para que Excel no los convierta en número ni les saque el +
    const v = String(s || '').replace(/"/g, '').trim();
    return v ? `="${v}"` : '';
  };
  const fecha = (s, hora) => {
    const d = parseDT(s); if (!d) return '';
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` + (hora ? ` ${pad(d.getHours())}:${pad(d.getMinutes())}` : '');
  };
  const cols = [
    ['Nombre', v => v.nombre],
    ['Tipo', v => L.establecimiento[v.establecimiento] || ''],
    ['Zona', v => v.zona],
    ['Localidad', v => v.localidad],
    ['Dirección', v => v.direccion],
    ['Teléfono', v => tel(v.telefono)],
    ['WhatsApp', v => tel(v.whatsapp)],
    ['Email', v => v.email],
    ['Web', v => v.web],
    ['Estado', v => L.estado_vet[v.estado] || ''],
    ['Potencial', v => v.categoria],
    ['Contacto', v => v.contacto_nombre],
    ['Cargo', v => v.contacto_cargo],
    ['Tel. contacto', v => tel(v.contacto_tel)],
    ['Email contacto', v => v.contacto_email],
    ['Mejor horario', v => v.mejor_horario],
    ['Última visita', v => (v.ultima_visita ? fecha(v.ultima_visita) : 'Nunca')],
    ['Próxima visita', v => (v.proxima_visita ? fecha(v.proxima_visita, true) : '')],
    ['Visitas realizadas', v => v.total_visitas],
    ['Notas', v => v.notas],
    ['Google Maps', v => v.google_url],
  ];
  const isTel = new Set(['Teléfono', 'WhatsApp', 'Tel. contacto']);
  const cell = (val, name) => {
    let s = val == null ? '' : String(val);
    // Evita que un texto que empieza con = + - @ se tome como fórmula
    if (!isTel.has(name) && /^[=+\-@]/.test(s)) s = ' ' + s;
    return /[";\r\n]/.test(s) || s.startsWith('=') ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines = [cols.map(([n]) => cell(n, '')).join(';')]
    .concat(rows.map(v => cols.map(([n, f]) => cell(f(v), n)).join(';')));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `veterinarias-${toISODate(new Date())}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

const Views = {

  /* ======================= INICIO ======================= */
  async inicio(el) {
    const [d, a] = await Promise.all([api('dashboard.php'), api('alertas.php')]);
    const est = Object.fromEntries(d.por_estado.map(x => [x.estado, +x.n]));
    el.innerHTML = `
      <div class="page-head"><h1>Hola, ${esc(App.state.usuario.nombre)} 👋</h1>
        <div class="row"><button class="btn primary" id="newVisit">📅 Programar visita</button><a class="btn" href="#mapa">🗺️ Buscar veterinarias</a></div></div>
      ${a.sin_registrar.length ? `<a class="alert-box danger pending-banner" href="#alertas">📝 Tenés <b>${a.sin_registrar.length}</b> ${a.sin_registrar.length === 1 ? 'visita agendada que ya pasó y no registraste' : 'visitas agendadas que ya pasaron y no registraste'}. Tocá acá para registrarlas.</a>` : ''}
      <div class="stats">
        <div class="stat"><b>${d.veterinarias}</b><span>Veterinarias</span></div>
        <div class="stat"><b>${est.activo || 0}</b><span>Clientes activos</span></div>
        <div class="stat"><b>${d.realizadas_mes}</b><span>Visitas este mes</span></div>
        <div class="stat"><b>${d.programadas_semana}</b><span>Agendadas 7 días</span></div>
        <div class="stat"><b>${d.pedidos_mes}</b><span>Pedidos del mes</span></div>
        <div class="stat"><b>${money(d.monto_mes)}</b><span>Monto pedidos</span></div>
      </div>
      <div class="grid2 mt">
        <section class="card"><h2>Mañana tenés que visitar</h2>${this.visitList(a.manana, 'No hay visitas agendadas para mañana.')}
          ${a.hoy.length ? `<h3 class="mt">Hoy</h3>${this.visitList(a.hoy)}` : ''}</section>
        <section class="card"><h2>Alertas <span class="pill ${a.total ? 'danger' : 'ok'}">${a.total}</span></h2>
          ${this.alertSummary(a)}<a href="#alertas" class="btn small mt">Ver todas</a></section>
        <section class="card"><h2>Veterinarias por zona</h2>
          ${d.por_zona.map(z => `<div class="bar-row"><span>${esc(z.zona)}</span><div class="bar"><i style="width:${d.veterinarias ? z.n * 100 / d.veterinarias : 0}%;background:${esc(z.color)}"></i></div><b>${z.n}</b></div>`).join('') || '<p class="muted">Sin fichas todavía.</p>'}</section>
        <section class="card"><h2>Drogas más aceptadas</h2>
          ${d.top_drogas.length ? `<table class="table"><tr><th>Producto</th><th>Presentada</th><th>Aceptada</th></tr>${d.top_drogas.map(t => `<tr><td>${esc(t.nombre_comercial)}</td><td>${t.presentadas}</td><td>${t.aceptadas}</td></tr>`).join('')}</table>` : '<p class="muted">Todavía no hay drogas registradas en visitas.</p>'}</section>
      </div>`;
    el.querySelector('#newVisit').onclick = () => Forms.visita({ estado: 'programada' });
  },

  visitList(list, empty = '') {
    if (!list.length) return `<p class="muted">${esc(empty)}</p>`;
    return `<ul class="mini-list">${list.map(v => `<li><b>${fmtTime(v.fecha)}</b> <a href="#ficha/${v.veterinaria_id}">${esc(v.veterinaria)}</a> ${zonaChip(v.zona, v.zona_color)}
      ${v.objetivo ? `<div class="muted small">${esc(v.objetivo)}</div>` : ''}</li>`).join('')}</ul>`;
  },

  alertSummary(a) {
    const rows = [
      [a.sin_registrar.length, a.sin_registrar.length === 1 ? 'visita agendada sin registrar' : 'visitas agendadas sin registrar'],
      [a.hoy.length, a.hoy.length === 1 ? 'visita para hoy' : 'visitas para hoy'],
      [a.manana.length, a.manana.length === 1 ? 'visita para mañana' : 'visitas para mañana'],
      [a.seguimiento.length, 'seguimientos pendientes ("¿qué pasó?")'],
      [a.frecuencia.length, 'veterinarias sin visitar hace tiempo'],
    ].filter(r => r[0]);
    return rows.length ? `<ul class="mini-list">${rows.map(r => `<li><b>${r[0]}</b> ${r[1]}</li>`).join('')}</ul>` : '<p class="muted">Todo al día 🎉</p>';
  },

  /* ======================= MAPA ======================= */
  mapa(el) { return MapView.render(el); },

  /* ======================= FICHAS ======================= */
  async fichas(el) {
    el.innerHTML = `
      <div class="page-head"><h1>Veterinarias</h1><div class="row"><a class="btn" href="#zona">🔎 Buscar por zona</a><button class="btn" id="exportVets" title="Descarga la lista que estás viendo (con los filtros elegidos)">📥 Exportar a Excel</button><button class="btn primary" id="newVet">＋ Nueva ficha manual</button></div></div>
      <form class="filters card" id="filters">
        <input name="q" placeholder="Buscar por nombre, dirección, contacto…">
        <select name="zona_id">${zonaOptions('', 'Todas las zonas')}</select>
        <select name="establecimiento">${optionsHTML(L.establecimiento, '', { empty: 'Todos los tipos' })}</select>
        <select name="estado">${optionsHTML(L.estado_vet, '', { empty: 'Todos los estados' })}</select>
        <select name="categoria">${optionsHTML(L.categoria, '', { empty: 'Todo potencial' })}</select>
      </form>
      <div id="list" class="mt"></div>`;
    const form = el.querySelector('#filters');
    let current = [];
    const load = async () => {
      const rows = await api('veterinarias.php', { params: formData(form) });
      current = rows;
      const list = el.querySelector('#list');
      if (!rows.length) { list.innerHTML = '<div class="card muted">No hay veterinarias con esos filtros. Buscalas en <a href="#zona">Buscar por zona</a> y guardalas.</div>'; return; }
      list.innerHTML = `<p class="muted small">${rows.length} ${rows.length === 1 ? 'resultado' : 'resultados'}</p><div class="card table-wrap"><table class="table hover">
        <thead><tr><th>Veterinaria</th><th>Tipo</th><th>Zona</th><th>Estado</th><th>Pot.</th><th>Última visita</th><th>Próxima</th></tr></thead>
        <tbody>${rows.map(v => {
          const dias = daysAgo(v.ultima_visita);
          const late = dias == null ? (v.estado !== 'perdido') : dias > +v.frecuencia_dias;
          return `<tr data-id="${v.id}">
            <td><b>${esc(v.nombre)}</b><div class="muted small">${esc([v.direccion, v.localidad].filter(Boolean).join(' · '))}</div></td>
            <td class="small">${esc(L.establecimiento[v.establecimiento] || '')}</td>
            <td>${zonaChip(v.zona, v.zona_color)}</td>
            <td>${esc(L.estado_vet[v.estado])}</td>
            <td><span class="cat cat-${v.categoria}">${v.categoria}</span></td>
            <td class="${late && !v.proxima_visita ? 'danger-text' : ''}">${v.ultima_visita ? `hace ${dias} d` : 'Nunca'}</td>
            <td>${v.proxima_visita ? fmtDateTime(v.proxima_visita) : '—'}</td></tr>`;
        }).join('')}</tbody></table></div>`;
      list.querySelectorAll('tr[data-id]').forEach(tr => (tr.onclick = () => (location.hash = 'ficha/' + tr.dataset.id)));
    };
    let t;
    form.addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 250); });
    form.addEventListener('submit', e => e.preventDefault());
    el.querySelector('#newVet').onclick = () => Forms.vet({}, v => (location.hash = 'ficha/' + v.id));
    el.querySelector('#exportVets').onclick = () => {
      if (!current.length) { toast('No hay veterinarias para exportar con esos filtros', 'danger'); return; }
      exportVetsCSV(current);
      toast(`Descargando ${current.length} ${current.length === 1 ? 'veterinaria' : 'veterinarias'}`);
    };
    await load();
  },

  async ficha(el, id) {
    const v = await api('veterinarias.php', { params: { id } });
    const dias = daysAgo(v.ultima_visita);
    el.innerHTML = `
      <div class="page-head">
        <div><a href="#fichas" class="muted small">← Veterinarias</a><h1>${esc(v.nombre)}</h1>
          <div class="row">${zonaChip(v.zona, v.zona_color)} ${pill(L.estado_vet[v.estado], v.estado === 'activo' ? 'ok' : v.estado === 'perdido' ? 'danger' : 'info')}
            <span class="cat cat-${v.categoria}">${v.categoria}</span> ${pill(L.establecimiento[v.establecimiento] || 'Veterinaria', 'info')} <span class="muted small">${esc(L.tipo_vet[v.tipo])}</span></div></div>
        <div class="row">
          <button class="btn primary" id="regVisit">✅ Registrar visita</button>
          <button class="btn" id="schedVisit">📅 Programar</button>
          <button class="btn" id="editVet">✏️ Editar</button>
          <button class="btn danger ghost" id="delVet">🗑️</button>
        </div>
      </div>
      <div class="grid-ficha">
        <section class="card">
          <h2>Datos</h2>
          <dl class="kv">
            <dt>Dirección</dt><dd>${esc(v.direccion || '—')} ${v.localidad ? `<span class="muted">(${esc(v.localidad)})</span>` : ''}</dd>
            <dt>Teléfono</dt><dd>${v.telefono ? `<a href="tel:${esc(v.telefono)}">${esc(v.telefono)}</a>` : '—'}</dd>
            ${v.whatsapp ? `<dt>WhatsApp</dt><dd><a target="_blank" rel="noopener" href="https://wa.me/${esc(v.whatsapp.replace(/\D/g, ''))}">${esc(v.whatsapp)}</a></dd>` : ''}
            ${v.email ? `<dt>Email</dt><dd><a href="mailto:${esc(v.email)}">${esc(v.email)}</a></dd>` : ''}
            ${v.web ? `<dt>Web</dt><dd><a target="_blank" rel="noopener" href="${esc(v.web)}">${esc(v.web)}</a></dd>` : ''}
            <dt>Contacto</dt><dd>${esc(v.contacto_nombre || '—')} ${v.contacto_cargo ? `· ${esc(v.contacto_cargo)}` : ''}
              ${v.contacto_tel ? `<br><a href="tel:${esc(v.contacto_tel)}">${esc(v.contacto_tel)}</a>` : ''} ${v.contacto_email ? `<br>${esc(v.contacto_email)}` : ''}</dd>
            <dt>Mejor horario</dt><dd>${esc(v.mejor_horario || '—')}</dd>
            <dt>Veterinarios</dt><dd>${esc(v.cant_veterinarios ?? '—')}</dd>
            <dt>Le compra a</dt><dd>${esc(v.distribuidor || '—')}</dd>
            <dt>Frecuencia</dt><dd>cada ${v.frecuencia_dias} días</dd>
            <dt>Visitador</dt><dd>${esc(v.visitador || '—')}</dd>
            ${v.rating ? `<dt>Google</dt><dd>⭐ ${v.rating} (${v.cant_resenas || 0})</dd>` : ''}
          </dl>
          ${v.horarios ? `<details><summary>Horarios</summary><pre class="hours">${esc(v.horarios)}</pre></details>` : ''}
          ${v.notas ? `<h3 class="mt">Notas</h3><p class="pre">${esc(v.notas)}</p>` : ''}
          <div class="row mt">
            ${v.lat ? `<a class="btn small" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${v.lat},${v.lng}">Cómo llegar</a>` : ''}
            ${v.lat ? `<a class="btn small" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${v.lat},${v.lng}">Ver en el mapa</a>` : ''}
          </div>
        </section>
        <section class="card">
          <h2>Seguimiento</h2>
          <div class="stats small-stats">
            <div class="stat"><b>${v.total_visitas}</b><span>Visitas</span></div>
            <div class="stat"><b>${v.ultima_visita ? dias + ' d' : '—'}</b><span>Desde la última</span></div>
            <div class="stat"><b>${v.proxima_visita ? fmtDate(v.proxima_visita) : '—'}</b><span>Próxima</span></div>
          </div>
          <h3 class="mt">Historial de visitas</h3>
          <div class="timeline">${v.visitas.length ? v.visitas.map(vi => this.visitCard(vi)).join('') : '<p class="muted">Todavía no hay visitas.</p>'}</div>
        </section>
      </div>`;
    el.querySelector('#regVisit').onclick = () => Forms.visita({ veterinaria_id: v.id, estado: 'realizada', fecha: toInputDT() });
    el.querySelector('#schedVisit').onclick = () => Forms.visita({ veterinaria_id: v.id, estado: 'programada' });
    el.querySelector('#editVet').onclick = () => Forms.vet(v, () => App.route());
    el.querySelector('#delVet').onclick = async () => {
      if (!confirm(`¿Eliminar la ficha de "${v.nombre}" y todas sus visitas?`)) return;
      await api('veterinarias.php?id=' + v.id, { method: 'DELETE' });
      toast('Ficha eliminada'); location.hash = 'fichas';
    };
    el.querySelectorAll('[data-visita]').forEach(b => (b.onclick = async () => Forms.visita(await api('visitas.php', { params: { id: b.dataset.visita } }))));
  },

  visitCard(vi) {
    return `<article class="visit ${vi.estado}">
      <div class="visit-head"><b>${fmtDateTime(vi.fecha)}</b> ${estadoVisitaPill(vi.estado)} ${resultadoPill(vi.resultado)}
        <span class="muted small">${esc(L.tipo_visita[vi.tipo])}</span>
        <button class="btn small ghost" data-visita="${vi.id}">${vi.estado === 'programada' ? 'Cargar resultado' : 'Editar'}</button></div>
      ${vi.objetivo ? `<div><span class="muted">Objetivo:</span> ${esc(vi.objetivo)}</div>` : ''}
      ${vi.motivo_no_realizada ? `<div><span class="muted">Motivo:</span> ${esc(vi.motivo_no_realizada)}</div>` : ''}
      ${vi.atendido_por ? `<div><span class="muted">Atendió:</span> ${esc(vi.atendido_por)} ${vi.cargo_atendido ? '· ' + esc(vi.cargo_atendido) : ''}</div>` : ''}
      ${vi.interes ? `<div><span class="muted">Interés:</span> ${'★'.repeat(vi.interes)}${'☆'.repeat(5 - vi.interes)}</div>` : ''}
      ${vi.drogas?.length ? `<div class="drug-tags">${vi.drogas.map(d => `<span class="pill ${d.accion === 'aceptada' ? 'ok' : d.accion === 'rechazada' ? 'danger' : ''}">💊 ${esc(d.nombre_comercial)}: ${esc(L.accion_droga[d.accion])}${d.cantidad ? ' ×' + d.cantidad : ''}</span>`).join('')}</div>` : ''}
      ${vi.comentarios ? `<p class="pre">${esc(vi.comentarios)}</p>` : ''}
      ${vi.objeciones ? `<div><span class="muted">Objeciones:</span> ${esc(vi.objeciones)}</div>` : ''}
      ${vi.competencia ? `<div><span class="muted">Usa de la competencia:</span> ${esc(vi.competencia)}</div>` : ''}
      ${vi.muestras_entregadas ? `<div><span class="muted">Muestras:</span> ${esc(vi.muestras_entregadas)}</div>` : ''}
      ${vi.material_entregado ? `<div><span class="muted">Material:</span> ${esc(vi.material_entregado)}</div>` : ''}
      ${+vi.pedido_realizado ? `<div>🧾 <b>Pedido</b> ${money(vi.monto_pedido)}</div>` : ''}
      ${vi.proximo_paso ? `<div><span class="muted">Próximo paso:</span> ${esc(vi.proximo_paso)} ${vi.fecha_seguimiento ? '(' + fmtDate(vi.fecha_seguimiento) + ')' : ''}</div>` : ''}
    </article>`;
  },

  /* ======================= AGENDA ======================= */
  async agenda(el, start) {
    const base = start ? parseDT(start + 'T00:00') : new Date();
    base.setHours(0, 0, 0, 0);
    const end = new Date(base); end.setDate(end.getDate() + 6);
    const rows = await api('visitas.php', { params: { desde: toISODate(base), hasta: toISODate(end) } });
    const prev = new Date(base); prev.setDate(prev.getDate() - 7);
    const next = new Date(base); next.setDate(next.getDate() + 7);
    const days = [];
    for (let i = 0; i < 7; i++) { const d = new Date(base); d.setDate(d.getDate() + i); days.push(d); }
    const today = toISODate(new Date());
    const tom = new Date(); tom.setDate(tom.getDate() + 1);

    el.innerHTML = `
      <div class="page-head"><h1>Agenda</h1>
        <div class="row">
          <a class="btn small" href="#agenda/${toISODate(prev)}">← Semana anterior</a>
          <a class="btn small" href="#agenda">Hoy</a>
          <a class="btn small" href="#agenda/${toISODate(next)}">Semana siguiente →</a>
          <button class="btn primary" id="newVisit">＋ Programar visita</button>
        </div></div>
      <div class="agenda">${days.map(d => {
        const key = toISODate(d);
        const items = rows.filter(r => r.fecha.slice(0, 10) === key);
        const pend = items.filter(r => r.estado === 'programada' && r.lat);
        const route = pend.length ? this.routeUrl(pend) : null;
        return `<section class="card day ${key === today ? 'today' : ''}">
          <div class="day-head"><h3>${d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}
            ${key === today ? pill('Hoy', 'info') : key === toISODate(tom) ? pill('Mañana', 'warn') : ''}</h3>
            ${route ? `<a class="btn small" target="_blank" rel="noopener" href="${route}">🚗 Recorrido (${pend.length})</a>` : ''}</div>
          ${items.length ? items.map(r => `<div class="agenda-item ${r.estado}">
              <div class="time">${fmtTime(r.fecha)}</div>
              <div class="grow"><a href="#ficha/${r.veterinaria_id}"><b>${esc(r.veterinaria)}</b></a> ${zonaChip(r.zona, r.zona_color)} ${estadoVisitaPill(r.estado)} ${resultadoPill(r.resultado)}
                <div class="muted small">${esc(r.direccion || '')}${r.objetivo ? ' · ' + esc(r.objetivo) : ''}</div></div>
              <button class="btn small" data-visita="${r.id}">${r.estado === 'programada' ? 'Cargar resultado' : 'Ver'}</button>
            </div>`).join('') : '<p class="muted small">Sin visitas.</p>'}
        </section>`;
      }).join('')}</div>`;
    el.querySelector('#newVisit').onclick = () => Forms.visita({ estado: 'programada' });
    el.querySelectorAll('[data-visita]').forEach(b => (b.onclick = async () => {
      const vi = await api('visitas.php', { params: { id: b.dataset.visita } });
      if (vi.estado === 'programada') vi.estado = 'realizada';
      Forms.visita(vi);
    }));
  },

  /** Link de Google Maps con el recorrido del día (sin costo de API). */
  routeUrl(items) {
    const pts = items.map(r => `${r.lat},${r.lng}`);
    const dest = pts[pts.length - 1];
    const way = pts.slice(0, -1).join('|');
    return `https://www.google.com/maps/dir/?api=1&destination=${dest}${way ? '&waypoints=' + encodeURIComponent(way) : ''}&travelmode=driving`;
  },

  /* ======================= ALERTAS ======================= */
  async alertas(el) {
    const a = await api('alertas.php');
    const section = (title, icon, items, render, empty) => `
      <section class="card"><h2>${icon} ${title} <span class="pill ${items.length ? 'danger' : ''}">${items.length}</span></h2>
      ${items.length ? `<ul class="alert-list">${items.map(render).join('')}</ul>` : `<p class="muted">${empty}</p>`}</section>`;
    const cuando = v => +v.dias === 0 ? `hoy ${fmtTime(v.fecha)}` : +v.dias === 1 ? `ayer ${fmtTime(v.fecha)}` : `${fmtDateTime(v.fecha)} · hace ${v.dias} días`;
    el.innerHTML = `
      <div class="page-head"><h1>Alertas</h1></div>
      <section class="card pending-card"><h2>📝 Agendadas sin registrar <span class="pill ${a.sin_registrar.length ? 'danger' : 'ok'}">${a.sin_registrar.length}</span></h2>
        ${a.sin_registrar.length ? `<p class="muted small">Ya llegó el día de estas visitas. Registrá cómo te fue, o marcá que no se hizo o reprogramala.</p>
        <ul class="alert-list">${a.sin_registrar.map(v => `<li>
            <b>${cuando(v)}</b> · <a href="#ficha/${v.veterinaria_id}"><b>${esc(v.veterinaria)}</b></a> ${zonaChip(v.zona, v.zona_color)}
            ${v.objetivo || v.direccion ? `<div class="muted small">${esc(v.objetivo || v.direccion)}</div>` : ''}
            <div class="row mt-s"><button class="btn small primary" data-cargar="${v.id}" data-estado="realizada">✅ Registrar visita</button>
              <button class="btn small" data-cargar="${v.id}" data-estado="no_realizada">No se hizo</button>
              <button class="btn small ghost" data-cargar="${v.id}" data-estado="programada">📅 Reprogramar</button></div></li>`).join('')}</ul>`
        : '<p class="muted">Todas las visitas agendadas que ya pasaron están registradas 🎉</p>'}</section>
      <div class="grid2 mt">
        ${section('Hoy más tarde', '⏰', a.hoy, v => `<li><b>${fmtTime(v.fecha)}</b> <a href="#ficha/${v.veterinaria_id}">${esc(v.veterinaria)}</a> ${zonaChip(v.zona, v.zona_color)} <button class="btn small" data-cargar="${v.id}" data-estado="realizada">Registrar</button><div class="muted small">${esc(v.objetivo || v.direccion || '')}</div></li>`, 'No te queda nada agendado para hoy.')}
        ${section('Mañana tenés que visitar', '📅', a.manana, v => `<li><b>${fmtTime(v.fecha)}</b> <a href="#ficha/${v.veterinaria_id}">${esc(v.veterinaria)}</a> ${zonaChip(v.zona, v.zona_color)}<div class="muted small">${esc(v.objetivo || v.direccion || '')}</div></li>`, 'Nada agendado para mañana.')}
        ${section('Seguimientos: ¿qué pasó?', '🔁', a.seguimiento, v => `<li>
            Visitaste <a href="#ficha/${v.veterinaria_id}"><b>${esc(v.veterinaria)}</b></a> hace <b>${v.dias} días</b> ${resultadoPill(v.resultado)}
            ${v.proximo_paso ? `<div class="small">Próximo paso: ${esc(v.proximo_paso)}</div>` : ''}
            <div class="row mt-s"><button class="btn small primary" data-nueva="${v.veterinaria_id}">Registrar novedad</button>
              <button class="btn small" data-prog="${v.veterinaria_id}">Programar visita</button>
              <button class="btn small ghost" data-resolver="${v.id}">Marcar resuelto</button></div></li>`, `Sin seguimientos pendientes (regla: ${a.dias_seguimiento} días).`)}
        ${section('Hace mucho que no las visitás', '🕒', a.frecuencia, v => `<li><a href="#ficha/${v.veterinaria_id}"><b>${esc(v.veterinaria)}</b></a> <span class="cat cat-${v.categoria}">${v.categoria}</span> ${zonaChip(v.zona, v.zona_color)}
            <div class="small muted">${v.ultima ? `Última visita hace ${v.dias} días` : `Nunca visitada (cargada hace ${v.dias} días)`} · objetivo cada ${v.frecuencia_dias}</div>
            <button class="btn small mt-s" data-prog="${v.veterinaria_id}">Programar visita</button></li>`, 'Todas dentro de su frecuencia.')}
      </div>`;
    el.querySelectorAll('[data-cargar]').forEach(b => (b.onclick = async () => {
      const vi = await api('visitas.php', { params: { id: b.dataset.cargar } });
      vi.estado = b.dataset.estado || 'realizada';
      Forms.visita(vi);
    }));
    el.querySelectorAll('[data-nueva]').forEach(b => (b.onclick = () => Forms.visita({ veterinaria_id: b.dataset.nueva, estado: 'realizada', fecha: toInputDT(), tipo: 'telefonica' })));
    el.querySelectorAll('[data-prog]').forEach(b => (b.onclick = () => Forms.visita({ veterinaria_id: b.dataset.prog, estado: 'programada' })));
    el.querySelectorAll('[data-resolver]').forEach(b => (b.onclick = async () => {
      await api('visitas.php?id=' + b.dataset.resolver, { method: 'PUT', body: { seguimiento_resuelto: 1 } });
      toast('Seguimiento marcado como resuelto'); App.route(); App.refreshAlerts();
    }));
  },

  /* ======================= DROGAS ======================= */
  async drogas(el) {
    const admin = App.state.usuario.rol === 'admin';
    el.innerHTML = `
      <div class="page-head"><h1>Drogas y productos</h1>${admin ? '<button class="btn primary" id="newDrug">＋ Nueva droga</button>' : ''}</div>
      <form class="filters card" id="dfilters"><input name="q" placeholder="Buscar por nombre, principio activo, especie, indicación…">
        ${admin ? '<label class="inline"><input type="checkbox" name="todas"> Incluir inactivas</label>' : ''}</form>
      <div class="drug-grid mt" id="dgrid"></div>`;
    const form = el.querySelector('#dfilters');
    const load = async () => {
      const f = formData(form); if (!f.todas) delete f.todas;
      const rows = await api('drogas.php', { params: f });
      el.querySelector('#dgrid').innerHTML = rows.length ? rows.map(d => `
        <article class="card drug ${+d.activo ? '' : 'inactive'}" data-id="${d.id}">
          <div class="muted small">${esc(d.categoria || '')}</div>
          <h3>${esc(d.nombre_comercial)}</h3>
          <div><b>${esc(d.principio_activo)}</b></div>
          <div class="small">${esc(d.especies || '')} ${d.presentacion ? '· ' + esc(d.presentacion) : ''}</div>
          <p class="small clamp">${esc(d.indicaciones || '')}</p>
          ${d.precio_referencia ? `<div class="small"><b>${money(d.precio_referencia)}</b></div>` : ''}
        </article>`).join('') : '<p class="muted">No hay drogas cargadas con ese filtro.</p>';
      el.querySelectorAll('.drug').forEach(c => (c.onclick = () => this.drogaDetalle(c.dataset.id)));
    };
    let t; form.addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 250); });
    form.addEventListener('submit', e => e.preventDefault());
    if (admin) el.querySelector('#newDrug').onclick = () => Forms.droga({}, () => { loadDrogas(true); load(); });
    await load();
  },

  async drogaDetalle(id) {
    const d = await api('drogas.php', { params: { id } });
    const s = d.estadisticas || {};
    const block = (t, v) => v ? `<section class="drug-sec"><h4>${t}</h4><p class="pre">${esc(v)}</p></section>` : '';
    const body = openModal(d.nombre_comercial, `
      <div class="drug-detail">
        <p class="lead"><b>${esc(d.principio_activo)}</b> · ${esc(d.laboratorio || '')}</p>
        <div class="row">${d.categoria ? pill(d.categoria, 'info') : ''} ${d.especies ? pill(d.especies) : ''} ${d.via ? pill(d.via) : ''}</div>
        ${block('Presentación', d.presentacion)}
        ${block('💬 Argumentos de venta', d.argumentos_venta)}
        ${block('Indicaciones', d.indicaciones)}
        ${block('Dosis', d.dosis)}
        ${block('Contraindicaciones', d.contraindicaciones)}
        ${block('Efectos adversos', d.efectos_adversos)}
        ${block('Período de retiro', d.periodo_retiro)}
        ${block('Competidores', d.competidores)}
        ${d.precio_referencia ? `<p><b>Precio de referencia:</b> ${money(d.precio_referencia)}</p>` : ''}
        ${d.ficha_url ? `<p><a class="btn small" target="_blank" rel="noopener" href="${esc(d.ficha_url)}">📄 Prospecto / ficha técnica</a></p>` : ''}
        <p class="muted small">En visitas: ${s.presentada || 0} presentada · ${s.propuesta || 0} propuesta · ${s.aceptada || 0} aceptada · ${s.rechazada || 0} rechazada · ${s.muestra || 0} muestras</p>
        ${App.state.usuario.rol === 'admin' ? '<div class="row"><button class="btn" id="editDrug">✏️ Editar</button><button class="btn danger ghost" id="delDrug">🗑️ Eliminar</button></div>' : ''}
      </div>`, { wide: true });
    if (App.state.usuario.rol === 'admin') {
      body.querySelector('#editDrug').onclick = () => Forms.droga(d, () => { loadDrogas(true); App.route(); });
      body.querySelector('#delDrug').onclick = async () => {
        if (!confirm('¿Eliminar esta droga? Se borra también de los registros de visitas. Si solo querés ocultarla, editala y desmarcá "Activa".')) return;
        await api('drogas.php?id=' + d.id, { method: 'DELETE' }); closeModal(); loadDrogas(true); App.route();
      };
    }
  },

  /* ======================= AJUSTES ======================= */
  async ajustes(el) {
    const admin = App.state.usuario.rol === 'admin';
    el.innerHTML = `
      <div class="page-head"><h1>Ajustes</h1></div>
      <div class="grid2">
        <section class="card"><h2>Cambiar mi contraseña</h2>
          <form id="pwForm" class="stack"><label>Actual<input type="password" name="actual" required></label>
          <label>Nueva<input type="password" name="nueva" minlength="6" required></label><button class="btn primary">Guardar</button></form></section>
        ${admin ? `
        <section class="card"><h2>Búsqueda con Google</h2>
          <p class="muted small">Con una API key de Google, la búsqueda del mapa trae teléfono, web, horarios y calificación como en Google Maps.
            El sistema corta solo antes del cupo gratis mensual de Google, así que no se cobra nada.</p>
          <div id="gpEstado" class="muted small">Cargando…</div>
          <form id="gpForm" class="stack mt"><label>API key<input name="key" placeholder="AIza…" autocomplete="off"></label>
            <div class="row"><button class="btn primary">Guardar key</button><button type="button" class="btn" id="gpBorrar">Quitar key</button></div></form></section>
        <section class="card"><h2>Zonas</h2>
          <div class="legend">${App.state.zonas.map(z => `<span><i style="background:${esc(z.color)}"></i>${esc(z.nombre)}</span>`).join('')}</div>
          <form id="zonaForm" class="row mt"><input name="nombre" placeholder="Nueva zona (ej: Centro)" required><input type="color" name="color" value="#7c3aed"><button class="btn">Agregar</button></form></section>
        <section class="card"><h2>Usuarios</h2>
          <table class="table">${App.state.usuarios.map(u => `<tr><td>${esc(u.nombre)}</td><td class="small">${esc(u.email)}</td><td>${esc(u.rol)}</td></tr>`).join('')}</table>
          <form id="userForm" class="stack mt"><div class="grid2"><input name="nombre" placeholder="Nombre" required><input type="email" name="email" placeholder="Email" required></div>
          <div class="grid2"><input type="password" name="password" placeholder="Contraseña (mín. 6)" minlength="6" required>
          <select name="rol"><option value="visitador">Visitador</option><option value="admin">Administrador</option></select></div>
          <button class="btn">Crear usuario</button></form></section>` : ''}
      </div>`;
    el.querySelector('#pwForm').onsubmit = async ev => {
      ev.preventDefault();
      try { await api('catalogos.php?accion=password', { method: 'POST', body: formData(ev.target) }); toast('Contraseña actualizada'); ev.target.reset(); }
      catch (e) { toast(e.message, 'danger'); }
    };
    if (admin) {
      const gpEstado = async () => {
        const box = el.querySelector('#gpEstado');
        try {
          const st = await api('places.php', { params: { accion: 'estado' } });
          const b = st.uso.busqueda, d = st.uso.detalle;
          box.innerHTML = st.activo
            ? `✅ Activa (key ${esc(st.key)}).<br>Este mes: ${b.mes} de ${b.tope_mes} búsquedas y ${d.mes} de ${d.tope_mes} fichas abiertas. Hoy: ${b.hoy}/${b.tope_dia} y ${d.hoy}/${d.tope_dia}.`
            : 'Sin key: se usa el mapa gratuito (OpenStreetMap).';
        } catch (e) { box.textContent = e.message; }
      };
      gpEstado();
      const gpGuardar = async key => {
        if (key) await GPlaces.probarKey(key);
        await api('places.php?accion=key', { method: 'POST', body: { key } });
        GPlaces.limpiarCache();
        await App.loadCatalogos();
        gpEstado();
      };
      el.querySelector('#gpForm').onsubmit = async ev => {
        ev.preventDefault();
        const key = ev.target.key.value.trim();
        if (!key) return toast('Pegá la key', 'danger');
        try { toast('Probando la key con Google…'); await gpGuardar(key); ev.target.reset(); toast('Key guardada: la búsqueda ya usa Google'); }
        catch (e) { toast(e.message, 'danger'); }
      };
      el.querySelector('#gpBorrar').onclick = async () => {
        try { await gpGuardar(''); toast('Key quitada: se usa el mapa gratuito'); } catch (e) { toast(e.message, 'danger'); }
      };
      el.querySelector('#zonaForm').onsubmit = async ev => {
        ev.preventDefault();
        try { await api('catalogos.php?accion=zona', { method: 'POST', body: formData(ev.target) }); await App.loadCatalogos(); App.route(); toast('Zona agregada'); }
        catch (e) { toast(e.message, 'danger'); }
      };
      el.querySelector('#userForm').onsubmit = async ev => {
        ev.preventDefault();
        try { await api('catalogos.php?accion=usuario', { method: 'POST', body: formData(ev.target) }); await App.loadCatalogos(); App.route(); toast('Usuario creado'); }
        catch (e) { toast(e.message, 'danger'); }
      };
    }
  },
};
