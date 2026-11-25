<?php
declare(strict_types=1);

function reply(mixed $value, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    exit;
}

set_exception_handler(static function (Throwable $e): void {
    error_log('FuelMe Informator: ' . $e->getMessage());
    reply(['error' => 'Podatki na strežniku niso dosegljivi.'], 503);
});

function configPath(): string {
    return getenv('FUELME_ADMIN_CONFIG') ?: '/home/fuelme81/fuelme-admin-config.php';
}

function storageDir(): string {
    $directory = dirname(configPath()) . '/fuelme-informator-private';
    if (!is_dir($directory) && !@mkdir($directory, 0700) && !is_dir($directory)) {
        throw new RuntimeException('Zasebna mapa ni zapisljiva.');
    }
    return $directory;
}

function readJson(string $path): array {
    if (!file_exists($path)) return [];
    return json_decode(file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
}

function writeJson(string $path, array $data): void {
    $json = json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    $temp = tempnam(dirname($path), '.save-');
    try {
        if (!$temp || file_put_contents($temp, $json) !== strlen($json) || !rename($temp, $path)) {
            throw new RuntimeException('Shranjevanje ni uspelo.');
        }
    } finally {
        if ($temp && is_file($temp)) unlink($temp);
    }
}

function exclusive(string $name, callable $operation): mixed {
    $lock = fopen(storageDir() . '/' . $name . '.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX)) throw new RuntimeException('Zaklep ni uspel.');
    try { return $operation(); } finally { fclose($lock); }
}

function initializeGyms(string $directory): void {
    $marker = $directory . '/zacetni-fitnesi-dodani.json';
    if (is_file($marker)) return;

    exclusive('fitnesi', static function () use ($directory, $marker): void {
        if (is_file($marker)) return;
        $initial = readJson(__DIR__ . '/zacetni-fitnesi.json');
        if (!$initial) throw new RuntimeException('Začetne postavitve manjkajo.');

        $path = $directory . '/fitnesi.json';
        $rows = readJson($path);
        $missing = array_diff_key($initial, $rows);
        foreach ($missing as $id => $row) {
            $row['revision'] = bin2hex(random_bytes(16));
            $missing[$id] = $row;
        }
        if ($missing) writeJson($path, $rows + $missing);

        // Vse spremembe počakajo na oznako, zato ponovitev po prekinitvi
        // doda le manjkajoče začetne vnose in ne obudi izbrisanih fitnesov.
        writeJson($marker, ['done' => true]);
    });
}

function gymRows(): array {
    $directory = storageDir();
    initializeGyms($directory);
    return readJson($directory . '/fitnesi.json');
}

function validLayout(mixed $layout): bool {
    if (!is_array($layout) || !array_is_list($layout)) return false;
    $ids = array_flip(readJson(__DIR__ . '/izdelki-id.json'));
    $seen = [];
    foreach ($layout as $shelf) {
        if (!is_array($shelf) || !array_is_list($shelf)) return false;
        foreach ($shelf as $slot) {
            if (!is_array($slot) || !array_is_list($slot) || count($slot) < 2 || count($slot) > 3) return false;
            [$number, $product] = $slot;
            if (!is_int($number) || $number < 0 || isset($seen[$number])) return false;
            if ($product !== null && (!is_string($product) || !isset($ids[$product]))) return false;
            if (isset($slot[2]) && ((!is_float($slot[2]) && !is_int($slot[2])) || !is_finite($slot[2]) || $slot[2] < 0)) return false;
            $seen[$number] = true;
        }
    }
    return true;
}

function changeGym(array $data, bool $delete): mixed {
    $id = $data['id'] ?? null;
    if (!is_string($id) || !preg_match('/^[a-z0-9-]{1,40}$/D', $id)) reply(['error'=>'Neveljavna oznaka fitnesa.'], 422);
    if (!$delete && (!is_string($data['name'] ?? null) || trim($data['name']) === '' || !validLayout($data['layout'] ?? null))) {
        reply(['error'=>'Preveri ime, številke spiral, izdelke in cene.'], 422);
    }
    $directory = storageDir();
    initializeGyms($directory);
    return exclusive('fitnesi', static function () use ($data, $id, $delete, $directory) {
        $path = $directory . '/fitnesi.json';
        $rows = readJson($path);
        if (($delete && !isset($rows[$id])) || ($rows[$id]['revision'] ?? null) !== ($data['revision'] ?? null)) {
            reply(['error'=>'Seznam se je spremenil. Osveži stran in ponovno odpri fitnes.'], 409);
        }
        $updated = null;
        if (is_file($path)) writeJson($directory . '/fitnesi-prejsnje.json', $rows);
        if ($delete) {
            unset($rows[$id]);
        } else {
            $updated = ['id'=>$id, 'name'=>trim($data['name']), 'layout'=>$data['layout'],
                'revision'=>bin2hex(random_bytes(16)), 'updated_at'=>gmdate('c')];
            $rows[$id] = $updated;
        }
        writeJson($path, $rows);
        return $updated;
    });
}
