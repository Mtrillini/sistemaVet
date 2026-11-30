<?php
/**
 * Helpers para los endpoints JSON de /api.
 */
declare(strict_types=1);
require_once __DIR__ . '/bootstrap.php';

header('Content-Type: application/json; charset=utf-8');

set_exception_handler(function (Throwable $ex) {
    http_response_code(500);
    error_log((string)$ex);
    echo json_encode(['error' => 'Error del servidor: ' . $ex->getMessage()], JSON_UNESCAPED_UNICODE);
});

function json_out($data, int $code = 200): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function fail(string $msg, int $code = 400): void {
    json_out(['error' => $msg], $code);
}

function require_login(): array {
    $u = current_user();
    if (!$u) fail('Sesión expirada. Volvé a ingresar.', 401);
    // Protección CSRF para métodos que modifican datos
    if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
        $tok = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        if (!hash_equals($_SESSION['csrf'] ?? '', $tok)) fail('Token CSRF inválido', 403);
    }
    return $u;
}

function require_admin(array $u): void {
    if ($u['rol'] !== 'admin') fail('Solo un administrador puede hacer esto', 403);
}

function body(): array {
    $raw = file_get_contents('php://input');
    $data = json_decode($raw ?: '[]', true);
    return is_array($data) ? $data : [];
}

function method(): string {
    return $_SERVER['REQUEST_METHOD'];
}

function int_param(string $k): ?int {
    return isset($_GET[$k]) && $_GET[$k] !== '' ? (int)$_GET[$k] : null;
}

/**
 * Toma de $data solo las claves permitidas; '' se guarda como NULL.
 */
function pick(array $data, array $allowed): array {
    $out = [];
    foreach ($allowed as $k) {
        if (array_key_exists($k, $data)) {
            $v = $data[$k];
            if (is_string($v)) $v = trim($v);
            $out[$k] = ($v === '' ? null : $v);
        }
    }
    return $out;
}

function insert_row(string $table, array $row): int {
    $cols = array_keys($row);
    $sql = "INSERT INTO `$table` (`" . implode('`,`', $cols) . "`) VALUES (" .
        implode(',', array_map(fn($c) => ":$c", $cols)) . ")";
    $st = db()->prepare($sql);
    $st->execute($row);
    return (int)db()->lastInsertId();
}

function update_row(string $table, int $id, array $row): void {
    if (!$row) return;
    $sets = implode(',', array_map(fn($c) => "`$c` = :$c", array_keys($row)));
    $st = db()->prepare("UPDATE `$table` SET $sets WHERE id = :__id");
    $st->execute($row + ['__id' => $id]);
}

/** Visitadores solo ven lo suyo; admin ve todo. */
function owner_filter(array $u, string $alias): array {
    if ($u['rol'] === 'admin') return ['1=1', []];
    return ["($alias.usuario_id = :__uid)", ['__uid' => $u['id']]];
}
