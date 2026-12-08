// Printable reports → "Save as PDF" from the system print dialog (works on iPhone, Android and desktop).
import { store } from './store.js';
import { esc, money, num, pct, fmtDate, fmtMonth, monthKey, todayISO, sum } from './utils.js';
import {
  activePlan, plansSorted, planItems, planTotal, byType, byKind, typeName, typeEmoji, KINDS, typeKind, TIERS, lineTotal,
  monthByPeriod, monthItems, monthBudget, monthSpent, itemPaidAmount, activeMenu, menuGrid, SLOTS, DAYS, dishCost,
  dishIngredients, dayCost, menuWeekCost, menuMonthCost, shoppingList, goalsSorted, goalProgress, goalSpan, goalPhases,
  phaseProducts, phaseCost, phaseDone, GOAL_STATUS, PHASE_STATUS, monthlyNeeded, priceGroups, priceTrend,
} from './model.js';

const box = (label, value, cls = '') => `<div class="r-box ${cls}"><small>${esc(label)}</small><b>${value}</b></div>`;
const m0 = (v) => money(v, { bare: true });

function groupByType(items) {
  const g = new Map();
  for (const it of items) {
    const k = it.type_id || 0;
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(it);
  }
  return [...g.entries()].sort((a, b) => sum(b[1], lineTotal) - sum(a[1], lineTotal));
}

function budgetSection(plan) {
  if (!plan) return '';
  const items = planItems(plan.id);
  const total = planTotal(plan);
  const income = num(plan.income);
  const kinds = byKind(items);
  const types = byType(items);
  return `<section class="r-sec">
    <h2>${TIERS[plan.tier]?.emoji || ''} Budget plan: ${esc(plan.name)}</h2>
    <p class="r-muted">${esc(TIERS[plan.tier]?.label || '')}${plan.notes ? ' · ' + esc(plan.notes) : ''}</p>
    <div class="r-boxes">${box('Monthly cost', money(total))}${box('Income', income ? money(income) : '—')}${box(!income || income - total >= 0 ? 'Left over' : 'Short by', income ? money(Math.abs(income - total)) : '—', income - total < 0 ? 'neg' : 'pos')}${box('Savings rate', income ? pct(kinds.saving / income) : '—')}</div>
    <div class="r-bars">${types
      .map((c) => `<div class="r-bar"><span>${c.emoji} ${esc(c.name)}</span><i><em style="width:${(c.value / (types[0]?.value || 1)) * 100}%"></em></i><b>${money(c.value)}</b><small>${pct(c.value / (total || 1))}</small></div>`)
      .join('')}</div>
    <table class="r-table"><thead><tr><th>Item</th><th>Kind</th><th class="num">Qty × Price</th><th class="num">Total</th></tr></thead>
    <tbody>${groupByType(items)
      .map(
        ([t, list]) => `<tr class="r-group"><td colspan="3">${typeEmoji(t || null)} ${esc(typeName(t || null))}</td><td class="num">${m0(sum(list, lineTotal))}</td></tr>
      ${list.map((it) => `<tr><td>${esc(it.name)}</td><td>${KINDS[typeKind(it.type_id)].label}</td><td class="num">${num(it.quantity, 1)} × ${m0(it.unit_price)}</td><td class="num">${m0(lineTotal(it))}</td></tr>`).join('')}`
      )
      .join('')}</tbody>
    <tfoot><tr><td colspan="3">Total per month</td><td class="num">${money(total)}</td></tr></tfoot></table>
  </section>`;
}

function compareSection() {
  const plans = plansSorted();
  if (plans.length < 2) return '';
  const by = plans.map((p) => new Map(byType(planItems(p.id)).map((c) => [c.type_id, c.value])));
  const typeIds = [...new Set(by.flatMap((m) => [...m.keys()]))];
  return `<section class="r-sec"><h2>Plan comparison</h2>
    <table class="r-table"><thead><tr><th>Type</th>${plans.map((p) => `<th class="num">${esc(p.name)}</th>`).join('')}</tr></thead>
    <tbody>${typeIds.map((t) => `<tr><td>${typeEmoji(t || null)} ${esc(typeName(t || null))}</td>${by.map((b) => `<td class="num">${b.get(t) ? m0(b.get(t)) : '–'}</td>`).join('')}</tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td>${plans.map((p) => `<td class="num">${m0(planTotal(p))}</td>`).join('')}</tr>
    <tr><td>Income</td>${plans.map((p) => `<td class="num">${num(p.income) ? m0(p.income) : '–'}</td>`).join('')}</tr>
    <tr><td>Left over</td>${plans.map((p) => `<td class="num">${num(p.income) ? m0(num(p.income) - planTotal(p)) : '–'}</td>`).join('')}</tr></tfoot></table></section>`;
}

function monthSection(period) {
  const m = monthByPeriod(period);
  if (!m) return '';
  const items = monthItems(m.id);
  return `<section class="r-sec"><h2>Month: ${fmtMonth(period)}</h2>
    <div class="r-boxes">${box('Planned', money(monthBudget(m)))}${box('Paid', money(monthSpent(m)))}${box('Items paid', `${items.filter((i) => i.status).length}/${items.length}`)}${box('Income', num(m.income) ? money(m.income) : '—')}</div>
    <table class="r-table"><thead><tr><th></th><th>Item</th><th>Type</th><th class="num">Budget</th><th class="num">Paid</th><th class="num">Diff</th></tr></thead>
    <tbody>${items
      .map((i) => {
        const b = lineTotal(i);
        const a = i.status ? itemPaidAmount(i) : null;
        return `<tr><td>${i.status ? '✔' : '○'}</td><td>${esc(i.name)}${i.is_extra ? ' <small>(unplanned)</small>' : ''}</td><td>${esc(typeName(i.type_id))}</td><td class="num">${m0(b)}</td><td class="num">${a == null ? '–' : m0(a)}</td><td class="num ${a != null && a > b ? 'neg' : ''}">${a == null ? '' : money(a - b, { bare: true, plus: true })}</td></tr>`;
      })
      .join('')}</tbody></table></section>`;
}

function mealsSection() {
  const menu = activeMenu();
  if (!menu) return '';
  const grid = menuGrid(menu);
  const people = Math.max(1, num(store.settings.household, 1));
  const list = shoppingList(menu);
  const dishes = [...new Map(grid.flatMap((d) => SLOTS.map((s) => d[s.id])).filter(Boolean).map((d) => [d.id, d])).values()];
  return `<section class="r-sec"><h2>Weekly menu: ${esc(menu.name)}</h2>
    <div class="r-boxes">${box('Per week', money(menuWeekCost(menu)))}${box('Per day', money(menuWeekCost(menu) / 7))}${box('Per month', money(menuMonthCost(menu)))}${box('Per person / day', money(menuWeekCost(menu) / 7 / people))}</div>
    <table class="r-table r-menu"><thead><tr><th>Day</th>${SLOTS.map((s) => `<th>${s.emoji} ${s.label}</th>`).join('')}<th class="num">Day total</th></tr></thead>
    <tbody>${grid
      .map((d, i) => `<tr><td><b>${DAYS[i]}</b></td>${SLOTS.map((s) => (d[s.id] ? `<td>${d[s.id].emoji || ''} ${esc(d[s.id].name)}<br><small class="r-muted">${money(dishCost(d[s.id]))}</small></td>` : '<td>–</td>')).join('')}<td class="num"><b>${m0(dayCost(d))}</b></td></tr>`)
      .join('')}</tbody></table>
    ${dishes.length ? `<h3>Meals and cost per meal</h3>
    <table class="r-table"><thead><tr><th>Meal</th><th>Ingredients</th><th class="num">Cost</th></tr></thead><tbody>${dishes
      .map((d) => `<tr><td>${d.emoji || ''} ${esc(d.name)}</td><td><small>${dishIngredients(d.id).map((i) => `${esc(i.name)} (${num(i.quantity, 1)}${i.unit ? ' ' + esc(i.unit) : ''})`).join(', ')}</small></td><td class="num">${m0(dishCost(d))}</td></tr>`)
      .join('')}</tbody></table>` : ''}
    ${list.length ? `<h3>Shopping list</h3><table class="r-table"><thead><tr><th></th><th>Item</th><th class="num">Qty</th><th class="num">Cost</th></tr></thead>
      <tbody>${list.map((i) => `<tr><td>☐</td><td>${esc(i.name)}</td><td class="num">${Math.round(i.qty * 100) / 100} ${esc(i.unit)}</td><td class="num">${m0(i.cost)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td></td><td colspan="2">Total</td><td class="num">${money(sum(list, (i) => i.cost))}</td></tr></tfoot></table>` : ''}</section>`;
}

function goalsSection(goalId) {
  const goals = goalsSorted().filter((g) => (goalId ? g.id === goalId : true));
  return goals
    .map((g) => {
      const p = goalProgress(g);
      const span = goalSpan(g);
      const mn = monthlyNeeded(g);
      return `<section class="r-sec r-goal">
      ${g.image_path ? `<img class="r-cover" src="${esc(g.image_path)}" alt="">` : ''}
      <h2>${g.emoji || '🎯'} ${esc(g.title)}</h2>
      <p class="r-muted">${GOAL_STATUS[g.status]?.label || ''}${span.start ? ` · ${fmtDate(span.start)} → ${fmtDate(span.end)}` : ''}</p>
      ${g.description ? `<p>${esc(g.description)}</p>` : ''}${g.why ? `<p><i>Why: ${esc(g.why)}</i></p>` : ''}
      <div class="r-boxes">${box('Total', money(p.cost))}${box('Covered', money(p.funded))}${box('Remaining', money(p.remaining))}${box(mn ? 'Save per month' : 'Progress', mn ? money(mn) : pct(p.money))}</div>
      <div class="r-progress"><i style="width:${p.money * 100}%"></i></div>
      ${goalPhases(g.id)
        .map(
          (ph) => `<h3>${esc(ph.name)} <small class="r-muted">· ${PHASE_STATUS[ph.status]?.label || ''}${ph.start_date ? ` · ${fmtDate(ph.start_date)} → ${fmtDate(ph.end_date)}` : ''}</small></h3>
        ${ph.notes ? `<p class="r-muted">${esc(ph.notes)}</p>` : ''}
        <table class="r-table"><thead><tr><th></th><th>Product</th><th>Type</th><th class="num">Qty × Price</th><th class="num">Total</th></tr></thead>
        <tbody>${phaseProducts(ph.id).map((n) => `<tr><td>${n.status ? '✔' : '☐'}</td><td>${esc(n.name)}</td><td>${esc(typeName(n.type_id))}</td><td class="num">${num(n.quantity, 1)} × ${m0(n.unit_price)}</td><td class="num">${m0(lineTotal(n))}</td></tr>`).join('') || '<tr><td colspan="5" class="r-muted">No products</td></tr>'}</tbody>
        <tfoot><tr><td></td><td colspan="3">Phase total (bought ${m0(phaseDone(ph))})</td><td class="num">${money(phaseCost(ph))}</td></tr></tfoot></table>`
        )
        .join('')}
    </section>`;
    })
    .join('');
}

function pricesSection() {
  const rows = [...priceGroups().values()].map((g) => ({ g, t: priceTrend(g) })).sort((a, b) => b.t.ratio - a.t.ratio);
  if (!rows.length) return '';
  return `<section class="r-sec"><h2>Price tracker</h2>
    <table class="r-table"><thead><tr><th>Item</th><th class="num">First</th><th class="num">Latest</th><th class="num">Change</th><th>Updated</th></tr></thead>
    <tbody>${rows
      .map(({ g, t }) => {
        const last = g.history[g.history.length - 1];
        return `<tr><td>${esc(g.name)}</td><td class="num">${m0(g.history[0].price)}</td><td class="num">${m0(last.price)}</td><td class="num ${t.ratio > 0 ? 'neg' : t.ratio < 0 ? 'pos' : ''}">${t.ratio ? (t.ratio > 0 ? '+' : '') + pct(t.ratio, 1) : '–'}</td><td>${fmtDate(last.recorded_on)}</td></tr>`;
      })
      .join('')}</tbody></table></section>`;
}

export const REPORT_SECTIONS = [
  ['budget', '💰 Active budget plan'],
  ['compare', '⚖️ Plan comparison'],
  ['month', '🗓️ This month tracking'],
  ['meals', '🍽️ Weekly menu and shopping list'],
  ['goals', '🎯 Goals, phases and products'],
  ['prices', '🏷️ Price tracker'],
];

export function exportReport({ sections, planId, period, goalId } = {}) {
  const plan = store.byId('plans', planId) || activePlan();
  const parts = {
    budget: () => budgetSection(plan),
    compare: compareSection,
    month: () => monthSection(period || monthKey()),
    meals: mealsSection,
    goals: () => goalsSection(goalId),
    prices: pricesSection,
  };
  const body = sections.map((k) => parts[k]?.() || '').join('');
  const title = sections.length === 1 ? REPORT_SECTIONS.find(([k]) => k === sections[0])?.[1].slice(2).trim() : 'Life plan report';
  const owner = store.settings.owner_name;
  const root = document.getElementById('print-root');
  root.innerHTML = `<div class="report">
    <header class="r-head"><div><h1>${esc(title)}</h1><p class="r-muted">${owner ? esc(owner) + ' · ' : ''}Generated ${fmtDate(todayISO())}</p></div><div class="r-logo">◎ Life Planner</div></header>
    ${body || '<p>Nothing to export yet.</p>'}
    <footer class="r-foot">All amounts in ${esc(store.settings.currency || 'KES')}. Made with Life Planner.</footer></div>`;
  const prevTitle = document.title;
  document.title = `${title} ${todayISO()}`; // becomes the PDF file name
  const done = () => {
    document.title = prevTitle;
    root.innerHTML = '';
    removeEventListener('afterprint', done);
  };
  addEventListener('afterprint', done);
  const imgs = [...root.querySelectorAll('img')];
  Promise.all(imgs.map((i) => (i.complete ? 1 : new Promise((r) => (i.onload = i.onerror = r))))).then(() => setTimeout(() => window.print(), 60));
}
