<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
$u = current_user();
if (!$u) { header('Location: login.php'); exit; }
?><!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="csrf-token" content="<?= e(csrf_token()) ?>">
  <title>VetVisitas</title>
  <link rel="stylesheet" href="assets/vendor/leaflet/leaflet.css">
  <link rel="stylesheet" href="assets/css/app.css?v=4">
</head>
<body>
  <header class="topbar">
    <button class="icon-btn only-mobile" id="menuBtn" aria-label="Menú">☰</button>
    <div class="brand">🐾 VetVisitas</div>
    <div class="topbar-right">
      <a href="#alertas" class="bell" title="Alertas">🔔<span id="alertCount" class="badge hidden">0</span></a>
      <span class="user-name"><?= e($u['nombre']) ?></span>
      <a href="logout.php" class="btn small ghost">Salir</a>
    </div>
  </header>

  <nav class="sidebar" id="sidebar">
    <a href="#inicio"   data-route="inicio">🏠 Inicio</a>
    <a href="#zona"     data-route="zona">🔎 Buscar por zona</a>
    <a href="#fichas"   data-route="fichas">📋 Veterinarias</a>
    <a href="#mapa"     data-route="mapa">🗺️ Mapa</a>
    <a href="#agenda"   data-route="agenda">📅 Agenda</a>
    <a href="#alertas"  data-route="alertas">🔔 Alertas</a>
    <a href="#drogas"   data-route="drogas">💊 Drogas</a>
    <a href="#ajustes"  data-route="ajustes">⚙️ Ajustes</a>
  </nav>

  <main id="view" class="view"></main>

  <!-- Modal genérico -->
  <div class="modal-backdrop hidden" id="modal">
    <div class="modal" role="dialog" aria-modal="true">
      <div class="modal-head"><h3 id="modalTitle"></h3><button class="icon-btn" data-close>✕</button></div>
      <div class="modal-body" id="modalBody"></div>
    </div>
  </div>
  <div id="toast" class="toast hidden"></div>

  <script src="assets/vendor/leaflet/leaflet.js"></script>
  <script>window.LeafletLib = L.noConflict(); /* "L" lo usa util.js para las etiquetas */</script>
  <script src="assets/js/util.js"></script>
  <script src="assets/js/gplaces.js?v=2"></script>
  <script src="assets/js/map.js?v=9"></script>
  <script src="assets/js/views.js?v=8"></script>
  <script src="assets/js/zona.js?v=3"></script>
  <script src="assets/js/forms.js?v=2"></script>
  <script src="assets/js/app.js"></script>
</body>
</html>
