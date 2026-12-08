/* Formularios en modal: ficha de veterinaria, visita y droga. */
'use strict';

const Forms = {

  /* ---------- Ficha de veterinaria ---------- */
  vet(v = {}, onSaved) {
    v = { frecuencia_dias: 30, ...v };
    const f = (n, label, attrs = '') => `<label>${label}<input name="${n}" value="${esc(v[n] ?? '')}" ${attrs}></label>`;
    const admin = App.state.usuario.rol === 'admin';
    const body = openModal(v.id ? 'Editar ficha' : 'Nueva ficha', `
      <form id="vetForm" class="stack">
        <fieldset><legend>Datos del local</legend>
          ${f('nombre', 'Nombre *', 'required')}
          <div class="grid2">${f('direccion', 'Dirección')}${f('localidad', 'Barrio / localidad')}</div>
          <div class="grid3">${f('telefono', 'Teléfono')}${f('whatsapp', 'WhatsApp')}${f('email', 'Email', 'type="email"')}</div>
          ${f('web', 'Web')}
          ${v.id ? '' : `<div class="grid2">${f('lat', 'Latitud', 'type="number" step="any"')}${f('lng', 'Longitud', 'type="number" step="any"')}</div>
            <small class="muted">Opcional: con latitud y longitud aparece en el mapa. Lo más fácil es guardarla desde el mapa.</small>`}
        </fieldset>
        <fieldset><legend>Clasificación</legend>
          <div class="grid3">
            <label>Zona<select name="zona_id">${zonaOptions(v.zona_id ?? '', 'Sin zona')}</select></label>
            <label>Tipo<select name="establecimiento">${optionsHTML(L.establecimiento, v.establecimiento || 'veterinaria')}</select></label>
            <label>Atiende<select name="tipo">${optionsHTML(L.tipo_vet, v.tipo || 'pequenos')}</select></label>
          </div>
          <div class="grid3">
            <label>Potencial<select name="categoria">${optionsHTML(L.categoria, v.categoria || 'B')}</select></label>
          </div>
          <div class="grid3">
            <label>Estado<select name="estado">${optionsHTML(L.estado_vet, v.estado || 'prospecto')}</select></label>
            ${f('frecuencia_dias', 'Visitar cada (días)', 'type="number" min="1"')}
            ${f('cant_veterinarios', 'Cant. de veterinarios', 'type="number" min="0"')}
          </div>
          <div class="grid2">${f('mejor_horario', 'Mejor día/horario para visitar', 'placeholder="Ej: martes y jueves 10 a 12"')}${f('distribuidor', 'Le compra a (distribuidor)')}</div>
          ${admin ? `<label>Visitador asignado<select name="usuario_id">${optionsHTML(Object.fromEntries(App.state.usuarios.map(u => [String(u.id), u.nombre])), String(v.usuario_id ?? App.state.usuario.id))}</select></label>` : ''}
        </fieldset>
        <fieldset><legend>Contacto principal</legend>
          <div class="grid2">${f('contacto_nombre', 'Nombre')}${f('contacto_cargo', 'Cargo', 'placeholder="Director/a, veterinario/a, compras…"')}</div>
          <div class="grid2">${f('contacto_tel', 'Teléfono')}${f('contacto_email', 'Email', 'type="email"')}</div>
        </fieldset>
        <label>Notas<textarea name="notas" rows="3">${esc(v.notas || '')}</textarea></label>
        <div class="row end"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn primary">Guardar</button></div>
      </form>`, { wide: true });
    body.querySelector('#vetForm').onsubmit = async ev => {
      ev.preventDefault();
      try {
        const saved = await api('veterinarias.php' + (v.id ? '?id=' + v.id : ''), { method: v.id ? 'PUT' : 'POST', body: formData(ev.target) });
        closeModal(); toast('Ficha guardada'); onSaved && onSaved(saved);
      } catch (e) { toast(e.message, 'danger'); }
    };
  },

  /* ---------- Visita (programar / registrar resultado) ---------- */
  async visita(vi = {}) {
    const drogas = await loadDrogas();
    let vets = null;
    if (!vi.veterinaria_id) vets = await api('veterinarias.php');
    const estado = vi.estado || 'programada';
    const val = n => esc(vi[n] ?? '');
    const fecha = vi.fecha ? toInputDT(vi.fecha) : (() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return toInputDT(toISODate(d) + ' 10:00'); })();
    const drogaOpts = sel => '<option value="">Elegir droga…</option>' + drogas.map(d => `<option value="${d.id}" ${String(sel) === String(d.id) ? 'selected' : ''}>${esc(d.nombre_comercial)} (${esc(d.principio_activo)})</option>`).join('');
    const drogaRow = (d = {}) => `<div class="drug-row">
        <select name="d_id">${drogaOpts(d.droga_id)}</select>
        <select name="d_acc">${optionsHTML(L.accion_droga, d.accion || 'presentada')}</select>
        <input name="d_cant" type="number" min="0" placeholder="Cant." value="${esc(d.cantidad ?? '')}">
        <input name="d_com" placeholder="Comentario" value="${esc(d.comentario ?? '')}">
        <button type="button" class="icon-btn" data-rm>✕</button></div>`;

    const body = openModal(vi.id ? 'Visita' : (estado === 'programada' ? 'Programar visita' : 'Registrar visita'), `
      <form id="visitForm" class="stack">
        <fieldset><legend>Planificación</legend>
          ${vets ? `<label>Veterinaria *<select name="veterinaria_id" required><option value="">Elegir…</option>${vets.map(v => `<option value="${v.id}">${esc(v.nombre)}${v.zona ? ' · ' + esc(v.zona) : ''}</option>`).join('')}</select></label>`
                 : `<input type="hidden" name="veterinaria_id" value="${esc(vi.veterinaria_id)}">${vi.veterinaria ? `<p><b>${esc(vi.veterinaria)}</b></p>` : ''}`}
          <div class="grid2">
            <label>Fecha y hora *<input type="datetime-local" name="fecha" required value="${fecha}"></label>
            <label>Tipo de contacto<select name="tipo">${optionsHTML(L.tipo_visita, vi.tipo || 'presencial')}</select></label>
          </div>
          <label>Objetivo de la visita<input name="objetivo" value="${val('objetivo')}" placeholder="Ej: presentar producto X, cerrar pedido, dejar muestras"></label>
        </fieldset>

        <fieldset><legend>¿Qué pasó?</legend>
          <div class="seg" id="estadoSeg">${Object.entries(L.estado_visita).map(([k, t]) => `<label><input type="radio" name="estado" value="${k}" ${estado === k ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>

          <div data-show="no_realizada">
            <label>Motivo<select name="motivo_no_realizada"><option value="">Elegir…</option>${MOTIVOS_NO.map(m => `<option ${vi.motivo_no_realizada === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
          </div>

          <div data-show="realizada" class="stack">
            <div class="grid3">
              <label>Me atendió<input name="atendido_por" value="${val('atendido_por')}"></label>
              <label>Cargo<input name="cargo_atendido" value="${val('cargo_atendido')}"></label>
              <label>Duración (min)<input type="number" name="duracion_min" min="0" value="${val('duracion_min')}"></label>
            </div>
            <label>Resultado</label>
            <div class="seg">${Object.entries(L.resultado).map(([k, t]) => `<label><input type="radio" name="resultado" value="${k}" ${vi.resultado === k ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
            <label>Nivel de interés</label>
            <div class="stars">${[1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="interes" value="${n}" ${+vi.interes === n ? 'checked' : ''}><span>★</span></label>`).join('')}</div>

            <label>Drogas tratadas en la visita</label>
            <div id="drugRows">${(vi.drogas || []).map(drogaRow).join('')}</div>
            <button type="button" class="btn small" id="addDrug">＋ Agregar droga</button>

            <label>Comentarios<textarea name="comentarios" rows="3" placeholder="¿Qué se habló? ¿Cómo estuvo la visita?">${val('comentarios')}</textarea></label>
            <div class="grid2">
              <label>Objeciones<input name="objeciones" value="${val('objeciones')}" placeholder="Precio, ya usa otro, falta de stock…"></label>
              <label>Productos de la competencia que usa<input name="competencia" value="${val('competencia')}"></label>
            </div>
            <div class="grid2">
              <label>Muestras entregadas<input name="muestras_entregadas" value="${val('muestras_entregadas')}"></label>
              <label>Material entregado<input name="material_entregado" value="${val('material_entregado')}" placeholder="Folletos, vademécum, merchandising"></label>
            </div>
            <div class="grid2">
              <label class="inline"><input type="checkbox" name="pedido_realizado" ${+vi.pedido_realizado ? 'checked' : ''}> Hizo un pedido</label>
              <label>Monto del pedido<input type="number" step="0.01" min="0" name="monto_pedido" value="${val('monto_pedido')}"></label>
            </div>
          </div>
        </fieldset>

        <fieldset data-show="realizada,no_realizada"><legend>Seguimiento</legend>
          <div class="grid2">
            <label>Próximo paso<input name="proximo_paso" value="${val('proximo_paso')}" placeholder="Enviar precios, volver con muestras…"></label>
            <label>Fecha de seguimiento<input type="date" name="fecha_seguimiento" value="${val('fecha_seguimiento')}"></label>
          </div>
          <small class="muted">Si no ponés fecha, el sistema te avisa a los ${App.state.dias_seguimiento} días para preguntarte qué pasó.</small>
          <label class="inline"><input type="checkbox" name="programar_proxima"> Programar la próxima visita en la fecha de seguimiento</label>
        </fieldset>

        <div class="row end">
          ${vi.id ? '<button type="button" class="btn danger ghost" id="delVisit">Eliminar</button>' : ''}
          <span class="grow"></span>
          <button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn primary">Guardar</button></div>
      </form>`, { wide: true });

    const form = body.querySelector('#visitForm');
    const sync = () => {
      const e = form.querySelector('input[name=estado]:checked')?.value;
      form.querySelectorAll('[data-show]').forEach(s => (s.style.display = s.dataset.show.split(',').includes(e) ? '' : 'none'));
    };
    form.addEventListener('change', sync); sync();
    const rows = form.querySelector('#drugRows');
    form.querySelector('#addDrug').onclick = () => rows.insertAdjacentHTML('beforeend', drogaRow());
    rows.addEventListener('click', e => { if (e.target.matches('[data-rm]')) e.target.closest('.drug-row').remove(); });
    if (vi.id) form.querySelector('#delVisit').onclick = async () => {
      if (!confirm('¿Eliminar esta visita?')) return;
      await api('visitas.php?id=' + vi.id, { method: 'DELETE' }); closeModal(); toast('Visita eliminada'); App.route(); App.refreshAlerts();
    };

    form.onsubmit = async ev => {
      ev.preventDefault();
      const data = formData(form);
      const prog = data.programar_proxima; delete data.programar_proxima;
      ['d_id', 'd_acc', 'd_cant', 'd_com'].forEach(k => delete data[k]);
      if (data.estado === 'realizada') {
        data.drogas = [...rows.querySelectorAll('.drug-row')].map(r => ({
          droga_id: r.querySelector('[name=d_id]').value, accion: r.querySelector('[name=d_acc]').value,
          cantidad: r.querySelector('[name=d_cant]').value, comentario: r.querySelector('[name=d_com]').value,
        })).filter(d => d.droga_id);
      } else {
        // Limpia campos que no aplican al estado elegido
        if (data.estado !== 'no_realizada') delete data.motivo_no_realizada;
      }
      if (!data.resultado) delete data.resultado;
      if (!data.interes) delete data.interes;
      try {
        const saved = await api('visitas.php' + (vi.id ? '?id=' + vi.id : ''), { method: vi.id ? 'PUT' : 'POST', body: data });
        if (prog && data.fecha_seguimiento) {
          await api('visitas.php', { method: 'POST', body: { veterinaria_id: saved.veterinaria_id, fecha: data.fecha_seguimiento + ' 10:00', estado: 'programada', objetivo: data.proximo_paso || 'Seguimiento' } });
        }
        closeModal(); toast('Visita guardada'); App.route(); App.refreshAlerts();
      } catch (e) { toast(e.message, 'danger'); }
    };
  },

  /* ---------- Droga ---------- */
  droga(d = {}, onSaved) {
    const f = (n, label, attrs = '') => `<label>${label}<input name="${n}" value="${esc(d[n] ?? '')}" ${attrs}></label>`;
    const t = (n, label, rows = 2) => `<label>${label}<textarea name="${n}" rows="${rows}">${esc(d[n] ?? '')}</textarea></label>`;
    const body = openModal(d.id ? 'Editar droga' : 'Nueva droga', `
      <form id="drugForm" class="stack">
        <div class="grid2">${f('nombre_comercial', 'Nombre comercial *', 'required')}${f('principio_activo', 'Principio activo *', 'required')}</div>
        <div class="grid3">${f('laboratorio', 'Laboratorio')}${f('categoria', 'Categoría', 'placeholder="Antiparasitario, antibiótico…" list="cats"')}${f('especies', 'Especies')}</div>
        <datalist id="cats">${['Antiparasitario externo', 'Antiparasitario interno', 'Antibiótico', 'Antiinflamatorio (AINE)', 'Corticoide', 'Dermatológico', 'Vacuna', 'Suplemento', 'Anestésico', 'Hormonal', 'Oftálmico', 'Ótico'].map(c => `<option>${c}</option>`).join('')}</datalist>
        <div class="grid3">${f('presentacion', 'Presentación')}${f('via', 'Vía de administración')}${f('precio_referencia', 'Precio de referencia', 'type="number" step="0.01" min="0"')}</div>
        ${t('argumentos_venta', '💬 Argumentos de venta (qué decir al ofrecerla)', 3)}
        ${t('indicaciones', 'Indicaciones', 3)}
        ${t('dosis', 'Dosis')}
        <div class="grid2">${t('contraindicaciones', 'Contraindicaciones')}${t('efectos_adversos', 'Efectos adversos')}</div>
        <div class="grid2">${f('periodo_retiro', 'Período de retiro')}${f('competidores', 'Competidores')}</div>
        ${f('ficha_url', 'Link al prospecto / PDF', 'type="url"')}
        <label class="inline"><input type="checkbox" name="activo" ${d.id && !+d.activo ? '' : 'checked'}> Activa (se ofrece en visitas)</label>
        <div class="row end"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn primary">Guardar</button></div>
      </form>`, { wide: true });
    body.querySelector('#drugForm').onsubmit = async ev => {
      ev.preventDefault();
      try {
        await api('drogas.php' + (d.id ? '?id=' + d.id : ''), { method: d.id ? 'PUT' : 'POST', body: formData(ev.target) });
        closeModal(); toast('Droga guardada'); onSaved && onSaved();
      } catch (e) { toast(e.message, 'danger'); }
    };
  },
};
