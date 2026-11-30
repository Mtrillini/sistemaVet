<?php
/**
 * Indicadores del tablero de inicio.
 */
declare(strict_types=1);
require __DIR__ . '/../includes/api.php';
$u = require_login();

[$ownV,  $pV]  = owner_filter($u, 'v');
[$ownVi, $pVi] = owner_filter($u, 'vi');
$one = function (string $sql, array $p) { $st = db()->prepare($sql); $st->execute($p); return $st->fetchColumn(); };
$all = function (string $sql, array $p) { $st = db()->prepare($sql); $st->execute($p); return $st->fetchAll(); };

$mes = "vi.fecha >= DATE_FORMAT(CURDATE(), '%Y-%m-01') AND vi.fecha < DATE_FORMAT(CURDATE(), '%Y-%m-01') + INTERVAL 1 MONTH";

$realizadasMes = (int)$one("SELECT COUNT(*) FROM visitas vi WHERE vi.estado = 'realizada' AND $mes AND $ownVi", $pVi);
$aceptoMes     = (int)$one("SELECT COUNT(*) FROM visitas vi WHERE vi.estado = 'realizada' AND vi.resultado = 'acepto' AND $mes AND $ownVi", $pVi);
$conPropuesta  = (int)$one("SELECT COUNT(*) FROM visitas vi WHERE vi.estado = 'realizada' AND vi.resultado IN ('acepto','no_acepto','lo_pensara') AND $mes AND $ownVi", $pVi);

json_out([
    'veterinarias'    => (int)$one("SELECT COUNT(*) FROM veterinarias v WHERE $ownV", $pV),
    'por_zona'        => $all("SELECT COALESCE(z.nombre,'Sin zona') AS zona, COALESCE(z.color,'#94a3b8') AS color, COUNT(*) AS n
                               FROM veterinarias v LEFT JOIN zonas z ON z.id = v.zona_id WHERE $ownV GROUP BY z.id, z.nombre, z.color ORDER BY n DESC", $pV),
    'por_estado'      => $all("SELECT v.estado, COUNT(*) AS n FROM veterinarias v WHERE $ownV GROUP BY v.estado", $pV),
    'realizadas_mes'  => $realizadasMes,
    'programadas_semana' => (int)$one("SELECT COUNT(*) FROM visitas vi WHERE vi.estado = 'programada' AND vi.fecha >= CURDATE() AND vi.fecha < CURDATE() + INTERVAL 7 DAY AND $ownVi", $pVi),
    'tasa_aceptacion' => $conPropuesta ? round($aceptoMes * 100 / $conPropuesta) : null,
    'pedidos_mes'     => (int)$one("SELECT COUNT(*) FROM visitas vi WHERE vi.pedido_realizado = 1 AND $mes AND $ownVi", $pVi),
    'monto_mes'       => (float)$one("SELECT COALESCE(SUM(vi.monto_pedido),0) FROM visitas vi WHERE vi.pedido_realizado = 1 AND $mes AND $ownVi", $pVi),
    'top_drogas'      => $all("SELECT d.nombre_comercial, SUM(vd.accion = 'aceptada') AS aceptadas,
                                 SUM(vd.accion IN ('presentada','propuesta','aceptada','rechazada')) AS presentadas
                               FROM visita_drogas vd JOIN drogas d ON d.id = vd.droga_id JOIN visitas vi ON vi.id = vd.visita_id
                               WHERE $ownVi GROUP BY d.id, d.nombre_comercial ORDER BY aceptadas DESC, presentadas DESC LIMIT 5", $pVi),
    'ultimas_visitas' => $all("SELECT vi.id, vi.fecha, vi.resultado, vi.veterinaria_id, v.nombre AS veterinaria
                               FROM visitas vi JOIN veterinarias v ON v.id = vi.veterinaria_id
                               WHERE vi.estado = 'realizada' AND $ownVi ORDER BY vi.fecha DESC LIMIT 5", $pVi),
]);
