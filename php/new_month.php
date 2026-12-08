<?php
require "DB.php";

$response = [
    "success" => false,
    "msg" => "Something went wrong"
];

try {
    $connection->beginTransaction();

    // 1. Delete current month (phase = -1)
    $connection->exec("DELETE FROM products WHERE phase = -1");

    // 2. Duplicate last month (phase = -2) into new month (phase = -1)
    $sql = "
        INSERT INTO products
        (name, type, quantity, unit_price, room, priority, phase, remarks, status, purchased)
        SELECT
            name,
            type,
            quantity,
            unit_price,
            room,
            priority,
            -1 AS phase,
            remarks,
            0 AS status,
            NULL AS purchased
        FROM products
        WHERE phase = -2
    ";

    $connection->exec($sql);

    $connection->commit();

    $response["success"] = true;
    $response["msg"] = "New month created successfully 🚀";

} catch (Exception $e) {
    $connection->rollBack();
    $response["msg"] = "Error: " . $e->getMessage();
}

echo json_encode($response);
