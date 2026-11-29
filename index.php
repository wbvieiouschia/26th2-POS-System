<?php
// Front controller for PHP deployment
$uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);

// API routes
if (strpos($uri, '/api/') === 0) {
    require __DIR__ . '/php/api.php';
    exit;
}

// Receipts static
if (strpos($uri, '/receipts/') === 0) {
    $file = __DIR__ . $uri;
    if (is_file($file)) {
        header('Content-Type: application/pdf');
        readfile($file);
        exit;
    }
    http_response_code(404);
    echo 'Not found';
    exit;
}

// Static files: prefer public/, then root
$candidates = [__DIR__ . '/public' . $uri, __DIR__ . $uri];
foreach ($candidates as $f) {
    if (is_file($f)) {
        $ext = pathinfo($f, PATHINFO_EXTENSION);
        $mime = [
            'html'=>'text/html','css'=>'text/css','js'=>'application/javascript',
            'json'=>'application/json','png'=>'image/png','jpg'=>'image/jpeg',
            'jpeg'=>'image/jpeg','svg'=>'image/svg+xml','ico'=>'image/x-icon',
            'pdf'=>'application/pdf','txt'=>'text/plain'
        ][$ext] ?? 'application/octet-stream';
        header('Content-Type: ' . $mime);
        readfile($f);
        exit;
    }
}

// SPA fallback: serve index.html
$fallback = __DIR__ . '/public/index.html';
if (!is_file($fallback)) $fallback = __DIR__ . '/index.html';
if (is_file($fallback)) {
    header('Content-Type: text/html');
    readfile($fallback);
    exit;
}

http_response_code(404);
echo 'Not found';