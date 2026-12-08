// Rule-based suggestions from your plans, prices, meals and goals.
import { store } from './store.js';
import { money, pct, num, sum } from './utils.js';
import {
  activePlan, planTotal, planByKind, planByCategory, priceTrend, activeMenu, menuMonthCost, menuWeekCost,
  dayCost, DAYS, SLOTS, dishById, dishCost, goalProgress, monthlyNeeded, itemMonthly, currentPhase,
} from './model.js';

export function budgetInsights(plan = activePlan()) {
  const out = [];
  if (!plan) return out;
  const s = store.state;
  const total = planTotal(plan);
  const income = num(plan.income);
  const kinds = planByKind(plan);
  const left = income - total;

  if (income > 0) {
    if (left < 0) {
      const cheaper = s.plans.filter((p) => p.id !== plan.id && planTotal(p) <= income).sort((a, b) => planTotal(b) - planTotal(a))[0];
      out.push({
        tone: 'bad', emoji: '🚨', title: `Over budget by ${money(-left)}`,
        text: cheaper
          ? `"${cheaper.name}" fits your income with ${money(income - planTotal(cheaper))} to spare. Consider switching for a while.`
          : `Trim wants first: they add up to ${money(kinds.want)} a month.`,
        href: cheaper ? `#/budget/plan/${cheaper.id}` : null,
      });
    } else if (left / income < 0.05) {
      out.push({ tone: 'warn', emoji: '⚠️', title: 'Very thin margin', text: `Only ${money(left)} left after everything. One surprise bill could tip you over—aim for at least 10% buffer.` });
    } else {
      out.push({ tone: 'good', emoji: '✅', title: `${money(left)} free each month`, text: `Put it to work: move part of it into a goal or your emergency fund.`, href: '#/goals' });
    }

    const savingRate = (kinds.saving + kinds.debt) / income;
    if (savingRate < 0.2) {
      out.push({ tone: 'info', emoji: '🏦', title: `Savings + debt payoff: ${pct(savingRate)} of income`, text: `The 50/30/20 rule suggests ~20% (${money(income * 0.2)}). Topping up savings by ${money(income * 0.2 - kinds.saving - kinds.debt)} gets you there.` });
    }
    if (kinds.want / income > 0.3) {
      out.push({ tone: 'warn', emoji: '🎈', title: 'Wants are above 30%', text: `Wants take ${pct(kinds.want / income)} of income (${money(kinds.want)}).` });
    }
  } else {
    out.push({ tone: 'info', emoji: '💰', title: 'Add your income', text: 'Set the monthly income for this plan to see what is left and get better suggestions.', act: 'plan-edit', id: plan.id });
  }

  if (!plan.items.some((i) => i.kind === 'saving')) {
    out.push({ tone: 'warn', emoji: '🛟', title: 'No savings line', text: 'Add an emergency fund item, even a small one. Paying yourself first builds the habit.' });
  }

  const cats = planByCategory(plan);
  if (cats[0] && total && cats[0].value / total > 0.4 && cats[0].name !== 'Housing') {
    out.push({ tone: 'info', emoji: '🔎', title: `${cats[0].name} is ${pct(cats[0].value / total)} of spending`, text: `That's your biggest category. Small cuts here move the needle most.` });
  }

  // Plan comparisons
  const others = s.plans.filter((p) => p.id !== plan.id);
  const lean = others.filter((p) => planTotal(p) < total).sort((a, b) => planTotal(a) - planTotal(b))[0];
  if (lean) {
    const diff = total - planTotal(lean);
    const goal = s.goals.find((g) => g.status !== 'done' && goalProgress(g).remaining > 0);
    out.push({
      tone: 'info', emoji: '🌱', title: `"${lean.name}" saves ${money(diff)}/mo`,
      text: goal
        ? `Living that way for ${Math.ceil(goalProgress(goal).remaining / diff)} month(s) would fully fund "${goal.title}".`
        : `That's ${money(diff * 12)} a year.`,
      href: `#/budget/compare`,
    });
  }

  // Meals vs food lines
  const menu = activeMenu();
  const mealsMonth = menuMonthCost(menu);
  const foodBudget = sum(plan.items.filter((i) => ['Food', 'Groceries'].includes(i.category)), itemMonthly);
  if (mealsMonth && foodBudget && mealsMonth > foodBudget * 1.1) {
    out.push({ tone: 'warn', emoji: '🍽️', title: 'Meal plan costs more than food budget', text: `Your menu works out to ${money(mealsMonth)}/mo but food & groceries are budgeted at ${money(foodBudget)}.`, href: '#/meals' });
  }
  return out;
}

export function priceInsights(limit = 4) {
  const rows = Object.entries(store.state.prices)
    .map(([key, p]) => ({ key, p, t: priceTrend(p) }))
    .filter((r) => Math.abs(r.t.ratio) >= 0.05);
  rows.sort((a, b) => Math.abs(b.t.ratio) - Math.abs(a.t.ratio));
  return rows.slice(0, limit).map(({ key, p, t }) => ({
    tone: t.ratio > 0 ? 'warn' : 'good',
    emoji: t.ratio > 0 ? '📈' : '📉',
    title: `${p.name} ${t.ratio > 0 ? 'up' : 'down'} ${pct(Math.abs(t.ratio))}`,
    text: `${money(t.first)} → ${money(t.last)}${t.ratio > 0 ? '. Look for a substitute or buy in bulk when it dips.' : '. Good time to stock up.'}`,
    href: `#/prices/${encodeURIComponent(key)}`,
  }));
}

export function mealInsights(menu = activeMenu()) {
  const out = [];
  if (!menu) return out;
  const week = menuWeekCost(menu);
  if (!week) return out;
  const days = menu.days.map((d, i) => ({ i, cost: dayCost(d) }));
  const avg = week / 7;
  const hi = days.reduce((a, b) => (b.cost > a.cost ? b : a));
  if (hi.cost > avg * 1.35) out.push({ tone: 'info', emoji: '📅', title: `${DAYS[hi.i]} is your priciest day`, text: `${money(hi.cost)} vs ${money(avg)} average. Swap one meal to even it out.` });

  // Most expensive frequently-planned dish
  const counts = new Map();
  for (const d of menu.days) for (const s of SLOTS) if (d[s.id]) counts.set(d[s.id], (counts.get(d[s.id]) || 0) + 1);
  const ranked = [...counts.entries()].map(([id, n]) => ({ d: dishById(id), n })).filter((x) => x.d).sort((a, b) => dishCost(b.d) * b.n - dishCost(a.d) * a.n);
  const top = ranked[0];
  if (top) {
    const cheaper = store.state.meals.dishes.filter((d) => d.slot === top.d.slot && dishCost(d) < dishCost(top.d) * 0.75).sort((a, b) => dishCost(a) - dishCost(b))[0];
    out.push({
      tone: 'info', emoji: top.d.emoji || '🍲', title: `${top.d.name} costs the most this week`,
      text: `${top.n}× at ${money(dishCost(top.d))} = ${money(dishCost(top.d) * top.n)}.${cheaper ? ` Swapping one for ${cheaper.name} saves ${money(dishCost(top.d) - dishCost(cheaper))}.` : ''}`,
    });
  }
  const empty = menu.days.reduce((a, d) => a + SLOTS.filter((s) => s.id !== 'snack' && !d[s.id]).length, 0);
  if (empty) out.push({ tone: 'info', emoji: '🗓️', title: `${empty} meal slot(s) not planned`, text: 'Unplanned meals tend to be the expensive ones. Fill them in to see your true weekly cost.' });
  return out;
}

export function goalInsights() {
  const out = [];
  const plan = activePlan();
  const free = plan ? num(plan.income) - planTotal(plan) : 0;
  let neededAll = 0;
  for (const g of store.state.goals.filter((g) => g.status !== 'done')) {
    const need = monthlyNeeded(g);
    if (need) neededAll += need;
    const ph = currentPhase(g);
    if (ph?.end && ph.status !== 'done' && ph.end < new Date().toISOString().slice(0, 10)) {
      out.push({ tone: 'warn', emoji: '⏰', title: `"${ph.name}" is overdue`, text: `Phase of ${g.title} ended ${ph.end}. Extend the timeline or mark items done.`, href: `#/goals/${g.id}` });
    }
  }
  if (neededAll && plan?.income) {
    out.push(
      neededAll > free
        ? { tone: 'warn', emoji: '🎯', title: `Goals need ${money(neededAll)}/mo`, text: `Your plan frees ${money(Math.max(0, free))}. Stretch some timelines or try a leaner plan.`, href: '#/goals' }
        : { tone: 'good', emoji: '🎯', title: 'Goals are on track', text: `They need ${money(neededAll)}/mo and your plan frees ${money(free)}.` }
    );
  }
  return out;
}

export function allInsights() {
  return [...budgetInsights(), ...priceInsights(3), ...goalInsights(), ...mealInsights()];
}
