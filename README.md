# Life Planner (Home-Budgeter v2)

A mobile-first self-planning app for your **monthly budget**, **goals** and **weekly meals**. All data lives in your **MySQL database**, so your phone, laptop and any other device see the same thing.

## What's inside

**Budget**
- **Plans and variations.** Keep several monthly plans, e.g. *Living on a budget* 🌱, *Living normal* 🏡 and *Living comfortably* ✨. Clone any plan and scale its prices with a slider: needs scale, wants scale harder, savings and debt stay fixed. One plan is the active one.
- Every plan is a **smart table**: search, sort any column, filter by type, page, totals, CSV download, and edit any cell in place (name, type, quantity, price).
- **Month tracking.** Start a month from a plan, tick lines off as you pay them, record what you actually paid, add unplanned spending or copy last month.
- **Compare** plans side by side by type, against income.
- **Price tracker.** Every price change anywhere in the app is logged with a date automatically. You can see trends (▲/▼ %), a history chart, log a new price and update it everywhere it is used.
- **Suggestions**: over budget, thin margin, 50/30/20, biggest type, cheaper plan, unpaid or overspent month lines, price rises, meal plan vs food budget.

**Goals**
- Goals have a cover photo or emoji, a colour, a status, a "why it matters" note and savings.
- **Named phases** with start and end dates and a status. Products sit in phases.
- **Products** keep only what matters: name, type, quantity, price and phase.
- **Products tab**: the classic table of everything you plan to buy, across all goals. Filter by goal, phase, type and "not yet / purchased", sort, tick as purchased, and change type or phase inline.
- **Phase board**: a column per phase, products grouped by type with subtotals, like the old phases view.
- **Timeline** per goal and a **Roadmap** for all goals, overdue alerts, and how much to save each month to finish on time.

**Meals**
- Meals with ingredients (quantity × price per unit) give the cost per meal and per serving.
- Weekly menus (several, clonable) with breakfast, lunch, snack and dinner. Shows cost per day, per person and per month.
- A shopping list built from the week, with ticks saved in the database.
- One tap puts the monthly meal cost into your active budget plan.

**Everywhere**
- **PDF reports** (budget, comparison, month, meals, goals, prices) through your phone's print screen: choose *Save as PDF*.
- CSV export, a full JSON backup, a types manager (name, emoji, need/want/saving/debt), light and dark mode.
- Password sign-in that remembers each device for 90 days.

## Upgrade an existing install (keeps your data)

1. **Back up first:**
   ```bash
   mysqldump -u USER -p DATABASE > backup-before-v2.sql
   ```
2. Make sure `php/DB.php` exists (copy `php/DB_Eg.php` and fill in your details if not). It must define a PDO `$connection`. It is git-ignored, so it never ends up on GitHub.
3. Run the upgrade **once**:
   ```bash
   mysql -u USER -p DATABASE < sql/dbchanges.sql
   ```
   Or use phpMyAdmin → your database → *Import* → `sql/dbchanges.sql`.
4. Open the app. The first visit asks you to choose a password.

What `sql/dbchanges.sql` does to your existing `products` table:

| Old data | Becomes |
|---|---|
| table `products` | renamed to `products_legacy` (kept as a backup) |
| each distinct `type` | a row in `types`, with a kind (need, want, saving, debt) and an emoji |
| phase −2 (monthly list) | the plan **Living normal** (active) and its lines |
| phase −1 (current month) | this month's tracking, with your purchased ticks kept as paid |
| other negative phases (−3, −4…) that are mostly the same items as −2 | another budget plan, "Monthly list (phase −4)", to rename (e.g. *Living comfortably*) |
| other negative phases that are something else (e.g. −3 school fees) | a goal of their own, named after their main type (e.g. 🎓 School) |
| phases 0+ | the goal **Home & life plan** with phases "Phase 1", "Phase 2"… |
| product ids | kept for every goal product |
| every price | the first entry in the price history |

`room`, `priority`, `remarks` and descriptions are dropped from products, as asked. They are still in `products_legacy` until you run `DROP TABLE products_legacy;` yourself.

## Fresh install

Run `sql/schema.sql` on an empty database instead of `dbchanges.sql`, then follow steps 2 and 4 above.

## Requirements

- PHP 7.4+ with PDO MySQL
- MySQL 8 (or MariaDB 10.5+)
- Apache, or any server that runs PHP. The `.htaccess` files block web access to `php/`, `sql/` and scripts in `uploads/`. On nginx, add the same rules.
- `uploads/` must be writable by the web server (for goal photos).

**On your phone:** open the site, then:
- iPhone: Safari → Share → *Add to Home Screen*
- Android: Chrome → ⋮ → *Install app*

## Database

```
types             name, kind (need/want/saving/debt), emoji
plans             name, tier (lean/normal/comfort/custom), income, is_active, cloned_from
plan_items        plan → name, type, quantity, unit_price
months            period (YYYY-MM), plan, income
month_items       month → name, type, quantity, unit_price, actual_amount, is_extra, status, paid_on
price_history     item_name, price, recorded_on, source, note
goals             title, emoji, color, description, why, status, saved_amount, image_path
phases            goal → number, name, start_date, end_date, status, notes
products          phase → name, type, quantity, unit_price, status, purchased_on
dishes            name, emoji, slot, servings, extra_cost, notes
dish_ingredients  dish → name, quantity, unit, unit_price
menus             name, is_active
menu_slots        menu → day_of_week, slot, dish   (unique per menu/day/slot)
shopping_checks   menu → item_key
settings          name → value (currency, household, owner_name, password_hash)
schema_migrations version, applied_at
```

Deleting a plan, month, goal, phase, meal or menu also deletes the rows that belong to it (foreign keys with `ON DELETE CASCADE`).

## Code map

```
index.html            app shell
api/index.php         JSON API: session, setup, login, bootstrap, batch writes, upload, export
api/lib.php           DB connection, auth, table whitelist, automatic price logging
sql/schema.sql        fresh install
sql/dbchanges.sql     upgrade from the old products table
sql/legacy/           old SQL dumps, for reference
css/app.css           all styles (light/dark, mobile-first, print/PDF)
js/app.js             sign-in, router, tab bar, event delegation
js/store.js           loads all tables from the API and sends batched changes
js/datatable.js       smart table: search, sort, filters, paging, totals, CSV, inline editing
js/model.js           calculations (plan totals, months, meal costs, goal progress, prices)
js/insights.js        rule-based suggestions
js/report.js          printable PDF reports
js/views/*.js         screens: home, budget, prices, meals, goals, more
sw.js                 caches the app files only; data always comes live from the API
```
