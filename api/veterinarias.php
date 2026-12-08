<?php
/**
 * Fichas de veterinarias.
 *  GET    /api/veterinarias.php                 listado (filtros: q, zona_id, estado, categoria)
 *  GET    /api/veterinarias.php?id=1            ficha completa con historial de visitas
 *  GET    /api/veterinarias.php?place_id=XYZ    ¿ya está guardada esta veterinaria de Google?
 *  POST   /api/veterinarias.php                 crear ficha
 *  POST   /api/veterinarias.php?accion=lote     guardar varias de una (búsqueda por zona): {zona_id, items:[…]}
 *  PUT    /api/veterinarias.php?id=1            modificar ficha
 *  DELETE /api/veterinarias.php?id=1            eliminar ficha (y sus visitas)
 */
declare(strict_types=1);
require __DIR__ . '/../includes/api.php';
$u = require_login();

const VET_FIELDS = ['place_id','nombre','direccion','localidad','telefono','whatsapp','email','web','google_url',
    'lat','lng','rating','cant_resenas','horarios','zona_id','establecimiento','tipo','categoria','estado','frecuencia_dias',
    'mejor_horario','contacto_nombre','contacto_cargo','contacto_tel','contacto_email','cant_veterinarios',
    'distribuidor','notas','usuario_id'];

const VET_SELECT = "
  SELECT v.*, z.nombre AS zona, z.color AS zona_color, us.nombre AS visitador,
    (SELECT MAX(fecha) FROM visitas WHERE veterinaria_id = v.id AND estado = 'realizada') AS ultima_visita,
    (SELECT MIN(fecha) FROM visitas WHERE veterinaria_id = v.id AND estado = 'programada' AND fecha >= CURDATE()) AS proxima_visita,
    (SELECT COUNT(*)   FROM visitas WHERE veterinaria_id = v.id AND estado = 'realizada') AS total_visitas
  FROM veterinarias v
  LEFT JOIN zonas z ON z.id = v.zona_id
  LEFT JOIN usuarios us ON us.id = v.usuario_id";

function load_vet(array $u, int $id): array {
    [$own, $p] = owner_filter($u, 'v');
    $st = db()->prepare(VET_SELECT . " WHERE v.id = :id AND $own");
    $st->execute(['id' => $id] + $p);
    $vet = $st->fetch();
    if (!$vet) fail('Veterinaria no encontrada', 404);
    return $vet;
}

function validate_vet(array $row, bool $creating): void {
    if ($creating && empty($row['nombre'])) fail('El nombre es obligatorio');
    if (array_key_exists('nombre', $row) && empty($row['nombre'])) fail('El nombre es obligatorio');
    $enums = [
        'establecimiento' => ['veterinaria','clinica','hospital'],
        'tipo' => ['pequenos','grandes','mixta','hospital','petshop','otro'],
        'categoria' => ['A','B','C'],
        'estado' => ['prospecto','activo','inactivo','perdido'],
    ];
    foreach ($enums as $k => $vals) {
        if (isset($row[$k]) && !in_array($row[$k], $vals, true)) fail("Valor inválido para $k");
    }
}

switch (method()) {
case 'GET':
    if ($id = int_param('id')) {
        $vet = load_vet($u, $id);
        $st = db()->prepare("SELECT vi.*, us.nombre AS visitador FROM visitas vi
            LEFT JOIN usuarios us ON us.id = vi.usuario_id
            WHERE vi.veterinaria_id = ? ORDER BY vi.fecha DESC");
        $st->execute([$id]);
        $visitas = $st->fetchAll();
        if ($visitas) {
            $ids = implode(',', array_map(fn($x) => (int)$x['id'], $visitas));
            $dr = db()->query("SELECT vd.*, d.nombre_comercial FROM visita_drogas vd
                JOIN drogas d ON d.id = vd.droga_id WHERE vd.visita_id IN ($ids)")->fetchAll();
            $byVisit = [];
            foreach ($dr as $r) $byVisit[$r['visita_id']][] = $r;
            foreach ($visitas as &$vi) $vi['drogas'] = $byVisit[$vi['id']] ?? [];
            unset($vi);
        }
        $vet['visitas'] = $visitas;
        json_out($vet);
    }

    if (!empty($_GET['place_id'])) {
        $st = db()->prepare("SELECT id, nombre, usuario_id FROM veterinarias WHERE place_id = ?");
        $st->execute([$_GET['place_id']]);
        json_out(['ficha' => $st->fetch() ?: null]);
    }

    [$own, $params] = owner_filter($u, 'v');
    $where = [$own];
    if (!empty($_GET['q'])) {
        $where[] = "(v.nombre LIKE :q OR v.direccion LIKE :q OR v.localidad LIKE :q OR v.contacto_nombre LIKE :q)";
        $params['q'] = '%' . $_GET['q'] . '%';
    }
    foreach (['zona_id', 'estado', 'categoria', 'tipo', 'establecimiento'] as $f) {
        if (!empty($_GET[$f])) { $where[] = "v.$f = :$f"; $params[$f] = $_GET[$f]; }
    }
    $st = db()->prepare(VET_SELECT . ' WHERE ' . implode(' AND ', $where) . ' ORDER BY v.nombre');
    $st->execute($params);
    json_out($st->fetchAll());

case 'POST':
    if (($_GET['accion'] ?? '') === 'lote') {
        $b = body();
        $zona = isset($b['zona_id']) && $b['zona_id'] !== '' ? (int)$b['zona_id'] : null;
        $items = is_array($b['items'] ?? null) ? array_slice($b['items'], 0, 500) : [];
        if (!$items) fail('No elegiste ninguna');
        $existe = db()->prepare("SELECT id FROM veterinarias WHERE place_id = ?");
        $creadas = 0; $repetidas = 0;
        db()->beginTransaction();
        foreach ($items as $it) {
            if (!is_array($it)) continue;
            $row = pick($it, ['place_id','nombre','direccion','localidad','telefono','whatsapp','email','web',
                'google_url','lat','lng','horarios','establecimiento']);
            if (empty($row['nombre'])) continue;
            $row['nombre'] = mb_substr((string)$row['nombre'], 0, 200);
            if (!in_array($row['establecimiento'] ?? '', ['veterinaria','clinica','hospital'], true)) $row['establecimiento'] = 'veterinaria';
            if (!empty($row['place_id'])) {
                $existe->execute([$row['place_id']]);
                if ($existe->fetchColumn()) { $repetidas++; continue; }
            }
            $row['zona_id'] = $zona;
            $row['tipo'] = $row['establecimiento'] === 'hospital' ? 'hospital' : 'pequenos';
            $row['estado'] = 'prospecto';
            $row['usuario_id'] = $u['id'];
            insert_row('veterinarias', $row);
            $creadas++;
        }
        db()->commit();
        json_out(['creadas' => $creadas, 'repetidas' => $repetidas], 201);
    }
    $row = pick(body(), VET_FIELDS);
    validate_vet($row, true);
    if (!empty($row['place_id'])) {
        $st = db()->prepare("SELECT id FROM veterinarias WHERE place_id = ?");
        $st->execute([$row['place_id']]);
        if ($ex = $st->fetchColumn()) fail('Esta veterinaria ya está guardada (ficha #' . $ex . ')', 409);
    }
    if ($u['rol'] !== 'admin' || empty($row['usuario_id'])) $row['usuario_id'] = $u['id'];
    $id = insert_row('veterinarias', $row);
    json_out(load_vet($u, $id), 201);

case 'PUT':
    $id = int_param('id') ?? fail('Falta id');
    load_vet($u, $id); // verifica permisos
    $row = pick(body(), VET_FIELDS);
    unset($row['place_id']);
    if ($u['rol'] !== 'admin') unset($row['usuario_id']);
    validate_vet($row, false);
    update_row('veterinarias', $id, $row);
    json_out(load_vet($u, $id));

case 'DELETE':
    $id = int_param('id') ?? fail('Falta id');
    load_vet($u, $id);
    db()->prepare("DELETE FROM veterinarias WHERE id = ?")->execute([$id]);
    json_out(['ok' => true]);

default:
    fail('Método no permitido', 405);
}
