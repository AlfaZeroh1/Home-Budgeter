-- =====================================================================
--  Life Planner (Home-Budgeter v2) — database schema
--  MySQL 8+ / MariaDB 10.4+.  Used as-is for a fresh install, and
--  included at the top of dbchanges.sql when upgrading the old app.
-- =====================================================================

SET NAMES utf8mb4;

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
