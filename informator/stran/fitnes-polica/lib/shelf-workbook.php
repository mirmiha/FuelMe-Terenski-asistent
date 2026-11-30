<?php
declare(strict_types=1);

// Generate the attachment from validated selections, never from an uploaded file.
function shelfWorkbook(array $rows): string
{
    $text = static function (string $ref, string $value): string {
        $value = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $value);
        return '<c r="' . $ref . '" t="inlineStr"><is><t xml:space="preserve">'
            . htmlspecialchars($value, ENT_XML1 | ENT_QUOTES, 'UTF-8') . '</t></is></c>';
    };
    $sheetRows = '<row r="1">' . $text('A1', 'Ime izdelka') . $text('B1', 'Polica') . $text('C1', 'Zaporedno mesto') . '</row>';
    foreach ($rows as $index => $row) {
        $number = $index + 2;
        $sheetRows .= '<row r="' . $number . '">' . $text('A' . $number, $row['name'])
            . $text('B' . $number, $row['shelf']) . '<c r="C' . $number . '"><v>'
            . (int) $row['position'] . '</v></c></row>';
    }
    $declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    $last = count($rows) + 1;
    $files = [
        '[Content_Types].xml' => '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
        '_rels/.rels' => '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        'xl/workbook.xml' => '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Fitnes polica" sheetId="1" r:id="rId1"/></sheets></workbook>',
        'xl/_rels/workbook.xml.rels' => '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
        'xl/worksheets/sheet1.xml' => '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:C' . $last . '"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="54" customWidth="1"/><col min="2" max="2" width="16" customWidth="1"/><col min="3" max="3" width="22" customWidth="1"/></cols><sheetData>' . $sheetRows . '</sheetData><autoFilter ref="A1:C' . $last . '"/></worksheet>',
    ];
    // Store-only ZIP: no ZipArchive extension or external spreadsheet library required.
    $archive = '';
    $directory = '';
    foreach ($files as $name => $content) {
        $content = $declaration . $content;
        $length = strlen($content);
        $crc = crc32($content);
        $offset = strlen($archive);
        $archive .= pack('VvvvvvVVVvv', 0x04034b50, 20, 0x0800, 0, 0, 33, $crc, $length, $length, strlen($name), 0) . $name . $content;
        $directory .= pack('VvvvvvvVVVvvvvvVV', 0x02014b50, 20, 20, 0x0800, 0, 0, 33, $crc, $length, $length, strlen($name), 0, 0, 0, 0, 0, $offset) . $name;
    }
    return $archive . $directory . pack('VvvvvVVv', 0x06054b50, 0, 0, count($files), count($files), strlen($directory), strlen($archive), 0);
}
