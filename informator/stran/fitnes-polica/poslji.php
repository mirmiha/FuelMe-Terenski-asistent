<?php
declare(strict_types=1);

require __DIR__ . '/lib/shelf-layout.php';

const CONFIG_PATH = '/home/fuelme81/fuelme-mail-config.php';
const MAX_REQUEST_BYTES = 12000;
const RATE_LIMIT_SECONDS = 60;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function respond(int $status, array $body): void
{
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function clean($value, int $maxLength): string
{
    return is_string($value) ? substr(trim($value), 0, $maxLength) : '';
}

function isSameOriginRequest(): bool
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $host = preg_replace('/:\d+$/', '', $_SERVER['HTTP_HOST'] ?? '');

    return $origin === '' || $host === '' || parse_url($origin, PHP_URL_HOST) === $host;
}

function rateLimitFile(): string
{
    return sys_get_temp_dir() . '/fuelme-shelf-' . hash('sha256', $_SERVER['REMOTE_ADDR'] ?? 'unknown');
}

function smtpWrite($socket, string $command): void
{
    if (fwrite($socket, $command . "\r\n") === false) {
        throw new RuntimeException('smtp_write_failed');
    }
}

function smtpRead($socket, array $expectedCodes): string
{
    $response = '';

    while (!feof($socket)) {
        $line = fgets($socket, 515);
        if ($line === false) {
            break;
        }

        $response .= $line;
        if (isset($line[3]) && $line[3] === ' ') {
            break;
        }
    }

    $code = (int) substr($response, 0, 3);
    if ($response === '' || !in_array($code, $expectedCodes, true)) {
        throw new RuntimeException('smtp_' . $code . ':' . trim($response));
    }

    return $response;
}

function sendSmtpMail(array $config, string $replyTo, string $subject, string $body, string $workbook): void
{
    if (!extension_loaded('openssl') || !function_exists('stream_socket_client')) {
        throw new RuntimeException('smtp_unavailable');
    }

    $context = stream_context_create([
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
            'allow_self_signed' => false,
        ],
    ]);

    $socket = @stream_socket_client(
        'ssl://' . $config['host'] . ':' . (int) $config['port'],
        $errorNumber,
        $errorMessage,
        (int) ($config['timeout'] ?? 15),
        STREAM_CLIENT_CONNECT,
        $context
    );

    if (!is_resource($socket)) {
        throw new RuntimeException('smtp_connect_failed:' . $errorNumber . ':' . $errorMessage);
    }

    stream_set_timeout($socket, (int) ($config['timeout'] ?? 15));

    try {
        smtpRead($socket, [220]);
        smtpWrite($socket, 'EHLO fuelme.si');
        smtpRead($socket, [250]);

        smtpWrite($socket, 'AUTH LOGIN');
        smtpRead($socket, [334]);
        smtpWrite($socket, base64_encode((string) $config['username']));
        smtpRead($socket, [334]);
        smtpWrite($socket, base64_encode((string) $config['password']));
        smtpRead($socket, [235]);

        smtpWrite($socket, 'MAIL FROM:<' . $config['from_email'] . '>');
        smtpRead($socket, [250]);
        smtpWrite($socket, 'RCPT TO:<' . $config['to_email'] . '>');
        smtpRead($socket, [250, 251]);
        smtpWrite($socket, 'DATA');
        smtpRead($socket, [354]);

        $boundary = 'fuelme-' . bin2hex(random_bytes(16));
        $headers = [
            'Date: ' . date(DATE_RFC2822),
            'Message-ID: <' . bin2hex(random_bytes(12)) . '@fuelme.si>',
            'From: ' . $config['from_name'] . ' <' . $config['from_email'] . '>',
            'To: ' . $config['to_email'],
            'Reply-To: ' . $replyTo,
            'Subject: =?UTF-8?B?' . base64_encode($subject) . '?=',
            'MIME-Version: 1.0',
            'Content-Type: multipart/mixed; boundary="' . $boundary . '"',
        ];

        $mime = '--' . $boundary . "\r\n"
            . "Content-Type: text/plain; charset=UTF-8\r\n"
            . "Content-Transfer-Encoding: base64\r\n\r\n"
            . chunk_split(base64_encode($body), 76, "\r\n")
            . '--' . $boundary . "\r\n"
            . "Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet\r\n"
            . "Content-Disposition: attachment; filename=\"fuelme-fitnes-polica.xlsx\"\r\n"
            . "Content-Transfer-Encoding: base64\r\n\r\n"
            . chunk_split(base64_encode($workbook), 76, "\r\n")
            . '--' . $boundary . "--\r\n";
        $data = implode("\r\n", $headers) . "\r\n\r\n" . $mime;
        $data = str_replace("\r\n.", "\r\n..", $data);
        smtpWrite($socket, $data . "\r\n.");
        smtpRead($socket, [250]);

        smtpWrite($socket, 'QUIT');
    } finally {
        fclose($socket);
    }
}

function loadShelfCatalog(): array
{
    try {
        $json = @file_get_contents(dirname(__DIR__) . '/izdelki.json');
        if ($json === false) {
            throw new RuntimeException('catalog_missing');
        }
        $products = json_decode($json, true, 512, JSON_THROW_ON_ERROR)['products'] ?? null;
        if (!is_array($products) || !array_is_list($products) || $products === []) {
            throw new RuntimeException('catalog_invalid');
        }

        $catalog = [];
        foreach ($products as $product) {
            $id = $product['id'] ?? null;
            $name = $product['name'] ?? null;
            $category = $product['shelfCategory'] ?? null;
            $isCan = $product['isCan'] ?? null;
            if (!is_string($id) || !preg_match('/\AP[0-9]{3,6}\z/', $id) || isset($catalog[$id])
                || !is_string($name) || trim($name) === '' || !is_string($category) || $category === '' || !is_bool($isCan)) {
                throw new RuntimeException('catalog_invalid');
            }
            $catalog[$id] = ['name' => $name, 'category' => $category, 'isCan' => $isCan];
        }

        return $catalog;
    } catch (Throwable $error) {
        error_log('FuelMe shelf catalogue error: ' . $error->getMessage());
        respond(503, ['code' => 'catalog_unavailable']);
    }
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    respond(405, ['code' => 'method_not_allowed']);
}
if (!isSameOriginRequest()) {
    respond(403, ['code' => 'origin_not_allowed']);
}
$contentLength = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
if ($contentLength <= 0 || $contentLength > MAX_REQUEST_BYTES) {
    respond(413, ['code' => 'invalid_request_size']);
}
$raw = file_get_contents('php://input', false, null, 0, MAX_REQUEST_BYTES + 1);
if ($raw === false || strlen($raw) > MAX_REQUEST_BYTES) {
    respond(413, ['code' => 'invalid_request_size']);
}
$payload = json_decode($raw, true);
if (!is_array($payload)) {
    respond(400, ['code' => 'invalid_json']);
}
$gym = str_replace(["\r", "\n"], ' ', clean($payload['gym'] ?? '', 120));
$email = clean($payload['email'] ?? '', 200);
$selections = $payload['selections'] ?? null;
if ($gym === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || !is_array($selections) || count($selections) !== array_sum(SHELF_SIZES)) {
    respond(400, ['code' => 'invalid_fields']);
}
$catalog = loadShelfCatalog();
$bySlot = [];
foreach ($selections as $selection) {
    if (!is_array($selection) || !is_string($selection['id'] ?? null) || !is_string($selection['productId'] ?? null)) {
        respond(400, ['code' => 'invalid_fields']);
    }
    $id = $selection['id'];
    $productId = $selection['productId'];
    if (isset($bySlot[$id]) || !preg_match('/\AP[0-9]{3,6}\z/', $productId)) {
        respond(400, ['code' => 'invalid_fields']);
    }
    if (!isset($catalog[$productId])) {
        respond(409, ['code' => 'catalog_changed']);
    }
    $bySlot[$id] = $catalog[$productId];
}
$rows = [];
foreach (SHELF_SIZES as $shelf => $count) {
    for ($position = 1; $position <= $count; $position++) {
        $id = 'row' . $shelf . '-' . $position;
        if (!isset($bySlot[$id])) {
            respond(400, ['code' => 'invalid_fields']);
        }
        $product = $bySlot[$id];
        if (!shelfProductAllowed($shelf, $product['category'], $product['isCan'])) {
            respond(422, ['code' => 'shelf_product_not_allowed', 'shelf' => $shelf]);
        }
        $rows[] = ['name' => $product['name'], 'shelf' => 'Polica ' . $shelf, 'position' => $position];
    }
}
$configPath = getenv('FUELME_SHELF_MAIL_CONFIG') ?: CONFIG_PATH;
if (!is_file($configPath) || !is_readable($configPath)) {
    respond(503, ['code' => 'smtp_config_missing']);
}
try {
    $config = require $configPath;
    if (!is_array($config)) {
        throw new RuntimeException('invalid_config');
    }
    foreach (['host', 'port', 'username', 'password', 'to_email', 'from_email', 'from_name'] as $key) {
        if (!isset($config[$key]) || !is_scalar($config[$key]) || (string) $config[$key] === '' || preg_match('/[\r\n]/', (string) $config[$key])) {
            throw new RuntimeException('invalid_config');
        }
    }
    if (!filter_var($config['to_email'], FILTER_VALIDATE_EMAIL) || !filter_var($config['from_email'], FILTER_VALIDATE_EMAIL)) {
        throw new RuntimeException('invalid_config');
    }
} catch (Throwable $error) {
    error_log('FuelMe shelf config error: ' . $error->getMessage());
    respond(503, ['code' => 'smtp_config_invalid']);
}
// Serialize requests per client so parallel submissions cannot bypass the cooldown.
$lock = @fopen(rateLimitFile(), 'c+');
if ($lock === false || !flock($lock, LOCK_EX | LOCK_NB)) {
    respond(429, ['code' => 'rate_limited']);
}
try {
    $last = (int) stream_get_contents($lock);
    if ($last > 0 && time() - $last < RATE_LIMIT_SECONDS) {
        respond(429, ['code' => 'rate_limited']);
    }
    rewind($lock);
    ftruncate($lock, 0);
    fwrite($lock, (string) time());
    fflush($lock);
    require_once __DIR__ . '/lib/shelf-workbook.php';
    $body = implode("\r\n", ['Nov razpored fitnes police', '', 'Fitnes: ' . $gym, 'Kontakt: ' . $email, '',
        'V prilogi je Excel datoteka z vsemi 34 izbranimi izdelki, policami in zaporednimi mesti.']);
    sendSmtpMail($config, $email, 'FuelMe fitnes polica: ' . $gym, $body, shelfWorkbook($rows));
} catch (Throwable $error) {
    error_log('FuelMe shelf mail error: ' . $error->getMessage());
    respond(502, ['code' => 'smtp_failed']);
} finally {
    flock($lock, LOCK_UN);
    fclose($lock);
}
respond(200, ['ok' => true]);
