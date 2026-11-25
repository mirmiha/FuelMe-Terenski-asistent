<?php
declare(strict_types=1);
require __DIR__ . '/../stran/admin/storage.php';

function check(bool $condition, string $message): void {
    if (!$condition) throw new RuntimeException($message);
}

$base = $argv[1] ?? '';
check($base !== '' && is_dir($base) && is_writable($base), 'Podaj zapisljivo začasno mapo za preizkus.');
$base .= '/seed-' . bin2hex(random_bytes(5));
foreach (['fresh', 'existing'] as $case) {
    $root = $base . '/' . $case;
    mkdir($root, 0700, true);
    putenv('FUELME_ADMIN_CONFIG=' . $root . '/config.php');

    if ($case === 'existing') {
        $existing = [
            'id' => 'fabrika',
            'name' => 'Fabrika',
            'layout' => [[[16, 'P002', 1.85]]],
            'revision' => 'existing',
        ];
        writeJson(storageDir() . '/fitnesi.json', ['fabrika' => $existing]);
    }

    $rows = gymRows();
    $ids = array_keys($rows);
    sort($ids);
    check($ids === ['bingym', 'bunker', 'fabrika', 'levelup'], 'Seznam štirih fitnesov manjka.');
    check(is_file(storageDir() . '/zacetni-fitnesi-dodani.json'), 'Oznaka prve namestitve manjka.');
    foreach ($rows as $row) {
        check(validLayout($row['layout']), 'Neveljavna začetna postavitev.');
    }
    if ($case === 'existing') check($rows['fabrika'] === $existing, 'Obstoječa Fabrika se je spremenila.');

    $updated = $rows['levelup'];
    $updated['layout'] = [[[16, 'P002', 2.85]]];
    $saved = changeGym($updated, false);
    check(gymRows()['levelup'] === $saved, 'Začetne lokacije ni mogoče urediti.');
    changeGym($saved, true);
    check(!isset(gymRows()['levelup']), 'Izbrisana lokacija se je ponovno dodala.');
}
echo "OK: nova in obstoječa namestitev, shranjevanje, izbris in ponovni obisk.\n";
