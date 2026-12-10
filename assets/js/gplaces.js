/* Google Places (API New) llamado DIRECTO desde el navegador.
 * Antes cada búsqueda pasaba por api/places.php y el hosting gratuito tenía que esperar a Google:
 * con varias localidades seguidas el servidor se quedaba sin procesos y "colapsaba".
 * Ahora el servidor solo anota cuántas búsquedas se usaron (para no pasarse del cupo gratis)
 * y Google contesta al navegador, en paralelo y con caché.
 * La key va restringida a "Sitios web" (vetvisitas.site.je y localhost) en Google Cloud,
 * así que aunque se vea en el navegador nadie la puede usar desde otro sitio.
 */
'use strict';

const GPlaces = {
  LISTA: 'places.id,places.displayName,places.formattedAddress,places.shortFormattedAddress,places.location,places.businessStatus,places.types,places.primaryType',
  CACHE_HORAS: 12,
  _mem: new Map(),

  activo() { return !!App.state.mapa?.googleKey; },
  url() { return App.state.mapa?.googleUrl || 'https://places.googleapis.com/v1/'; },

  /** Caché en memoria + localStorage, para no gastar cupo ni esperar si se repite la búsqueda. */
  _get(k) {
    if (this._mem.has(k)) return this._mem.get(k);
    try {
      const c = JSON.parse(localStorage.getItem('gp:' + k) || 'null');
      if (c && c.t > Date.now() - this.CACHE_HORAS * 3600e3) { this._mem.set(k, c.d); return c.d; }
    } catch (e) { /* sin storage */ }
    return undefined;
  },
  _set(k, d) {
    this._mem.set(k, d);
    try { localStorage.setItem('gp:' + k, JSON.stringify({ t: Date.now(), d })); }
    catch (e) { this.limpiarCache(); }
  },
  limpiarCache() {
    try { Object.keys(localStorage).filter(k => k.startsWith('gp:')).forEach(k => localStorage.removeItem(k)); } catch (e) { /* nada */ }
  },

  /** Anota en el servidor que se usa el cupo (consulta corta a la base, no llama a Google). */
  async reservar(tipo, n = 1) {
    try { return await api('places.php?accion=reservar', { method: 'POST', body: { tipo, n } }); }
    catch (e) { e.tope = /tope/i.test(e.message); throw e; }
  },

  async call(method, path, fields, body, key) {
    const c = new AbortController();
    const timer = setTimeout(() => c.abort(), 15000);
    let res;
    try {
      res = await fetch(this.url() + path, {
        method, signal: c.signal,
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key || App.state.mapa.googleKey, 'X-Goog-FieldMask': fields },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? 'Google tardó demasiado en contestar' : 'No se pudo conectar con Google');
    } finally { clearTimeout(timer); }
    let data = {};
    try { data = await res.json(); } catch (e) { /* sin cuerpo */ }
    if (!res.ok) {
      const msg = data?.error?.message || 'HTTP ' + res.status;
      console.error('Google Places:', msg);
      if (/referer|referrer/i.test(msg)) throw new Error('Google rechazó la key desde este sitio: en Google Cloud agregá este dominio a "Sitios web" de la key');
      if (/API key not valid|API_KEY_INVALID/i.test(msg)) throw new Error('La API key de Google no es válida');
      if (/has not been used|is disabled|SERVICE_DISABLED/i.test(msg)) throw new Error('Falta habilitar "Places API (New)" en Google Cloud (en el mismo proyecto de la key). Si recién la habilitaste, esperá 5 minutos.');
      if (/billing/i.test(msg)) throw new Error('Google pide activar la facturación del proyecto (Facturación → vincular cuenta de facturación).');
      if (/are blocked|API_KEY_SERVICE_BLOCKED/i.test(msg)) throw new Error('La key no tiene permitido "Places API (New)": en la key, Restricciones de API, marcá "Places API (New)" y guardá.');
      if (res.status === 403) throw new Error('Google rechazó la key (' + msg.slice(0, 160) + ')');
      if (res.status === 429) throw new Error('Google está limitando los pedidos, probá en un minuto');
      throw new Error('Error de Google: ' + msg);
    }
    return data;
  },

  item(p) {
    return {
      id: p.id || '',
      nombre: p.displayName?.text || 'Sin nombre',
      direccion: p.shortFormattedAddress || p.formattedAddress || '',
      lat: p.location?.latitude ?? null,
      lng: p.location?.longitude ?? null,
      cerrada: p.businessStatus === 'CLOSED_PERMANENTLY',
      tipos: [...new Set([p.primaryType || '', ...(p.types || [])])],
    };
  },
  lista(data) {
    return (data.places || []).map(p => this.item(p)).filter(it => it.id && it.lat != null && !it.cerrada);
  },
  comp(p) {
    const c = {};
    for (const x of p.addressComponents || []) for (const t of x.types || []) if (!(t in c)) c[t] = x.longText || '';
    return c;
  },

  /** Prueba una key (pide solo IDs: ese pedido es gratis). */
  async probarKey(key) {
    await this.call('POST', 'places:searchText', 'places.id', { textQuery: 'veterinaria Buenos Aires', pageSize: 1 }, key);
  },

  /** Veterinarias y/o pet shops alrededor de un punto. que: todo | vet | pet */
  async cerca(lat, lng, radio, que = 'todo') {
    lat = +(+lat).toFixed(4); lng = +(+lng).toFixed(4); radio = Math.round(Math.max(200, Math.min(50000, radio)));
    const k = `cerca:${lat},${lng},${radio},${que}`;
    const hit = this._get(k); if (hit) return hit;
    const rubros = { vet: ['veterinary_care'], pet: ['pet_store'] };
    const usar = Object.entries(rubros).filter(([r]) => que === 'todo' || que === r);
    await this.reservar('busqueda', usar.length);
    const partes = await Promise.all(usar.map(([, tipos]) => this.call('POST', 'places:searchNearby', this.LISTA, {
      includedTypes: tipos, maxResultCount: 20, rankPreference: 'DISTANCE', languageCode: 'es', regionCode: 'AR',
      locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: radio } },
    })));
    const porId = new Map();
    partes.forEach(d => this.lista(d).forEach(it => porId.set(it.id, it)));
    const out = [...porId.values()].sort((a, b) => distM(lat, lng, a.lat, a.lng) - distM(lat, lng, b.lat, b.lng));
    this._set(k, out);
    return out;
  },

  /** Texto libre: nombres de veterinarias/cadenas, o un barrio/dirección (devuelve el lugar). */
  async buscar(q, lat, lng) {
    q = q.trim().slice(0, 120);
    const k = `buscar:${q.toLowerCase()}:${(+lat).toFixed(2)},${(+lng).toFixed(2)}`;
    const hit = this._get(k); if (hit) return hit;
    await this.reservar('busqueda');
    const todos = this.lista(await this.call('POST', 'places:searchText', this.LISTA, {
      textQuery: q, pageSize: 20, languageCode: 'es', regionCode: 'AR',
      locationBias: { circle: { center: { latitude: +lat, longitude: +lng }, radius: 30000 } },
    }));
    const rubro = todos.filter(it => it.tipos.some(t => t === 'veterinary_care' || t === 'pet_store'));
    const LUGAR = ['political', 'locality', 'sublocality', 'neighborhood', 'route', 'street_address', 'premise', 'geocode', 'administrative_area_level_2'];
    const lugar = rubro.length ? null : todos.find(it => it.tipos.some(t => LUGAR.includes(t)));
    const out = { items: rubro, lugar: lugar ? { lat: lugar.lat, lng: lugar.lng, nombre: lugar.nombre } : null };
    this._set(k, out);
    return out;
  },

  /** Una página (20) de veterinarias de una localidad. */
  async zona(loc, page = '') {
    const k = `zona:${loc.toLowerCase()}:${page}`;
    const hit = this._get(k); if (hit) return hit;
    await this.reservar('busqueda');
    const body = {
      textQuery: `veterinaria en ${loc}, ${App.state.mapa.zonaRegion || 'Buenos Aires, Argentina'}`,
      includedType: 'veterinary_care', pageSize: 20, languageCode: 'es', regionCode: 'AR',
    };
    if (page) body.pageToken = page;
    const data = await this.call('POST', 'places:searchText', this.LISTA + ',places.addressComponents,places.googleMapsUri,nextPageToken', body);
    const items = [];
    for (const p of data.places || []) {
      const it = this.item(p);
      if (!it.id || it.lat == null || it.cerrada) continue;
      const c = this.comp(p);
      it.calle = `${c.route || ''} ${c.street_number || ''}`.trim();
      it.barrio = c.neighborhood || c.sublocality_level_1 || c.sublocality || c.locality || '';
      it.partido = c.administrative_area_level_2 || c.locality || '';
      it.lugares = [...new Set(Object.values(c).filter(Boolean))];
      it.google_url = p.googleMapsUri || '';
      items.push(it);
    }
    const out = { items, next: data.nextPageToken || null };
    this._set(k, out);
    return out;
  },

  /** Teléfono, web, horarios y calificación de un lugar. */
  async detalle(id) {
    const k = 'det:' + id;
    const hit = this._get(k); if (hit) return hit;
    await this.reservar('detalle');
    const p = await this.call('GET', 'places/' + encodeURIComponent(id) + '?languageCode=es&regionCode=AR',
      'id,displayName,formattedAddress,shortFormattedAddress,location,addressComponents,nationalPhoneNumber,'
      + 'internationalPhoneNumber,websiteUri,googleMapsUri,rating,userRatingCount,regularOpeningHours.weekdayDescriptions,businessStatus');
    const c = this.comp(p);
    const calle = `${c.route || ''} ${c.street_number || ''}`.trim();
    const intl = p.internationalPhoneNumber || '';
    const d = {
      place_id: p.id || id,
      nombre: p.displayName?.text || '',
      direccion: calle || p.shortFormattedAddress || p.formattedAddress || '',
      localidad: c.neighborhood || c.sublocality_level_1 || c.sublocality || c.locality || c.administrative_area_level_2 || '',
      _estado: c.administrative_area_level_1 || '',
      telefono: p.nationalPhoneNumber || '',
      // En Argentina los celulares (+54 9 …) suelen ser WhatsApp.
      whatsapp: /^\+54\s?9/.test(intl) ? intl.replace(/\D/g, '') : '',
      email: '',
      web: p.websiteUri || '',
      google_url: p.googleMapsUri || '',
      lat: p.location?.latitude ?? null,
      lng: p.location?.longitude ?? null,
      rating: p.rating ?? null,
      cant_resenas: p.userRatingCount ?? null,
      horarios: (p.regularOpeningHours?.weekdayDescriptions || []).join('\n'),
      cerrada: p.businessStatus === 'CLOSED_PERMANENTLY',
    };
    this._set(k, d);
    return d;
  },
};

/** Corre tareas de a `n` a la vez (para no disparar 50 pedidos juntos). */
async function enParalelo(items, n, fn) {
  let i = 0;
  const worker = async () => { while (i < items.length) { const j = i++; await fn(items[j], j); } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}
