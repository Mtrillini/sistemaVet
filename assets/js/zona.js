/* Buscar por zona: elegir una zona, buscar todas las veterinarias, clínicas y hospitales veterinarios
 * de sus localidades/barrios, verlas en una lista y guardarlas como fichas con su tipo.
 *  - Con API key de Google (Ajustes): Google Places desde el navegador, 4 localidades a la vez (respeta los topes gratis).
 *  - Sin key o con el tope alcanzado: OpenStreetMap (Overpass), gratis, dentro del límite de cada localidad.
 */
'use strict';

/** Veterinaria / clínica / hospital según el nombre (se puede cambiar en la lista antes de guardar). */
function establecimientoDe(nombre) {
  const n = (nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/hospital|24 ?h|guardia/.test(n)) return 'hospital';
  if (/clinica|policlin|centro (medico )?veterinario|sanatorio/.test(n)) return 'clinica';
  return 'veterinaria';
}
const sinTildes = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const ZonaView = {
  results: [],     // [{key, place_id, nombre, ..., establecimiento, _loc, _fuera, _guardada, _sel}]
  running: false,
  cancel: false,

  zona() { return App.state.zonas.find(z => String(z.id) === this.zonaId); },
  locs(z) { return String(z?.localidades || '').split('\n').map(s => s.trim()).filter(Boolean); },

  async render(el) {
    const google = !!App.state.mapa?.google;
    const admin = App.state.usuario.rol === 'admin';
    this.zonaId = this.zonaId || String((App.state.zonas.find(z => this.locs(z).length) || App.state.zonas[0] || {}).id || '');
    el.innerHTML = `
      <div class="page-head"><h1>Buscar por zona</h1><a class="btn ghost" href="#mapa">🗺️ Ver mapa</a></div>
      <section class="card">
        <div class="zona-top">
          <label>Zona<select id="zSel">${zonaOptions(this.zonaId, 'Elegir zona…')}</select></label>
          <label>Buscar con<select id="zFuente">
            ${google ? '<option value="google">Google (más completo)</option>' : ''}
            <option value="osm">OpenStreetMap (gratis)</option></select></label>
          <div class="zona-actions">
            <button class="btn primary" id="zBuscar">🔎 Buscar veterinarias de la zona</button>
            <button class="btn hidden" id="zCancelar">Detener</button>
          </div>
        </div>
        <div id="zLocs" class="mt"></div>
        <div id="zEstado" class="muted small mt"></div>
      </section>
      <div id="zRes" class="mt"></div>`;
    el.querySelector('#zSel').onchange = e => { this.zonaId = e.target.value; this.results = []; el.querySelector('#zEstado').textContent = ''; this.renderLocs(el, admin); this.renderResults(el); };
    el.querySelector('#zBuscar').onclick = () => this.buscar(el);
    el.querySelector('#zCancelar').onclick = () => { this.cancel = true; };
    this.renderLocs(el, admin);
    this.renderResults(el);
    this.estadoGoogle(el);
  },

  async estadoGoogle(el) {
    if (!App.state.mapa?.google) return;
    try {
      const st = await api('places.php', { params: { accion: 'estado' } });
      const b = st.uso.busqueda;
      this.cupo = Math.min(b.tope_dia - b.hoy, b.tope_mes - b.mes);
      const box = el.querySelector('#zCupo');
      if (box) box.textContent = `Google: quedan ${this.cupo} búsquedas gratis hoy (cada localidad usa 1 a 3).`;
    } catch (e) { /* sin estado */ }
  },

  renderLocs(el, admin) {
    const box = el.querySelector('#zLocs');
    const z = this.zona();
    if (!z) { box.innerHTML = '<p class="muted">Elegí una zona.</p>'; return; }
    const locs = this.locs(z);
    box.innerHTML = `
      <div class="row between"><b>Localidades y barrios de ${esc(z.nombre)} (${locs.length})</b>
        <span class="row">${locs.length ? '<button class="btn small ghost" id="zTodas">Marcar todas</button><button class="btn small ghost" id="zNinguna">Ninguna</button>' : ''}
        ${admin ? '<button class="btn small" id="zEditar">✏️ Editar lista</button>' : ''}</span></div>
      ${locs.length ? `<div class="loc-chips">${locs.map(l => `<label class="loc-chip"><input type="checkbox" value="${esc(l)}" checked> ${esc(l)}</label>`).join('')}</div>`
        : `<p class="muted">Esta zona todavía no tiene localidades cargadas. ${admin ? 'Tocá <b>Editar lista</b> y escribí una por línea (ej: “La Plata”).' : 'Pedile al administrador que las cargue.'}</p>`}
      <div id="zCupo" class="muted small"></div>`;
    box.querySelector('#zTodas')?.addEventListener('click', () => box.querySelectorAll('.loc-chip input').forEach(i => (i.checked = true)));
    box.querySelector('#zNinguna')?.addEventListener('click', () => box.querySelectorAll('.loc-chip input').forEach(i => (i.checked = false)));
    box.querySelector('#zEditar')?.addEventListener('click', () => {
      const body = openModal('Localidades de ' + z.nombre, `
        <form id="locForm" class="stack">
          <p class="muted small">Una por línea. Usá el nombre del partido o del barrio como figura en el mapa (ej: “San Isidro”, “Villa Urquiza”).</p>
          <textarea name="localidades" rows="14">${esc(locs.join('\n'))}</textarea>
          <div class="row end"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn primary">Guardar</button></div>
        </form>`);
      body.querySelector('#locForm').onsubmit = async ev => {
        ev.preventDefault();
        try {
          await api('catalogos.php?accion=localidades', { method: 'POST', body: { zona_id: z.id, localidades: ev.target.localidades.value } });
          await App.loadCatalogos();
          closeModal(); toast('Lista guardada');
          this.renderLocs(el, admin);
          this.estadoGoogle(el);
        } catch (e) { toast(e.message, 'danger'); }
      };
    });
    if (this.cupo != null) this.estadoGoogle(el);
  },

  /* ---------- Búsqueda ---------- */

  async buscar(el) {
    if (this.running) return;
    const z = this.zona();
    if (!z) return toast('Elegí una zona', 'danger');
    const locs = [...el.querySelectorAll('.loc-chip input:checked')].map(i => i.value);
    if (!locs.length) return toast('Marcá al menos una localidad', 'danger');
    let fuente = el.querySelector('#zFuente').value;
    const estado = el.querySelector('#zEstado');
    const btn = el.querySelector('#zBuscar'), stop = el.querySelector('#zCancelar');
    this.running = true; this.cancel = false;
    btn.disabled = true; stop.classList.remove('hidden');
    this.results = [];
    await this.cargarGuardadas();
    const fallos = [];
    let hechas = 0;
    const t0 = Date.now();
    const pintar = () => {
      estado.innerHTML = `<span class="spinner"></span> Buscando en ${locs.length} localidades (${hechas} listas)… ${this.results.length} encontradas hasta ahora.`;
    };
    const porLocalidad = async loc => {
      if (this.cancel) return;
      try {
        if (fuente === 'google') {
          try { await this.buscarGoogle(loc); }
          catch (e) {
            if (!e.tope) throw e;
            if (fuente === 'google') {
              toast(e.message + ' Sigo con OpenStreetMap.', 'danger');
              fuente = 'osm'; el.querySelector('#zFuente').value = 'osm';
            }
            await this.buscarOsm(loc);
          }
        } else await this.buscarOsm(loc);
      } catch (e) { fallos.push(`${loc} (${e.message})`); }
      hechas++;
      pintar();
      this.renderResults(el);
    };
    pintar();
    try {
      // Google contesta rápido y no carga el hosting: 4 localidades a la vez.
      // OpenStreetMap (Overpass) limita pedidos simultáneos: de a una.
      await enParalelo(locs, fuente === 'google' ? 4 : 1, porLocalidad);
    } finally {
      this.running = false;
      btn.disabled = false; stop.classList.add('hidden');
    }
    const seg = Math.round((Date.now() - t0) / 1000);
    const enZona = this.results.filter(r => !r._fuera);
    const nuevas = enZona.filter(r => !r._guardada).length;
    estado.innerHTML = `${this.cancel ? 'Búsqueda detenida. ' : 'Listo. '}<b>${enZona.length}</b> encontradas en ${esc(z.nombre)} (${seg} s), <b>${nuevas}</b> sin guardar todavía.`
      + (fallos.length ? `<br><span class="danger-text">No se pudo buscar en: ${esc(fallos.join(', '))}. Probá de nuevo esas en un rato.</span>` : '');
    this.renderResults(el);
    this.estadoGoogle(el);
  },

  async cargarGuardadas() {
    const rows = await api('veterinarias.php');
    this.guardadas = rows;
    this.guardadasPorPlace = Object.fromEntries(rows.filter(v => v.place_id).map(v => [v.place_id, v]));
  },

  /** ¿Ya hay una ficha con ese place_id, o con el mismo nombre a menos de 150 m? */
  yaGuardada(r) {
    if (this.guardadasPorPlace[r.place_id]) return this.guardadasPorPlace[r.place_id];
    const n = sinTildes(r.nombre);
    return this.guardadas.find(v => v.lat && sinTildes(v.nombre) === n && distM(+v.lat, +v.lng, r.lat, r.lng) < 150) || null;
  },

  agregar(r, loc) {
    const dup = this.results.find(x => x.place_id === r.place_id
      || (sinTildes(x.nombre) === sinTildes(r.nombre) && distM(x.lat, x.lng, r.lat, r.lng) < 80));
    if (dup) { if (dup._fuera && !r._fuera) { dup._fuera = false; dup._loc = loc; dup._sel = !dup._guardada; } return; }
    const g = this.yaGuardada(r);
    this.results.push({ ...r, establecimiento: establecimientoDe(r.nombre), _loc: loc, _guardada: g, _sel: !g && !r._fuera });
  },

  async buscarGoogle(loc) {
    let page = '';
    for (let n = 0; n < 3 && !this.cancel; n++) {
      const res = await GPlaces.zona(loc, page);
      // Cuenta como de la zona si cae en cualquiera de sus localidades (Google a veces trae de al lado).
      const deLaZona = new Set([loc, ...this.locs(this.zona())].map(x => sinTildes(x).replace(/^partido de /, '')));
      for (const it of res.items) {
        const dentro = (it.lugares || []).some(x => deLaZona.has(sinTildes(x).replace(/^partido de /, '')));
        this.agregar({
          place_id: it.id, nombre: it.nombre, direccion: it.calle || it.direccion, localidad: it.barrio || loc,
          telefono: '', whatsapp: '', email: '', web: '', google_url: it.google_url || '', horarios: '',
          lat: +it.lat, lng: +it.lng, _fuera: !dentro, _donde: it.partido || it.barrio,
        }, loc);
      }
      if (!res.next || res.items.length < 20) break;
      page = res.next;
    }
  },

  async buscarOsm(loc) {
    // Límite administrativo de la localidad (partido de Buenos Aires o barrio de CABA), tolerante a tildes.
    const rx = loc.replace(/^partido de /i, '').replace(/["\\]/g, '').replace(/[.*+?^${}()|[\]]/g, '.')
      .replace(/[aá]/gi, '[aá]').replace(/[eé]/gi, '[eé]').replace(/[ií]/gi, '[ií]').replace(/[oó]/gi, '[oó]').replace(/[uúü]/gi, '[uúü]');
    const q = `[out:json][timeout:30];
      area["ISO3166-2"~"^AR-(B|C)$"]->.p;
      rel(area.p)["boundary"="administrative"]["name"~"^(Partido de )?${rx}$",i];
      map_to_area->.a;
      nwr["amenity"="veterinary"](area.a);
      out center tags 400;
      .a out ids;`;
    const els = await MapView.overpass(q.replace(/\s*\n\s*/g, ''));
    if (!els.some(e => e.type === 'area')) {
      // No se encontró el límite en el mapa: respaldo por nombre (encuentra menos).
      const res = await MapView.nominatim('search', { q: `veterinaria, ${loc}, Buenos Aires, Argentina`, limit: 50, addressdetails: 1 });
      const vets = res.filter(r => r.type === 'veterinary');
      if (!vets.length) throw new Error('no la encontré en el mapa; revisá cómo está escrita');
      for (const r of vets) {
        const a = r.address || {};
        this.agregar(MapView.fromOsm({ type: r.osm_type, id: r.osm_id, lat: +r.lat, lon: +r.lon,
          tags: { name: r.name, 'addr:street': a.road, 'addr:housenumber': a.house_number, 'addr:suburb': a.suburb || a.neighbourhood || loc } }), loc);
      }
      return;
    }
    for (const e of els) {
      if (e.type === 'area' || !(e.tags && (e.lat ?? e.center?.lat) != null)) continue;
      const d = MapView.fromOsm(e);
      if (!d.localidad) d.localidad = loc;
      delete d._rubro;
      this.agregar(d, loc);
    }
  },

  /* ---------- Lista ---------- */

  renderResults(el) {
    const box = el.querySelector('#zRes');
    if (!box) return;
    const filtro = this.filtro || '';
    // Google a veces trae veterinarias de partidos vecinos (ej. Trujui al buscar San Miguel): se ocultan salvo que se pidan.
    const fuera = this.results.filter(r => r._fuera).length;
    const base = this.verFuera ? this.results : this.results.filter(r => !r._fuera);
    const rs = base.filter(r => !filtro || (filtro === 'nuevas' ? !r._guardada : r.establecimiento === filtro));
    if (!base.length && !fuera) {
      box.innerHTML = this.running ? '' : `<div class="card muted">Elegí la zona y tocá <b>Buscar</b>. Se buscan veterinarias, clínicas y hospitales veterinarios de cada localidad marcada, y después elegís cuáles guardar en <a href="#fichas">Veterinarias</a>.</div>`;
      return;
    }
    const cuenta = k => base.filter(r => r.establecimiento === k).length;
    const sel = this.results.filter(r => r._sel && !r._guardada).length;
    box.innerHTML = `
      <div class="card">
        <div class="row between wrap">
          <div class="row wrap">
            <select id="zFiltro">
              <option value="">Todas (${base.length})</option>
              <option value="nuevas" ${filtro === 'nuevas' ? 'selected' : ''}>Sin guardar (${base.filter(r => !r._guardada).length})</option>
              ${Object.entries(L.establecimiento).map(([k, v]) => `<option value="${k}" ${filtro === k ? 'selected' : ''}>${esc(v)} (${cuenta(k)})</option>`).join('')}
            </select>
            <button class="btn small ghost" id="zSelTodas">Elegir todas</button>
            <button class="btn small ghost" id="zSelNinguna">Ninguna</button>
          </div>
          <button class="btn primary" id="zGuardar" ${sel && !this.running ? '' : 'disabled'}>💾 Guardar ${sel} en Veterinarias</button>
        </div>
        <div class="table-wrap mt"><table class="table">
          <thead><tr><th></th><th>Nombre</th><th>Tipo</th><th>Dirección</th><th>Localidad</th><th>Teléfono</th><th></th></tr></thead>
          <tbody>${rs.map(r => {
            const i = this.results.indexOf(r);
            return `<tr class="${r._guardada ? 'row-saved' : ''}">
              <td>${r._guardada ? '✅' : `<input type="checkbox" data-sel="${i}" ${r._sel ? 'checked' : ''}>`}</td>
              <td><b>${esc(r.nombre)}</b>${r._fuera ? `<div class="small warn-text">Parece de otra zona${r._donde ? ` (${esc(r._donde)})` : ''}: revisala antes de guardar</div>` : ''}
                ${r._guardada ? `<div class="small"><a href="#ficha/${r._guardada.id}">Ya guardada · ver ficha</a></div>` : ''}</td>
              <td>${r._guardada ? esc(L.establecimiento[r._guardada.establecimiento] || '') : `<select data-tipo="${i}">${optionsHTML(L.establecimiento, r.establecimiento)}</select>`}</td>
              <td class="small">${esc(r.direccion || '—')}</td>
              <td class="small">${esc(r.localidad || r._loc)}</td>
              <td class="small">${r.telefono ? `<a href="tel:${esc(r.telefono)}">${esc(r.telefono)}</a>` : '—'}</td>
              <td><a class="small" target="_blank" rel="noopener" href="${esc(r.google_url && /google\./.test(r.google_url) ? r.google_url : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.nombre)}&query_place_id=${encodeURIComponent(r.place_id || '')}`)}">Ver</a></td>
            </tr>`;
          }).join('')}</tbody></table></div>
        ${fuera ? `<p class="small mt">${this.verFuera ? `Se muestran también ${fuera} de otras zonas (marcadas en naranja).` : `Se ocultaron ${fuera} que Google trajo de partidos o barrios de otras zonas.`}
          <button class="btn small ghost" id="zVerFuera">${this.verFuera ? 'Ocultarlas' : 'Mostrarlas'}</button></p>` : ''}
        <p class="muted small mt">Se guardan como <b>Prospecto</b> en la zona elegida. Teléfono, web y horarios se completan después desde la ficha o el mapa.</p>
      </div>`;
    box.querySelector('#zVerFuera')?.addEventListener('click', () => { this.verFuera = !this.verFuera; this.renderResults(el); });
    box.querySelector('#zFiltro').onchange = e => { this.filtro = e.target.value; this.renderResults(el); };
    box.querySelector('#zSelTodas').onclick = () => { rs.forEach(r => { if (!r._guardada) r._sel = true; }); this.renderResults(el); };
    box.querySelector('#zSelNinguna').onclick = () => { rs.forEach(r => { r._sel = false; }); this.renderResults(el); };
    box.querySelectorAll('[data-sel]').forEach(c => (c.onchange = () => { this.results[c.dataset.sel]._sel = c.checked; this.renderResults(el); }));
    box.querySelectorAll('[data-tipo]').forEach(s => (s.onchange = () => { this.results[s.dataset.tipo].establecimiento = s.value; this.renderResults(el); }));
    box.querySelector('#zGuardar').onclick = () => this.guardar(el);
  },

  async guardar(el) {
    const elegidas = this.results.filter(r => r._sel && !r._guardada);
    if (!elegidas.length) return;
    const btn = el.querySelector('#zGuardar');
    btn.disabled = true; btn.textContent = 'Guardando…';
    try {
      const items = elegidas.map(r => {
        const o = {};
        for (const [k, v] of Object.entries(r)) if (!k.startsWith('_')) o[k] = v;
        return o;
      });
      const res = await api('veterinarias.php?accion=lote', { method: 'POST', body: { zona_id: this.zonaId, items } });
      toast(`Listo: ${res.creadas} guardadas en Veterinarias${res.repetidas ? ` (${res.repetidas} ya estaban)` : ''}`);
      await this.cargarGuardadas();
      for (const r of this.results) { const g = this.yaGuardada(r); if (g) { r._guardada = g; r._sel = false; } }
      this.renderResults(el);
      App.refreshAlerts();
    } catch (e) { toast(e.message, 'danger'); this.renderResults(el); }
  },
};

function distM(lat1, lng1, lat2, lng2) {
  const x = (lng2 - lng1) * Math.PI / 180 * Math.cos((lat1 + lat2) / 2 * Math.PI / 180);
  const y = (lat2 - lat1) * Math.PI / 180;
  return Math.sqrt(x * x + y * y) * 6371000;
}

Views.zona = function (el) { return ZonaView.render(el); };
