<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';

$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!hash_equals(csrf_token(), $_POST['csrf'] ?? '')) {
        $error = 'La sesión expiró, probá de nuevo.';
    } else {
        $st = db()->prepare("SELECT * FROM usuarios WHERE email = ? AND activo = 1");
        $st->execute([strtolower(trim($_POST['email'] ?? ''))]);
        $user = $st->fetch();
        if ($user && password_verify($_POST['password'] ?? '', $user['password_hash'])) {
            session_regenerate_id(true);
            $_SESSION['user'] = ['id' => (int)$user['id'], 'nombre' => $user['nombre'], 'email' => $user['email'], 'rol' => $user['rol']];
            header('Location: index.php');
            exit;
        }
        $error = 'Email o contraseña incorrectos.';
    }
}
?><!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Ingresar · VetVisitas</title>
  <link rel="stylesheet" href="assets/css/app.css">
</head>
<body class="login-page">
  <form class="login-card" method="post">
    <div class="brand big">🐾 VetVisitas</div>
    <p class="muted">Seguimiento de visitas a veterinarias</p>
    <?php if ($error): ?><div class="alert-box danger"><?= e($error) ?></div><?php endif; ?>
    <label>Email <input type="email" name="email" required autofocus value="<?= e($_POST['email'] ?? '') ?>"></label>
    <label>Contraseña <input type="password" name="password" required></label>
    <input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>">
    <button class="btn primary block" type="submit">Ingresar</button>
  </form>
</body>
</html>
