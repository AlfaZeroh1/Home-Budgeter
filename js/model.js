// Read-side helpers and calculations over the server tables (store.t.*).
import { store } from './store.js';
import { num, sum, normName, daysBetween, todayISO } from './utils.js';

const T = () => store.t;
const byNum = (k) => (a, b) => num(a[k]) - num(b[k]) || a.id - b.id;

/* ---------- Types ---------- */
export const KINDS = {
  need: { label: 'Need', color: 'var(--c-need)' },
  want: { label: 'Want', color: 'var(--c-want)' },
  saving: { label: 'Saving', color: 'var(--c-save)' },
  debt: { label: 'Debt', color: 'var(--c-debt)' },
};
export const typeOf = (id) => T().types.find((t) => t.id === id);
export const typeName = (id) => typeOf(id)?.name || 'Untyped';
export const typeEmoji = (id) => typeOf(id)?.emoji || '🏷️';
export const typeKind = (id) => typeOf(id)?.kind || 'need';
export const typesSorted = () => [...T().types].sort((a, b) => a.name.localeCompare(b.name));
export const findTypeByName = (name) => T().types.find((t) => normName(t.name) === normName(name));

/* ---------- Line items (shared shape: quantity × unit_price) ---------- */
export const lineTotal = (r) => num(r.quantity, 1) * num(r.unit_price);

/* ---------- Plans ---------- */
export const TIERS = {
  lean: { label: 'Living on a budget', emoji: '🌱' },
  normal: { label: 'Living normal', emoji: '🏡' },
  comfort: { label: 'Living comfortably', emoji: '✨' },
  custom: { label: 'Custom', emoji: '🧩' },
};
export const plansSorted = () => [...T().plans].sort(byNum('sort_order'));
export const activePlan = () => T().plans.find((p) => p.is_active) || plansSorted()[0];
export const planItems = (planId) => T().plan_items.filter((i) => i.plan_id === planId).sort(byNum('sort_order'));
export const planTotal = (plan) => (plan ? sum(planItems(plan.id), lineTotal) : 0);

export function byType(items) {
  const m = new Map();
  for (const i of items) m.set(i.type_id || 0, (m.get(i.type_id || 0) || 0) + lineTotal(i));
  return [...m.entries()]
    .map(([type_id, value]) => ({ type_id, name: typeName(type_id || null), emoji: typeEmoji(type_id || null), value }))
    .sort((a, b) => b.value - a.value);
}
export function byKind(items) {
  const out = { need: 0, want: 0, saving: 0, debt: 0 };
  for (const i of items) out[typeKind(i.type_id)] += lineTotal(i);
  return out;
}

/* ---------- Months ---------- */
export const monthByPeriod = (period) => T().months.find((m) => m.period === period);
export const monthItems = (monthId) => T().month_items.filter((i) => i.month_id === monthId);
export const itemPaidAmount = (i) => (i.actual_amount != null ? num(i.actual_amount) : lineTotal(i));
export const monthBudget = (m) => (m ? sum(monthItems(m.id).filter((i) => !i.is_extra), lineTotal) : 0);
export const monthSpent = (m) => (m ? sum(monthItems(m.id).filter((i) => i.status), itemPaidAmount) : 0);
export const monthsSorted = () => [...T().months].sort((a, b) => b.period.localeCompare(a.period));

/* ---------- Prices ---------- */
export function priceGroups() {
  const m = new Map();
  for (const h of T().price_history) {
    const k = normName(h.item_name);
    if (!m.has(k)) m.set(k, { key: k, name: h.item_name, history: [] });
    m.get(k).history.push(h);
  }
  for (const g of m.values()) {
    g.history.sort((a, b) => a.recorded_on.localeCompare(b.recorded_on) || a.id - b.id);
    g.name = g.history[g.history.length - 1].item_name;
  }
  return m;
}
export function priceTrend(g) {
  const h = g?.history || [];
  if (h.length < 2) return { change: 0, ratio: 0, first: h[0]?.price, last: h[0]?.price };
  const first = h[0];
  const last = h[h.length - 1];
  const change = num(last.price) - num(first.price);
  return { change, ratio: num(first.price) ? change / num(first.price) : 0, first: first.price, last: last.price, since: first.recorded_on };
}
// Rows across the app that use this name (for "update price everywhere").
export function priceUsages(key) {
  const out = [];
  const add = (table, rows, where) => rows.filter((r) => normName(r.name) === key).forEach((r) => out.push({ table, row: r, where: where(r) }));
  add('plan_items', T().plan_items, (r) => store.byId('plans', r.plan_id)?.name || 'Plan');
  add('products', T().products.filter((p) => !p.status), (r) => {
    const ph = store.byId('phases', r.phase_id);
    return `${store.byId('goals', ph?.goal_id)?.title || 'Goal'} · ${ph?.name || ''}`;
  });
  add('dish_ingredients', T().dish_ingredients, (r) => store.byId('dishes', r.dish_id)?.name || 'Meal');
  const cur = monthByPeriod(todayISO().slice(0, 7));
  if (cur) add('month_items', monthItems(cur.id).filter((i) => !i.status), () => 'This month');
  return out;
}

/* ---------- Goals → phases → products ---------- */
export const GOAL_STATUS = {
  planning: { label: 'Planning', emoji: '📝' },
  active: { label: 'Active', emoji: '🔥' },
  paused: { label: 'Paused', emoji: '⏸️' },
  done: { label: 'Achieved', emoji: '🏆' },
};
export const PHASE_STATUS = {
  todo: { label: 'Not started', emoji: '⏳' },
  doing: { label: 'In progress', emoji: '🚧' },
  done: { label: 'Done', emoji: '✅' },
};
export const goalsSorted = () => [...T().goals].sort(byNum('sort_order'));
export const goalPhases = (goalId) => T().phases.filter((p) => p.goal_id === goalId).sort(byNum('number'));
export const phaseProducts = (phaseId) => T().products.filter((p) => p.phase_id === phaseId);
export function goalProducts(goalId) {
  const ids = new Set(goalPhases(goalId).map((p) => p.id));
  return T().products.filter((p) => ids.has(p.phase_id));
}
export const phaseCost = (ph) => sum(phaseProducts(ph.id), lineTotal);
export const phaseDone = (ph) => sum(phaseProducts(ph.id).filter((p) => p.status), lineTotal);
export const productPhase = (p) => store.byId('phases', p.phase_id);
export const productGoal = (p) => store.byId('goals', productPhase(p)?.goal_id);

export function goalProgress(g) {
  const prods = goalProducts(g.id);
  const cost = sum(prods, lineTotal);
  const bought = sum(prods.filter((p) => p.status), lineTotal);
  const funded = Math.min(cost, bought + num(g.saved_amount));
  return {
    cost,
    bought,
    funded,
    remaining: Math.max(0, cost - funded),
    money: cost ? funded / cost : g.status === 'done' ? 1 : 0,
    count: prods.length,
    doneCount: prods.filter((p) => p.status).length,
  };
}
export function goalSpan(g) {
  const ph = goalPhases(g.id);
  const s = ph.map((p) => p.start_date).filter(Boolean).sort();
  const e = ph.map((p) => p.end_date).filter(Boolean).sort();
  return { start: s[0] || null, end: e[e.length - 1] || null };
}
export function currentPhase(g) {
  const t = todayISO();
  const ph = goalPhases(g.id);
  return (
    ph.find((p) => p.status === 'doing') ||
    ph.find((p) => p.start_date && p.end_date && p.start_date <= t && t <= p.end_date) ||
    ph.find((p) => p.status !== 'done')
  );
}
export function monthlyNeeded(g) {
  const { remaining } = goalProgress(g);
  const end = goalSpan(g).end;
  if (!end || !remaining) return null;
  return remaining / Math.max(1, daysBetween(todayISO(), end) / 30.4);
}

/* ---------- Meals ---------- */
export const SLOTS = [
  { id: 'breakfast', label: 'Breakfast', emoji: '🍳' },
  { id: 'lunch', label: 'Lunch', emoji: '🥗' },
  { id: 'snack', label: 'Snack', emoji: '🍌' },
  { id: 'dinner', label: 'Dinner', emoji: '🍛' },
];
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const dishIngredients = (dishId) => T().dish_ingredients.filter((i) => i.dish_id === dishId);
export const dishCost = (d) => (d ? sum(dishIngredients(d.id), lineTotal) + num(d.extra_cost) : 0);
export const dishPerServing = (d) => dishCost(d) / Math.max(1, num(d?.servings, 1));
export const activeMenu = () => T().menus.find((m) => m.is_active) || T().menus[0];
export function menuGrid(menu) {
  const grid = DAYS.map(() => ({ breakfast: null, lunch: null, snack: null, dinner: null }));
  if (!menu) return grid;
  for (const s of T().menu_slots)
    if (s.menu_id === menu.id && grid[s.day_of_week]) grid[s.day_of_week][s.slot] = s.dish_id ? store.byId('dishes', s.dish_id) || null : null;
  return grid;
}
export const dayCost = (day) => sum(SLOTS, (s) => dishCost(day[s.id]));
export const menuWeekCost = (menu) => sum(menuGrid(menu), dayCost);
export const menuMonthCost = (menu) => menuWeekCost(menu) * (52 / 12);
export function shoppingList(menu) {
  const m = new Map();
  for (const day of menuGrid(menu))
    for (const s of SLOTS) {
      const d = day[s.id];
      if (!d) continue;
      for (const ing of dishIngredients(d.id)) {
        const k = normName(ing.name) + '|' + (ing.unit || '');
        const cur = m.get(k) || { key: k, name: ing.name, unit: ing.unit || '', qty: 0, cost: 0, uses: 0 };
        cur.qty += num(ing.quantity, 1);
        cur.cost += lineTotal(ing);
        cur.uses++;
        m.set(k, cur);
      }
    }
  return [...m.values()].sort((a, b) => b.cost - a.cost);
}
