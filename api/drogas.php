<?php
/**
 * Catálogo de drogas / productos.
 *  GET /api/drogas.php[?q=texto&categoria=X&todas=1]   GET ?id=1
 *  POST, PUT ?id=, DELETE ?id=   (solo admin)
 */
declare(strict_types=1);
require __DIR__ . '/../includes/api.php';
$u = require_login();

const DROGA_FIELDS = ['nombre_comercial','principio_activo','laboratorio','categoria','especies','presentacion',
    'via','indicaciones','dosis','contraindicaciones','efectos_adversos','periodo_retiro','argumentos_venta',
    'competidores','precio_referencia','ficha_url','activo'];

function load_droga(int $id): array {
    $st = db()->prepare("SELECT * FROM drogas WHERE id = ?");
    $st->execute([$id]);
    return $st->fetch() ?: fail('Droga no encontrada', 404);
}

switch (method()) {
case 'GET':
    if ($id = int_param('id')) {
        $d = load_droga($id);
        // Estadística rápida: cómo le fue a esta droga en las visitas
        $st = db()->prepare("SELECT accion, COUNT(*) AS n FROM visita_drogas WHERE droga_id = ? GROUP BY accion");
        $st->execute([$id]);
        $d['estadisticas'] = $st->fetchAll(PDO::FETCH_KEY_PAIR);
        json_out($d);
    }
    $where = []; $p = [];
    if (empty($_GET['todas'])) $where[] = 'activo = 1';
    if (!empty($_GET['q'])) {
        $where[] = '(nombre_comercial LIKE :q OR principio_activo LIKE :q OR indicaciones LIKE :q OR especies LIKE :q)';
        $p['q'] = '%' . $_GET['q'] . '%';
    }
    if (!empty($_GET['categoria'])) { $where[] = 'categoria = :c'; $p['c'] = $_GET['categoria']; }
    $sql = 'SELECT * FROM drogas' . ($where ? ' WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY nombre_comercial';
    $st = db()->prepare($sql);
    $st->execute($p);
    json_out($st->fetchAll());

case 'POST':
    require_admin($u);
    $row = pick(body(), DROGA_FIELDS);
    if (empty($row['nombre_comercial']) || empty($row['principio_activo'])) fail('Nombre comercial y principio activo son obligatorios');
    $row['activo'] = isset($row['activo']) ? (empty($row['activo']) ? 0 : 1) : 1;
    json_out(load_droga(insert_row('drogas', $row)), 201);

case 'PUT':
    require_admin($u);
    $id = int_param('id') ?? fail('Falta id');
    load_droga($id);
    $row = pick(body(), DROGA_FIELDS);
    if (array_key_exists('activo', $row)) $row['activo'] = empty($row['activo']) ? 0 : 1;
    update_row('drogas', $id, $row);
    json_out(load_droga($id));

case 'DELETE':
    require_admin($u);
    $id = int_param('id') ?? fail('Falta id');
    db()->prepare("DELETE FROM drogas WHERE id = ?")->execute([$id]);
    json_out(['ok' => true]);

default:
    fail('Método no permitido', 405);
}
