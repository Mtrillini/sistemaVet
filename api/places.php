<?php
/**
 * Google Places: el navegador llama directo a Google (assets/js/gplaces.js).
 * Este archivo solo guarda la key y lleva la cuenta del cupo gratis, así el hosting
 * no tiene que esperar las respuestas de Google (antes eso lo saturaba).
 *
 *  GET  /api/places.php?accion=estado                ¿hay key? y cuánto se usó
 *  POST /api/places.php?accion=reservar {tipo, n}    anota n pedidos (busqueda|detalle); 429 si se pasa del tope
 *  POST /api/places.php?accion=key      {key}        guardar / borrar la key (admin; el navegador la prueba antes)
 *
 * Para no pagar nunca, se cortan los pedidos antes del cupo gratis mensual de Google
 * (búsquedas "Pro": 5.000/mes; detalles "Enterprise": 1.000/mes). Los topes dejan margen.
 */
declare(strict_types=1);
require __DIR__ . '/../includes/api.php';
$u = require_login();

const GP_TOPES = [
    // tipo     => [por día, por mes]
    'busqueda' => [150, 4500],
    'detalle'  => [30, 900],
];

function gp_key(): string {
    return (string)ajuste('google_places_key', '');
}

function gp_uso(): array {
    $out = [];
    foreach (array_keys(GP_TOPES) as $tipo) {
        $st = db()->prepare("SELECT
              COALESCE(SUM(CASE WHEN dia = CURDATE() THEN cantidad END), 0) AS hoy,
              COALESCE(SUM(cantidad), 0) AS mes
            FROM google_uso WHERE tipo = ? AND dia >= DATE_FORMAT(CURDATE(), '%Y-%m-01')");
        $st->execute([$tipo]);
        $r = $st->fetch();
        $out[$tipo] = ['hoy' => (int)$r['hoy'], 'mes' => (int)$r['mes'],
            'tope_dia' => GP_TOPES[$tipo][0], 'tope_mes' => GP_TOPES[$tipo][1]];
    }
    return $out;
}

/** Reserva n pedidos del cupo; si se pasa del tope, corta (y el navegador no llama a Google). */
function gp_reservar(string $tipo, int $n = 1): array {
    $uso = gp_uso()[$tipo];
    if ($uso['hoy'] + $n > $uso['tope_dia'] || $uso['mes'] + $n > $uso['tope_mes']) {
        fail('Se llegó al tope gratis de Google por ' . ($uso['hoy'] >= $uso['tope_dia'] ? 'hoy' : 'este mes')
            . '. Mientras tanto se usa el mapa gratuito.', 429);
    }
    db()->prepare("INSERT INTO google_uso (dia, tipo, cantidad) VALUES (CURDATE(), ?, ?)
                   ON DUPLICATE KEY UPDATE cantidad = cantidad + VALUES(cantidad)")->execute([$tipo, $n]);
    $uso['hoy'] += $n; $uso['mes'] += $n;
    return $uso;
}

$accion = $_GET['accion'] ?? '';

if (method() === 'POST' && $accion === 'reservar') {
    $d = body();
    $tipo = (string)($d['tipo'] ?? '');
    if (!isset(GP_TOPES[$tipo])) fail('Tipo inválido');
    if (gp_key() === '') fail('Falta cargar la API key de Google en Ajustes', 400);
    json_out(['ok' => true, 'uso' => gp_reservar($tipo, max(1, min(3, (int)($d['n'] ?? 1))))]);
}

if (method() === 'POST' && $accion === 'key') {
    require_admin($u);
    $key = trim((string)(body()['key'] ?? ''));
    if ($key === '') {
        db()->prepare("DELETE FROM ajustes WHERE clave = 'google_places_key'")->execute();
        json_out(['ok' => true, 'activo' => false]);
    }
    if (!preg_match('/^[A-Za-z0-9_\-]{20,80}$/', $key)) fail('Eso no parece una API key de Google (empieza con "AIza…")');
    db()->prepare("REPLACE INTO ajustes (clave, valor) VALUES ('google_places_key', ?)")->execute([$key]);
    json_out(['ok' => true, 'activo' => true]);
}

if (method() !== 'GET') fail('Método no permitido', 405);

if ($accion === 'estado') {
    $k = gp_key();
    json_out(['activo' => $k !== '', 'key' => $k !== '' ? substr($k, 0, 6) . '…' . substr($k, -4) : '', 'uso' => gp_uso()]);
}
fail('Acción desconocida');
