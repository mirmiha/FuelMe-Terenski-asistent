<?php
declare(strict_types=1);
require __DIR__ . '/admin/storage.php';
if ($_SERVER['REQUEST_METHOD'] !== 'GET') reply(['error'=>'Dovoljeno je samo branje.'], 405);
$rows = gymRows();
if (isset($_GET['id'])) {
    $row = is_string($_GET['id']) ? ($rows[$_GET['id']] ?? null) : null;
    if ($row) unset($row['revision']);
    reply($row);
}
reply(array_values(array_map(static fn($r) => ['id'=>$r['id'], 'name'=>$r['name']], $rows)));
