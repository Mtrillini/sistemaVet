/* Panel principal: mapa de Google con búsqueda de veterinarias (Places API New). */
'use strict';

const MapView = {
  map: null,
  libs: null,
  searchMarkers: [],
  savedMarkers: [],
  saved: [],            // fichas guardadas
  savedByPlace: {},     // place_id -> ficha
  results: [],

  /* Campos baratos para listar resultados (SKU Pro) y completos al hacer clic (Details). */
  LIST_FIELDS: ['id', 'displayName', 'formattedAddress', 'location', 'businessStatus'],
  DETAIL_FIELDS: ['id', 'displayName', 'formattedAddress', 'addressComponents', 'location', 'nationalPhoneNumber',
    'internationalPhoneNumber', 'websiteURI', 'googleMapsURI', 'rating', 'userRatingCount', 'regularOpeningHours', 'businessStatus'],

  loadGoogle() {
    if (this._loading) return this._loading;
    const cfg = App.state.mapa;
    /* Cargador oficial "dynamic library import" de Google Maps JS. */
    ((g) => { var h, a, k, p = 'The Google Maps JavaScript API', c = 'google', l = 'importLibrary', q = '__ib__', m = document, b = window; b = b[c] || (b[c] = {}); var d = b.maps || (b.maps = {}), r = new Set(), e = new URLSearchParams(), u = () => h || (h = new Promise(async (f, n) => { await (a = m.createElement('script')); e.set('libraries', [...r] + ''); for (k in g) e.set(k.replace(/[A-Z]/g, t => '_' + t[0].toLowerCase()), g[k]); e.set('callback', c + '.maps.' + q); a.src = `https://maps.${c}apis.com/maps/api/js?` + e; d[q] = f; a.onerror = () => h = n(Error(p + ' could not load.')); a.nonce = m.querySelector('script[nonce]')?.nonce || ''; m.head.append(a); })); d[l] ? console.warn(p + ' only loads once. Ignoring:', g) : d[l] = (f, ...n) => r.add(f) && u().then(() => d[l](f, ...n)); })({ key: cfg.apiKey, v: 'weekly', language: 'es', region: 'AR' });
    this._loading = Promise.all([
      google.maps.importLibrary('maps'),
      google.maps.importLibrary('places'),
      google.maps.importLibrary('marker'),
    ]).then(([maps, places, marker]) => (this.libs = { maps, places, marker }));
    return this._loading;
  },

  async render(el) {
    el.innerHTML = `
      <div class="map-layout">
        <aside class="map-search card">
          <h2>Buscar veterinarias</h2>
          <form id="textSearch" class="stack">
            <label>Buscar por texto
              <input name="q" placeholder="Ej: veterinarias en Palermo, clínica 24 h Quilmes…" required>
            </label>
            <button class="btn primary block">🔎 Buscar</button>
          </form>
          <label class="mt">Ir a una dirección o barrio</label>
          <div id="acHolder" class="ac-holder"></div>
          <div class="row mt">
            <button class="btn block" id="nearbyBtn" title="Busca veterinarias alrededor del centro del mapa">📍 Cerca del centro</button>
            <button class="btn block" id="geoBtn" title="Usar mi ubicación actual">🧭 Mi ubicación</button>
          </div>
          <label class="mt">Radio de búsqueda
            <select id="radius"><option value="1000">1 km</option><option value="2000" selected>2 km</option><option value="5000">5 km</option><option value="10000">10 km</option></select>
          </label>
          <label class="mt">Mostrar mis fichas
            <select id="zonaFilter">${zonaOptions('', 'Todas las zonas')}</select>
          </label>
          <div class="legend" id="legend"></div>
          <h3 class="mt">Resultados <span class="muted" id="resCount"></span></h3>
          <ul class="result-list" id="results"><li class="muted">Hacé una búsqueda para ver veterinarias.</li></ul>
        </aside>
        <section class="map-wrap"><div id="map"></div></section>
        <aside class="place-panel card hidden" id="placePanel"></aside>
      </div>`;

    this.renderLegend();
    await this.loadSaved();

    if (!App.state.mapa.apiKey) {
      document.getElementById('map').innerHTML = `
        <div class="map-missing">
          <h3>Falta configurar la API key de Google Maps</h3>
          <p>Editá <code>config/config.php</code> y completá <code>google_maps_api_key</code>.
          Necesitás habilitar <b>Maps JavaScript API</b> y <b>Places API (New)</b> en Google Cloud, con facturación activa.
          Mientras tanto podés cargar fichas a mano desde <a href="#fichas">Veterinarias</a>.</p>
        </div>`;
      el.querySelectorAll('.map-search button, .map-search input').forEach(b => (b.disabled = true));
      return;
    }

    try {
      await this.loadGoogle();
    } catch (e) {
      document.getElementById('map').innerHTML = `<div class="map-missing"><h3>No se pudo cargar Google Maps</h3><p>${esc(e.message)}. Revisá la API key y sus restricciones.</p></div>`;
      return;
    }
    const cfg = App.state.mapa;
    this.map = new this.libs.maps.Map(document.getElementById('map'), {
      center: cfg.center, zoom: cfg.zoom, mapId: cfg.mapId || 'DEMO_MAP_ID',
      mapTypeControl: false, streetViewControl: false, fullscreenControl: true,
    });
    this.info = new this.libs.maps.InfoWindow();
    this.drawSaved();
    this.bindSearch(el);
  },

  renderLegend() {
    const lg = document.getElementById('legend');
    lg.innerHTML = App.state.zonas.map(z => `<span><i style="background:${esc(z.color)}"></i>${esc(z.nombre)}</span>`).join('') +
      '<span><i style="background:#7c3aed"></i>Resultado de búsqueda</span>';
  },

  async loadSaved() {
    this.saved = await api('veterinarias.php');
    this.savedByPlace = {};
    for (const v of this.saved) if (v.place_id) this.savedByPlace[v.place_id] = v;
  },

  pin(color, glyph) {
    const { PinElement } = this.libs.marker;
    const p = new PinElement({ background: color, borderColor: '#ffffff', glyphColor: '#ffffff', glyph: glyph || '' });
    return p.element;
  },

  drawSaved() {
    if (!this.map) return;
    this.savedMarkers.forEach(m => (m.map = null));
    this.savedMarkers = [];
    const zf = document.getElementById('zonaFilter').value;
    const { AdvancedMarkerElement } = this.libs.marker;
    for (const v of this.saved) {
      if (v.lat == null || v.lng == null) continue;
      if (zf && String(v.zona_id) !== zf) continue;
      const m = new AdvancedMarkerElement({
        map: this.map, position: { lat: +v.lat, lng: +v.lng }, title: v.nombre,
        content: this.pin(v.zona_color || '#64748b', v.categoria),
      });
      m.addListener('click', () => {
        if (v.place_id) this.showPlace(v.place_id);
        else this.showSavedOnly(v);
      });
      this.savedMarkers.push(m);
    }
  },

  bindSearch(el) {
    const { places } = this.libs;

    el.querySelector('#textSearch').addEventListener('submit', async ev => {
      ev.preventDefault();
      let q = ev.target.q.value.trim();
      if (!/veterin/i.test(q)) q = 'veterinaria ' + q;
      await this.run(() => places.Place.searchByText({
        textQuery: q, fields: this.LIST_FIELDS, includedType: 'veterinary_care',
        locationBias: this.map.getCenter(), maxResultCount: 20, language: 'es', region: 'ar',
      }), true);
    });

    el.querySelector('#nearbyBtn').addEventListener('click', () => this.nearby(this.map.getCenter()));
    el.querySelector('#geoBtn').addEventListener('click', () => {
      if (!navigator.geolocation) return toast('Tu navegador no permite geolocalización', 'danger');
      navigator.geolocation.getCurrentPosition(
        pos => { const c = { lat: pos.coords.latitude, lng: pos.coords.longitude }; this.map.setCenter(c); this.map.setZoom(15); this.nearby(c); },
        () => toast('No se pudo obtener tu ubicación', 'danger'));
    });
    el.querySelector('#zonaFilter').addEventListener('change', () => this.drawSaved());

    // Autocompletado de direcciones (Place Autocomplete New)
    try {
      const ac = new places.PlaceAutocompleteElement({ includedRegionCodes: ['ar'] });
      ac.id = 'placeAC';
      document.getElementById('acHolder').appendChild(ac);
      ac.addEventListener('gmp-select', async ({ placePrediction }) => {
        const place = placePrediction.toPlace();
        await place.fetchFields({ fields: ['location', 'viewport', 'displayName', 'types'] });
        if (place.viewport) this.map.fitBounds(place.viewport); else { this.map.setCenter(place.location); this.map.setZoom(15); }
        if ((place.types || []).includes('veterinary_care')) this.showPlace(place.id);
        else this.nearby(place.location);
      });
    } catch (e) {
      document.getElementById('acHolder').innerHTML = '<p class="muted small">Autocompletado no disponible.</p>';
    }
  },

  nearby(center) {
    const { places } = this.libs;
    const radius = +document.getElementById('radius').value;
    return this.run(() => places.Place.searchNearby({
      fields: this.LIST_FIELDS,
      locationRestriction: { center, radius },
      includedPrimaryTypes: ['veterinary_care'],
      maxResultCount: 20,
      rankPreference: places.SearchNearbyRankPreference.DISTANCE,
      language: 'es', region: 'ar',
    }), false);
  },

  async run(fn, fit) {
    const list = document.getElementById('results');
    list.innerHTML = '<li class="muted">Buscando…</li>';
    try {
      const { places: res } = await fn();
      this.showResults(res || [], fit);
    } catch (e) {
      console.error(e);
      list.innerHTML = `<li class="danger-text">Error en la búsqueda: ${esc(e.message)}</li>`;
    }
  },

  showResults(res, fit) {
    this.searchMarkers.forEach(m => (m.map = null));
    this.searchMarkers = [];
    this.results = res;
    const list = document.getElementById('results');
    document.getElementById('resCount').textContent = `(${res.length})`;
    if (!res.length) { list.innerHTML = '<li class="muted">No se encontraron veterinarias. Probá con otra zona o un radio mayor.</li>'; return; }
    const { AdvancedMarkerElement } = this.libs.marker;
    const bounds = new this.libs.maps.LatLngBounds();
    list.innerHTML = '';
    res.forEach((p, i) => {
      const saved = this.savedByPlace[p.id];
      const m = new AdvancedMarkerElement({
        map: this.map, position: p.location, title: p.displayName,
        content: this.pin(saved ? (saved.zona_color || '#64748b') : '#7c3aed', String(i + 1)),
      });
      m.addListener('click', () => this.showPlace(p.id));
      this.searchMarkers.push(m);
      bounds.extend(p.location);
      const li = document.createElement('li');
      li.innerHTML = `<b>${i + 1}. ${esc(p.displayName)}</b>
        ${saved ? zonaChip(saved.zona, saved.zona_color) + ' <span class="pill ok">Guardada</span>' : ''}
        ${p.businessStatus && p.businessStatus !== 'OPERATIONAL' ? '<span class="pill danger">Cerrada</span>' : ''}
        <div class="muted small">${esc(p.formattedAddress)}</div>`;
      li.addEventListener('click', () => { this.map.panTo(p.location); this.showPlace(p.id); });
      list.appendChild(li);
    });
    if (fit && res.length > 1) this.map.fitBounds(bounds, 60);
  },

  /** Sugerencia de zona según la posición respecto del centro configurado. */
  suggestZona(lat, lng) {
    const c = App.state.mapa.center;
    const dLat = lat - c.lat, dLng = (lng - c.lng) * Math.cos(c.lat * Math.PI / 180);
    const dir = Math.abs(dLat) > Math.abs(dLng) ? (dLat > 0 ? 'norte' : 'sur') : (dLng > 0 ? 'este' : 'oeste');
    const z = App.state.zonas.find(z => z.nombre.toLowerCase().includes(dir));
    return z ? String(z.id) : '';
  },

  localidadDe(place) {
    const comps = place.addressComponents || [];
    for (const t of ['sublocality_level_1', 'sublocality', 'neighborhood', 'locality', 'administrative_area_level_2']) {
      const c = comps.find(c => (c.types || []).includes(t));
      if (c) return c.longText;
    }
    return '';
  },

  async showPlace(placeId) {
    const panel = document.getElementById('placePanel');
    panel.classList.remove('hidden');
    panel.innerHTML = '<p class="muted">Cargando datos del lugar…</p>';
    let place;
    try {
      place = new this.libs.places.Place({ id: placeId, requestedLanguage: 'es' });
      await place.fetchFields({ fields: this.DETAIL_FIELDS });
    } catch (e) {
      panel.innerHTML = `<p class="danger-text">No se pudieron traer los datos: ${esc(e.message)}</p>`;
      return;
    }
    const loc = place.location;
    const hours = place.regularOpeningHours?.weekdayDescriptions || [];
    const data = {
      place_id: place.id,
      nombre: place.displayName,
      direccion: place.formattedAddress,
      localidad: this.localidadDe(place),
      telefono: place.nationalPhoneNumber || place.internationalPhoneNumber || '',
      web: place.websiteURI || '',
      google_url: place.googleMapsURI || '',
      lat: loc.lat(), lng: loc.lng(),
      rating: place.rating ?? null,
      cant_resenas: place.userRatingCount ?? null,
      horarios: hours.join('\n'),
    };
    this.info.setContent(`<b>${esc(data.nombre)}</b>`);
    this.info.setPosition(loc);
    this.info.open({ map: this.map });

    const saved = this.savedByPlace[place.id] || (await api('veterinarias.php', { params: { place_id: place.id } })).ficha;
    const dirUrl = `https://www.google.com/maps/dir/?api=1&destination=${data.lat},${data.lng}&destination_place_id=${encodeURIComponent(place.id)}`;

    panel.innerHTML = `
      <div class="panel-head"><h2>${esc(data.nombre)}</h2><button class="icon-btn" id="closePanel">✕</button></div>
      ${place.businessStatus && place.businessStatus !== 'OPERATIONAL' ? '<div class="alert-box danger">Google la marca como cerrada.</div>' : ''}
      <dl class="kv">
        <dt>Dirección</dt><dd>${esc(data.direccion)}</dd>
        ${data.localidad ? `<dt>Barrio / localidad</dt><dd>${esc(data.localidad)}</dd>` : ''}
        <dt>Teléfono</dt><dd>${data.telefono ? `<a href="tel:${esc(data.telefono)}">${esc(data.telefono)}</a>` : '—'}</dd>
        <dt>Web</dt><dd>${data.web ? `<a href="${esc(data.web)}" target="_blank" rel="noopener">${esc(data.web.replace(/^https?:\/\//, '').slice(0, 40))}</a>` : '—'}</dd>
        <dt>Calificación</dt><dd>${data.rating ? `⭐ ${data.rating} (${data.cant_resenas || 0} reseñas)` : '—'}</dd>
      </dl>
      ${hours.length ? `<details><summary>Horarios</summary><pre class="hours">${esc(data.horarios)}</pre></details>` : ''}
      <div class="row mt">
        <a class="btn small" href="${esc(data.google_url)}" target="_blank" rel="noopener">Ver en Google Maps</a>
        <a class="btn small" href="${dirUrl}" target="_blank" rel="noopener">Cómo llegar</a>
      </div>
      <hr>
      <div id="saveArea"></div>`;
    panel.querySelector('#closePanel').onclick = () => { panel.classList.add('hidden'); this.info.close(); };

    const area = panel.querySelector('#saveArea');
    if (saved) {
      area.innerHTML = `<div class="alert-box ok">✅ Ya está guardada como ficha.</div>
        <div class="row"><a class="btn primary" href="#ficha/${saved.id}">Ver ficha</a>
        <button class="btn" id="schedBtn">📅 Programar visita</button></div>`;
      area.querySelector('#schedBtn').onclick = () => Forms.visita({ veterinaria_id: saved.id, estado: 'programada' });
      return;
    }
    area.innerHTML = `
      <h3>Guardar como ficha</h3>
      <form id="saveForm" class="stack">
        <label>Zona *<select name="zona_id" required>${zonaOptions(this.suggestZona(data.lat, data.lng))}</select>
          <small class="muted">Sugerida según la ubicación. Cambiala si corresponde.</small></label>
        <div class="grid2">
          <label>Tipo<select name="tipo">${optionsHTML(L.tipo_vet, 'pequenos')}</select></label>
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
        const ficha = await api('veterinarias.php', { method: 'POST', body: { ...data, ...formData(ev.target) } });
        toast('Ficha guardada');
        await this.loadSaved();
        this.drawSaved();
        this.showResults(this.results, false);
        this.showPlace(place.id);
        App.refreshAlerts();
        return ficha;
      } catch (e) { toast(e.message, 'danger'); }
    });
  },

  showSavedOnly(v) {
    const panel = document.getElementById('placePanel');
    panel.classList.remove('hidden');
    panel.innerHTML = `<div class="panel-head"><h2>${esc(v.nombre)}</h2><button class="icon-btn" id="closePanel">✕</button></div>
      <p>${esc(v.direccion || '')}</p>${zonaChip(v.zona, v.zona_color)}
      <div class="row mt"><a class="btn primary" href="#ficha/${v.id}">Ver ficha</a></div>`;
    panel.querySelector('#closePanel').onclick = () => panel.classList.add('hidden');
  },
};
