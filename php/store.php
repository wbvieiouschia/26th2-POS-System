<?php
require_once __DIR__ . '/db.php';

function store_get_all(PDO $pdo): array {
    $stmt = $pdo->query('SELECT key, value FROM store ORDER BY key');
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    foreach ($rows as &$r) {
        $r['value'] = json_decode($r['value'], true);
    }
    return $rows;
}

function store_get(PDO $pdo, string $key): ?array {
    $stmt = $pdo->prepare('SELECT key, value FROM store WHERE key = :key');
    $stmt->execute([':key' => $key]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) return null;
    $row['value'] = json_decode($row['value'], true);
    return $row;
}

function store_upsert(PDO $pdo, string $key, $value): void {
    $json = json_encode($value);
    $stmt = $pdo->prepare(
        "INSERT INTO store (key, value, updated_at) VALUES (:key, :value::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = :value::jsonb, updated_at = NOW()"
    );
    $stmt->execute([':key' => $key, ':value' => $json]);
}

function store_delete(PDO $pdo, string $key): void {
    $stmt = $pdo->prepare('DELETE FROM store WHERE key = :key');
    $stmt->execute([':key' => $key]);
}
?>