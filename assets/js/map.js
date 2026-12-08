/* Panel principal: mapa gratuito (Leaflet + OpenStreetMap), sin API key ni tarjeta.
 *  - Mapa:              teselas de OpenStreetMap.
 *  - Buscar lugares:    Nominatim (geocodificación de OSM). Máx. 1 pedido por segundo, sin autocompletado (política de uso).
 *  - Buscar veterinarias y pet shops: Overpass API (amenity=veterinary y shop=pet en OpenStreetMap).
 *  - Con API key de Google cargada en Ajustes, la búsqueda usa Google Places (api/places.php).
 *  Los datos de OSM los carga la comunidad: puede faltar alguna veterinaria. Por eso se pueden agregar a mano tocando el mapa.
 */
'use strict';

const Leaf = window.LeafletLib;

/** Resultado de Google (api/places.php) con la forma de una ficha. Los detalles se piden al tocarlo. */
const gItem = it => ({ place_id: it.id, nombre: it.nombre, direccion: it.direccion, localidad: '', telefono: '', web: '',
  google_url: '', lat: +it.lat, lng: +it.lng, horarios: '', _google: true,
  _rubro: rubroDe(it.nombre, (it.tipos || []).includes('veterinary_care'), (it.tipos || []).includes('pet_store')) });

/** Clasifica un lugar: veterinaria/clínica, hospital veterinario o pet shop. */
const RUBROS = {
  vet:      { label: 'Veterinaria', icon: '🩺', color: '#db2777', tipo: 'pequenos' },
  hospital: { label: 'Hospital / 24 h', icon: '🏥', color: '#b91c1c', tipo: 'hospital' },
  petshop:  { label: 'Pet shop', icon: '🛍️', color: '#0891b2', tipo: 'petshop' },
};
const PET_CHAINS = /puppis|natural life|pet ?shop|petshop|mascotienda|pet ?center|forrajer|alimento|mundo animal/i;
function rubroDe(nombre, esVet, esPet) {
  const n = nombre || '';
  if (/hospital|24 ?h|guardia/i.test(n) && !(esPet && !esVet)) return 'hospital';
  if (esPet && !esVet) return 'petshop';
  if (!esVet && PET_CHAINS.test(n)) return 'petshop';
  return 'vet';
}

const MapView = {
  map: null,
  searchLayer: null,
  savedLayer: null,
  tempMarker: null,
  saved: [],
  savedByPlace: {},
  results: [],
  addMode: false,

  NOMINATIM: 'https://nominatim.openstreetmap.org',
  OVERPASS: [
    'https://overpass-api.de/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ],
  _bestOverpass: (() => { try { return localStorage.getItem('vv_overpass'); } catch (e) { return null; } })(),
  _cache: new Map(),
  _lastNominatim: 0,

  /* ---------- Servicios gratuitos ---------- */

  /** Nominatim con caché y como mucho 1 pedido por segundo. */
  async nominatim(path, params) {
    const qs = new URLSearchParams({ format: 'jsonv2', 'accept-language': 'es', ...params });
    const url = `${this.NOMINATIM}/${path}?${qs}`;
    if (this._cache.has(url)) return this._cache.get(url);
    const wait = this._lastNominatim + 1100 - Date.now();
    this._lastNominatim = Date.now() + Math.max(0, wait);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(res.status === 429 ? 'Demasiadas búsquedas seguidas, esperá unos segundos' : 'El buscador de direcciones no respondió');
    const data = await res.json();
    this._cache.set(url, data);
    return data;
  },

  /** Consulta Overpass. Los servidores públicos a veces están saturados o no responden,
   *  así que se prueban varios espejos escalonados y gana el primero que contesta bien.
   *  Si ninguno responde, se usa Nominatim como respaldo (encuentra menos, pero algo trae). */
  async overpass(query, box) {
    const key = 'op:' + query;
    if (this._cache.has(key)) return this._cache.get(key);
    const order = [this._bestOverpass, ...this.OVERPASS.filter(e => e !== this._bestOverpass)].filter(Boolean);
    const ctrls = [];
    let done = false;
    const tryOne = (ep, delay) => new Promise(r => setTimeout(r, delay)).then(async () => {
      if (done) throw new Error('cancelado');
      const c = new AbortController(); ctrls.push(c);
      const timer = setTimeout(() => c.abort(), 12000);
      try {
        const res = await fetch(ep + '?data=' + encodeURIComponent(query), { signal: c.signal });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (!Array.isArray(data.elements)) throw new Error('respuesta inválida');
        if (!data.elements.length && data.remark && /error|timed out|timeout/i.test(data.remark)) throw new Error(data.remark);
        return { ep, elements: data.elements };
      } finally { clearTimeout(timer); }
    });
    try {
      const win = await Promise.any(order.map((ep, i) => tryOne(ep, i * 1200)));
      done = true; ctrls.forEach(c => c.abort());
      this._bestOverpass = win.ep;
      try { localStorage.setItem('vv_overpass', win.ep); } catch (e) { /* sin storage */ }
      this._cache.set(key, win.elements);
      return win.elements;
    } catch (e) {
      done = true; ctrls.forEach(c => c.abort());
      if (!box) throw new Error('El buscador de veterinarias está ocupado, probá de nuevo en un rato');
      const els = await this.nominatimVets(box);
      if (!els.length) throw new Error('El buscador de veterinarias está ocupado, probá de nuevo en un rato');
      toast('El buscador principal está saturado: se muestran resultados parciales', 'danger');
      return els;
    }
  },

  /** Respaldo: veterinarias por nombre en Nominatim dentro de un rectángulo. */
  async nominatimVets({ s, w, n, e }) {
    const res = await this.nominatim('search', { q: 'veterinaria', viewbox: `${w},${n},${e},${s}`, bounded: 1, limit: 40, addressdetails: 1 });
    return res.filter(r => r.type === 'veterinary').map(r => {
      const a = r.address || {};
      return { type: r.osm_type, id: r.osm_id, lat: +r.lat, lon: +r.lon,
        tags: { name: r.name, 'addr:street': a.road, 'addr:housenumber': a.house_number, 'addr:suburb': a.suburb || a.neighbourhood || a.city } };
    });
  },

  /** Convierte un elemento de OpenStreetMap en los datos de una ficha. */
  fromOsm(el) {
    if (el.place_id) return el; // ya viene armado (Google)
    const t = el.tags || {};
    const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
    const calle = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
    return {
      place_id: `osm:${el.type}/${el.id}`,
      nombre: t.name || t.brand || 'Veterinaria (sin nombre en el mapa)',
      direccion: calle,
      localidad: t['addr:suburb'] || t['addr:neighbourhood'] || t['addr:city'] || '',
      telefono: t.phone || t['contact:phone'] || t['contact:mobile'] || t.mobile || '',
      whatsapp: t['contact:whatsapp'] || t.whatsapp || '',
      email: t.email || t['contact:email'] || '',
      web: t.website || t['contact:website'] || '',
      google_url: `https://www.openstreetmap.org/${el.type}/${el.id}`,
      lat: +lat, lng: +lng,
      horarios: t.opening_hours || '',
      _rubro: rubroDe(t.name || t.brand, t.amenity === 'veterinary', /^(pet|pet_grooming)$/.test(t.shop || '')),
    };
  },

  /** Completa dirección y barrio desde las coordenadas (Nominatim reverse). */
  async completarDireccion(data) {
    if (data.direccion && data.localidad && data._estado !== undefined) return data;
    try {
      const r = await this.nominatim('reverse', { lat: data.lat, lon: data.lng, zoom: 18, addressdetails: 1 });
      const a = r.address || {};
      if (!data.direccion) data.direccion = [a.road, a.house_number].filter(Boolean).join(' ') || (r.display_name || '').split(',').slice(0, 2).join(',');
      data._estado = a.state || '';
      if (!data.localidad) data.localidad = a.suburb || a.neighbourhood || a.city_district || a.city || a.town || a.village || '';
    } catch (e) { /* sin dirección, se puede escribir a mano */ }
    return data;
  },

  /* ---------- Pantalla ---------- */

  async render(el) {
    el.innerHTML = `
      <div class="map-layout">
        <aside class="map-search card">
          <h2>Buscar veterinarias y pet shops</h2>
          <form id="textSearch" class="stack">
            <label>Barrio, dirección o nombre
              <input name="q" placeholder="Ej: Palermo, Av. Cabildo 2000, Puppis…" required>
            </label>
            <button class="btn primary block">🔎 Buscar</button>
          </form>
          <div class="row mt">
            <button class="btn block" id="nearbyBtn" title="Busca veterinarias alrededor del centro del mapa">📍 Cerca del centro</button>
            <button class="btn block" id="geoBtn" title="Usar mi ubicación actual">🧭 Mi ubicación</button>
          </div>
          <button class="btn block mt" id="pointBtn" title="Tocá el mapa para marcar dónde estás y buscar alrededor">📌 Marcar un punto en el mapa</button>
          <label class="mt">Qué buscar
            <select id="kind"><option value="todo">Veterinarias, clínicas y pet shops</option><option value="vet">Solo veterinarias / clínicas / hospitales</option><option value="pet">Solo pet shops (Puppis, Natural Life…)</option></select>
          </label>
          <label class="mt">Radio de búsqueda
            <select id="radius"><option value="1000">1 km</option><option value="2000" selected>2 km</option><option value="5000">5 km</option><option value="10000">10 km</option></select>
          </label>
          <button class="btn block mt" id="addBtn" title="Tocá el mapa donde está la veterinaria">➕ Agregar una que no aparece</button>
          <label class="mt">Mostrar mis fichas
            <select id="zonaFilter">${zonaOptions('', 'Todas las zonas')}</select>
          </label>
          <div class="legend" id="legend"></div>
          <h3 class="mt">Resultados <span class="muted" id="resCount"></span></h3>
          <ul class="result-list" id="results"><li class="muted">Buscá un barrio o tocá "Cerca del centro".</li></ul>
          <p class="muted small mt">${App.state.mapa.google ? 'Datos de veterinarias: Google.' : 'Datos de veterinarias: OpenStreetMap.'} Si falta alguna, agregala con ➕.</p>
        </aside>
        <section class="map-wrap"><div id="map"></div></section>
        <aside class="place-panel card hidden" id="placePanel"></aside>
      </div>`;

    this.renderLegend();
    this.addMode = false;
    this.pointMode = false;
    this.pointMarker = null;
    this.radiusCircle = null;
    if (typeof Leaf === 'undefined' || !Leaf.map) {
      document.getElementById('map').innerHTML = `<div class="map-missing"><h3>No se pudo cargar el mapa</h3>
        <p>Falta la carpeta <code>assets/vendor/leaflet</code>. Podés cargar fichas a mano desde <a href="#fichas">Veterinarias</a>.</p></div>`;
      return;
    }
    const cfg = App.state.mapa;
    this.map = Leaf.map('map', { zoomControl: true }).setView([cfg.center.lat, cfg.center.lng], cfg.zoom || 13);
    Leaf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(this.map);
    this.savedLayer = Leaf.layerGroup().addTo(this.map);
    this.searchLayer = Leaf.layerGroup().addTo(this.map);
    this.map.on('click', ev => this.onMapClick(ev));

    await this.loadSaved();
    this.drawSaved();
    this.bindSearch(el);
  },

  renderLegend() {
    const lg = document.getElementById('legend');
    lg.innerHTML = App.state.zonas.map(z => `<span><i style="background:${esc(z.color)}"></i>${esc(z.nombre)}</span>`).join('') +
      Object.values(RUBROS).map(r => `<span><i style="background:${r.color}"></i>${r.icon} ${r.label}</span>`).join('');
  },

  async loadSaved() {
    this.saved = await api('veterinarias.php');
    this.savedByPlace = {};
    for (const v of this.saved) if (v.place_id) this.savedByPlace[v.place_id] = v;
  },

  pin(color, glyph) {
    return Leaf.divIcon({
      className: 'vv-pin-wrap',
      html: `<div class="vv-pin" style="background:${esc(color)}"><span>${esc(glyph || '')}</span></div>`,
      iconSize: [28, 28], iconAnchor: [14, 28], popupAnchor: [0, -26],
    });
  },

  drawSaved() {
    if (!this.map) return;
    this.savedLayer.clearLayers();
    const zf = document.getElementById('zonaFilter').value;
    for (const v of this.saved) {
      if (v.lat == null || v.lng == null) continue;
      if (zf && String(v.zona_id) !== zf) continue;
      Leaf.marker([+v.lat, +v.lng], { icon: this.pin(v.zona_color || '#64748b', v.categoria), title: v.nombre })
        .on('click', () => this.showSavedOnly(v))
        .addTo(this.savedLayer);
    }
  },

  bindSearch(el) {
    el.querySelector('#textSearch').addEventListener('submit', ev => {
      ev.preventDefault();
      this.textSearch(ev.target.q.value.trim());
    });
    el.querySelector('#nearbyBtn').addEventListener('click', () => this.nearby(this.map.getCenter()));
    el.querySelector('#geoBtn').addEventListener('click', () => this.buscarMiUbicacion());
    el.querySelector('#pointBtn').addEventListener('click', () => this.togglePointMode());
    el.querySelector('#radius').addEventListener('change', () => { if (this.pointMarker) this.nearby(this.pointMarker.getLatLng()); });
    el.querySelector('#kind').addEventListener('change', () => { if (this.lastCenter) this.nearby(this.lastCenter); });
    el.querySelector('#addBtn').addEventListener('click', () => this.toggleAddMode());
    el.querySelector('#zonaFilter').addEventListener('change', () => this.drawSaved());
  },

  /** "Mi ubicación": pide una posición aproximada (rápida, por wifi/red) en vez de esperar al GPS,
   *  reutiliza la última de los últimos 5 minutos y nunca espera más de 8 segundos. */
  _lastPos: null,
  buscarMiUbicacion() {
    if (!navigator.geolocation) return toast('Tu navegador no permite geolocalización', 'danger');
    const ir = (lat, lng) => { const c = Leaf.latLng(lat, lng); this.map.setView(c, 15); this.nearby(c); };
    if (this._lastPos && Date.now() - this._lastPos.t < 300000) return ir(this._lastPos.lat, this._lastPos.lng);
    const btn = document.getElementById('geoBtn');
    if (btn) btn.disabled = true;
    this.setLoading('Buscando tu ubicación…');
    navigator.geolocation.getCurrentPosition(
      pos => {
        if (btn) btn.disabled = false;
        this._lastPos = { lat: pos.coords.latitude, lng: pos.coords.longitude, t: Date.now() };
        ir(pos.coords.latitude, pos.coords.longitude);
      },
      err => {
        if (btn) btn.disabled = false;
        const msg = err && err.code === 1 ? 'No diste permiso para usar tu ubicación (activalo en el candado de la barra de direcciones)'
          : err && err.code === 3 ? 'Tu ubicación tardó demasiado. Probá de nuevo o buscá por barrio'
          : 'No se pudo obtener tu ubicación';
        this.setError(new Error(msg));
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
  },

  setLoading(msg) { document.getElementById('results').innerHTML = `<li class="muted">${esc(msg)}</li>`; },
  setError(e) {
    console.error(e);
    document.getElementById('results').innerHTML = `<li class="danger-text">${esc(e.message || String(e))}</li>`;
  },

  /** Texto libre: primero busca el lugar (barrio/dirección) y después las veterinarias alrededor.
   *  Si no es un lugar, busca veterinarias con ese nombre en la zona visible. */
  async textSearch(q) {
    // Solo "veterinaria(s)" / "vet" / "clínica veterinaria": listar todas las cercanas al centro del mapa,
    // no saltar a la primera que encuentre el buscador de direcciones.
    if (/^\s*(veterinarias?|vets?|cl[ií]nicas?( veterinarias?)?|hospital(es)?( veterinarios?)?|pet ?shops?|petshops?|tiendas? de mascotas)\s*$/i.test(q)) return this.nearby(this.map.getCenter());
    if (App.state.mapa.google) {
      this.setLoading('Buscando…');
      try {
        const c = this.map.getCenter();
        const r = await api('places.php', { params: { accion: 'buscar', q, lat: c.lat.toFixed(5), lng: c.lng.toFixed(5) } });
        if (r.lugar) { const lc = Leaf.latLng(r.lugar.lat, r.lugar.lng); this.map.setView(lc, 15); return this.nearby(lc); }
        if (this.radiusCircle) { this.radiusCircle.remove(); this.radiusCircle = null; }
        return this.showResults(this.filtrarRubro(r.items.map(gItem)), true);
      } catch (e) { toast(e.message + ' Se usa el mapa gratuito.', 'danger'); }
    }
    const lugar = q.replace(/^\s*(veterinarias?|veterinaria|clínicas?|clinicas?)(\s+(en|de|cerca de))?\s+/i, '').trim() || q;
    this.setLoading('Buscando…');
    try {
      const c = App.state.mapa.center;
      const res = await this.nominatim('search', {
        q: lugar, countrycodes: 'ar', limit: 5, addressdetails: 1,
        viewbox: `${c.lng - 1},${c.lat + 1},${c.lng + 1},${c.lat - 1}`,
      });
      const vet = res.find(r => r.type === 'veterinary' || r.type === 'pet');
      // Si es el nombre de una veterinaria o cadena (ej. Puppis), listar todas las sucursales de la zona.
      const porNombre = vet ? await this.porNombre(lugar).catch(() => []) : [];
      if (porNombre.length) return this.showResults(porNombre, true);
      if (vet) {
        const el = { type: vet.osm_type, id: vet.osm_id, lat: +vet.lat, lon: +vet.lon, tags: { name: vet.name } };
        this.map.setView([+vet.lat, +vet.lon], 17);
        this.showResults([el], false);
        return this.showPlace(this.fromOsm(el));
      }
      if (res.length) {
        const r = res[0];
        const b = r.boundingbox.map(Number); // [sur, norte, oeste, este]
        const center = Leaf.latLng(+r.lat, +r.lon);
        const span = this.map.distance([b[0], b[2]], [b[1], b[3]]);
        if (span > 300 && span < 60000) {
          this.map.fitBounds([[b[0], b[2]], [b[1], b[3]]]);
          return this.nearby(center, Math.min(10000, Math.max(+document.getElementById('radius').value, span / 2)));
        }
        this.map.setView(center, 15);
        return this.nearby(center);
      }
      // No es un lugar: buscar por nombre en lo que se ve del mapa (un poco más amplio).
      this.showResults(await this.porNombre(lugar), true);
    } catch (e) { this.setError(e); }
  },

  /** Veterinarias y pet shops con ese nombre en lo que se ve del mapa (un poco más amplio). */
  async porNombre(nombre) {
    const bb = this.map.getBounds().pad(0.5);
    const safe = nombre.replace(/[\\"]/g, '').replace(/[.*+?^${}()|[\]]/g, '\\$&');
    const box = `${bb.getSouth()},${bb.getWest()},${bb.getNorth()},${bb.getEast()}`;
    const els = await this.overpass(`[out:json][timeout:15];(nwr["amenity"="veterinary"]["name"~"${safe}",i](${box});nwr["shop"~"^(pet|pet_grooming)$"]["name"~"${safe}",i](${box});nwr["shop"~"^(pet|pet_grooming)$"]["brand"~"${safe}",i](${box}););out center tags 80;`,
      { s: bb.getSouth(), w: bb.getWest(), n: bb.getNorth(), e: bb.getEast() });
    return els.filter(el => new RegExp(safe, 'i').test((el.tags?.name || '') + ' ' + (el.tags?.brand || '')));
  },

  /** Aplica el filtro "Qué buscar" (todo / solo veterinarias / solo pet shops). */
  filtrarRubro(items) {
    const k = document.getElementById('kind')?.value || 'todo';
    if (k === 'todo') return items;
    return items.filter(el => { const r = this.fromOsm(el)._rubro; return k === 'pet' ? r === 'petshop' : r !== 'petshop'; });
  },

  async nearby(center, radius) {
    radius = Math.round(radius || +document.getElementById('radius').value);
    this.setLoading('Buscando cerca…');
    this.lastCenter = center;
    this.drawRadius(center, radius);
    if (App.state.mapa.google) {
      try {
        const que = document.getElementById('kind')?.value || 'todo';
        const items = await api('places.php', { params: { accion: 'cerca', que, lat: center.lat.toFixed(5), lng: center.lng.toFixed(5), radio: radius } });
        return this.showResults(this.filtrarRubro(items.map(gItem)), true);
      } catch (e) { toast(e.message + ' Se usa el mapa gratuito.', 'danger'); }
    }
    try {
      // Rectángulo en vez de "around" (Overpass lo resuelve mucho más rápido) y redondeado a ~100 m
      // para que repetir la búsqueda en el mismo lugar salga de la caché al instante.
      const dLat = radius / 111320, dLng = dLat / Math.cos(center.lat * Math.PI / 180);
      const r3 = x => Math.round(x * 1000) / 1000;
      const box = { s: r3(center.lat - dLat), w: r3(center.lng - dLng), n: r3(center.lat + dLat), e: r3(center.lng + dLng) };
      const bb = `${box.s},${box.w},${box.n},${box.e}`;
      const els = this.filtrarRubro(await this.overpass(`[out:json][timeout:10];(nwr["amenity"="veterinary"](${bb});nwr["shop"~"^(pet|pet_grooming)$"](${bb}););out center tags 150;`, box))
        .filter(el => this.map.distance(center, [el.lat ?? el.center.lat, el.lon ?? el.center.lon]) <= radius * 1.05);
      els.sort((a, b) => this.map.distance(center, [a.lat ?? a.center.lat, a.lon ?? a.center.lon]) - this.map.distance(center, [b.lat ?? b.center.lat, b.lon ?? b.center.lon]));
      this.showResults(els, true);
    } catch (e) { this.setError(e); }
  },

  showResults(els, fit) {
    this.searchLayer.clearLayers();
    this.results = els;
    const list = document.getElementById('results');
    document.getElementById('resCount').textContent = `(${els.length})`;
    if (!els.length) {
      list.innerHTML = '<li class="muted">No se encontró nada. Probá con un radio mayor, otra zona, o agregala con ➕.</li>';
      return;
    }
    const pts = [];
    list.innerHTML = '';
    els.forEach((el, i) => {
      const p = this.fromOsm(el);
      const saved = this.savedByPlace[p.place_id];
      const rb = RUBROS[p._rubro] || RUBROS.vet;
      Leaf.marker([p.lat, p.lng], { icon: this.pin(saved ? (saved.zona_color || '#64748b') : rb.color, String(i + 1)), title: p.nombre })
        .on('click', () => this.showPlace(p))
        .addTo(this.searchLayer);
      pts.push([p.lat, p.lng]);
      const li = document.createElement('li');
      li.innerHTML = `<b>${i + 1}. ${esc(p.nombre)}</b>
        <span class="pill" style="background:${rb.color}1a;color:${rb.color}">${rb.icon} ${esc(rb.label)}</span>
        ${saved ? zonaChip(saved.zona, saved.zona_color) + ' <span class="pill ok">Guardada</span>' : ''}
        <div class="muted small">${esc([p.direccion, p.localidad].filter(Boolean).join(', ') || 'Dirección no cargada en el mapa')}</div>`;
      li.addEventListener('click', () => { this.map.panTo([p.lat, p.lng]); this.showPlace(p); });
      list.appendChild(li);
    });
    if (fit && pts.length > 1) this.map.fitBounds(pts, { padding: [40, 40] });
    else if (fit && pts.length === 1) this.map.setView(pts[0], 16);
  },

  /* ---------- Agregar a mano tocando el mapa ---------- */

  toggleAddMode(on = !this.addMode) {
    this.addMode = on;
    if (on && this.pointMode) this.togglePointMode(false);
    const btn = document.getElementById('addBtn');
    if (btn) { btn.classList.toggle('primary', on); btn.textContent = on ? '✋ Tocá el mapa donde está (cancelar)' : '➕ Agregar una que no aparece'; }
    document.getElementById('map')?.classList.toggle('picking', on);
    if (on) toast('Tocá en el mapa el lugar de la veterinaria');
  },

  /* ---------- Marcar un punto y buscar alrededor ---------- */

  togglePointMode(on = !this.pointMode) {
    this.pointMode = on;
    if (on && this.addMode) this.toggleAddMode(false);
    const btn = document.getElementById('pointBtn');
    if (btn) { btn.classList.toggle('primary', on); btn.textContent = on ? '✋ Tocá el mapa donde estás (cancelar)' : '📌 Marcar un punto en el mapa'; }
    document.getElementById('map')?.classList.toggle('picking', on || this.addMode);
    if (on) toast('Tocá el mapa donde estás parada');
  },

  setPoint(latlng) {
    if (!this.pointMarker) {
      this.pointMarker = Leaf.marker(latlng, { draggable: true, zIndexOffset: 900, icon: this.pin('#0f766e', '📌'), title: 'Tu punto (arrastralo para moverlo)' })
        .addTo(this.map)
        .on('dragend', () => this.nearby(this.pointMarker.getLatLng()));
    } else this.pointMarker.setLatLng(latlng);
    this.nearby(latlng);
  },

  drawRadius(center, radius) {
    if (this.radiusCircle) this.radiusCircle.remove();
    this.radiusCircle = Leaf.circle(center, { radius, color: '#0f766e', weight: 1, fillOpacity: 0.05, interactive: false }).addTo(this.map);
  },

  async onMapClick(ev) {
    if (this.pointMode) { this.togglePointMode(false); return this.setPoint(ev.latlng); }
    if (!this.addMode) return;
    this.toggleAddMode(false);
    const data = { place_id: null, nombre: '', direccion: '', localidad: '', telefono: '', web: '', google_url: '',
      lat: +ev.latlng.lat.toFixed(7), lng: +ev.latlng.lng.toFixed(7), horarios: '' };
    this.showPlace(data, { manual: true });
  },

  /* ---------- Panel lateral ---------- */

  /** Sugerencia de zona según la posición respecto del centro configurado. */
  suggestZona(lat, lng, estado) {
    if (/ciudad aut[oó]noma|caba/i.test(estado || '')) {
      const caba = App.state.zonas.find(z => /caba|capital/i.test(z.nombre));
      if (caba) return String(caba.id);
    }
    const c = App.state.mapa.center;
    const dLat = lat - c.lat, dLng = (lng - c.lng) * Math.cos(c.lat * Math.PI / 180);
    const dir = Math.abs(dLat) > Math.abs(dLng) ? (dLat > 0 ? 'norte' : 'sur') : (dLng > 0 ? 'este' : 'oeste');
    const z = App.state.zonas.find(z => z.nombre.toLowerCase().includes(dir));
    return z ? String(z.id) : '';
  },

  async showPlace(data, { manual = false } = {}) {
    const panel = document.getElementById('placePanel');
    panel.classList.remove('hidden');
    panel.innerHTML = '<p class="muted">Cargando datos del lugar…</p>';

    if (this.tempMarker) { this.tempMarker.remove(); this.tempMarker = null; }
    this.tempMarker = Leaf.marker([data.lat, data.lng], { icon: this.pin('#0ea5e9', '★'), zIndexOffset: 1000 }).addTo(this.map);

    if (data._google) {
      try { data = { ...data, ...(await api('places.php', { params: { accion: 'detalle', id: data.place_id } })) }; }
      catch (e) { toast(e.message, 'danger'); data = await this.completarDireccion({ ...data }); }
    } else data = await this.completarDireccion({ ...data });
    const saved = data.place_id
      ? (this.savedByPlace[data.place_id] || (await api('veterinarias.php', { params: { place_id: data.place_id } })).ficha)
      : null;
    const dirUrl = `https://www.google.com/maps/dir/?api=1&destination=${data.lat},${data.lng}`;
    const verUrl = data.google_url && /google\./.test(data.google_url) ? data.google_url : `https://www.google.com/maps/search/?api=1&query=${data.lat},${data.lng}`;

    panel.innerHTML = `
      <div class="panel-head"><h2>${manual ? 'Nueva veterinaria' : esc(data.nombre)}</h2><button class="icon-btn" id="closePanel">✕</button></div>
      ${manual ? '<p class="muted small">Completá los datos. La ubicación es donde tocaste el mapa.</p>' : `
      <dl class="kv">
        ${data.rating ? `<dt>Calificación</dt><dd>⭐ ${esc(data.rating)}${data.cant_resenas ? ` <span class="muted small">(${esc(data.cant_resenas)} reseñas)</span>` : ''}</dd>` : ''}
        <dt>Dirección</dt><dd>${esc(data.direccion || '—')}</dd>
        ${data.localidad ? `<dt>Barrio / localidad</dt><dd>${esc(data.localidad)}</dd>` : ''}
        <dt>Teléfono</dt><dd>${data.telefono ? `<a href="tel:${esc(data.telefono)}">${esc(data.telefono)}</a>` : '—'}</dd>
        ${data.whatsapp ? `<dt>WhatsApp</dt><dd><a href="https://wa.me/${esc(String(data.whatsapp).replace(/\D/g, ''))}" target="_blank" rel="noopener">${esc(data.whatsapp)}</a></dd>` : ''}
        <dt>Email</dt><dd>${data.email ? `<a href="mailto:${esc(data.email)}">${esc(data.email)}</a>` : '—'}</dd>
        <dt>Web</dt><dd>${data.web ? `<a href="${esc(/^https?:/i.test(data.web) ? data.web : 'https://' + data.web)}" target="_blank" rel="noopener">${esc(data.web.replace(/^https?:\/\//, '').slice(0, 40))}</a>` : '—'}</dd>
      </dl>
      ${data.horarios ? `<details><summary>Horarios</summary><pre class="hours">${esc(data.horarios)}</pre></details>` : ''}`}
      <div class="row mt">
        <a class="btn small" href="${esc(verUrl)}" target="_blank" rel="noopener">Ver en Google Maps</a>
        <a class="btn small" href="${esc(dirUrl)}" target="_blank" rel="noopener">Cómo llegar</a>
      </div>
      <hr>
      <div id="saveArea"></div>`;
    panel.querySelector('#closePanel').onclick = () => this.closePanel();

    const area = panel.querySelector('#saveArea');
    if (saved) {
      area.innerHTML = `<div class="alert-box ok">✅ Ya está guardada como ficha.</div>
        <div class="row"><a class="btn primary" href="#ficha/${saved.id}">Ver ficha</a>
        <button class="btn" id="schedBtn">📅 Programar visita</button></div>`;
      area.querySelector('#schedBtn').onclick = () => Forms.visita({ veterinaria_id: saved.id, estado: 'programada' });
      return;
    }
    const inp = (n, label, attrs = '') => `<label>${label}<input name="${n}" value="${esc(data[n] || '')}" ${attrs}></label>`;
    area.innerHTML = `
      <h3>Guardar como ficha</h3>
      <form id="saveForm" class="stack">
        ${inp('nombre', 'Nombre *', 'required')}
        <div class="grid2">${inp('direccion', 'Dirección')}${inp('localidad', 'Barrio / localidad')}</div>
        <div class="grid2">${inp('telefono', 'Teléfono')}${inp('email', 'Email', 'type="email"')}</div>
        <div class="grid2">${inp('whatsapp', 'WhatsApp')}${inp('web', 'Web')}</div>
        <label>Zona *<select name="zona_id" required>${zonaOptions(this.suggestZona(data.lat, data.lng, data._estado))}</select>
          <small class="muted">Sugerida según la ubicación. Cambiala si corresponde.</small></label>
        <div class="grid2">
          <label>Tipo<select name="establecimiento">${optionsHTML(L.establecimiento, establecimientoDe(data.nombre))}</select></label>
          <label>Atiende<select name="tipo">${optionsHTML(L.tipo_vet, (RUBROS[data._rubro] || RUBROS.vet).tipo)}</select></label>
        </div>
        <div class="grid2">
          <label>Potencial<select name="categoria">${optionsHTML(L.categoria, 'B')}</select></label>
        </div>
        <div class="grid2">
          <label>Estado<select name="estado">${optionsHTML(L.estado_vet, 'prospecto')}</select></label>
          <label>Visitar cada (días)<input type="number" name="frecuencia_dias" value="30" min="1"></label>
        </div>
        <label>Contacto (veterinario/a)<input name="contacto_nombre" placeholder="Opcional"></label>
        <label>Notas<textarea name="notas" rows="2" placeholder="Opcional"></textarea></label>
        <button class="btn primary block">💾 Guardar ficha</button>
      </form>`;
    area.querySelector('#saveForm').addEventListener('submit', async ev => {
      ev.preventDefault();
      try {
        const body = { ...data, ...formData(ev.target) };
        delete body._google; delete body._estado; delete body._rubro; delete body.cerrada; delete body.id;
        if (!body.place_id) delete body.place_id;
        await api('veterinarias.php', { method: 'POST', body });
        toast('Ficha guardada');
        await this.loadSaved();
        this.drawSaved();
        if (this.results.length) this.showResults(this.results, false);
        if (body.place_id) this.showPlace(data);
        else this.closePanel();
        App.refreshAlerts();
      } catch (e) { toast(e.message, 'danger'); }
    });
  },

  closePanel() {
    document.getElementById('placePanel').classList.add('hidden');
    if (this.tempMarker) { this.tempMarker.remove(); this.tempMarker = null; }
  },

  showSavedOnly(v) {
    const panel = document.getElementById('placePanel');
    panel.classList.remove('hidden');
    panel.innerHTML = `<div class="panel-head"><h2>${esc(v.nombre)}</h2><button class="icon-btn" id="closePanel">✕</button></div>
      <p>${esc(v.direccion || '')}</p>${zonaChip(v.zona, v.zona_color)}
      <div class="row mt"><a class="btn primary" href="#ficha/${v.id}">Ver ficha</a>
      <button class="btn" id="schedBtn">📅 Programar visita</button>
      <a class="btn small" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${v.lat},${v.lng}">Cómo llegar</a></div>`;
    panel.querySelector('#closePanel').onclick = () => this.closePanel();
    panel.querySelector('#schedBtn').onclick = () => Forms.visita({ veterinaria_id: v.id, estado: 'programada' });
  },
};
