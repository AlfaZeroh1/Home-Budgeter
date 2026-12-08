<?php
// Copy this file to php/DB.php (which is git-ignored) and fill in your own details.
$server_name = "localhost";
$mysql_user = "your_mysql_user";
$password = "your_mysql_password";
$databases_we_are_using = "your_database";

try {
    $connection = new PDO("mysql:host=$server_name;dbname=$databases_we_are_using;charset=utf8mb4", $mysql_user, $password);
    $connection->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch (PDOException $e) {
    echo "Connection failed: " . $e->getMessage();
    die();
}
