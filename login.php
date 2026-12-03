<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';

const PIN_MAX_FALLOS = 5;      // intentos fallidos seguidos permitidos
const PIN_BLOQUEO_MIN = 15;    // minutos de bloqueo después de eso

if (current_user()) { header('Location: index.php'); exit; }

$ip = substr($_SERVER['REMOTE_ADDR'] ?? 'desconocida', 0, 45);
$error = '';

/** Minutos que faltan si esta IP está bloqueada, 0 si no. */
function pin_bloqueo_restante(string $ip): int {
    if (!empty($GLOBALS['SCHEMA_ERROR'])) return 0;
    $st = db()->prepare("SELECT TIMESTAMPDIFF(SECOND, NOW(), bloqueado_hasta) FROM pin_intentos WHERE ip = ? AND bloqueado_hasta > NOW()");
    $st->execute([$ip]);
    $seg = (int)$st->fetchColumn();
    return $seg > 0 ? (int)ceil($seg / 60) : 0;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $pin = (string)($_POST['pin'] ?? '');
    if (!hash_equals(csrf_token(), $_POST['csrf'] ?? '')) {
        $error = 'La sesión expiró, probá de nuevo.';
    } elseif ($min = pin_bloqueo_restante($ip)) {
        $error = "Demasiados intentos. Esperá {$min} min y probá de nuevo.";
    } else {
        try {
            $hash = (string)db()->query("SELECT valor FROM ajustes WHERE clave = 'pin_hash'")->fetchColumn();
        } catch (Throwable $ex) {
            $hash = '';
        }
        if ($hash === '') $hash = PIN_INICIAL_HASH;
        if (preg_match('/^\d{4}$/', $pin) && $hash !== '' && password_verify($pin, $hash)) {
            try { db()->prepare("DELETE FROM pin_intentos WHERE ip = ?")->execute([$ip]); } catch (Throwable $ex) {}
            // Entra con el primer usuario activo (prioriza administradores).
            $user = db()->query("SELECT * FROM usuarios WHERE activo = 1 ORDER BY rol = 'admin' DESC, id LIMIT 1")->fetch();
            if ($user) {
                session_regenerate_id(true);
                $_SESSION['user'] = ['id' => (int)$user['id'], 'nombre' => $user['nombre'], 'email' => $user['email'], 'rol' => $user['rol']];
                header('Location: index.php');
                exit;
            }
            $error = 'No hay ningún usuario activo cargado.';
        } else {
            try {
            db()->prepare("INSERT INTO pin_intentos (ip, fallos) VALUES (?, 1)
                           ON DUPLICATE KEY UPDATE fallos = IF(bloqueado_hasta IS NOT NULL AND bloqueado_hasta <= NOW(), 1, fallos + 1),
                                                   bloqueado_hasta = IF(bloqueado_hasta IS NOT NULL AND bloqueado_hasta <= NOW(), NULL, bloqueado_hasta)")
                ->execute([$ip]);
            db()->prepare("UPDATE pin_intentos SET bloqueado_hasta = NOW() + INTERVAL " . PIN_BLOQUEO_MIN . " MINUTE, fallos = 0
                           WHERE ip = ? AND fallos >= ?")->execute([$ip, PIN_MAX_FALLOS]);
            } catch (Throwable $ex) {}
            $error = pin_bloqueo_restante($ip)
                ? 'PIN incorrecto. Demasiados intentos: esperá ' . PIN_BLOQUEO_MIN . ' min.'
                : 'PIN incorrecto.';
        }
    }
}
?><!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
  <title>Ingresar · VetVisitas</title>
  <link rel="stylesheet" href="assets/css/app.css?v=3">
</head>
<body class="login-page">
  <form class="login-card pin-card" method="post" id="pinForm" autocomplete="off">
    <div class="brand big">🐾 VetVisitas</div>
    <p class="muted">Ingresá tu PIN</p>
    <?php if (!empty($GLOBALS['SCHEMA_ERROR'])): ?><div class="alert-box warn small">Aviso técnico: no se pudo actualizar la base (<?= e($GLOBALS['SCHEMA_ERROR']) ?>).</div><?php endif; ?>
    <?php if ($error): ?><div class="alert-box danger"><?= e($error) ?></div><?php endif; ?>
    <div class="pin-dots<?= $error ? ' shake' : '' ?>" id="pinDots" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <input class="pin-input" type="password" name="pin" id="pin" inputmode="numeric" pattern="\d{4}" maxlength="4"
           required autofocus aria-label="PIN de 4 números">
    <input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>">
    <div class="pin-pad" id="pinPad">
      <?php foreach ([1,2,3,4,5,6,7,8,9] as $n): ?><button type="button" data-n="<?= $n ?>"><?= $n ?></button><?php endforeach; ?>
      <span></span><button type="button" data-n="0">0</button><button type="button" data-del aria-label="Borrar">⌫</button>
    </div>
  </form>
  <script>
  (() => {
    const form = document.getElementById('pinForm'), input = document.getElementById('pin');
    const dots = [...document.querySelectorAll('#pinDots i')];
    let sending = false;
    const draw = () => dots.forEach((d, i) => d.classList.toggle('on', i < input.value.length));
    const check = () => {
      input.value = input.value.replace(/\D/g, '').slice(0, 4);
      draw();
      if (input.value.length === 4 && !sending) { sending = true; setTimeout(() => form.submit(), 120); }
    };
    document.getElementById('pinPad').addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b || sending) return;
      if (b.hasAttribute('data-del')) input.value = input.value.slice(0, -1);
      else input.value += b.dataset.n;
      check();
    });
    input.addEventListener('input', check);
    document.getElementById('pinDots').addEventListener('click', () => input.focus());
    document.documentElement.classList.add('js');
  })();
  </script>
</body>
</html>
