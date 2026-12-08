# Life Planner (Home-Budgeter v2)

A mobile-first app for planning your **monthly budget**, **weekly meals** and **life goals**. It installs on your phone like a normal app, works offline, and keeps your data on your device. No server or database needed.

## What's inside

**Budget**
- **Plans and variations.** Keep several monthly plans, e.g. *Living on a budget* 🌱, *Living normal* 🏡 and *Living comfortably* ✨. Clone any plan and scale its prices with a slider. Rent, savings and debt stay fixed; wants scale down harder than needs.
- **Items** have a category, a type (need, want, saving or debt), a quantity, a price and a frequency (daily, weekly, monthly, quarterly or yearly). Everything is converted to a per-month figure.
- **This month.** Start a month from a plan, tick bills off as you pay them, and log the amount you actually paid. You can add unplanned expenses or copy last month's list.
- **Compare.** See every plan side by side, by category, against your income.
- **Price tracker.** Each price you enter is saved with a date. You can see trends (▲/▼ %), a price-history chart, and update a price in every plan, meal and goal at once.
- **Suggestions.** Warns you when you are over budget or the margin is thin. Also covers the 50/30/20 rule, your biggest categories, cheaper plans, price rises, and a meal plan that costs more than its food budget.

**Meals**
- A library of meals, each with ingredients (quantity × price per unit). The app works out the cost per meal and per serving.
- Weekly menus (several, clonable) with breakfast, lunch, snack and dinner for each day. It shows the cost per day, the average per day, the cost per person per day and the monthly cost.
- A shopping list built from the week's ingredients, with checkboxes.
- One tap adds the week's meal cost to your budget plan.

**Goals**
- Each goal can have a photo or emoji cover, a colour, a status, a priority, a "why it matters" note and any savings you already have.
- **Named phases** with start and end dates. Each phase holds a list of **needs** (items with costs) you can tick off.
- A timeline for each goal, a **Roadmap** that shows all goals together, overdue alerts, and how much you need to save each month to finish on time.

**Export**
- **PDF reports** for the budget, plan comparison, month, meals and shopping list, goals and prices. Your phone's print screen opens; choose *Save as PDF*.
- CSV export, plus JSON backup and restore.
- **Import from the old app.** Reads the `products` SQL dump (`legacy/sql/latest.sql`):
  - phase −2 becomes a monthly plan
  - phase −1 becomes a lean plan plus this month's tracking, with your purchased ticks kept
  - phases 1+ become a goal with one phase each

## Run it

It's a static site, so any web server works:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

**On your phone:** host it free with GitHub Pages (repo → Settings → Pages → deploy from branch). Open the link, then:
- iPhone: Safari → Share → *Add to Home Screen*
- Android: Chrome → ⋮ → *Install app*

Your data stays in that browser on that phone. Use **More → Download backup** now and then.

## Code map

```
index.html            app shell
css/app.css           all styles (light/dark, mobile-first, print/PDF)
js/app.js             router, tab bar, event delegation
js/store.js           state + IndexedDB persistence, undo
js/model.js           calculations (plan totals, meal costs, goal progress, prices)
js/insights.js        rule-based suggestions
js/report.js          printable PDF reports
js/legacy.js          importer for the old MySQL dump
js/views/*.js         screens: home, budget, prices, meals, goals, more
sw.js                 offline cache
legacy/               the original PHP/MySQL app, untouched
```
