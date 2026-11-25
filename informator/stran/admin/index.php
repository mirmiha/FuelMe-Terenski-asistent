<?php
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');
header('X-Frame-Options: DENY');
readfile(dirname(__DIR__) . '/index.html');
