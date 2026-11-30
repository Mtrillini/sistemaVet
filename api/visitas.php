<?php
/**
 * Visitas (agenda + registro de lo que pasó).
 *  GET    /api/visitas.php?desde=2026-12-01&hasta=2026-12-07   agenda en un rango
 *  GET    /api/visitas.php?id=5                                una visita con sus drogas
 *  POST   /api/visitas.php                                     programar / registrar visita
 *  PUT    /api/visitas.php?id=5                                completar o modificar
 *  DELETE /api/visitas.php?id=5
 *  Campo "drogas": [{droga_id, accion, cantidad, comentario}, ...] reemplaza las existentes.
 */
declare(strict_types=1);
require __DIR__ . '/../includes/api.php';
$u = require_login();

const VISITA_FIELDS = ['veterinaria_id','fecha','estado','tipo','objetivo','motivo_no_realizada','atendido_por',
    'cargo_atendido','duracion_min','resultado','interes','comentarios','objeciones','competencia',
    'muestras_entregadas','material_entregado','pedido_realizado','monto_pedido','proximo_paso',
    'fecha_seguimiento','seguimiento_resuelto'];

function load_visita(array $u, int $id): array {
    [$own, $p] = owner_filter($u, 'vi');
    $st = db()->prepare("SELECT vi.*, v.nombre AS veterinaria, v.direccion, v.lat, v.lng, v.telefono,
            z.nombre AS zona, z.color AS zona_color
        FROM visitas vi JOIN veterinarias v ON v.id = vi.veterinaria_id
        LEFT JOIN zonas z ON z.id = v.zona_id
        WHERE vi.id = :id AND $own");
    $st->execute(['id' => $id] + $p);
    $vi = $st->fetch();
    if (!$vi) fail('Visita no encontrada', 404);
    $st = db()->prepare("SELECT vd.*, d.nombre_comercial FROM visita_drogas vd JOIN drogas d ON d.id = vd.droga_id WHERE vd.visita_id = ?");
    $st->execute([$id]);
    $vi['drogas'] = $st->fetchAll();
    return $vi;
}

function check_vet_access(array $u, int $vetId): void {
    [$own, $p] = owner_filter($u, 'v');
    $st = db()->prepare("SELECT id FROM veterinarias v WHERE v.id = :id AND $own");
    $st->execute(['id' => $vetId] + $p);
    if (!$st->fetch()) fail('Veterinaria no encontrada', 404);
}

function validate_visita(array &$row): void {
    $enums = [
        'estado' => ['programada','realizada','no_realizada','cancelada'],
        'tipo' => ['presencial','telefonica','whatsapp','email','videollamada'],
        'resultado' => ['acepto','no_acepto','lo_pensara','sin_propuesta'],
    ];
    foreach ($enums as $k => $vals) {
        if (isset($row[$k]) && !in_array($row[$k], $vals, true)) fail("Valor inválido para $k");
    }
    if (isset($row['fecha'])) {
        $ts = strtotime(str_replace('T', ' ', (string)$row['fecha']));
        if (!$ts) fail('Fecha inválida');
        $row['fecha'] = date('Y-m-d H:i:s', $ts);
    }
    if (isset($row['interes'])) $row['interes'] = max(1, min(5, (int)$row['interes']));
    foreach (['pedido_realizado', 'seguimiento_resuelto'] as $b) {
        if (array_key_exists($b, $row)) $row[$b] = empty($row[$b]) ? 0 : 1;
    }
}

function save_drogas(int $visitaId, $drogas): void {
    if (!is_array($drogas)) return;
    db()->prepare("DELETE FROM visita_drogas WHERE visita_id = ?")->execute([$visitaId]);
    $acciones = ['presentada','propuesta','aceptada','rechazada','muestra'];
    $st = db()->prepare("INSERT INTO visita_drogas (visita_id, droga_id, accion, cantidad, comentario) VALUES (?,?,?,?,?)");
    foreach ($drogas as $d) {
        if (empty($d['droga_id'])) continue;
        $acc = in_array($d['accion'] ?? '', $acciones, true) ? $d['accion'] : 'presentada';
        $cant = isset($d['cantidad']) && $d['cantidad'] !== '' ? (int)$d['cantidad'] : null;
        $st->execute([$visitaId, (int)$d['droga_id'], $acc, $cant, trim((string)($d['comentario'] ?? '')) ?: null]);
    }
}

switch (method()) {
case 'GET':
    if ($id = int_param('id')) json_out(load_visita($u, $id));

    [$own, $params] = owner_filter($u, 'vi');
    $where = [$own];
    if (!empty($_GET['desde'])) { $where[] = 'vi.fecha >= :desde'; $params['desde'] = $_GET['desde'] . ' 00:00:00'; }
    if (!empty($_GET['hasta'])) { $where[] = 'vi.fecha <= :hasta'; $params['hasta'] = $_GET['hasta'] . ' 23:59:59'; }
    if (!empty($_GET['estado'])) { $where[] = 'vi.estado = :estado'; $params['estado'] = $_GET['estado']; }
    if ($vid = int_param('veterinaria_id')) { $where[] = 'vi.veterinaria_id = :vid'; $params['vid'] = $vid; }
    $st = db()->prepare("SELECT vi.*, v.nombre AS veterinaria, v.direccion, v.lat, v.lng, v.telefono,
            z.nombre AS zona, z.color AS zona_color
        FROM visitas vi JOIN veterinarias v ON v.id = vi.veterinaria_id
        LEFT JOIN zonas z ON z.id = v.zona_id
        WHERE " . implode(' AND ', $where) . " ORDER BY vi.fecha");
    $st->execute($params);
    json_out($st->fetchAll());

case 'POST':
    $data = body();
    $row = pick($data, VISITA_FIELDS);
    if (empty($row['veterinaria_id'])) fail('Elegí una veterinaria');
    if (empty($row['fecha'])) fail('La fecha es obligatoria');
    check_vet_access($u, (int)$row['veterinaria_id']);
    validate_visita($row);
    $row['usuario_id'] = $u['id'];
    db()->beginTransaction();
    $id = insert_row('visitas', $row);
    save_drogas($id, $data['drogas'] ?? null);
    // Si se registra una visita realizada, se dan por resueltos los seguimientos anteriores.
    if (($row['estado'] ?? 'programada') === 'realizada') {
        db()->prepare("UPDATE visitas SET seguimiento_resuelto = 1 WHERE veterinaria_id = ? AND id <> ? AND estado = 'realizada' AND fecha < ?")
            ->execute([$row['veterinaria_id'], $id, $row['fecha']]);
    }
    db()->commit();
    json_out(load_visita($u, $id), 201);

case 'PUT':
    $id = int_param('id') ?? fail('Falta id');
    $prev = load_visita($u, $id);
    $data = body();
    $row = pick($data, VISITA_FIELDS);
    unset($row['veterinaria_id']);
    validate_visita($row);
    db()->beginTransaction();
    update_row('visitas', $id, $row);
    save_drogas($id, $data['drogas'] ?? null);
    if (($row['estado'] ?? null) === 'realizada' && $prev['estado'] !== 'realizada') {
        db()->prepare("UPDATE visitas SET seguimiento_resuelto = 1 WHERE veterinaria_id = ? AND id <> ? AND estado = 'realizada' AND fecha < ?")
            ->execute([$prev['veterinaria_id'], $id, $row['fecha'] ?? $prev['fecha']]);
    }
    db()->commit();
    json_out(load_visita($u, $id));

case 'DELETE':
    $id = int_param('id') ?? fail('Falta id');
    load_visita($u, $id);
    db()->prepare("DELETE FROM visitas WHERE id = ?")->execute([$id]);
    json_out(['ok' => true]);

default:
    fail('Método no permitido', 405);
}
