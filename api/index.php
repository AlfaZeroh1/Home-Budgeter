<?php
// Life Planner JSON API.
//   GET  api/?action=session            → login state
//   POST api/?action=setup   {password} → first-time password
//   POST api/?action=login   {password}
//   POST api/?action=logout
//   POST api/?action=password {current, password}
//   GET  api/?action=bootstrap          → every table + settings
//   POST api/?action=batch   {ops:[…]}  → atomic writes (see run_op)
//   POST api/?action=upload  (multipart "image") → goal cover image
//   GET  api/?action=export             → JSON backup download

declare(strict_types=1);
ini_set('display_errors', '0'); // never mix PHP warnings into the JSON
require __DIR__ . '/lib.php';

set_exception_handler(function (Throwable $e) {
    if (db_in_tx()) {
        db()->rollBack();
    }
    error_log('[life-planner] ' . $e);
    fail($e instanceof PDOException ? 'Database error: ' . $e->getMessage() : $e->getMessage(), 500);
});

function db_in_tx(): bool
{
    try {
        return db()->inTransaction();
    } catch (Throwable $e) {
        return false;
    }
}

start_session();
$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];

switch ($action) {
    case 'session':
        if (!schema_ready()) {
            json_out(['ready' => false, 'code' => 'needs_migration']);
        }
        json_out([
            'ready'       => true,
            'needs_setup' => setting('password_hash') === null,
            'logged_in'   => is_logged_in(),
        ]);

    case 'setup':
        if ($method !== 'POST') fail('POST only', 405);
        if (!schema_ready()) fail('Run the database upgrade first', 503, ['code' => 'needs_migration']);
        if (setting('password_hash') !== null) fail('A password is already set', 403);
        $pw = (string) (body()['password'] ?? '');
        if (strlen($pw) < 4) fail('Use at least 4 characters');
        set_setting('password_hash', password_hash($pw, PASSWORD_DEFAULT));
        session_regenerate_id(true);
        $_SESSION['auth'] = true;
        json_out(['ok' => true]);

    case 'login':
        if ($method !== 'POST') fail('POST only', 405);
        $hash = setting('password_hash');
        $pw = (string) (body()['password'] ?? '');
        if ($hash === null || !password_verify($pw, $hash)) {
            sleep(1); // slow down guessing
            fail('Wrong password', 401, ['code' => 'bad_password']);
        }
        session_regenerate_id(true);
        $_SESSION['auth'] = true;
        json_out(['ok' => true]);

    case 'logout':
        $_SESSION = [];
        session_destroy();
        json_out(['ok' => true]);

    case 'password':
        if ($method !== 'POST') fail('POST only', 405);
        if (!is_logged_in()) fail('Please sign in', 401, ['code' => 'needs_login']);
        $b = body();
        if (!password_verify((string) ($b['current'] ?? ''), (string) setting('password_hash'))) fail('Current password is wrong');
        if (strlen((string) ($b['password'] ?? '')) < 4) fail('Use at least 4 characters');
        set_setting('password_hash', password_hash((string) $b['password'], PASSWORD_DEFAULT));
        json_out(['ok' => true]);

    case 'bootstrap':
        require_auth();
        json_out(bootstrap());

    case 'batch':
        if ($method !== 'POST') fail('POST only', 405);
        require_auth();
        $ops = body()['ops'] ?? null;
        if (!is_array($ops) || !$ops) fail('No operations');
        $pdo = db();
        $pdo->beginTransaction();
        $ids = [];
        foreach (array_values($ops) as $i => $op) {
            $ids[$i] = run_op(is_array($op) ? $op : [], $ids);
        }
        $pdo->commit();
        json_out(['ok' => true, 'ids' => $ids]);

    case 'upload':
        if ($method !== 'POST') fail('POST only', 405);
        require_auth();
        json_out(['path' => save_upload()]);

    case 'export':
        require_auth();
        header('Content-Disposition: attachment; filename="life-planner-backup-' . date('Y-m-d') . '.json"');
        json_out(bootstrap());

    default:
        fail('Unknown action', 404);
}

/* ------------------------------------------------------------------ */

function bootstrap(): array
{
    $pdo = db();
    $tables = [];
    foreach (array_keys(TABLES) as $t) {
        $order = $t === 'price_history' ? 'recorded_on, id' : 'id';
        $tables[$t] = $pdo->query("SELECT * FROM `$t` ORDER BY $order")->fetchAll();
    }
    $settings = [];
    foreach ($pdo->query('SELECT name, value FROM settings')->fetchAll() as $r) {
        if ($r['name'] !== 'password_hash') {
            $settings[$r['name']] = $r['value'];
        }
    }
    return ['tables' => $tables, 'settings' => $settings, 'today' => date('Y-m-d')];
}

/**
 * One write operation. Values like "@3" refer to the id produced by op #3 of the
 * same batch, so a client can create a plan and its items in one request.
 *   {op:"insert", table, data}
 *   {op:"update", table, id, data}
 *   {op:"delete", table, id}
 *   {op:"delete_where", table, where:{col:value,…}}
 *   {op:"upsert", table, data}           (tables with a unique key, e.g. menu_slots)
 *   {op:"setting", name, value}
 */
function run_op(array $op, array $ids)
{
    $resolve = function ($v) use ($ids) {
        if (is_string($v) && preg_match('/^@(\d+)$/', $v, $m)) {
            $k = (int) $m[1];
            if (!array_key_exists($k, $ids)) fail("Bad reference $v");
            return $ids[$k];
        }
        return $v;
    };
    $pdo = db();
    $kind = $op['op'] ?? '';

    if ($kind === 'setting') {
        $name = (string) ($op['name'] ?? '');
        if (!in_array($name, PUBLIC_SETTINGS, true)) fail("Unknown setting $name");
        $value = $op['value'] ?? null;
        set_setting($name, $value === null ? null : (string) $value);
        return null;
    }

    $table = (string) ($op['table'] ?? '');
    check_table($table);
    $data = clean_row($table, array_map($resolve, (array) ($op['data'] ?? [])));

    switch ($kind) {
        case 'insert':
        case 'upsert':
            if (!$data) fail("Nothing to insert into $table");
            $cols = array_keys($data);
            $sql = "INSERT INTO `$table` (`" . implode('`,`', $cols) . '`) VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')';
            if ($kind === 'upsert') {
                $sql .= ' ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id), ' . implode(', ', array_map(function ($c) {
                    return "`$c` = VALUES(`$c`)";
                }, $cols));
            }
            $pdo->prepare($sql)->execute(array_values($data));
            $id = (int) $pdo->lastInsertId();
            if (in_array($table, PRICED, true) && isset($data['unit_price'], $data['name'])) {
                record_price((string) $data['name'], $data['unit_price'], $table);
            }
            return $id;

        case 'update':
            $id = (int) $resolve($op['id'] ?? 0);
            if ($id <= 0) fail('Missing id');
            if (!$data) return $id;
            $before = in_array($table, PRICED, true) ? fetch_row($table, $id) : null;
            $sets = implode(', ', array_map(function ($c) {
                return "`$c` = ?";
            }, array_keys($data)));
            $pdo->prepare("UPDATE `$table` SET $sets WHERE id = ?")->execute(array_merge(array_values($data), [$id]));
            if ($before && array_key_exists('unit_price', $data) && abs((float) $before['unit_price'] - (float) $data['unit_price']) >= 0.005) {
                record_price((string) ($data['name'] ?? $before['name']), $data['unit_price'], $table);
            }
            return $id;

        case 'delete':
            $id = (int) $resolve($op['id'] ?? 0);
            $pdo->prepare("DELETE FROM `$table` WHERE id = ?")->execute([$id]);
            return $id;

        case 'delete_where':
            $where = clean_row($table, array_map($resolve, (array) ($op['where'] ?? [])));
            if (!$where) fail('delete_where needs conditions');
            $cond = implode(' AND ', array_map(function ($c) {
                return "`$c` = ?";
            }, array_keys($where)));
            $st = $pdo->prepare("DELETE FROM `$table` WHERE $cond");
            $st->execute(array_values($where));
            return $st->rowCount();
    }
    fail("Unknown op $kind");
}

function save_upload(): string
{
    $f = $_FILES['image'] ?? null;
    if (!$f || $f['error'] !== UPLOAD_ERR_OK) fail('Upload failed');
    if ($f['size'] > 6 * 1024 * 1024) fail('Image is too large (max 6 MB)');
    $info = @getimagesize($f['tmp_name']);
    $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'][$info['mime'] ?? ''] ?? null;
    if (!$ext) fail('Only JPEG, PNG or WebP images');
    $dir = __DIR__ . '/../uploads';
    if (!is_dir($dir)) mkdir($dir, 0755, true);
    $name = 'goal_' . bin2hex(random_bytes(8)) . '.' . $ext;
    if (!move_uploaded_file($f['tmp_name'], "$dir/$name")) fail('Could not save the image');
    return "uploads/$name";
}
