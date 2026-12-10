<?php
/**
 * Datos de configuración para el frontend: usuario actual, zonas, usuarios (admin)
 * y la configuración pública del mapa.
 *  GET  /api/catalogos.php
 *  POST /api/catalogos.php?accion=zona         {nombre, color}             (admin)
 *  POST /api/catalogos.php?accion=localidades  {zona_id, localidades}    (admin) una por línea
 *  POST /api/catalogos.php?accion=usuario      {nombre, email, password, rol} (admin)
 *  POST /api/catalogos.php?accion=password     {actual, nueva}
 */
declare(strict_types=1);
require __DIR__ . '/../includes/api.php';
$u = require_login();

if (method() === 'GET') {
    json_out([
        'usuario'  => $u,
        'zonas'    => db()->query("SELECT * FROM zonas ORDER BY id")->fetchAll(),
        'usuarios' => $u['rol'] === 'admin'
            ? db()->query("SELECT id, nombre, email, rol, activo FROM usuarios ORDER BY nombre")->fetchAll() : [],
        'mapa' => [
            'apiKey' => cfg('google_maps_api_key', ''),
            'mapId'  => cfg('google_map_id', 'DEMO_MAP_ID'),
            'center' => ['lat' => (float)cfg('map_center_lat', -34.6037), 'lng' => (float)cfg('map_center_lng', -58.3816)],
            'zoom'   => (int)cfg('map_zoom', 13),
            // Búsqueda con Google Places: el navegador llama directo a Google (assets/js/gplaces.js).
            // La key va restringida por sitio web en Google Cloud, por eso puede viajar al navegador.
            'google'     => (ajuste('google_places_key', '') ?? '') !== '',
            'googleKey'  => (string)(ajuste('google_places_key', '') ?? ''),
            'googleUrl'  => (string)cfg('google_places_url', ''),
            'zonaRegion' => (string)cfg('zona_region', 'Buenos Aires, Argentina'),
        ],
        'dias_seguimiento' => (int)cfg('dias_seguimiento', 7),
    ]);
}

if (method() !== 'POST') fail('Método no permitido', 405);
$d = body();

switch ($_GET['accion'] ?? '') {
case 'zona':
    require_admin($u);
    if (empty($d['nombre'])) fail('Falta el nombre de la zona');
    $color = preg_match('/^#[0-9a-fA-F]{6}$/', $d['color'] ?? '') ? $d['color'] : '#64748b';
    json_out(['id' => insert_row('zonas', ['nombre' => trim($d['nombre']), 'color' => $color])], 201);

case 'localidades':
    require_admin($u);
    $id = (int)($d['zona_id'] ?? 0) ?: fail('Falta la zona');
    $locs = array_filter(array_map('trim', preg_split('/[\r\n,;]+/', (string)($d['localidades'] ?? ''))), 'strlen');
    $locs = array_slice(array_values(array_unique(array_map(fn($x) => mb_substr($x, 0, 80), $locs))), 0, 120);
    db()->prepare("UPDATE zonas SET localidades = ? WHERE id = ?")->execute([implode("\n", $locs), $id]);
    json_out(['ok' => true, 'localidades' => $locs]);

case 'usuario':
    require_admin($u);
    if (empty($d['nombre']) || empty($d['email']) || strlen($d['password'] ?? '') < 6) fail('Nombre, email y contraseña (mín. 6) son obligatorios');
    json_out(['id' => insert_row('usuarios', [
        'nombre' => trim($d['nombre']),
        'email' => strtolower(trim($d['email'])),
        'password_hash' => password_hash($d['password'], PASSWORD_DEFAULT),
        'rol' => ($d['rol'] ?? '') === 'admin' ? 'admin' : 'visitador',
    ])], 201);

case 'password':
    $st = db()->prepare("SELECT password_hash FROM usuarios WHERE id = ?");
    $st->execute([$u['id']]);
    if (!password_verify($d['actual'] ?? '', (string)$st->fetchColumn())) fail('La contraseña actual no es correcta');
    if (strlen($d['nueva'] ?? '') < 6) fail('La nueva contraseña debe tener al menos 6 caracteres');
    db()->prepare("UPDATE usuarios SET password_hash = ? WHERE id = ?")->execute([password_hash($d['nueva'], PASSWORD_DEFAULT), $u['id']]);
    json_out(['ok' => true]);

default:
    fail('Acción desconocida');
}
