-- =====================================================================
--  dbchanges.sql — upgrade the old Home-Budgeter database to Life Planner v2
--
--  Run ONCE against your existing database (the one with the `products` table):
--      mysqldump -u USER -p DBNAME > backup_before_v2.sql      (backup first!)
--      mysql     -u USER -p DBNAME < sql/dbchanges.sql
--  or in phpMyAdmin: select the database → Import → choose this file.
--
--  What it does
--    1. Renames the old `products` table to `products_legacy` (kept as a backup).
--    2. Creates the new tables.
--    3. Moves the old data across:
--         phase -2  → budget plan "Living normal" (plans + plan_items)
--         phase -1  → this month's tracking, purchased ticks kept (months + month_items)
--         other negative phases (-3, -4, …):
--                     mostly the same items as the -2 list → another budget plan variation
--                     anything else (e.g. school fees)     → a goal of its own
--         phase 0+  → goal "Home & life plan" with one phase per old phase number (goals + phases + products)
--         type      → types table (with needs / wants / savings / debt + icon)
--         prices    → price_history (starting point for the price tracker)
--       Only name, type, quantity, price, phase and purchased status are carried over;
--       room, priority and remarks are dropped (still readable in products_legacy).
--
--  If it stops on step 1 with "table products_legacy already exists", it has already run.
-- =====================================================================

SET NAMES utf8mb4;

-- =====================================================================
--  STEP 1 — keep the old table as a backup
-- =====================================================================
RENAME TABLE products TO products_legacy;
-- Same character set and collation as the new tables, so names can be matched safely
-- (avoids "Illegal mix of collations" when the old table was latin1 or utf8mb4_0900_ai_ci).
ALTER TABLE products_legacy CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- =====================================================================
--  STEP 2 — new tables (same as sql/schema.sql)
-- =====================================================================


-- Bookkeeping: which migrations have run.
CREATE TABLE IF NOT EXISTS schema_migrations (
  version     VARCHAR(64)  NOT NULL PRIMARY KEY,
  applied_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- App-wide settings (currency, owner name, login password hash…).
CREATE TABLE IF NOT EXISTS settings (
  name   VARCHAR(64) NOT NULL PRIMARY KEY,
  value  TEXT        NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Types (the old "type" column) — shared by budget items, products and month items.
-- kind drives the needs / wants / savings / debt split.
CREATE TABLE IF NOT EXISTS types (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(100) NOT NULL,
  kind        ENUM('need','want','saving','debt') NOT NULL DEFAULT 'need',
  emoji       VARCHAR(16)  NULL,
  sort_order  INT          NOT NULL DEFAULT 0,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_types_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
--  BUDGET
-- ---------------------------------------------------------------------

-- A plan is a monthly template. Several plans = variations of the same life
-- (living on a budget / normal / comfortably / custom).
CREATE TABLE IF NOT EXISTS plans (
  id          INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(120)  NOT NULL,
  tier        ENUM('lean','normal','comfort','custom') NOT NULL DEFAULT 'custom',
  income      DECIMAL(12,2) NOT NULL DEFAULT 0,
  notes       TEXT          NULL,
  is_active   TINYINT(1)    NOT NULL DEFAULT 0,
  cloned_from INT UNSIGNED  NULL,
  sort_order  INT           NOT NULL DEFAULT 0,
  created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Lines of a plan: name, type, quantity, price. Monthly cost = quantity × unit_price.
CREATE TABLE IF NOT EXISTS plan_items (
  id          INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  plan_id     INT UNSIGNED  NOT NULL,
  name        VARCHAR(255)  NOT NULL,
  type_id     INT UNSIGNED  NULL,
  quantity    DECIMAL(10,2) NOT NULL DEFAULT 1,
  unit_price  DECIMAL(12,2) NOT NULL DEFAULT 0,
  sort_order  INT           NOT NULL DEFAULT 0,
  created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_plan_items_plan (plan_id),
  CONSTRAINT fk_plan_items_plan FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE CASCADE,
  CONSTRAINT fk_plan_items_type FOREIGN KEY (type_id) REFERENCES types(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A tracked calendar month (replaces the old phase -1 "current month" list).
CREATE TABLE IF NOT EXISTS months (
  id          INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  period      CHAR(7)       NOT NULL,               -- 'YYYY-MM'
  plan_id     INT UNSIGNED  NULL,                   -- plan it was started from
  income      DECIMAL(12,2) NOT NULL DEFAULT 0,
  notes       TEXT          NULL,
  created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_months_period (period),
  CONSTRAINT fk_months_plan FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS month_items (
  id            INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  month_id      INT UNSIGNED  NOT NULL,
  plan_item_id  INT UNSIGNED  NULL,
  name          VARCHAR(255)  NOT NULL,
  type_id       INT UNSIGNED  NULL,
  quantity      DECIMAL(10,2) NOT NULL DEFAULT 1,
  unit_price    DECIMAL(12,2) NOT NULL DEFAULT 0,
  actual_amount DECIMAL(12,2) NULL,                 -- what was really paid (NULL = as budgeted)
  is_extra      TINYINT(1)    NOT NULL DEFAULT 0,   -- unplanned expense
  status        TINYINT(1)    NOT NULL DEFAULT 0,   -- 1 = paid / purchased
  paid_on       DATE          NULL,
  created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_month_items_month (month_id),
  CONSTRAINT fk_month_items_month FOREIGN KEY (month_id) REFERENCES months(id) ON DELETE CASCADE,
  CONSTRAINT fk_month_items_plan_item FOREIGN KEY (plan_item_id) REFERENCES plan_items(id) ON DELETE SET NULL,
  CONSTRAINT fk_month_items_type FOREIGN KEY (type_id) REFERENCES types(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Every price change, from any table, lands here (written by the API).
CREATE TABLE IF NOT EXISTS price_history (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  item_name    VARCHAR(255)  NOT NULL,
  price        DECIMAL(12,2) NOT NULL,
  recorded_on  DATE          NOT NULL,
  source       VARCHAR(32)   NULL,                  -- plan_items / products / dish_ingredients / manual …
  note         VARCHAR(255)  NULL,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_price_history_name (item_name, recorded_on)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
--  GOALS  →  PHASES  →  PRODUCTS
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS goals (
  id            INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title         VARCHAR(160)  NOT NULL,
  emoji         VARCHAR(16)   NULL,
  color         VARCHAR(16)   NOT NULL DEFAULT 'teal',
  description   TEXT          NULL,
  why           TEXT          NULL,
  status        ENUM('planning','active','paused','done') NOT NULL DEFAULT 'active',
  saved_amount  DECIMAL(12,2) NOT NULL DEFAULT 0,
  image_path    VARCHAR(255)  NULL,
  sort_order    INT           NOT NULL DEFAULT 0,
  created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS phases (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  goal_id     INT UNSIGNED NOT NULL,
  number      INT          NOT NULL DEFAULT 1,      -- order inside the goal (old "phase" number)
  name        VARCHAR(120) NOT NULL,
  start_date  DATE         NULL,
  end_date    DATE         NULL,
  status      ENUM('todo','doing','done') NOT NULL DEFAULT 'todo',
  notes       TEXT         NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_phases_goal (goal_id, number),
  CONSTRAINT fk_phases_goal FOREIGN KEY (goal_id) REFERENCES goals(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Products: just name, type, quantity, price and phase (+ purchased flag).
CREATE TABLE IF NOT EXISTS products (
  id            INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  phase_id      INT UNSIGNED  NOT NULL,
  name          VARCHAR(255)  NOT NULL,
  type_id       INT UNSIGNED  NULL,
  quantity      DECIMAL(10,2) NOT NULL DEFAULT 1,
  unit_price    DECIMAL(12,2) NOT NULL DEFAULT 0,
  status        TINYINT(1)    NOT NULL DEFAULT 0,   -- 1 = purchased
  purchased_on  DATE          NULL,
  created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_products_phase (phase_id),
  CONSTRAINT fk_products_phase FOREIGN KEY (phase_id) REFERENCES phases(id) ON DELETE CASCADE,
  CONSTRAINT fk_products_type FOREIGN KEY (type_id) REFERENCES types(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
--  MEALS
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS dishes (
  id          INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(120)  NOT NULL,
  emoji       VARCHAR(16)   NULL,
  slot        ENUM('breakfast','lunch','snack','dinner') NOT NULL DEFAULT 'lunch',
  servings    INT           NOT NULL DEFAULT 1,
  extra_cost  DECIMAL(12,2) NOT NULL DEFAULT 0,     -- fuel, gas, transport…
  notes       TEXT          NULL,
  created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dish_ingredients (
  id          INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  dish_id     INT UNSIGNED  NOT NULL,
  name        VARCHAR(160)  NOT NULL,
  quantity    DECIMAL(10,3) NOT NULL DEFAULT 1,
  unit        VARCHAR(24)   NULL,
  unit_price  DECIMAL(12,2) NOT NULL DEFAULT 0,
  KEY ix_dish_ingredients_dish (dish_id),
  CONSTRAINT fk_dish_ingredients_dish FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS menus (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(120) NOT NULL,
  is_active   TINYINT(1)   NOT NULL DEFAULT 0,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS menu_slots (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  menu_id      INT UNSIGNED NOT NULL,
  day_of_week  TINYINT      NOT NULL,              -- 0 = Monday … 6 = Sunday
  slot         ENUM('breakfast','lunch','snack','dinner') NOT NULL,
  dish_id      INT UNSIGNED NULL,
  UNIQUE KEY uq_menu_slot (menu_id, day_of_week, slot),
  CONSTRAINT fk_menu_slots_menu FOREIGN KEY (menu_id) REFERENCES menus(id) ON DELETE CASCADE,
  CONSTRAINT fk_menu_slots_dish FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Ticks on the weekly shopping list.
CREATE TABLE IF NOT EXISTS shopping_checks (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  menu_id   INT UNSIGNED NOT NULL,
  item_key  VARCHAR(190) NOT NULL,
  UNIQUE KEY uq_shopping_check (menu_id, item_key),
  CONSTRAINT fk_shopping_checks_menu FOREIGN KEY (menu_id) REFERENCES menus(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO settings (name, value) VALUES ('currency', 'KES'), ('household', '1'), ('owner_name', '');
INSERT IGNORE INTO schema_migrations (version) VALUES ('2026_12_v2_schema');

-- =====================================================================
--  STEP 3 — move the old data across
-- =====================================================================

-- 3a. Types: every distinct old "type", with a kind and an icon.
INSERT INTO types (name, kind, emoji)
SELECT t,
  CASE
    WHEN LOWER(t) LIKE '%saving%'                                   THEN 'saving'
    WHEN LOWER(t) LIKE '%credit%' OR LOWER(t) LIKE '%debt%'
      OR LOWER(t) LIKE '%loan%'                                     THEN 'debt'
    WHEN LOWER(t) IN ('safari','clothes','wine','entertainment')    THEN 'want'
    ELSE 'need'
  END,
  CASE
    WHEN LOWER(t) LIKE '%saving%'                                   THEN '🏦'
    WHEN LOWER(t) LIKE '%credit%' OR LOWER(t) LIKE '%debt%'         THEN '💳'
    WHEN LOWER(t) LIKE '%monthly%'                                  THEN '📅'
    WHEN LOWER(t) LIKE '%grocer%' OR LOWER(t) LIKE '%shopping%'     THEN '🛒'
    WHEN LOWER(t) LIKE '%school%'                                   THEN '🎓'
    WHEN LOWER(t) IN ('pc','laptop','work')                         THEN '💻'
    WHEN LOWER(t) LIKE '%phone%'                                    THEN '📱'
    WHEN LOWER(t) IN ('110','gari','car')                           THEN '🚗'
    WHEN LOWER(t) LIKE '%azania%'                                   THEN '👶'
    WHEN LOWER(t) LIKE '%repair%'                                   THEN '🛠️'
    WHEN LOWER(t) LIKE '%cloth%' OR LOWER(t) LIKE '%fabric%'        THEN '👕'
    WHEN LOWER(t) LIKE '%crockery%' OR LOWER(t) LIKE '%kitchen%'
      OR LOWER(t) LIKE '%microwave%'                                THEN '🍽️'
    WHEN LOWER(t) LIKE '%storage%' OR LOWER(t) LIKE '%utility%'     THEN '📦'
    WHEN LOWER(t) IN ('furniture','sito','carpet')                  THEN '🛋️'
    WHEN LOWER(t) LIKE '%wall unit%'                                THEN '📺'
    WHEN LOWER(t) LIKE '%safari%'                                   THEN '✈️'
    ELSE '🏷️'
  END
FROM (SELECT DISTINCT TRIM(type) AS t FROM products_legacy WHERE TRIM(COALESCE(type, '')) <> '') AS old_types;

-- 3b. Budget plan: the old phase -2 list was the monthly template.
INSERT INTO plans (name, tier, is_active, notes)
SELECT 'Living normal', 'normal', 1, 'Migrated from the old monthly list (phase -2).'
FROM DUAL WHERE EXISTS (SELECT 1 FROM products_legacy WHERE phase = -2);

INSERT INTO plan_items (plan_id, name, type_id, quantity, unit_price, sort_order)
SELECT (SELECT MAX(id) FROM plans WHERE name = 'Living normal'),
       TRIM(p.name), t.id, COALESCE(p.quantity, 1), COALESCE(p.unit_price, 0), p.id
FROM products_legacy p
LEFT JOIN types t ON t.name = TRIM(p.type)
WHERE p.phase = -2
ORDER BY p.id;

-- 3c. This month: the old phase -1 list (with its purchased ticks).
INSERT INTO months (period, plan_id, notes)
SELECT DATE_FORMAT(CURDATE(), '%Y-%m'), (SELECT MAX(id) FROM plans WHERE name = 'Living normal'),
       'Migrated from the old current-month list (phase -1).'
FROM DUAL WHERE EXISTS (SELECT 1 FROM products_legacy WHERE phase = -1);

INSERT INTO month_items (month_id, plan_item_id, name, type_id, quantity, unit_price, status, paid_on)
SELECT (SELECT MAX(id) FROM months),
       (SELECT MIN(pi.id) FROM plan_items pi WHERE pi.name = TRIM(p.name)),
       TRIM(p.name), t.id, COALESCE(p.quantity, 1), COALESCE(p.unit_price, 0),
       COALESCE(p.status, 0),
       CASE WHEN p.status = 1 THEN CURDATE() END
FROM products_legacy p
LEFT JOIN types t ON t.name = TRIM(p.type)
WHERE p.phase = -1
ORDER BY p.id;

-- 3d. Other negative phases are separate lists. Decide what each one is by its items:
--     if at least half of its names are also on the -2 monthly list, it is another version
--     of the monthly budget; otherwise it is a goal of its own (e.g. school fees).
CREATE TABLE _legacy_lists (
  phase  INT NOT NULL PRIMARY KEY,
  n      INT NOT NULL,
  shared INT NOT NULL
) ENGINE=InnoDB;
INSERT INTO _legacy_lists (phase, n, shared)
SELECT p.phase,
       COUNT(*) AS n,
       SUM(CASE WHEN EXISTS (SELECT 1 FROM products_legacy q WHERE q.phase = -2 AND TRIM(q.name) = TRIM(p.name)) THEN 1 ELSE 0 END) AS shared
FROM products_legacy p
WHERE p.phase < -2
GROUP BY p.phase;

INSERT INTO plans (name, tier, is_active, notes, sort_order)
SELECT CONCAT('Monthly list (phase ', l.phase, ')'), 'custom', 0,
       CONCAT('Migrated from the old phase ', l.phase, ' list. Rename it, e.g. "Living comfortably".'), -l.phase
FROM _legacy_lists l
WHERE l.shared * 2 >= l.n
ORDER BY l.phase DESC;

INSERT INTO plan_items (plan_id, name, type_id, quantity, unit_price, sort_order)
SELECT pl.id, TRIM(p.name), t.id, COALESCE(p.quantity, 1), COALESCE(p.unit_price, 0), p.id
FROM products_legacy p
JOIN _legacy_lists l ON l.phase = p.phase AND l.shared * 2 >= l.n
JOIN plans pl ON pl.name = CONCAT('Monthly list (phase ', p.phase, ')')
LEFT JOIN types t ON t.name = TRIM(p.type)
ORDER BY p.id;

INSERT INTO goals (title, emoji, color, status, description, sort_order)
SELECT COALESCE((SELECT TRIM(q.type) FROM products_legacy q WHERE q.phase = l.phase AND TRIM(COALESCE(q.type, '')) <> ''
                 GROUP BY TRIM(q.type) ORDER BY COUNT(*) DESC, TRIM(q.type) LIMIT 1), CONCAT('List ', l.phase)),
       CASE WHEN EXISTS (SELECT 1 FROM products_legacy q WHERE q.phase = l.phase
                         AND (LOWER(q.type) LIKE '%school%' OR LOWER(q.name) LIKE '%uni%' OR LOWER(q.type) LIKE '%fee%')) THEN '🎓' ELSE '🎯' END,
       'violet', 'planning',
       CONCAT('Migrated from the old phase ', l.phase, ' list.'), -l.phase
FROM _legacy_lists l
WHERE l.shared * 2 < l.n
ORDER BY l.phase DESC;

INSERT INTO phases (goal_id, number, name, status)
SELECT g.id, 1, 'Phase 1',
       CASE WHEN SUM(CASE WHEN COALESCE(p.status, 0) = 0 THEN 1 ELSE 0 END) = 0 THEN 'done' ELSE 'todo' END
FROM goals g
JOIN products_legacy p ON g.description = CONCAT('Migrated from the old phase ', p.phase, ' list.')
GROUP BY g.id;

INSERT INTO products (id, phase_id, name, type_id, quantity, unit_price, status)
SELECT p.id, ph.id, TRIM(p.name), t.id, COALESCE(p.quantity, 1), COALESCE(p.unit_price, 0), COALESCE(p.status, 0)
FROM products_legacy p
JOIN goals g ON g.description = CONCAT('Migrated from the old phase ', p.phase, ' list.')
JOIN phases ph ON ph.goal_id = g.id
LEFT JOIN types t ON t.name = TRIM(p.type)
ORDER BY p.id;

DROP TABLE _legacy_lists;

-- 3e. Goals: phases 0 and up become phases of one goal; products keep their ids.
INSERT INTO goals (title, emoji, color, status, description)
SELECT 'Home & life plan', '🏡', 'indigo', 'active', 'Migrated from the old phases. Rename phases and give them dates, or split into separate goals.'
FROM DUAL WHERE EXISTS (SELECT 1 FROM products_legacy WHERE COALESCE(phase, 0) >= 0);

INSERT INTO phases (goal_id, number, name, status)
SELECT (SELECT MAX(id) FROM goals WHERE title = 'Home & life plan'),
       COALESCE(phase, 0),
       CONCAT('Phase ', COALESCE(phase, 0)),
       CASE WHEN SUM(CASE WHEN COALESCE(status, 0) = 0 THEN 1 ELSE 0 END) = 0 THEN 'done' ELSE 'todo' END
FROM products_legacy
WHERE COALESCE(phase, 0) >= 0
GROUP BY COALESCE(phase, 0)
ORDER BY COALESCE(phase, 0);

-- In every goal, the first unfinished phase is "in progress".
UPDATE phases SET status = 'doing'
WHERE id IN (SELECT id FROM (SELECT MIN(id) AS id FROM phases WHERE status = 'todo' GROUP BY goal_id) AS first_open);

INSERT INTO products (id, phase_id, name, type_id, quantity, unit_price, status)
SELECT p.id, ph.id, TRIM(p.name), t.id, COALESCE(p.quantity, 1), COALESCE(p.unit_price, 0), COALESCE(p.status, 0)
FROM products_legacy p
JOIN phases ph ON ph.number = COALESCE(p.phase, 0)
              AND ph.goal_id = (SELECT MAX(id) FROM goals WHERE title = 'Home & life plan')
LEFT JOIN types t ON t.name = TRIM(p.type)
WHERE COALESCE(p.phase, 0) >= 0
ORDER BY p.id;

-- 3f. Start the price tracker with today's prices.
-- (one record per name and price, so a list repeated in several plans is not counted twice)
INSERT INTO price_history (item_name, price, recorded_on, source, note)
SELECT name, unit_price, CURDATE(), 'plan_items', 'Migrated'
FROM plan_items WHERE unit_price > 0
GROUP BY name, unit_price;
INSERT INTO price_history (item_name, price, recorded_on, source, note)
SELECT p.name, p.unit_price, CURDATE(), 'products', 'Migrated'
FROM products p
WHERE p.unit_price > 0
  AND NOT EXISTS (SELECT 1 FROM price_history h WHERE h.item_name = p.name AND h.price = p.unit_price)
GROUP BY p.name, p.unit_price;
INSERT INTO price_history (item_name, price, recorded_on, source, note)
SELECT m.name, m.unit_price, CURDATE(), 'month_items', 'Migrated'
FROM month_items m
WHERE m.unit_price > 0
  AND NOT EXISTS (SELECT 1 FROM price_history h WHERE h.item_name = m.name AND h.price = m.unit_price);

INSERT INTO schema_migrations (version) VALUES ('2026_12_migrate_legacy_products');

-- Done. The untouched original rows stay in `products_legacy`.
-- Once you're happy with the new app you can remove it:
--   DROP TABLE products_legacy;
