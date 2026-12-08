<?php
// Shared helpers for the JSON API: DB connection, auth, table whitelist, price tracking.

declare(strict_types=1);

/** Columns the API may write, per table. Anything else is ignored. */
const TABLES = [
    'types'            => ['name', 'kind', 'emoji', 'sort_order'],
    'plans'            => ['name', 'tier', 'income', 'notes', 'is_active', 'cloned_from', 'sort_order'],
    'plan_items'       => ['plan_id', 'name', 'type_id', 'quantity', 'unit_price', 'sort_order'],
    'months'           => ['period', 'plan_id', 'income', 'notes'],
    'month_items'      => ['month_id', 'plan_item_id', 'name', 'type_id', 'quantity', 'unit_price', 'actual_amount', 'is_extra', 'status', 'paid_on'],
    'price_history'    => ['item_name', 'price', 'recorded_on', 'source', 'note'],
    'goals'            => ['title', 'emoji', 'color', 'description', 'why', 'status', 'saved_amount', 'image_path', 'sort_order'],
    'phases'           => ['goal_id', 'number', 'name', 'start_date', 'end_date', 'status', 'notes'],
    'products'         => ['phase_id', 'name', 'type_id', 'quantity', 'unit_price', 'status', 'purchased_on'],
    'dishes'           => ['name', 'emoji', 'slot', 'servings', 'extra_cost', 'notes'],
    'dish_ingredients' => ['dish_id', 'name', 'quantity', 'unit', 'unit_price'],
    'menus'            => ['name', 'is_active'],
    'menu_slots'       => ['menu_id', 'day_of_week', 'slot', 'dish_id'],
    'shopping_checks'  => ['menu_id', 'item_key'],
];

/** Tables whose unit_price changes are logged to price_history automatically. */
const PRICED = ['plan_items', 'month_items', 'products', 'dish_ingredients'];

/** Settings the app may change through the API (the password has its own endpoints). */
const PUBLIC_SETTINGS = ['currency', 'household', 'owner_name'];

function json_out($data, int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(string $message, int $code = 400, array $extra = []): void
{
    json_out(['error' => $message] + $extra, $code);
}

function body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === '' || $raw === false) {
        return $_POST;
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        fail('Invalid JSON body');
    }
    return $data;
}

/** Connect using the same php/DB.php the old app used (it defines $connection). */
function db(): PDO
{
    static $pdo = null;
    if ($pdo) {
        return $pdo;
    }
    $config = __DIR__ . '/../php/DB.php';
    if (!file_exists($config)) {
        fail('Database not configured: copy php/DB_Eg.php to php/DB.php and fill in your credentials.', 500, ['code' => 'no_config']);
    }
    ob_start();
    try {
        require $config;
    } finally {
        $out = trim((string) ob_get_clean());
    }
    if (!isset($connection) || !($connection instanceof PDO)) {
        fail('Could not connect to the database. ' . strip_tags($out), 500, ['code' => 'no_db']);
    }
    $pdo = $connection;
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $pdo->exec('SET NAMES utf8mb4');
    return $pdo;
}

function schema_ready(): bool
{
    $st = db()->query("SHOW TABLES LIKE 'plans'");
    return (bool) $st->fetchColumn();
}

function setting(string $name): ?string
{
    $st = db()->prepare('SELECT value FROM settings WHERE name = ?');
    $st->execute([$name]);
    $v = $st->fetchColumn();
    return $v === false ? null : (string) $v;
}

function set_setting(string $name, ?string $value): void
{
    $st = db()->prepare('INSERT INTO settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)');
    $st->execute([$name, $value]);
}

/* ------------------------------------------------------------------ */
/*  Sessions & auth                                                   */
/* ------------------------------------------------------------------ */

function start_session(): void
{
    $lifetime = 60 * 60 * 24 * 90; // stay signed in on your phone for 90 days
    ini_set('session.gc_maxlifetime', (string) $lifetime);
    session_name('lifeplanner');
    session_set_cookie_params([
        'lifetime' => $lifetime,
        'path'     => '/',
        'httponly' => true,
        'samesite' => 'Lax',
        'secure'   => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    ]);
    session_start();
}

function is_logged_in(): bool
{
    return !empty($_SESSION['auth']);
}

function require_auth(): void
{
    if (!schema_ready()) {
        fail('The database has not been upgraded yet. Run sql/dbchanges.sql (or sql/schema.sql for a fresh install).', 503, ['code' => 'needs_migration']);
    }
    if (setting('password_hash') === null) {
        fail('Set a password first', 401, ['code' => 'needs_setup']);
    }
    if (!is_logged_in()) {
        fail('Please sign in', 401, ['code' => 'needs_login']);
    }
    // Free the session lock so parallel requests from the app don't queue up.
    session_write_close();
}

/* ------------------------------------------------------------------ */
/*  Data helpers                                                      */
/* ------------------------------------------------------------------ */

function check_table(string $table): void
{
    if (!array_key_exists($table, TABLES)) {
        fail("Unknown table: $table");
    }
}

/** Keep only whitelisted columns, turning "" into NULL for id/date columns. */
function clean_row(string $table, array $data): array
{
    $out = [];
    foreach (TABLES[$table] as $col) {
        if (!array_key_exists($col, $data)) {
            continue;
        }
        $v = $data[$col];
        if (is_bool($v)) {
            $v = $v ? 1 : 0;
        }
        if ($v === '' && (substr($col, -3) === '_id' || substr($col, -5) === '_date' || substr($col, -3) === '_on' || $col === 'actual_amount')) {
            $v = null;
        }
        if (is_array($v)) {
            fail("Bad value for $table.$col");
        }
        $out[$col] = $v;
    }
    return $out;
}

function record_price(string $name, $price, string $source, ?string $note = null): void
{
    $name = trim($name);
    $price = (float) $price;
    if ($name === '' || $price <= 0) {
        return;
    }
    $pdo = db();
    $st = $pdo->prepare('SELECT price FROM price_history WHERE item_name = ? ORDER BY recorded_on DESC, id DESC LIMIT 1');
    $st->execute([$name]);
    $last = $st->fetchColumn();
    if ($last !== false && abs((float) $last - $price) < 0.005) {
        return;
    }
    $pdo->prepare('INSERT INTO price_history (item_name, price, recorded_on, source, note) VALUES (?, ?, CURDATE(), ?, ?)')
        ->execute([$name, $price, $source, $note]);
}

function fetch_row(string $table, int $id): ?array
{
    $st = db()->prepare("SELECT * FROM `$table` WHERE id = ?");
    $st->execute([$id]);
    $r = $st->fetch();
    return $r ?: null;
}
