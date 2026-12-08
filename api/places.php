<?php
/**
 * Búsqueda de veterinarias con Google Places (API New), hecha desde el servidor
 * para que la API key nunca llegue al navegador.
 *
 *  GET  /api/places.php?accion=estado                          ¿hay key? y cuánto se usó este mes
 *  GET  /api/places.php?accion=cerca&lat=&lng=&radio=          veterinarias alrededor de un punto
 *  GET  /api/places.php?accion=buscar&q=&lat=&lng=             búsqueda por texto (barrio, dirección, nombre)
 *  GET  /api/places.php?accion=zona&loc=&page=               veterinarias, clínicas y hospitales de una localidad
 *                                                             (20 por página, hasta 3 páginas; cada página es 1 búsqueda del cupo)
 *  GET  /api/places.php?accion=detalle&id=                     teléfono, web, horarios, calificación
 *  POST /api/places.php?accion=key   {key}                     guardar / borrar la key (admin)
 *
 * Para no pagar nunca, se cuentan los pedidos y se cortan antes del cupo gratis mensual de Google
 * (búsquedas "Pro": 5.000/mes; detalles "Enterprise": 1.000/mes). Los topes de abajo dejan margen.
 */
declare(strict_types=1);
require __DIR__ . '/../includes/api.php';
$u = require_login();

const GP_TOPES = [
    // tipo     => [por día, por mes]
    'busqueda' => [150, 4500],
    'detalle'  => [30, 900],
];
define('GP_URL', (string)cfg('google_places_url', 'https://places.googleapis.com/v1/'));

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

/** Reserva un pedido del cupo; si se llegó al tope, corta sin llamar a Google. */
function gp_reservar(string $tipo): void {
    $uso = gp_uso()[$tipo];
    if ($uso['hoy'] >= $uso['tope_dia'] || $uso['mes'] >= $uso['tope_mes']) {
        fail('Se llegó al tope gratis de Google por ' . ($uso['hoy'] >= $uso['tope_dia'] ? 'hoy' : 'este mes')
            . '. Mientras tanto se usa el mapa gratuito.', 429);
    }
    db()->prepare("INSERT INTO google_uso (dia, tipo, cantidad) VALUES (CURDATE(), ?, 1)
                   ON DUPLICATE KEY UPDATE cantidad = cantidad + 1")->execute([$tipo]);
}

function gp_call(string $method, string $path, string $fields, ?array $body = null, ?string $key = null): array {
    $key = $key ?? gp_key();
    if ($key === '') fail('Falta cargar la API key de Google en Ajustes', 400);
    $headers = [
        'Content-Type: application/json',
        'X-Goog-Api-Key: ' . $key,
        'X-Goog-FieldMask: ' . $fields,
    ];
    $payload = $body !== null ? json_encode($body, JSON_UNESCAPED_UNICODE) : null;
    if (function_exists('curl_init')) {
        $ch = curl_init(GP_URL . $path);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CUSTOMREQUEST  => $method,
            CURLOPT_HTTPHEADER     => $headers,
            CURLOPT_TIMEOUT        => 12,
            CURLOPT_CONNECTTIMEOUT => 6,
        ]);
        if ($payload !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
        $raw = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);
    } else {
        $ctx = stream_context_create(['http' => [
            'method' => $method, 'header' => implode("\r\n", $headers),
            'content' => $payload ?? '', 'timeout' => 12, 'ignore_errors' => true,
        ]]);
        $raw = @file_get_contents(GP_URL . $path, false, $ctx);
        $code = 0;
        foreach ($http_response_header ?? [] as $h) if (preg_match('#^HTTP/\S+ (\d+)#', $h, $m)) $code = (int)$m[1];
        $err = $raw === false ? 'sin conexión' : '';
    }
    if ($raw === false || $raw === '' || $code === 0) fail('Google no respondió (' . ($err ?: 'sin conexión') . ')', 502);
    $data = json_decode((string)$raw, true);
    if ($code >= 400) {
        $msg = $data['error']['message'] ?? ('HTTP ' . $code);
        error_log('Google Places: ' . $msg);
        if ($code === 400 && stripos($msg, 'API key') !== false) fail('La API key de Google no es válida', 400);
        if ($code === 403) fail('Google rechazó la key: revisá que "Places API (New)" esté habilitada y la facturación activa', 403);
        fail('Error de Google: ' . $msg, 502);
    }
    return is_array($data) ? $data : [];
}

/** Lista resumida para el mapa (campos "Pro": no tocan el cupo caro). */
const GP_LISTA = 'places.id,places.displayName,places.formattedAddress,places.shortFormattedAddress,places.location,places.businessStatus,places.types,places.primaryType';

function gp_item(array $p): array {
    return [
        'id'        => $p['id'] ?? '',
        'nombre'    => $p['displayName']['text'] ?? 'Sin nombre',
        'direccion' => $p['shortFormattedAddress'] ?? ($p['formattedAddress'] ?? ''),
        'lat'       => $p['location']['latitude'] ?? null,
        'lng'       => $p['location']['longitude'] ?? null,
        'cerrada'   => ($p['businessStatus'] ?? '') === 'CLOSED_PERMANENTLY',
        'tipos'     => array_values(array_unique(array_merge([$p['primaryType'] ?? ''], $p['types'] ?? []))),
    ];
}

/** Rubros que interesan: veterinarias/clínicas/hospitales y pet shops (incluye cadenas como Puppis o Natural Life). */
const GP_RUBROS = ['vet' => ['veterinary_care'], 'pet' => ['pet_store']];

function gp_es_rubro(array $it): bool {
    return (bool)array_intersect($it['tipos'], array_merge(...array_values(GP_RUBROS)));
}

function gp_cerca(float $lat, float $lng, float $radio, array $tipos): array {
    gp_reservar('busqueda');
    return gp_lista(gp_call('POST', 'places:searchNearby', GP_LISTA, [
        'includedTypes' => $tipos,
        'maxResultCount' => 20,
        'rankPreference' => 'DISTANCE',
        'languageCode' => 'es', 'regionCode' => 'AR',
        'locationRestriction' => ['circle' => ['center' => ['latitude' => $lat, 'longitude' => $lng], 'radius' => $radio]],
    ]));
}

function gp_dist(float $lat1, float $lng1, float $lat2, float $lng2): float {
    $x = deg2rad($lng2 - $lng1) * cos(deg2rad(($lat1 + $lat2) / 2));
    $y = deg2rad($lat2 - $lat1);
    return sqrt($x * $x + $y * $y) * 6371000;
}

function gp_lista(array $data): array {
    $out = [];
    foreach ($data['places'] ?? [] as $p) {
        $it = gp_item($p);
        if ($it['id'] !== '' && $it['lat'] !== null && !$it['cerrada']) $out[] = $it;
    }
    return $out;
}

function coord(string $k): float {
    if (!isset($_GET[$k]) || !is_numeric($_GET[$k])) fail("Falta $k");
    return (float)$_GET[$k];
}

$accion = $_GET['accion'] ?? '';

if (method() === 'POST' && $accion === 'key') {
    require_admin($u);
    $key = trim((string)(body()['key'] ?? ''));
    if ($key === '') {
        db()->prepare("DELETE FROM ajustes WHERE clave = 'google_places_key'")->execute();
        json_out(['ok' => true, 'activo' => false]);
    }
    if (!preg_match('/^[A-Za-z0-9_\-]{20,80}$/', $key)) fail('Eso no parece una API key de Google (empieza con "AIza…")');
    // Prueba gratis: pedir solo los IDs (SKU "IDs only", sin costo).
    gp_call('POST', 'places:searchText', 'places.id', ['textQuery' => 'veterinaria Buenos Aires', 'pageSize' => 1], $key);
    db()->prepare("REPLACE INTO ajustes (clave, valor) VALUES ('google_places_key', ?)")->execute([$key]);
    json_out(['ok' => true, 'activo' => true]);
}

if (method() !== 'GET') fail('Método no permitido', 405);

switch ($accion) {
case 'estado':
    $k = gp_key();
    json_out(['activo' => $k !== '', 'key' => $k !== '' ? substr($k, 0, 6) . '…' . substr($k, -4) : '', 'uso' => gp_uso()]);

case 'cerca':
    $lat = coord('lat'); $lng = coord('lng');
    $radio = (float)max(200, min(50000, (int)($_GET['radio'] ?? 2000)));
    $que = $_GET['que'] ?? 'todo';
    // Google da hasta 20 por pedido: se pide por separado veterinarias y pet shops para no perder ninguno.
    $porId = [];
    foreach (GP_RUBROS as $rubro => $tipos) {
        if ($que !== 'todo' && $que !== $rubro) continue;
        foreach (gp_cerca($lat, $lng, $radio, $tipos) as $it) $porId[$it['id']] = $it;
    }
    $out = array_values($porId);
    usort($out, fn($a, $b) => gp_dist($lat, $lng, $a['lat'], $a['lng']) <=> gp_dist($lat, $lng, $b['lat'], $b['lng']));
    json_out($out);

case 'buscar':
    $q = trim((string)($_GET['q'] ?? ''));
    if ($q === '') fail('Escribí qué buscar');
    if (mb_strlen($q) > 120) $q = mb_substr($q, 0, 120);
    $lat = coord('lat'); $lng = coord('lng');
    gp_reservar('busqueda');
    $todos = gp_lista(gp_call('POST', 'places:searchText', GP_LISTA, [
        'textQuery' => $q,
        'pageSize' => 20,
        'languageCode' => 'es', 'regionCode' => 'AR',
        'locationBias' => ['circle' => ['center' => ['latitude' => $lat, 'longitude' => $lng], 'radius' => 30000.0]],
    ]));
    // Veterinarias / pet shops por nombre (ej. "Puppis", "Natural Life", "Dr. Perro").
    $rubro = array_values(array_filter($todos, 'gp_es_rubro'));
    if ($rubro) json_out(['items' => $rubro, 'lugar' => null]);
    // Si es un barrio o una dirección, el navegador busca alrededor de ese punto.
    foreach ($todos as $it) {
        if (array_intersect($it['tipos'], ['political', 'locality', 'sublocality', 'neighborhood', 'route', 'street_address', 'premise', 'geocode', 'administrative_area_level_2'])) {
            json_out(['items' => [], 'lugar' => ['lat' => $it['lat'], 'lng' => $it['lng'], 'nombre' => $it['nombre']]]);
        }
    }
    json_out(['items' => [], 'lugar' => null]);

case 'zona':
    $loc = trim((string)($_GET['loc'] ?? ''));
    if ($loc === '' || mb_strlen($loc) > 80) fail('Falta la localidad');
    $page = (string)($_GET['page'] ?? '');
    if ($page !== '' && !preg_match('/^[A-Za-z0-9_\-=]{10,2000}$/', $page)) fail('Página inválida');
    $region = (string)cfg('zona_region', 'Buenos Aires, Argentina');
    $req = [
        'textQuery' => "veterinaria en $loc, $region",
        'includedType' => 'veterinary_care',
        'pageSize' => 20,
        'languageCode' => 'es', 'regionCode' => 'AR',
    ];
    if ($page !== '') $req['pageToken'] = $page;
    gp_reservar('busqueda');
    $data = gp_call('POST', 'places:searchText', GP_LISTA . ',places.addressComponents,places.googleMapsUri,nextPageToken', $req);
    $items = [];
    foreach ($data['places'] ?? [] as $p) {
        $it = gp_item($p);
        if ($it['id'] === '' || $it['lat'] === null || $it['cerrada']) continue;
        $comp = [];
        foreach ($p['addressComponents'] ?? [] as $c) foreach ($c['types'] ?? [] as $t) $comp[$t] = $comp[$t] ?? ($c['longText'] ?? '');
        $calle = trim(($comp['route'] ?? '') . ' ' . ($comp['street_number'] ?? ''));
        $it['calle'] = $calle;
        $it['barrio'] = $comp['neighborhood'] ?? $comp['sublocality_level_1'] ?? $comp['sublocality'] ?? $comp['locality'] ?? '';
        $it['partido'] = $comp['administrative_area_level_2'] ?? ($comp['locality'] ?? '');
        $it['lugares'] = array_values(array_unique(array_filter($comp)));
        $it['google_url'] = $p['googleMapsUri'] ?? '';
        $items[] = $it;
    }
    json_out(['items' => $items, 'next' => $data['nextPageToken'] ?? null, 'uso' => gp_uso()['busqueda']]);

case 'detalle':
    $id = (string)($_GET['id'] ?? '');
    if (!preg_match('/^[A-Za-z0-9_\-]{10,300}$/', $id)) fail('Lugar inválido');
    $cache = $_SESSION['gp_det'][$id] ?? null;
    if ($cache && $cache['t'] > time() - 3600) json_out($cache['d']);
    gp_reservar('detalle');
    $p = gp_call('GET', 'places/' . rawurlencode($id) . '?languageCode=es&regionCode=AR',
        'id,displayName,formattedAddress,shortFormattedAddress,location,addressComponents,nationalPhoneNumber,'
        . 'internationalPhoneNumber,websiteUri,googleMapsUri,rating,userRatingCount,regularOpeningHours.weekdayDescriptions,businessStatus');
    $comp = [];
    foreach ($p['addressComponents'] ?? [] as $c) foreach ($c['types'] ?? [] as $t) $comp[$t] = $comp[$t] ?? ($c['longText'] ?? '');
    $calle = trim(($comp['route'] ?? '') . ' ' . ($comp['street_number'] ?? ''));
    $tel = $p['nationalPhoneNumber'] ?? '';
    $d = [
        'place_id'     => $p['id'] ?? $id,
        'nombre'       => $p['displayName']['text'] ?? '',
        'direccion'    => $calle !== '' ? $calle : ($p['shortFormattedAddress'] ?? ($p['formattedAddress'] ?? '')),
        'localidad'    => $comp['neighborhood'] ?? $comp['sublocality_level_1'] ?? $comp['sublocality'] ?? $comp['locality'] ?? $comp['administrative_area_level_2'] ?? '',
        '_estado'      => $comp['administrative_area_level_1'] ?? '',
        'telefono'     => $tel,
        // En Argentina los celulares (+54 9 …) suelen ser WhatsApp.
        'whatsapp'     => preg_match('/^\+54\s?9/', $p['internationalPhoneNumber'] ?? '') ? preg_replace('/\D/', '', $p['internationalPhoneNumber']) : '',
        'email'        => '',
        'web'          => $p['websiteUri'] ?? '',
        'google_url'   => $p['googleMapsUri'] ?? '',
        'lat'          => $p['location']['latitude'] ?? null,
        'lng'          => $p['location']['longitude'] ?? null,
        'rating'       => $p['rating'] ?? null,
        'cant_resenas' => $p['userRatingCount'] ?? null,
        'horarios'     => implode("\n", $p['regularOpeningHours']['weekdayDescriptions'] ?? []),
        'cerrada'      => ($p['businessStatus'] ?? '') === 'CLOSED_PERMANENTLY',
    ];
    $_SESSION['gp_det'][$id] = ['t' => time(), 'd' => $d];
    json_out($d);

default:
    fail('Acción desconocida');
}
