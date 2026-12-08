// Printable reports → "Save as PDF" from the system print dialog (works on iPhone, Android and desktop).
import { store } from './store.js';
import { esc, money, num, pct, fmtDate, fmtMonth, monthKey, FREQ, todayISO, sum } from './utils.js';
import {
  activePlan, planTotal, planByCategory, planByKind, itemMonthly, catEmoji, KINDS, TIERS, monthBudget, monthSpent,
  activeMenu, SLOTS, DAYS, dishById, dishCost, dayCost, menuWeekCost, menuMonthCost, shoppingList,
  goalProgress, goalSpan, phaseCost, phaseDone, needCost, GOAL_STATUS, PHASE_STATUS, monthlyNeeded, priceTrend,
} from './model.js';

const box = (label, value, cls = '') => `<div class="r-box ${cls}"><small>${esc(label)}</small><b>${value}</b></div>`;

function budgetSection(plan) {
  if (!plan) return '';
  const total = planTotal(plan);
  const income = num(plan.income);
  const kinds = planByKind(plan);
  const cats = planByCategory(plan);
  const byCat = new Map();
  for (const it of plan.items) {
    const c = it.category || 'Other';
    if (!byCat.has(c)) byCat.set(c, []);
    byCat.get(c).push(it);
  }
  return `<section class="r-sec">
    <h2>${plan.emoji || ''} Budget plan: ${esc(plan.name)}</h2>
    <p class="r-muted">${esc(TIERS[plan.tier]?.label || '')}${plan.notes ? ' · ' + esc(plan.notes) : ''}</p>
    <div class="r-boxes">${box('Monthly cost', money(total))}${box('Income', income ? money(income) : '—')}${box(!income || income - total >= 0 ? 'Left over' : 'Short by', income ? money(Math.abs(income - total)) : '—', income - total < 0 ? 'neg' : 'pos')}
    ${box('Savings rate', income ? pct(kinds.saving / income) : '—')}</div>
    <div class="r-bars">${cats
      .map((c) => `<div class="r-bar"><span>${catEmoji(c.name)} ${esc(c.name)}</span><i><em style="width:${(c.value / (cats[0]?.value || 1)) * 100}%"></em></i><b>${money(c.value)}</b><small>${pct(c.value / (total || 1))}</small></div>`)
      .join('')}</div>
    <table class="r-table"><thead><tr><th>Item</th><th>Type</th><th class="num">Qty × Price</th><th>Freq</th><th class="num">Per month</th></tr></thead>
    <tbody>${[...byCat.entries()]
      .map(
        ([c, items]) => `<tr class="r-group"><td colspan="4">${catEmoji(c)} ${esc(c)}</td><td class="num">${money(sum(items, itemMonthly))}</td></tr>
      ${items.map((it) => `<tr><td>${esc(it.name)}${it.notes ? `<br><small class="r-muted">${esc(it.notes)}</small>` : ''}</td><td>${KINDS[it.kind]?.label || ''}</td><td class="num">${num(it.qty, 1)} × ${money(it.price, { bare: true })}</td><td>${FREQ[it.freq]?.label || ''}</td><td class="num">${money(itemMonthly(it), { bare: true })}</td></tr>`).join('')}`
      )
      .join('')}</tbody>
    <tfoot><tr><td colspan="4">Total per month</td><td class="num">${money(total)}</td></tr></tfoot></table>
  </section>`;
}

function compareSection() {
  const plans = store.state.plans;
  if (plans.length < 2) return '';
  const cats = [...new Set(plans.flatMap((p) => p.items.map((i) => i.category || 'Other')))];
  const by = plans.map((p) => Object.fromEntries(planByCategory(p).map((c) => [c.name, c.value])));
  return `<section class="r-sec"><h2>Plan comparison</h2>
    <table class="r-table"><thead><tr><th>Category</th>${plans.map((p) => `<th class="num">${p.emoji || ''} ${esc(p.name)}</th>`).join('')}</tr></thead>
    <tbody>${cats.map((c) => `<tr><td>${catEmoji(c)} ${esc(c)}</td>${by.map((b) => `<td class="num">${b[c] ? money(b[c], { bare: true }) : '–'}</td>`).join('')}</tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td>${plans.map((p) => `<td class="num">${money(planTotal(p), { bare: true })}</td>`).join('')}</tr>
    <tr><td>Income</td>${plans.map((p) => `<td class="num">${p.income ? money(p.income, { bare: true }) : '–'}</td>`).join('')}</tr>
    <tr><td>Left over</td>${plans.map((p) => `<td class="num">${p.income ? money(p.income - planTotal(p), { bare: true }) : '–'}</td>`).join('')}</tr></tfoot></table></section>`;
}

function monthSection(key) {
  const m = store.state.months[key];
  if (!m) return '';
  return `<section class="r-sec"><h2>Month: ${fmtMonth(key)}</h2>
    <div class="r-boxes">${box('Planned', money(monthBudget(m)))}${box('Paid', money(monthSpent(m)))}${box('Items paid', `${m.items.filter((i) => i.paid).length}/${m.items.length}`)}${box('Income', m.income ? money(m.income) : '—')}</div>
    <table class="r-table"><thead><tr><th></th><th>Item</th><th class="num">Budget</th><th class="num">Actual</th><th class="num">Diff</th></tr></thead>
    <tbody>${m.items
      .map((i) => {
        const a = i.paid ? (i.actual ?? i.budget) : null;
        return `<tr><td>${i.paid ? '✔' : '○'}</td><td>${esc(i.name)}${i.extra ? ' <small>(unplanned)</small>' : ''}</td><td class="num">${money(i.budget, { bare: true })}</td><td class="num">${a == null ? '–' : money(a, { bare: true })}</td><td class="num ${a != null && a > i.budget ? 'neg' : ''}">${a == null ? '' : money(a - i.budget, { bare: true, plus: true })}</td></tr>`;
      })
      .join('')}</tbody></table></section>`;
}

function mealsSection() {
  const menu = activeMenu();
  if (!menu) return '';
  const people = Math.max(1, num(store.state.settings.household, 1));
  const list = shoppingList(menu);
  return `<section class="r-sec"><h2>Weekly menu: ${esc(menu.name)}</h2>
    <div class="r-boxes">${box('Per week', money(menuWeekCost(menu)))}${box('Per day', money(menuWeekCost(menu) / 7))}${box('Per month', money(menuMonthCost(menu)))}${box('Per person / day', money(menuWeekCost(menu) / 7 / people))}</div>
    <table class="r-table r-menu"><thead><tr><th>Day</th>${SLOTS.map((s) => `<th>${s.emoji} ${s.label}</th>`).join('')}<th class="num">Day total</th></tr></thead>
    <tbody>${menu.days
      .map((d, i) => `<tr><td><b>${DAYS[i]}</b></td>${SLOTS.map((s) => {
        const dish = dishById(d[s.id]);
        return `<td>${dish ? `${dish.emoji || ''} ${esc(dish.name)}<br><small class="r-muted">${money(dishCost(dish))}</small>` : '–'}</td>`;
      }).join('')}<td class="num"><b>${money(dayCost(d), { bare: true })}</b></td></tr>`)
      .join('')}</tbody></table>
    <h3>Meals & cost per meal</h3>
    <table class="r-table"><thead><tr><th>Meal</th><th>Ingredients</th><th class="num">Cost</th></tr></thead><tbody>${[...new Set(menu.days.flatMap((d) => SLOTS.map((s) => d[s.id])).filter(Boolean))]
      .map(dishById)
      .filter(Boolean)
      .map((d) => `<tr><td>${d.emoji || ''} ${esc(d.name)}</td><td><small>${d.ingredients.map((i) => `${esc(i.name)} (${num(i.qty, 1)}${i.unit ? ' ' + esc(i.unit) : ''})`).join(', ')}</small></td><td class="num">${money(dishCost(d), { bare: true })}</td></tr>`)
      .join('')}</tbody></table>
    ${
      list.length
        ? `<h3>Shopping list</h3><table class="r-table"><thead><tr><th></th><th>Item</th><th class="num">Qty</th><th class="num">Cost</th></tr></thead>
      <tbody>${list.map((i) => `<tr><td>☐</td><td>${esc(i.name)}</td><td class="num">${Math.round(i.qty * 100) / 100} ${esc(i.unit)}</td><td class="num">${money(i.cost, { bare: true })}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td></td><td colspan="2">Total</td><td class="num">${money(sum(list, (i) => i.cost))}</td></tr></tfoot></table>`
        : ''
    }</section>`;
}

function goalsSection(goalId) {
  const goals = store.state.goals.filter((g) => (goalId ? g.id === goalId : true));
  if (!goals.length) return '';
  return goals
    .map((g) => {
      const p = goalProgress(g);
      const span = goalSpan(g);
      const mn = monthlyNeeded(g);
      return `<section class="r-sec r-goal">
      ${g.image ? `<img class="r-cover" src="${g.image}" alt="">` : ''}
      <h2>${g.emoji || '🎯'} ${esc(g.title)}</h2>
      <p class="r-muted">${GOAL_STATUS[g.status]?.label || ''}${g.category ? ' · ' + esc(g.category) : ''}${span.start ? ` · ${fmtDate(span.start)} → ${fmtDate(span.end)}` : ''}</p>
      ${g.description ? `<p>${esc(g.description)}</p>` : ''}${g.why ? `<p><i>Why: ${esc(g.why)}</i></p>` : ''}
      <div class="r-boxes">${box('Total', money(p.cost))}${box('Covered', money(p.funded))}${box('Remaining', money(p.remaining))}${box(mn ? 'Save per month' : 'Progress', mn ? money(mn) : pct(p.money))}</div>
      <div class="r-progress"><i style="width:${p.money * 100}%"></i></div>
      ${g.phases
        .map(
          (ph, i) => `<h3>Phase ${i + 1}: ${esc(ph.name)} <small class="r-muted">· ${PHASE_STATUS[ph.status]?.label}${ph.start ? ` · ${fmtDate(ph.start)} → ${fmtDate(ph.end)}` : ''}</small></h3>
        ${ph.notes ? `<p class="r-muted">${esc(ph.notes)}</p>` : ''}
        <table class="r-table"><thead><tr><th></th><th>Need</th><th>Area</th><th class="num">Qty × Price</th><th class="num">Cost</th></tr></thead>
        <tbody>${ph.needs.map((n) => `<tr><td>${n.done ? '✔' : '☐'}</td><td>${esc(n.name)}${n.notes ? `<br><small class="r-muted">${esc(n.notes)}</small>` : ''}</td><td>${esc(n.category || '')}</td><td class="num">${num(n.qty, 1)} × ${money(n.price, { bare: true })}</td><td class="num">${money(needCost(n), { bare: true })}</td></tr>`).join('') || '<tr><td colspan="5" class="r-muted">No items</td></tr>'}</tbody>
        <tfoot><tr><td></td><td colspan="3">Phase total (done ${money(phaseDone(ph), { bare: true })})</td><td class="num">${money(phaseCost(ph))}</td></tr></tfoot></table>`
        )
        .join('')}
    </section>`;
    })
    .join('');
}

function pricesSection() {
  const rows = Object.values(store.state.prices).map((p) => ({ p, t: priceTrend(p, 99999) })).sort((a, b) => b.t.ratio - a.t.ratio);
  if (!rows.length) return '';
  return `<section class="r-sec"><h2>Price tracker</h2>
    <table class="r-table"><thead><tr><th>Item</th><th class="num">First</th><th class="num">Latest</th><th class="num">Change</th><th>Updated</th></tr></thead>
    <tbody>${rows
      .map(({ p, t }) => `<tr><td>${esc(p.name)}</td><td class="num">${money(p.history[0]?.price, { bare: true })}</td><td class="num">${money(p.history.at(-1)?.price, { bare: true })}</td><td class="num ${t.ratio > 0 ? 'neg' : t.ratio < 0 ? 'pos' : ''}">${t.ratio ? (t.ratio > 0 ? '+' : '') + pct(t.ratio, 1) : '–'}</td><td>${fmtDate(p.history.at(-1)?.date)}</td></tr>`)
      .join('')}</tbody></table></section>`;
}

export const REPORT_SECTIONS = [
  ['budget', '💰 Active budget plan'],
  ['compare', '⚖️ Plan comparison'],
  ['month', '🗓️ This month tracking'],
  ['meals', '🍽️ Weekly menu & shopping list'],
  ['goals', '🎯 Goals, phases & needs'],
  ['prices', '🏷️ Price tracker'],
];

export function exportReport({ sections, planId, monthKey: mk, goalId } = {}) {
  const s = store.state;
  const plan = s.plans.find((p) => p.id === planId) || activePlan();
  const parts = {
    budget: () => budgetSection(plan),
    compare: compareSection,
    month: () => monthSection(mk || monthKey()),
    meals: mealsSection,
    goals: () => goalsSection(goalId),
    prices: pricesSection,
  };
  const body = sections.map((k) => parts[k]?.() || '').join('');
  const title = sections.length === 1 ? REPORT_SECTIONS.find(([k]) => k === sections[0])?.[1].slice(2) : 'Life plan report';
  const root = document.getElementById('print-root');
  root.innerHTML = `<div class="report">
    <header class="r-head"><div><h1>${esc(title)}</h1><p class="r-muted">${s.settings.name ? esc(s.settings.name) + ' · ' : ''}Generated ${fmtDate(todayISO())}</p></div><div class="r-logo">◎ Life Planner</div></header>
    ${body || '<p>Nothing to export yet.</p>'}
    <footer class="r-foot">All amounts in ${esc(s.settings.currency)}. Made with Life Planner.</footer></div>`;
  const prevTitle = document.title;
  document.title = `${title} ${todayISO()}`; // becomes the PDF file name
  const done = () => {
    document.title = prevTitle;
    root.innerHTML = '';
    removeEventListener('afterprint', done);
  };
  addEventListener('afterprint', done);
  // Let images (goal photos) load before printing.
  const imgs = [...root.querySelectorAll('img')];
  Promise.all(imgs.map((i) => (i.complete ? 1 : new Promise((r) => (i.onload = i.onerror = r))))).then(() => setTimeout(() => window.print(), 60));
}
