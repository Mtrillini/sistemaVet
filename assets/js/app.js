/* Arranque y enrutador por hash (#inicio, #mapa, #fichas, #ficha/ID, #agenda[/fecha], #alertas, #drogas, #ajustes). */
'use strict';

Object.assign(App, {
  async loadCatalogos() {
    const c = await api('catalogos.php');
    Object.assign(App.state, { usuario: c.usuario, zonas: c.zonas, usuarios: c.usuarios, mapa: c.mapa, dias_seguimiento: c.dias_seguimiento });
  },

  async refreshAlerts() {
    try {
      const a = await api('alertas.php');
      const b = document.getElementById('alertCount');
      b.textContent = a.total;
      b.classList.toggle('hidden', !a.total);
    } catch (e) { /* silencioso */ }
  },

  async route() {
    const [name, arg] = (location.hash.slice(1) || 'inicio').split('/');
    const view = Views[name] ? name : 'inicio';
    document.querySelectorAll('.sidebar a').forEach(a => a.classList.toggle('active', a.dataset.route === (view === 'ficha' ? 'fichas' : view)));
    document.getElementById('sidebar').classList.remove('open');
    const el = document.getElementById('view');
    el.className = 'view view-' + view;
    // Mantener la pantalla anterior mientras carga evita parpadeos, salvo el mapa que se recrea.
    try {
      await Views[view].call(Views, el, arg);
    } catch (e) {
      console.error(e);
      el.innerHTML = `<div class="card"><h2>Ups</h2><p class="danger-text">${esc(e.message)}</p></div>`;
    }
  },
});

document.addEventListener('click', e => {
  if (e.target.matches('[data-close]') || e.target.id === 'modal') closeModal();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
document.getElementById('menuBtn').onclick = () => document.getElementById('sidebar').classList.toggle('open');
window.addEventListener('hashchange', () => { closeModal(); App.route(); });

(async () => {
  try {
    await App.loadCatalogos();
  } catch (e) {
    document.getElementById('view').innerHTML = `<div class="card"><h2>No se pudo conectar</h2><p class="danger-text">${esc(e.message)}</p><p>Revisá la configuración de la base de datos en <code>config/config.php</code>.</p></div>`;
    return;
  }
  App.route();
  App.refreshAlerts();
  setInterval(() => App.refreshAlerts(), 5 * 60 * 1000);
})();
