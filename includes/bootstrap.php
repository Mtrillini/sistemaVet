<?php
/**
 * Carga configuración, conexión PDO, sesión y helpers comunes.
 */
declare(strict_types=1);

$configFile = __DIR__ . '/../config/config.php';
if (!file_exists($configFile)) {
    http_response_code(500);
    exit('Falta config/config.php. Copiá config/config.example.php como config.php y completalo.');
}
$CONFIG = require $configFile;
date_default_timezone_set($CONFIG['timezone'] ?? 'America/Argentina/Buenos_Aires');

if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params(['httponly' => true, 'samesite' => 'Lax']);
    session_start();
}

function cfg(string $key, $default = null) {
    global $CONFIG;
    return $CONFIG[$key] ?? $default;
}

function db(): PDO {
    static $pdo = null;
    if ($pdo === null) {
        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
            cfg('db_host'), (int)cfg('db_port', 3306), cfg('db_name'));
        $pdo = new PDO($dsn, cfg('db_user'), cfg('db_pass'), [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
        // Misma zona horaria en MySQL que en PHP (para NOW(), CURDATE()).
        $pdo->exec("SET time_zone = '" . date('P') . "'");
    }
    return $pdo;
}

function current_user(): ?array {
    return $_SESSION['user'] ?? null;
}

function ajuste(string $clave, ?string $default = null): ?string {
    $st = db()->prepare("SELECT valor FROM ajustes WHERE clave = ?");
    $st->execute([$clave]);
    $v = $st->fetchColumn();
    return $v === false ? $default : (string)$v;
}

function e(?string $s): string {
    return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
}

function csrf_token(): string {
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(16));
    }
    return $_SESSION['csrf'];
}

/**
 * Actualizaciones de la base que se aplican solas (local y hosting),
 * así no hace falta correr SQL a mano en phpMyAdmin.
 *  v1: tabla ajustes con el PIN de ingreso (hasheado), tabla de intentos
 *      fallidos de PIN y zona CABA.
 *  v2: tabla google_uso (contador de pedidos a Google Places para no pasarse del cupo gratis).
 *  v3: tipo de lugar (veterinaria / clínica / hospital veterinario) en cada ficha y
 *      lista de localidades/barrios de cada zona para la búsqueda por zona.
 */
const SCHEMA_VERSION = 3;

/** Localidades que se buscan en cada zona (se pueden editar desde "Buscar por zona"). */
const ZONA_LOCALIDADES = [
    'Norte' => "Vicente López\nSan Isidro\nSan Fernando\nTigre\nEscobar\nPilar\nMalvinas Argentinas\nJosé C. Paz\nSan Miguel\nGeneral San Martín",
    'Sur'   => "Avellaneda\nLanús\nLomas de Zamora\nQuilmes\nAlmirante Brown\nBerazategui\nFlorencio Varela\nEsteban Echeverría\nEzeiza\nPresidente Perón",
    'Oeste' => "La Matanza\nMorón\nHurlingham\nItuzaingó\nTres de Febrero\nMerlo\nMoreno\nGeneral Rodríguez\nMarcos Paz",
    'Este'  => "",
    'CABA'  => "Agronomía\nAlmagro\nBalvanera\nBarracas\nBelgrano\nBoedo\nCaballito\nChacarita\nCoghlan\nColegiales\nConstitución\nFlores\nFloresta\nLa Boca\nLa Paternal\nLiniers\nMataderos\nMonte Castro\nMonserrat\nNueva Pompeya\nNúñez\nPalermo\nParque Avellaneda\nParque Chacabuco\nParque Chas\nParque Patricios\nPuerto Madero\nRecoleta\nRetiro\nSaavedra\nSan Cristóbal\nSan Nicolás\nSan Telmo\nVélez Sarsfield\nVersalles\nVilla Crespo\nVilla del Parque\nVilla Devoto\nVilla General Mitre\nVilla Lugano\nVilla Luro\nVilla Ortúzar\nVilla Pueyrredón\nVilla Real\nVilla Riachuelo\nVilla Santa Rita\nVilla Soldati\nVilla Urquiza",
];
// Hash bcrypt del PIN inicial. El PIN nunca se guarda en texto plano.
const PIN_INICIAL_HASH = '$2y$10$Kk8lsPQO1pDZXRWDVlJeqex3lxhYoSefFYfIW0lklnUh0lJE6EL9q';

function ensure_schema(): void {
    if (($_SESSION['schema_v'] ?? 0) >= SCHEMA_VERSION) return;
    try {
        apply_schema();
        $_SESSION['schema_v'] = SCHEMA_VERSION;
        unset($GLOBALS['SCHEMA_ERROR']);
    } catch (Throwable $ex) {
        // Nunca dejar el sitio caído por una actualización de la base.
        error_log('ensure_schema: ' . $ex->getMessage());
        $GLOBALS['SCHEMA_ERROR'] = $ex->getMessage();
    }
}

function apply_schema(): void {
    $pdo = db();
    $pdo->exec("CREATE TABLE IF NOT EXISTS ajustes (
        clave VARCHAR(60) PRIMARY KEY,
        valor TEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $v = (int)($pdo->query("SELECT valor FROM ajustes WHERE clave = 'schema_version'")->fetchColumn() ?: 0);

    if ($v < 1) {
        $pdo->exec("CREATE TABLE IF NOT EXISTS pin_intentos (
            ip              VARCHAR(45) PRIMARY KEY,
            fallos          INT UNSIGNED NOT NULL DEFAULT 0,
            bloqueado_hasta DATETIME NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $pdo->prepare("INSERT IGNORE INTO ajustes (clave, valor) VALUES ('pin_hash', ?)")
            ->execute([PIN_INICIAL_HASH]);
        if (!$pdo->query("SELECT COUNT(*) FROM zonas WHERE nombre = 'CABA'")->fetchColumn()) {
            $pdo->exec("INSERT INTO zonas (nombre, color) VALUES ('CABA', '#7c3aed')");
        }
    }

    if ($v < 2) {
        $pdo->exec("CREATE TABLE IF NOT EXISTS google_uso (
            dia      DATE NOT NULL,
            tipo     VARCHAR(12) NOT NULL,
            cantidad INT UNSIGNED NOT NULL DEFAULT 0,
            PRIMARY KEY (dia, tipo)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    }

    if ($v < 3) {
        $cols = $pdo->query("SHOW COLUMNS FROM veterinarias LIKE 'establecimiento'")->fetchAll();
        if (!$cols) {
            $pdo->exec("ALTER TABLE veterinarias ADD COLUMN establecimiento
                ENUM('veterinaria','clinica','hospital') NOT NULL DEFAULT 'veterinaria' AFTER zona_id");
            $pdo->exec("UPDATE veterinarias SET establecimiento = 'hospital' WHERE tipo = 'hospital' OR nombre LIKE '%hospital%'");
            $pdo->exec("UPDATE veterinarias SET establecimiento = 'clinica'
                WHERE establecimiento = 'veterinaria' AND (nombre LIKE '%clínica%' OR nombre LIKE '%clinica%' OR nombre LIKE '%policlín%')");
        }
        if (!$pdo->query("SHOW COLUMNS FROM zonas LIKE 'localidades'")->fetchAll()) {
            $pdo->exec("ALTER TABLE zonas ADD COLUMN localidades TEXT NULL");
        }
        $st = $pdo->prepare("UPDATE zonas SET localidades = ? WHERE nombre = ? AND (localidades IS NULL OR localidades = '')");
        foreach (ZONA_LOCALIDADES as $zona => $locs) $st->execute([$locs, $zona]);
    }

    if ($v < SCHEMA_VERSION) {
        $pdo->prepare("REPLACE INTO ajustes (clave, valor) VALUES ('schema_version', ?)")
            ->execute([(string)SCHEMA_VERSION]);
    }
}
ensure_schema();

require __DIR__ . '/ejemplos.php';
if (empty($GLOBALS['SCHEMA_ERROR'])) seed_ejemplos();
