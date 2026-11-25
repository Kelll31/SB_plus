<?php
define('SB_ADMIN_ACCESS', true);
require __DIR__ . '/api/admin-access.php';

header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');
header('X-Robots-Tag: noindex, nofollow');

$path = parse_url(isset($_SERVER['REQUEST_URI']) ? $_SERVER['REQUEST_URI'] : '', PHP_URL_PATH);
if (!secure_request() || !admin_path_matches($path)) {
    http_response_code(404);
    exit;
}

$page = file_get_contents(__DIR__ . '/index.html');
if ($page === false) {
    http_response_code(503);
    exit;
}
header('Content-Type: text/html; charset=utf-8');
echo str_replace('<head>', '<head><meta name="referrer" content="no-referrer"><meta name="sb-admin-entry" content="1">', $page);
