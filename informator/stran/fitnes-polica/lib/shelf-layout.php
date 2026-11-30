<?php
declare(strict_types=1);

const SHELF_SIZES = [1 => 4, 2 => 8, 3 => 8, 4 => 8, 5 => 6];
const SHELF_RESTRICTIONS = [
    1 => ['allow' => ['proteinski čips', 'Nuts and fruits', 'proteinske ploščice'], 'denyCans' => true],
    2 => ['denyCans' => true],
    3 => ['denyCans' => true],
];

function shelfProductAllowed(int $shelf, string $category, bool $isCan): bool
{
    $rules = SHELF_RESTRICTIONS[$shelf] ?? [];
    if ($isCan && ($rules['denyCans'] ?? false)) {
        return false;
    }

    return !isset($rules['allow']) || in_array($category, $rules['allow'], true);
}
