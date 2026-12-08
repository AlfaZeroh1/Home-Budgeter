// Derived numbers and shared mutations (prices, plans, meals, goals).
import { store } from './store.js';
import { FREQ, num, sum, normName, todayISO, uid, deepClone, daysBetween } from './utils.js';

/* ---------- Categories ---------- */
export const CATEGORIES = {
  Housing: { emoji: '🏠' },
  Food: { emoji: '🍲' },
  Groceries: { emoji: '🛒' },
  Utilities: { emoji: '💡' },
  Internet: { emoji: '📶' },
  Transport: { emoji: '🚗' },
  Health: { emoji: '🩺' },
  Kids: { emoji: '🧸' },
  Education: { emoji: '🎓' },
  Household: { emoji: '🧴' },
  Personal: { emoji: '🧍' },
  Entertainment: { emoji: '🎬' },
  Clothing: { emoji: '👕' },
  Savings: { emoji: '🏦' },
  Debt: { emoji: '💳' },
  Giving: { emoji: '🤝' },
  Business: { emoji: '💼' },
  Other: { emoji: '📦' },
};
export const catEmoji = (c) => CATEGORIES[c]?.emoji || '📦';

export const KINDS = {
  need: { label: 'Need', color: 'var(--c-need)' },
  want: { label: 'Want', color: 'var(--c-want)' },
  saving: { label: 'Saving', color: 'var(--c-save)' },
  debt: { label: 'Debt', color: 'var(--c-debt)' },
};

export const TIERS = {
  lean: { label: 'Living on a budget', emoji: '🌱', hint: 'Bare essentials, max savings' },
  normal: { label: 'Living normal', emoji: '🏡', hint: 'Your everyday baseline' },
  comfort: { label: 'Living comfortably', emoji: '✨', hint: 'Room for treats and upgrades' },
  custom: { label: 'Custom', emoji: '🧩', hint: 'Your own variation' },
};

/* ---------- Budget ---------- */
export const itemMonthly = (it) => num(it.qty, 1) * num(it.price) * (FREQ[it.freq]?.perMonth ?? 1);
export const planTotal = (plan) => sum(plan?.items || [], itemMonthly);
export const planIncome = (plan) => num(plan?.income);
export const activePlan = () => store.state.plans.find((p) => p.id === store.state.activePlanId) || store.state.plans[0];

export function planByCategory(plan) {
  const m = new Map();
  for (const it of plan?.items || []) m.set(it.category || 'Other', (m.get(it.category || 'Other') || 0) + itemMonthly(it));
  return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}
export function planByKind(plan) {
  const out = { need: 0, want: 0, saving: 0, debt: 0 };
  for (const it of plan?.items || []) out[it.kind || 'need'] += itemMonthly(it);
  return out;
}

export function clonePlan(plan, { name, tier, factor = 1 } = {}) {
  const copy = deepClone(plan);
  copy.id = uid();
  copy.name = name || `${plan.name} (copy)`;
  copy.tier = tier || 'custom';
  copy.emoji = TIERS[copy.tier]?.emoji || plan.emoji;
  copy.createdAt = new Date().toISOString();
  copy.items = copy.items.map((it) => ({
    ...it,
    id: uid(),
    // Scale wants harder than needs; leave rent, savings and debt as they are.
    price:
      factor === 1 || it.kind === 'saving' || it.kind === 'debt' || it.category === 'Housing'
        ? it.price
        : Math.round(num(it.price) * (it.kind === 'want' ? Math.pow(factor, 1.6) : factor)),
  }));
  return copy;
}

/* ---------- Month tracking ---------- */
export function startMonth(key, plan) {
  return {
    key,
    planId: plan.id,
    planName: plan.name,
    income: num(plan.income),
    createdAt: new Date().toISOString(),
    items: plan.items.map((it) => ({
      id: uid(),
      srcId: it.id,
      name: it.name,
      category: it.category,
      kind: it.kind,
      budget: Math.round(itemMonthly(it)),
      actual: null,
      paid: false,
    })),
  };
}
export const monthBudget = (m) => sum(m?.items || [], (i) => i.budget);
export const monthSpent = (m) => sum(m?.items || [], (i) => (i.paid ? (i.actual ?? i.budget) : 0));

/* ---------- Prices ---------- */
export function recordPrice(name, price, meta = {}) {
  const key = normName(name);
  if (!key || !(num(price) > 0)) return;
  const prices = store.state.prices;
  const p = (prices[key] ||= { name: name.trim(), unit: meta.unit || '', category: meta.category || '', history: [] });
  if (meta.category && !p.category) p.category = meta.category;
  if (meta.unit && !p.unit) p.unit = meta.unit;
  const last = p.history[p.history.length - 1];
  if (last && num(last.price) === num(price)) return;
  p.history.push({ date: meta.date || todayISO(), price: num(price), note: meta.note || '' });
  p.history.sort((a, b) => a.date.localeCompare(b.date));
}

// Make sure every priced thing has at least one history entry, so the first change shows a trend.
export function backfillPrices() {
  const s = store.state;
  const seen = (n) => s.prices[normName(n)];
  const day = (iso) => (iso || todayISO()).slice(0, 10);
  for (const plan of s.plans) for (const it of plan.items) if (!seen(it.name)) recordPrice(it.name, it.price, { category: it.category, date: day(plan.createdAt) });
  for (const d of s.meals.dishes) for (const ing of d.ingredients) if (!seen(ing.name)) recordPrice(ing.name, ing.price, { unit: ing.unit, category: 'Groceries' });
  for (const g of s.goals) for (const ph of g.phases) for (const n of ph.needs) if (!seen(n.name)) recordPrice(n.name, n.price, { date: day(g.createdAt) });
}

export function priceTrend(p, windowDays = 120) {
  const h = p?.history || [];
  if (h.length < 2) return { change: 0, ratio: 0, first: h[0]?.price, last: h[0]?.price };
  const last = h[h.length - 1];
  const cutoff = h.filter((x) => daysBetween(x.date, last.date) <= windowDays);
  const first = cutoff.length > 1 ? cutoff[0] : h[h.length - 2];
  const change = num(last.price) - num(first.price);
  return { change, ratio: first.price ? change / first.price : 0, first: first.price, last: last.price, since: first.date };
}

// Where is this name used? (budget items, ingredients, goal needs)
export function priceUsages(key) {
  const s = store.state;
  const out = [];
  for (const plan of s.plans) for (const it of plan.items) if (normName(it.name) === key) out.push({ kind: 'plan', where: plan.name, ref: it });
  for (const d of s.meals.dishes) for (const ing of d.ingredients) if (normName(ing.name) === key) out.push({ kind: 'dish', where: d.name, ref: ing });
  for (const g of s.goals) for (const ph of g.phases) for (const n of ph.needs) if (!n.done && normName(n.name) === key) out.push({ kind: 'goal', where: g.title, ref: n });
  return out;
}

export function applyPriceEverywhere(key, price) {
  for (const u of priceUsages(key)) u.ref.price = num(price);
}

/* ---------- Meals ---------- */
export const SLOTS = [
  { id: 'breakfast', label: 'Breakfast', emoji: '🍳' },
  { id: 'lunch', label: 'Lunch', emoji: '🥗' },
  { id: 'snack', label: 'Snack', emoji: '🍌' },
  { id: 'dinner', label: 'Dinner', emoji: '🍛' },
];
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const ingCost = (ing) => num(ing.qty, 1) * num(ing.price);
export const dishCost = (d) => (d ? sum(d.ingredients || [], ingCost) + num(d.extraCost) : 0);
export const dishPerServing = (d) => dishCost(d) / Math.max(1, num(d?.servings, 1));
export const dishById = (id) => store.state.meals.dishes.find((d) => d.id === id);
export const activeMenu = () =>
  store.state.meals.menus.find((m) => m.id === store.state.meals.activeMenuId) || store.state.meals.menus[0];

export function emptyMenu(name = 'My week') {
  return { id: uid(), name, days: DAYS.map(() => ({ breakfast: null, lunch: null, snack: null, dinner: null })) };
}
export const dayCost = (day) => sum(SLOTS, (s) => dishCost(dishById(day?.[s.id])));
export const menuWeekCost = (menu) => sum(menu?.days || [], dayCost);
export const menuMonthCost = (menu) => menuWeekCost(menu) * (52 / 12);

export function shoppingList(menu) {
  const m = new Map();
  for (const day of menu?.days || [])
    for (const s of SLOTS) {
      const d = dishById(day[s.id]);
      if (!d) continue;
      for (const ing of d.ingredients) {
        const k = normName(ing.name) + '|' + (ing.unit || '');
        const cur = m.get(k) || { name: ing.name, unit: ing.unit || '', qty: 0, cost: 0, price: num(ing.price), uses: 0 };
        cur.qty += num(ing.qty, 1);
        cur.cost += ingCost(ing);
        cur.uses += 1;
        m.set(k, cur);
      }
    }
  return [...m.values()].sort((a, b) => b.cost - a.cost);
}

/* ---------- Goals ---------- */
export const PHASE_STATUS = {
  todo: { label: 'Not started', emoji: '⏳' },
  doing: { label: 'In progress', emoji: '🚧' },
  done: { label: 'Done', emoji: '✅' },
};
export const GOAL_STATUS = {
  planning: { label: 'Planning', emoji: '📝' },
  active: { label: 'Active', emoji: '🔥' },
  paused: { label: 'Paused', emoji: '⏸️' },
  done: { label: 'Achieved', emoji: '🏆' },
};
export const needCost = (n) => num(n.qty, 1) * num(n.price);
export const phaseCost = (ph) => sum(ph.needs, needCost);
export const phaseDone = (ph) => sum(ph.needs.filter((n) => n.done), needCost);
export const goalCost = (g) => sum(g.phases, phaseCost) + num(g.extraTarget);
export const goalDone = (g) => sum(g.phases, phaseDone);

export function goalProgress(g) {
  const cost = goalCost(g);
  const needs = g.phases.flatMap((p) => p.needs);
  const done = needs.filter((n) => n.done).length;
  const funded = goalDone(g) + num(g.saved);
  return {
    cost,
    funded: Math.min(cost, funded),
    remaining: Math.max(0, cost - funded),
    money: cost ? Math.min(1, funded / cost) : g.status === 'done' ? 1 : 0,
    items: needs.length ? done / needs.length : 0,
    needs: needs.length,
    doneNeeds: done,
  };
}

export function goalSpan(g) {
  const starts = g.phases.map((p) => p.start).filter(Boolean).sort();
  const ends = g.phases.map((p) => p.end).filter(Boolean).sort();
  return { start: starts[0] || g.start || null, end: ends[ends.length - 1] || g.deadline || null };
}

export function currentPhase(g) {
  const t = todayISO();
  return (
    g.phases.find((p) => p.status === 'doing') ||
    g.phases.find((p) => p.start && p.end && p.start <= t && t <= p.end) ||
    g.phases.find((p) => p.status !== 'done')
  );
}

export function monthlyNeeded(g) {
  const { remaining } = goalProgress(g);
  const end = goalSpan(g).end;
  if (!end || !remaining) return null;
  const months = Math.max(1, daysBetween(todayISO(), end) / 30.4);
  return remaining / months;
}
