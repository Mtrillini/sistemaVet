<?php
/**
 * Alertas calculadas en el momento (no se guardan):
 *  - sin_registrar: visitas agendadas cuyo día y hora ya llegaron y todavía no se registraron
 *                   (incluye las de hoy que ya pasaron de hora). Se van al registrar, marcar "no se hizo" o reprogramar.
 *  - hoy / manana:  visitas agendadas que todavía no llegaron (hoy más tarde, y mañana)
 *  - seguimiento:   fecha de seguimiento cumplida  ó  visitada hace X días sin novedades ("¿qué pasó?")
 *  - frecuencia:    veterinarias que superaron su frecuencia de visita objetivo
 * Para apagar una alerta de seguimiento: PUT visitas.php?id=X {seguimiento_resuelto:1}
 * o registrar una nueva visita a esa veterinaria.
 */
declare(strict_types=1);
require __DIR__ . '/../includes/api.php';
$u = require_login();

[$ownVi, $p1] = owner_filter($u, 'vi');
[$ownV,  $p2] = owner_filter($u, 'v');
$dias = (int)cfg('dias_seguimiento', 7);

$sqlVisitas = "SELECT vi.id, vi.fecha, vi.objetivo, vi.tipo, DATEDIFF(CURDATE(), DATE(vi.fecha)) AS dias, vi.veterinaria_id, v.nombre AS veterinaria, v.direccion,
        z.nombre AS zona, z.color AS zona_color
    FROM visitas vi JOIN veterinarias v ON v.id = vi.veterinaria_id LEFT JOIN zonas z ON z.id = v.zona_id
    WHERE vi.estado = 'programada' AND $ownVi AND %s ORDER BY vi.fecha";

$q = function (string $sql, array $p) { $st = db()->prepare($sql); $st->execute($p); return $st->fetchAll(); };

$sinRegistrar = $q(sprintf($sqlVisitas, 'vi.fecha <= NOW()'), $p1);
$hoy    = $q(sprintf($sqlVisitas, 'DATE(vi.fecha) = CURDATE() AND vi.fecha > NOW()'), $p1);
$manana = $q(sprintf($sqlVisitas, 'DATE(vi.fecha) = CURDATE() + INTERVAL 1 DAY'), $p1);

// Seguimientos: la última visita realizada a cada veterinaria, sin resolver y sin visitas posteriores.
$seguimiento = $q("SELECT vi.id, vi.fecha, vi.resultado, vi.proximo_paso, vi.fecha_seguimiento, vi.comentarios,
        vi.veterinaria_id, v.nombre AS veterinaria, z.nombre AS zona, z.color AS zona_color,
        DATEDIFF(CURDATE(), DATE(vi.fecha)) AS dias
    FROM visitas vi JOIN veterinarias v ON v.id = vi.veterinaria_id LEFT JOIN zonas z ON z.id = v.zona_id
    WHERE vi.estado = 'realizada' AND vi.seguimiento_resuelto = 0 AND $ownVi
      AND NOT EXISTS (SELECT 1 FROM visitas o WHERE o.veterinaria_id = vi.veterinaria_id AND o.id <> vi.id
                      AND o.fecha > vi.fecha AND o.estado IN ('realizada','programada'))
      AND ( (vi.fecha_seguimiento IS NOT NULL AND vi.fecha_seguimiento <= CURDATE())
         OR (vi.fecha_seguimiento IS NULL AND DATE(vi.fecha) <= CURDATE() - INTERVAL $dias DAY) )
    ORDER BY vi.fecha", $p1);

// Frecuencia: activas/prospectos sin visita en más días que su frecuencia objetivo y sin nada agendado.
$frecuencia = $q("SELECT v.id AS veterinaria_id, v.nombre AS veterinaria, v.frecuencia_dias, v.categoria,
        z.nombre AS zona, z.color AS zona_color, t.ultima,
        DATEDIFF(CURDATE(), DATE(COALESCE(t.ultima, v.creado_en))) AS dias
    FROM veterinarias v LEFT JOIN zonas z ON z.id = v.zona_id
    LEFT JOIN (SELECT veterinaria_id, MAX(fecha) AS ultima FROM visitas WHERE estado = 'realizada' GROUP BY veterinaria_id) t
           ON t.veterinaria_id = v.id
    WHERE v.estado IN ('activo','prospecto') AND $ownV
      AND DATEDIFF(CURDATE(), DATE(COALESCE(t.ultima, v.creado_en))) > v.frecuencia_dias
      AND NOT EXISTS (SELECT 1 FROM visitas o WHERE o.veterinaria_id = v.id AND o.estado = 'programada' AND o.fecha >= CURDATE())
    ORDER BY v.categoria, dias DESC", $p2);

json_out([
    'sin_registrar' => $sinRegistrar,
    'hoy'         => $hoy,
    'manana'      => $manana,
    'seguimiento' => $seguimiento,
    'frecuencia'  => $frecuencia,
    'total'       => count($sinRegistrar) + count($hoy) + count($manana) + count($seguimiento) + count($frecuencia),
    'dias_seguimiento' => $dias,
]);
