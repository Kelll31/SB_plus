<?php
if (!defined('SB_ADMIN_ACCESS')) { http_response_code(404); exit; }

function admin_path_matches($path) {
    $configured = getenv('SBPLUS_ADMIN_PATH');
    return is_string($configured) && preg_match('~^/manage-[a-f0-9]{32}$~D', $configured)
        && is_string($path) && hash_equals($configured, rtrim($path, '/'));
}

function secure_request() {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (isset($_SERVER['SERVER_PORT']) && $_SERVER['SERVER_PORT'] == 443);
}
