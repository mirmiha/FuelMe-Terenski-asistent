<?php
declare(strict_types=1);
require __DIR__ . '/storage.php';

ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');
session_name('fm_informator');
session_set_cookie_params(['path'=>'/admin/', 'httponly'=>true, 'samesite'=>'Strict',
    'secure'=>!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off']);
session_start();
$now = time();
if (isset($_SESSION['username'])) {
    if ($now - $_SESSION['last'] > 1800 || $now - $_SESSION['since'] > 28800) {
        $_SESSION = [];
        session_regenerate_id(true);
    } else {
        $_SESSION['last'] = $now;
    }
}
$_SESSION['csrf'] ??= bin2hex(random_bytes(32));
function sessionInfo(): array {
    return ['username'=>$_SESSION['username'] ?? '', 'token'=>$_SESSION['csrf']];
}
$action = $_GET['action'] ?? '';
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    if ($action === 'session') reply(sessionInfo());
    if (!isset($_SESSION['username'])) reply(['error'=>'auth'], 401);
    if ($action === 'list') reply(array_values(gymRows()));
    reply(['error'=>'Neznana zahteva.'], 404);
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') reply(['error'=>'Neveljavna metoda.'], 405);
if ($action !== 'login' && !isset($_SESSION['username'])) reply(['error'=>'auth'], 401);
if (!hash_equals($_SESSION['csrf'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) {
    reply(['error'=>'Seja je potekla. Osveži stran.'], 403);
}
$body = file_get_contents('php://input', false, null, 0, 1048577);
if (strlen($body) > 1048576) reply(['error'=>'Zahteva je prevelika.'], 413);
$data = json_decode($body, true);
if (!is_array($data)) reply(['error'=>'Neveljavni podatki.'], 400);
if ($action === 'login') {
    $cfg = is_file(configPath()) ? require configPath() : [];
    if (empty($cfg['password_hash'])) reply(['error'=>'Na gostovanju je treba nastaviti prijavo FuelMe.'], 503);
    $username = $data['username'] ?? '';
    $password = $data['password'] ?? '';
    if (!is_string($username) || !is_string($password)) reply(['error'=>'Neveljavni podatki.'], 400);
    exclusive('prijava', static function () use ($cfg, $username, $password, $now) {
        $path = storageDir() . '/prijave.json';
        $recent = array_values(array_filter(readJson($path), static fn($r) => $r['time'] > $now - 900));
        $ip = $_SERVER['REMOTE_ADDR'] ?? '';
        if (count($recent) >= 30 || count(array_keys(array_column($recent, 'ip'), $ip, true)) >= 5) {
            reply(['error'=>'Preveč poskusov prijave. Poskusi čez 15 minut.'], 429);
        }
        $passwordOk = password_verify($password, $cfg['password_hash']);
        if (!$passwordOk || !hash_equals($cfg['username'] ?? 'admin', $username)) {
            $recent[] = ['time'=>$now, 'ip'=>$ip];
            writeJson($path, $recent);
            reply(['error'=>'Napačno uporabniško ime ali geslo.'], 401);
        }
        writeJson($path, array_values(array_filter($recent, static fn($r) => $r['ip'] !== $ip)));
    });
    session_regenerate_id(true);
    $_SESSION = ['username'=>$username, 'last'=>$now, 'since'=>$now, 'csrf'=>bin2hex(random_bytes(32))];
    reply(sessionInfo());
}
if ($action === 'logout') {
    $_SESSION = [];
    session_destroy();
    reply(true);
}
if ($action === 'save' || $action === 'delete') reply(changeGym($data, $action === 'delete'));
reply(['error'=>'Neznana zahteva.'], 404);
