// Import data from the old PHP/MySQL Home-Budgeter (products table dump).
import { uid, num, monthKey, todayISO, addMonths } from './utils.js';
import { emptyState } from './store.js';
import { startMonth } from './model.js';

function parseTuples(values) {
  const rows = [];
  let i = 0;
  while (i < values.length) {
    if (values[i] !== '(') {
      i++;
      continue;
    }
    i++;
    const row = [];
    let cur = '';
    let quoted = false;
    let wasQuoted = false;
    for (; i < values.length; i++) {
      const ch = values[i];
      if (quoted) {
        if (ch === '\\') {
          const n = values[++i];
          cur += n === 'n' ? '\n' : n === 'r' ? '\r' : n === 't' ? '\t' : n;
        } else if (ch === "'" && values[i + 1] === "'") {
          cur += "'";
          i++;
        } else if (ch === "'") quoted = false;
        else cur += ch;
      } else if (ch === "'") {
        cur = ''; // drop whitespace before the opening quote
        quoted = true;
        wasQuoted = true;
      } else if (ch === ',' || ch === ')') {
        const v = cur.trim();
        row.push(!wasQuoted && v.toUpperCase() === 'NULL' ? null : wasQuoted ? cur : v);
        cur = '';
        wasQuoted = false;
        if (ch === ')') break;
      } else cur += ch;
    }
    rows.push(row);
    i++;
  }
  return rows;
}

export function parseProducts(sql) {
  const out = [];
  const re = /INSERT INTO\s+`?products`?\s*(\(([^)]*)\))?\s*VALUES\s*/gi;
  let m;
  while ((m = re.exec(sql))) {
    const cols = (m[2] || 'id,name,type,quantity,unit_price,room,priority,phase,remarks,status,purchased').split(',').map((c) => c.replace(/[`\s]/g, ''));
    // Grab until the terminating semicolon that isn't inside quotes.
    let j = re.lastIndex;
    let q = false;
    for (; j < sql.length; j++) {
      const c = sql[j];
      if (c === '\\' && q) j++;
      else if (c === "'") q = !q;
      else if (c === ';' && !q) break;
    }
    for (const r of parseTuples(sql.slice(re.lastIndex, j))) out.push(Object.fromEntries(cols.map((c, k) => [c, r[k]])));
    re.lastIndex = j;
  }
  return out;
}

function mapType(type = '', name = '') {
  const t = `${type} ${name}`.toLowerCase();
  if (/saving/.test(t)) return ['Savings', 'saving'];
  if (/credit|debt|loan/.test(t)) return ['Debt', 'debt'];
  if (/wifi|internet|fiber/.test(t)) return ['Internet', 'need'];
  if (/stima|electric|gas|takataka|water|maji/.test(t)) return ['Utilities', 'need'];
  if (/grocer|shopping|rice|ugali|sugar|unga|flour/.test(t)) return ['Groceries', 'need'];
  if (/diet|food|meal/.test(t)) return ['Food', 'need'];
  if (/school|uni|fees/.test(t)) return ['Education', 'need'];
  if (/car|gari|fuel|110|fare/.test(t)) return ['Transport', 'need'];
  if (/azania|pamper|baby|clinic/.test(t)) return [/clinic|hosi/.test(t) ? 'Health' : 'Kids', 'need'];
  if (/cloth/.test(t)) return ['Clothing', 'want'];
  if (/safari|travel/.test(t)) return ['Entertainment', 'want'];
  return ['Household', 'need'];
}

const tidy = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim();

export function legacyToState(products, base = emptyState()) {
  const s = base;
  const toItem = (p) => {
    const [category, kind] = mapType(p.type, p.name);
    return { id: uid(), name: tidy(p.name), category, kind, qty: num(p.quantity, 1), price: num(p.unit_price), freq: 'monthly', notes: [p.type, p.room, tidy(p.remarks)].filter(Boolean).join(' · ') };
  };
  const recPrice = (name, price, category) => {
    const key = name.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!key || !(price > 0) || s.prices[key]) return;
    s.prices[key] = { name, unit: '', category, history: [{ date: todayISO(), price, note: 'Imported' }] };
  };

  const template = products.filter((p) => num(p.phase) === -2);
  const current = products.filter((p) => num(p.phase) === -1);
  const plans = [];
  if (template.length) plans.push({ id: uid(), name: 'Monthly (imported)', tier: 'normal', emoji: '🏡', income: 0, notes: 'From old phase -2 list', items: template.map(toItem), createdAt: new Date().toISOString() });
  if (current.length) plans.push({ id: uid(), name: 'Lean month (imported)', tier: 'lean', emoji: '🌱', income: 0, notes: 'From old phase -1 list', items: current.map(toItem), createdAt: new Date().toISOString() });
  s.plans.push(...plans);
  if (plans[0]) s.activePlanId ||= plans[0].id;
  for (const pl of plans) for (const it of pl.items) recPrice(it.name, it.price, it.category);

  // The old "current month" list carried purchased flags: keep them as this month's tracking.
  if (current.length && plans.length) {
    const lean = plans[plans.length - 1];
    const m = startMonth(monthKey(), lean);
    m.items.forEach((mi, k) => (mi.paid = num(current[k]?.status) === 1));
    s.months[monthKey()] = m;
  }

  const goalItems = products.filter((p) => num(p.phase) >= 1);
  if (goalItems.length) {
    const nums = [...new Set(goalItems.map((p) => num(p.phase)))].sort((a, b) => a - b);
    let start = todayISO().slice(0, 8) + '01';
    const phases = nums.map((n) => {
      const end = new Date(new Date(addMonths(start, 1)).getTime() - 86400000).toISOString().slice(0, 10);
      const needs = goalItems
        .filter((p) => num(p.phase) === n)
        .sort((a, b) => num(a.priority) - num(b.priority))
        .map((p) => ({ id: uid(), name: tidy(p.name), qty: num(p.quantity, 1), price: num(p.unit_price), category: tidy(p.room), done: num(p.status) === 1, notes: [p.type, num(p.priority) ? `priority ${p.priority}` : '', tidy(p.remarks)].filter(Boolean).join(' · ') }));
      const ph = { id: uid(), name: `Phase ${n}`, status: needs.length && needs.every((x) => x.done) ? 'done' : 'todo', start, end, notes: '', needs };
      start = addMonths(start, 1);
      return ph;
    });
    const firstOpen = phases.find((p) => p.status !== 'done');
    if (firstOpen) firstOpen.status = 'doing';
    s.goals.unshift({
      id: uid(), title: 'Home & life plan (imported)', emoji: '🏡', color: 'indigo', image: null, category: 'Home', status: 'active', priority: 'high',
      description: 'Everything from the old phases list. Rename phases, set real dates, or split into separate goals.', why: '', saved: 0, createdAt: new Date().toISOString(), phases,
    });
    for (const ph of phases) for (const n of ph.needs) recPrice(n.name, n.price, '');
  }
  return { state: s, counts: { plans: plans.length, monthly: template.length + current.length, goalItems: goalItems.length } };
}
