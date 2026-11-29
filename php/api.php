<?php
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/store.php';

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

$method = $_SERVER['REQUEST_METHOD'];
$uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);

// Strip base path if served from /php
$uri = preg_replace('#^/php#', '', $uri);

// ---------- PDF helpers ----------
function escape_pdf_text($s) {
    $s = (string)$s;
    $s = str_replace('\\', '\\\\', $s);
    $s = str_replace('(', '\\(', $s);
    $s = str_replace(')', '\\)', $s);
    return $s;
}

function build_receipt_pdf_lines($data) {
    $width = ($data['width'] ?? 80) == 58 ? 58 : 80;
    $cols = $width == 58 ? 32 : 48;
    $rule = str_repeat('-', $cols);
    $center = function($t) use ($cols) {
        $s = (string)$t;
        if (strlen($s) >= $cols) return substr($s, 0, $cols);
        $pad = (int)floor(($cols - strlen($s)) / 2);
        return str_repeat(' ', $pad) . $s;
    };
    $money = function($n) { return 'P ' . number_format((float)$n, 2); };
    $lines = [];
    $lines[] = $center('26th2 Cafe');
    $lines[] = $center('-EST- cafe -2025-');
    $lines[] = $center($data['tagline'] ?? 'Your handpicked happiness for coffee, matcha and more');
    $lines[] = $rule;
    $lines[] = $center('Graceland 1 Subdivision,');
    $lines[] = $center('Buaya, Lapu-Lapu City, Cebu');
    $lines[] = 'Order-No: ' . ($data['order_id'] ?? '—');
    $queueCode = $data['order_queue'] ?? '——';
    $lines[] = $center($queueCode);
    $lines[] = $center('SALES INVOICE');
    $lines[] = 'Cashier: ' . ($data['cashier'] ?? '—');
    $lines[] = $rule;
    $dateStr = $data['date'] ?? '—';
    $timeStr = $data['time'] ?? '—';
    $rawId = preg_replace('/\D/', '', (string)($data['order_id'] ?? ''));
    $siNum = 'SI#' . str_pad($rawId, 8, '0', STR_PAD_LEFT);
    $lines[] = $dateStr . ' | ' . $timeStr . ' | ' . $queueCode . ' | ' . $siNum;
    $lines[] = $rule;
    $orderType = $data['order_type'] ?? 'dine_in';
    $label = ['dine_in'=>'DINE IN','takeout'=>'TAKE OUT','online'=>'ONLINE ORDER'][$orderType] ?? 'DINE IN';
    $lines[] = $center('---------- ' . $label . ' ----------');
    $lines[] = $rule;
    $lines[] = 'ITEMS';
    foreach (($data['items'] ?? []) as $it) {
        $name = $it['name'] ?? 'Item';
        $qty = $it['qty'] ?? 1;
        $price = ($it['price'] ?? 0) * $qty;
        $lines[] = $qty . 'x ' . strtoupper($name);
        $mods = array_filter(array_merge([$it['temperature'] ?? null, $it['size'] ?? null], $it['addons'] ?? []));
        foreach ($mods as $m) $lines[] = '   ' . strtoupper((string)$m);
        $lines[] = '   ' . $money($price);
    }
    $lines[] = $rule;
    $itemCount = $data['item_count'] ?? array_reduce($data['items'] ?? [], function($c,$i){return $c+($i['qty']??1);},0);
    $lines[] = $itemCount . ' Item(s)    Subtotal ' . $money($data['subtotal'] ?? 0);
    $discount = (float)($data['discount'] ?? 0);
    $productSale = $discount > 0 ? $discount : 0;
    $lines[] = 'Product Sale: ' . $money($productSale);
    $lines[] = 'Discount: ' . $money($discount);
    $lines[] = 'Convenience Fee: ' . $money($data['conv_fee'] ?? 0);
    $lines[] = 'TOTAL DUE: ' . $money($data['total'] ?? 0);
    $lines[] = 'Cash: ' . $money($data['cash'] ?? 0);
    $lines[] = 'Change: ' . $money($data['change'] ?? 0);
    $lines[] = $rule;
    $lines[] = $center('Receipt Issued: ' . $dateStr);
    $lines[] = $center('Thank you! Please come again.');
    return $lines;
}

function create_simple_pdf($lines, $width) {
    $width = ($width == 58) ? 58 : 80;
    $fontSize = 9;
    $lineHeight = 12;
    $margin = 10;
    $pageWidth = $width == 58 ? 164 : 226;
    $pageHeight = max(200, count($lines) * $lineHeight + 40);
    $content = [];
    $y = $pageHeight - $margin;
    $content[] = 'BT';
    $content[] = "/F1 $fontSize Tf";
    $content[] = "$margin $y Td";
    $content[] = "$lineHeight TL";
    foreach ($lines as $idx => $ln) {
        if ($idx > 0) $content[] = 'T*';
        $content[] = '(' . escape_pdf_text($ln) . ') Tj';
    }
    $content[] = 'ET';
    $stream = implode("\n", $content);
    $objects = [];
    $objects[] = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj";
    $objects[] = "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj";
    $objects[] = "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 $pageWidth $pageHeight] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj";
    $objects[] = "4 0 obj\n<< /Length " . strlen($stream) . " >>\nstream\n" . $stream . "\nendstream\nendobj";
    $objects[] = "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj";

    $pdf = "%PDF-1.4\n";
    $offsets = [0];
    foreach ($objects as $obj) {
        $offsets[] = strlen($pdf);
        $pdf .= $obj . "\n";
    }
    $xrefPos = strlen($pdf);
    $pdf .= "xref\n0 " . (count($objects)+1) . "\n";
    $pdf .= "0000000000 65535 f \n";
    for ($i=1; $i<=count($objects); $i++) {
        $pdf .= str_pad((string)$offsets[$i], 10, '0', STR_PAD_LEFT) . " 00000 n \n";
    }
    $pdf .= "trailer\n<< /Size " . (count($objects)+1) . " /Root 1 0 R >>\nstartxref\n$xrefPos\n%%EOF";
    return $pdf;
}

// ---------- Routing ----------
try {
    $pdo = pdo_connect();
    $pdo->exec("CREATE TABLE IF NOT EXISTS store (key VARCHAR(200) PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");

    if ($uri === '/api/store' && $method === 'GET') {
        echo json_encode(store_get_all($pdo));
        exit;
    }

    if (preg_match('#^/api/store/(.+)$#', $uri, $m)) {
        $key = urldecode($m[1]);
        if ($method === 'GET') {
            $row = store_get($pdo, $key);
            if (!$row) { http_response_code(404); echo json_encode(['error'=>'Not found']); exit; }
            echo json_encode(['key'=>$key,'value'=>$row['value']]);
            exit;
        }
        if ($method === 'PUT') {
            $body = json_decode(file_get_contents('php://input'), true);
            if (!isset($body['value'])) { http_response_code(400); echo json_encode(['error'=>'Missing value']); exit; }
            store_upsert($pdo, $key, $body['value']);
            echo json_encode(['ok'=>true,'key'=>$key]);
            exit;
        }
        if ($method === 'DELETE') {
            store_delete($pdo, $key);
            echo json_encode(['ok'=>true,'key'=>$key]);
            exit;
        }
    }

    if ($uri === '/api/receipts/pdf' && $method === 'POST') {
        $body = json_decode(file_get_contents('php://input'), true) ?: [];
        $lines = build_receipt_pdf_lines($body);
        $pdf = create_simple_pdf($lines, $body['width'] ?? 80);
        $id = $body['order_id'] ?? time();
        $safeId = preg_replace('/[^a-zA-Z0-9_-]/', '', (string)$id);
        if ($safeId === '') $safeId = (string)time();
        $receiptsDir = dirname(__DIR__) . '/receipts';
        if (!is_dir($receiptsDir)) mkdir($receiptsDir, 0777, true);
        $fileName = 'receipt-' . $safeId . '.pdf';
        file_put_contents($receiptsDir . '/' . $fileName, $pdf);
        echo json_encode(['ok'=>true,'file'=>$fileName,'url'=>'/receipts/' . $fileName]);
        exit;
    }

    http_response_code(404);
    echo json_encode(['error'=>'Not found']);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['error'=>$e->getMessage()]);
}
?>