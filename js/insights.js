// Rule-based suggestions from your plans, months, prices, meals and goals.
import { store } from './store.js';
import { money, pct, num, sum, todayISO, normName } from './utils.js';
import {
  activePlan, plansSorted, planItems, planTotal, byKind, byType, typeKind, typeName, lineTotal, priceGroups, priceTrend,
  activeMenu, menuGrid, menuWeekCost, menuMonthCost, dayCost, DAYS, SLOTS, dishCost, goalsSorted, goalProgress,
  monthlyNeeded, goalPhases, monthByPeriod, monthBudget, monthSpent, monthItems,
} from './model.js';

export function budgetInsights(plan = activePlan()) {
  const out = [];
  if (!plan) return out;
  const items = planItems(plan.id);
  const total = planTotal(plan);
  const income = num(plan.income);
  const kinds = byKind(items);
  const left = income - total;

  if (income > 0) {
    if (left < 0) {
      const cheaper = plansSorted()
        .filter((p) => p.id !== plan.id && planTotal(p) <= income)
        .sort((a, b) => planTotal(b) - planTotal(a))[0];
      out.push({
        tone: 'bad', emoji: '🚨', title: `Over budget by ${money(-left)}`,
        text: cheaper
          ? `"${cheaper.name}" fits your income with ${money(income - planTotal(cheaper))} to spare. Consider switching for a while.`
          : `Trim wants first: they add up to ${money(kinds.want)} a month.`,
        href: cheaper ? `#/budget/plan/${cheaper.id}` : null,
      });
    } else if (left / income < 0.05) {
      out.push({ tone: 'warn', emoji: '⚠️', title: 'Very thin margin', text: `Only ${money(left)} left after everything. One surprise bill could tip you over, so aim for at least a 10% buffer.` });
    } else {
      out.push({ tone: 'good', emoji: '✅', title: `${money(left)} free each month`, text: 'Put it to work: move part of it into a goal or your emergency fund.', href: '#/goals' });
    }
    const rate = (kinds.saving + kinds.debt) / income;
    if (rate < 0.2)
      out.push({ tone: 'info', emoji: '🏦', title: `Savings and debt payoff: ${pct(rate)} of income`, text: `The 50/30/20 rule suggests about 20% (${money(income * 0.2)}). Adding ${money(income * 0.2 - kinds.saving - kinds.debt)} gets you there.` });
    if (kinds.want / income > 0.3) out.push({ tone: 'warn', emoji: '🎈', title: 'Wants are above 30%', text: `Wants take ${pct(kinds.want / income)} of income (${money(kinds.want)}).` });
  } else {
    out.push({ tone: 'info', emoji: '💰', title: 'Add your income', text: 'Set the monthly income for this plan to see what is left and get better suggestions.', act: 'plan-edit', id: plan.id });
  }

  if (items.length && !items.some((i) => typeKind(i.type_id) === 'saving'))
    out.push({ tone: 'warn', emoji: '🛟', title: 'No savings line', text: 'Add a savings item, even a small one. Paying yourself first builds the habit.' });

  const untyped = items.filter((i) => !i.type_id).length;
  if (untyped) out.push({ tone: 'info', emoji: '🏷️', title: `${untyped} item${untyped > 1 ? 's have' : ' has'} no type`, text: 'Give every line a type so the breakdowns and suggestions are accurate.' });

  const types = byType(items);
  if (types[0] && total && types[0].value / total > 0.4)
    out.push({ tone: 'info', emoji: '🔎', title: `${types[0].name} is ${pct(types[0].value / total)} of the plan`, text: "That's your biggest type. Small cuts here move the needle most." });

  const lean = plansSorted()
    .filter((p) => p.id !== plan.id && planTotal(p) > 0 && planTotal(p) < total)
    .sort((a, b) => planTotal(a) - planTotal(b))[0];
  if (lean) {
    const diff = total - planTotal(lean);
    const goal = goalsSorted().find((g) => g.status !== 'done' && goalProgress(g).remaining > 0);
    out.push({
      tone: 'info', emoji: '🌱', title: `"${lean.name}" saves ${money(diff)}/mo`,
      text: goal ? `Living that way for ${Math.ceil(goalProgress(goal).remaining / diff)} month(s) would fully fund "${goal.title}".` : `That's ${money(diff * 12)} a year.`,
      href: '#/budget/compare',
    });
  }

  const mealsMonth = menuMonthCost(activeMenu());
  const food = sum(items.filter((i) => /food|grocer|meal/.test(normName(typeName(i.type_id)))), lineTotal);
  if (mealsMonth && food && mealsMonth > food * 1.1)
    out.push({ tone: 'warn', emoji: '🍽️', title: 'Meal plan costs more than the food budget', text: `Your menu works out to ${money(mealsMonth)}/mo but food lines are budgeted at ${money(food)}.`, href: '#/meals' });
  return out;
}

export function monthInsights(m) {
  const out = [];
  if (!m) return out;
  const items = monthItems(m.id);
  const budget = monthBudget(m);
  const spent = monthSpent(m);
  const over = items.filter((i) => i.status && i.actual_amount != null && num(i.actual_amount) > lineTotal(i) * 1.05);
  if (over.length)
    out.push({ tone: 'warn', emoji: '💸', title: `${over.length} item${over.length > 1 ? 's' : ''} cost more than planned`, text: over.slice(0, 3).map((i) => `${i.name} +${money(num(i.actual_amount) - lineTotal(i))}`).join(', ') + '. Consider updating the plan.' });
  const extras = items.filter((i) => i.is_extra);
  if (extras.length) out.push({ tone: 'info', emoji: '➕', title: `${money(sum(extras, lineTotal))} of unplanned spending`, text: `${extras.length} extra item${extras.length > 1 ? 's' : ''} this month. If they repeat, add them to your plan.` });
  if (num(m.income) && spent > num(m.income)) out.push({ tone: 'bad', emoji: '🚨', title: 'Spending is above income', text: `Paid ${money(spent)} against ${money(m.income)} income.` });
  const unpaid = items.filter((i) => !i.status).length;
  if (budget && unpaid && todayISO().slice(0, 7) === m.period && Number(todayISO().slice(8)) > 20)
    out.push({ tone: 'info', emoji: '⏳', title: `${unpaid} item${unpaid > 1 ? 's' : ''} still unpaid`, text: 'The month is almost over. Tick what is done or move the rest to next month.' });
  return out;
}

export function priceInsights(limit = 4) {
  return [...priceGroups().values()]
    .map((g) => ({ g, t: priceTrend(g) }))
    .filter((r) => Math.abs(r.t.ratio) >= 0.05)
    .sort((a, b) => Math.abs(b.t.ratio) - Math.abs(a.t.ratio))
    .slice(0, limit)
    .map(({ g, t }) => ({
      tone: t.ratio > 0 ? 'warn' : 'good',
      emoji: t.ratio > 0 ? '📈' : '📉',
      title: `${g.name} ${t.ratio > 0 ? 'up' : 'down'} ${pct(Math.abs(t.ratio))}`,
      text: `${money(t.first)} → ${money(t.last)}${t.ratio > 0 ? '. Look for a substitute or buy in bulk when it dips.' : '. Good time to stock up.'}`,
      href: `#/prices/${encodeURIComponent(g.key)}`,
    }));
}

export function mealInsights(menu = activeMenu()) {
  const out = [];
  if (!menu) return out;
  const week = menuWeekCost(menu);
  if (!week) return out;
  const grid = menuGrid(menu);
  const days = grid.map((d, i) => ({ i, cost: dayCost(d) }));
  const avg = week / 7;
  const hi = days.reduce((a, b) => (b.cost > a.cost ? b : a));
  if (hi.cost > avg * 1.35) out.push({ tone: 'info', emoji: '📅', title: `${DAYS[hi.i]} is your priciest day`, text: `${money(hi.cost)} vs ${money(avg)} average. Swap one meal to even it out.` });

  const counts = new Map();
  for (const d of grid) for (const s of SLOTS) if (d[s.id]) counts.set(d[s.id].id, { d: d[s.id], n: (counts.get(d[s.id].id)?.n || 0) + 1 });
  const top = [...counts.values()].sort((a, b) => dishCost(b.d) * b.n - dishCost(a.d) * a.n)[0];
  if (top) {
    const cheaper = store.t.dishes.filter((d) => d.slot === top.d.slot && d.id !== top.d.id && dishCost(d) > 0 && dishCost(d) < dishCost(top.d) * 0.75).sort((a, b) => dishCost(a) - dishCost(b))[0];
    out.push({
      tone: 'info', emoji: top.d.emoji || '🍲', title: `${top.d.name} costs the most this week`,
      text: `${top.n}× at ${money(dishCost(top.d))} = ${money(dishCost(top.d) * top.n)}.${cheaper ? ` Swapping one for ${cheaper.name} saves ${money(dishCost(top.d) - dishCost(cheaper))}.` : ''}`,
    });
  }
  const empty = grid.reduce((a, d) => a + SLOTS.filter((s) => s.id !== 'snack' && !d[s.id]).length, 0);
  if (empty) out.push({ tone: 'info', emoji: '🗓️', title: `${empty} meal slot${empty > 1 ? 's' : ''} not planned`, text: 'Unplanned meals tend to be the expensive ones. Fill them in to see your true weekly cost.' });
  return out;
}

export function goalInsights() {
  const out = [];
  const plan = activePlan();
  const free = plan ? num(plan.income) - planTotal(plan) : 0;
  const today = todayISO();
  let neededAll = 0;
  for (const g of goalsSorted().filter((g) => g.status !== 'done')) {
    const need = monthlyNeeded(g);
    if (need) neededAll += need;
    for (const ph of goalPhases(g.id))
      if (ph.end_date && ph.status !== 'done' && ph.end_date < today) {
        out.push({ tone: 'warn', emoji: '⏰', title: `"${ph.name}" is overdue`, text: `Phase of ${g.title} was due ${ph.end_date}. Extend the timeline or tick off what's bought.`, href: `#/goals/${g.id}` });
        break;
      }
    const p = goalProgress(g);
    if (p.count && !goalPhases(g.id).some((ph) => ph.end_date))
      out.push({ tone: 'info', emoji: '📆', title: `Give "${g.title}" a timeline`, text: `Add start and end dates to its phases to know how much to put aside each month (${money(p.remaining)} to go).`, href: `#/goals/${g.id}` });
  }
  if (neededAll && plan && num(plan.income))
    out.push(
      neededAll > free
        ? { tone: 'warn', emoji: '🎯', title: `Goals need ${money(neededAll)}/mo`, text: `Your plan frees ${money(Math.max(0, free))}. Stretch some timelines or try a leaner plan.`, href: '#/goals/roadmap' }
        : { tone: 'good', emoji: '🎯', title: 'Goals are on track', text: `They need ${money(neededAll)}/mo and your plan frees ${money(free)}.` }
    );
  return out;
}

export function allInsights() {
  return [...budgetInsights(), ...monthInsights(monthByPeriod(todayISO().slice(0, 7))), ...priceInsights(3), ...goalInsights(), ...mealInsights()];
}
