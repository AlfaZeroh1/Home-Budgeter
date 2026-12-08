// Budget: plans (variations) with editable tables, monthly tracking, comparison.
import { store, ins, upd, del } from '../store.js';
import { esc, money, num, compact, pct, monthKey, fmtMonth, sum, todayISO } from '../utils.js';
import { icon } from '../icons.js';
import { on, runAction, sheet, toast, confirmSheet, field, input, moneyInput, segmented, donut, hbars, bar, columns, emptyState, pageHeader, pickSheet } from '../ui.js';
import {
  KINDS, TIERS, lineTotal, plansSorted, activePlan, planItems, planTotal, byType, byKind, typesSorted, typeName, typeEmoji, typeKind,
  monthByPeriod, monthItems, monthBudget, monthSpent, itemPaidAmount, monthsSorted,
} from '../model.js';
import { budgetInsights } from '../insights.js';
import { insightsBlock, budgetNav, typeInput, resolveType, nameList, lastPrice } from './common.js';
import { dataTable, cellText, cellNum, cellSelect, cellCheck } from '../datatable.js';
import { exportReport } from '../report.js';

const typeOptions = () => [['', '—'], ...typesSorted().map((t) => [t.id, `${t.emoji || ''} ${t.name}`])];
const typeFilter = () => ({ key: 'type', label: 'Type', options: [['', 'All types'], ...typesSorted().map((t) => [t.id, t.name])], test: (r, v) => String(r.type_id) === String(v) });

let viewPlanId = null;
const getPlan = (id) => store.byId('plans', id);

/* ================= Plans ================= */
export function renderPlans({ id } = {}) {
  if (id && getPlan(id)) viewPlanId = Number(id);
  const plan = getPlan(viewPlanId) || activePlan();
  const nav = pageHeader('Budget') + budgetNav('plans');
  if (!plan) return nav + emptyState('💰', 'No budget plans yet', 'Create your monthly plan, then clone it into variations like "Living on a budget".', `<button class="btn primary" data-act="plan-new">${icon('plus')} New plan</button>`);
  viewPlanId = plan.id;

  const items = planItems(plan.id);
  const total = planTotal(plan);
  const income = num(plan.income);
  const left = income - total;
  const kinds = byKind(items);
  const kindSegs = Object.entries(kinds).filter(([, v]) => v > 0).map(([k, v]) => ({ name: KINDS[k].label, value: v, color: KINDS[k].color }));
  const types = byType(items).slice(0, 8);

  const chips = plansSorted()
    .map((p) => `<a class="chip ${p.id === plan.id ? 'on' : ''}" href="#/budget/plan/${p.id}"><span>${TIERS[p.tier]?.emoji || '🧩'}</span> ${esc(p.name)} ${p.is_active ? '<i class="dot" title="Active"></i>' : ''}</a>`)
    .join('');

  const table = dataTable(`plan-${plan.id}`, {
    rows: items,
    empty: 'No items yet — tap Add item',
    defaults: { size: 50 },
    filters: [typeFilter()],
    actions: `<button class="btn small primary" data-act="item-new" data-plan="${plan.id}">${icon('plus', 16)} Add item</button>`,
    columns: [
      { key: 'name', label: 'Name', value: (r) => r.name, render: (r) => cellText('plan_items', r, 'name'), cls: 'c-name' },
      { key: 'type', label: 'Type', value: (r) => typeName(r.type_id), render: (r) => cellSelect('plan_items', r, 'type_id', typeOptions()) },
      { key: 'qty', label: 'Qty', value: (r) => num(r.quantity), render: (r) => cellNum('plan_items', r, 'quantity'), align: 'right' },
      { key: 'price', label: 'Unit price', value: (r) => num(r.unit_price), render: (r) => cellNum('plan_items', r, 'unit_price'), align: 'right' },
      { key: 'total', label: 'Total', value: lineTotal, render: (r) => `<b>${money(lineTotal(r), { bare: true })}</b>`, total: (rows) => sum(rows, lineTotal), align: 'right' },
      { key: 'kind', label: 'Kind', value: (r) => typeKind(r.type_id), render: (r) => `<span class="kind kind-${typeKind(r.type_id)}">${KINDS[typeKind(r.type_id)].label}</span>` },
      { key: 'x', label: '', sortable: false, render: (r) => `<button class="icon-btn small" data-act="row-del" data-table="plan_items" data-id="${r.id}" aria-label="Delete">${icon('trash', 16)}</button>` },
    ],
  });

  return `${pageHeader('Budget', { right: `<button class="icon-btn" data-act="plan-pdf" data-id="${plan.id}" aria-label="Export PDF">${icon('file')}</button>` })}
  ${budgetNav('plans')}
  <div class="chips scroll-x">${chips}<button class="chip add" data-act="plan-new">${icon('plus', 16)} New</button></div>

  <section class="card hero tier-${plan.tier}">
    <div class="row between">
      <div><small class="eyebrow">${TIERS[plan.tier]?.label || 'Plan'}${plan.is_active ? ' · Active plan' : ''}</small>
      <h2 class="hero-title">${TIERS[plan.tier]?.emoji || ''} ${esc(plan.name)}</h2></div>
      <button class="icon-btn on-hero" data-act="plan-menu" data-id="${plan.id}" aria-label="Plan options">${icon('dots')}</button>
    </div>
    <div class="hero-stats">
      <div><small>Monthly cost</small><b>${money(total)}</b></div>
      <div><small>Income</small><b>${income ? money(income) : `<button class="link-btn" data-act="plan-edit" data-id="${plan.id}">Set</button>`}</b></div>
      <div><small>${left >= 0 || !income ? 'Left over' : 'Short by'}</small><b class="${left >= 0 ? 'pos' : 'neg'}">${income ? money(Math.abs(left)) : '—'}</b></div>
    </div>
    ${income ? bar(total / income, left >= 0 ? 'var(--on-hero)' : 'var(--bad)', left < 0) : ''}
    ${!plan.is_active ? `<button class="btn on-hero-btn mt-s" data-act="plan-activate" data-id="${plan.id}">${icon('check', 18)} Use this plan</button>` : ''}
  </section>

  <section class="section">
    <h2 class="section-title">${icon('list', 18)} Items <small class="muted">${items.length}</small></h2>
    ${table}
  </section>

  ${
    total
      ? `<section class="card">
    <h3 class="card-title">Needs · Wants · Savings · Debt</h3>
    <div class="donut-row">${donut(kindSegs, { center: compact(total), sub: 'per month', size: 150 })}
    <ul class="legend">${kindSegs.map((s) => `<li><i style="background:${s.color}"></i><span class="grow">${s.name}</span><b>${money(s.value)}</b><small>${income ? pct(s.value / income) : pct(s.value / total)}</small></li>`).join('')}</ul></div>
    <h3 class="card-title mt">Biggest types</h3>
    ${hbars(types.map((t) => ({ name: t.name, emoji: t.emoji, value: t.value })))}
  </section>`
      : ''
  }
  ${insightsBlock(budgetInsights(plan))}`;
}

/* ---------- Plan actions ---------- */
function planForm(p = {}) {
  return `${field('Plan name', input('name', p.name || '', 'required placeholder="e.g. Living normal"'))}
    ${field('Style', segmented('tier', Object.entries(TIERS).map(([k, t]) => [k, `${t.emoji} ${t.label.replace('Living ', '')}`]), p.tier || 'custom'))}
    ${field('Monthly income', moneyInput('income', p.income || ''), 'Salary + side income for this scenario.')}
    ${field('Notes', `<textarea name="notes" rows="2">${esc(p.notes || '')}</textarea>`)}`;
}

on({
  'plan-new': async () => {
    const plans = plansSorted();
    const choice = plans.length
      ? await pickSheet('New plan', [
          { id: 'blank', emoji: '📄', label: 'Start blank' },
          ...plans.map((p) => ({ id: p.id, emoji: '🧬', label: `Clone "${p.name}"`, sub: `${money(planTotal(p))}/mo · ${planItems(p.id).length} items` })),
        ])
      : { id: 'blank' };
    if (!choice) return;
    if (choice.id !== 'blank') return openClone(choice.id);
    sheet({
      title: 'New plan',
      body: planForm({ tier: 'custom' }),
      submit: 'Create',
      onSubmit: async (d) => {
        const [id] = await store.commit(ins('plans', { name: d.name || 'New plan', tier: d.tier, income: num(d.income), notes: d.notes, is_active: plans.length ? 0 : 1, sort_order: plans.length }));
        location.hash = `#/budget/plan/${id}`;
      },
    });
  },
  'plan-menu': async ({ id }) => {
    const p = getPlan(id);
    const o = await pickSheet(p.name, [
      { k: 'plan-edit', emoji: '✏️', label: 'Edit name, style & income' },
      { k: 'plan-clone', emoji: '🧬', label: 'Clone into a variation', sub: 'Budget / normal / comfortable…' },
      { k: 'plan-activate', emoji: '⭐', label: 'Use as my active plan' },
      { k: 'month', emoji: '🗓️', label: 'Start this month from this plan' },
      { k: 'plan-pdf', emoji: '📄', label: 'Export plan to PDF' },
      { k: 'plan-delete', emoji: '🗑️', label: 'Delete plan' },
    ]);
    if (!o) return;
    if (o.k === 'month') return startMonth(monthKey(), p);
    runAction(o.k, { dataset: { id } });
  },
  'plan-edit': ({ id }) => {
    const p = getPlan(id);
    sheet({
      title: 'Edit plan',
      body: planForm(p),
      onSubmit: (d) => store.commit(upd('plans', p.id, { name: d.name || p.name, tier: d.tier, income: num(d.income), notes: d.notes })),
    });
  },
  'plan-clone': ({ id }) => openClone(id),
  'plan-activate': ({ id }) => {
    store.commit(store.t.plans.map((p) => upd('plans', p.id, { is_active: p.id === Number(id) ? 1 : 0 })));
    toast('Active plan updated');
  },
  'plan-pdf': ({ id }) => exportReport({ sections: ['budget'], planId: Number(id) }),
  'plan-delete': async ({ id }) => {
    const p = getPlan(id);
    if (!(await confirmSheet('Delete plan?', `"${p.name}" and its ${planItems(p.id).length} items will be deleted from the database.`))) return;
    const ops = [del('plans', p.id)];
    const next = plansSorted().find((x) => x.id !== p.id);
    if (p.is_active && next) ops.push(upd('plans', next.id, { is_active: 1 }));
    viewPlanId = null;
    location.hash = '#/budget';
    store.commit(ops);
    toast('Plan deleted');
  },
  'row-del': async ({ table, id }) => {
    const r = store.byId(table, id);
    if (!(await confirmSheet('Delete row?', `"${r?.name}" will be deleted.`))) return;
    store.commit(del(table, id));
  },
});

function openClone(id) {
  const p = getPlan(id);
  const items = planItems(p.id);
  const presets = [['lean', '🌱 Budget', 80], ['normal', '🏡 Normal', 100], ['comfort', '✨ Comfortable', 125], ['custom', '🧩 Custom', 100]];
  const scaled = (it, f) => {
    const k = typeKind(it.type_id);
    if (f === 1 || k === 'saving' || k === 'debt') return num(it.unit_price);
    return Math.round(num(it.unit_price) * (k === 'want' ? Math.pow(f, 1.6) : f));
  };
  const est = (f) => sum(items, (it) => num(it.quantity, 1) * scaled(it, f));
  const { form } = sheet({
    title: `Clone "${p.name}"`,
    body: `${field('Variation', segmented('tier', presets.map(([k, l]) => [k, l]), 'lean'))}
      ${field('New name', input('name', TIERS.lean.label, 'required'))}
      ${field('Scale prices', `<div class="row gap"><input type="range" name="factor" min="50" max="160" step="5" value="80" class="grow"><b class="factor-out">80%</b></div>`, 'Needs scale by this %, wants a bit harder. Savings & debt stay the same. Fine-tune any row afterwards in the table.')}
      <div class="preview-box"><small>Estimated monthly cost</small><b class="clone-est"></b><small class="muted">from ${money(planTotal(p))}</small></div>`,
    submit: 'Create variation',
    onSubmit: async (d) => {
      const f = num(d.factor) / 100;
      const ops = [ins('plans', { name: d.name, tier: d.tier, income: num(p.income), notes: `Variation of ${p.name}`, cloned_from: p.id, sort_order: store.t.plans.length })];
      items.forEach((it, i) => ops.push(ins('plan_items', { plan_id: '@0', name: it.name, type_id: it.type_id, quantity: it.quantity, unit_price: scaled(it, f), sort_order: i })));
      const [newId] = await store.commit(ops);
      toast('Variation created');
      location.hash = `#/budget/plan/${newId}`;
    },
  });
  const upd_ = () => {
    const f = num(form.factor.value) / 100;
    form.querySelector('.factor-out').textContent = Math.round(f * 100) + '%';
    form.querySelector('.clone-est').textContent = money(est(f));
  };
  form.factor.oninput = upd_;
  form.querySelectorAll('[name=tier]').forEach(
    (r) =>
      (r.onchange = () => {
        const pre = presets.find(([k]) => k === r.value);
        form.factor.value = pre[2];
        form.name.value = r.value === 'custom' ? `${p.name} (variation)` : TIERS[r.value].label;
        upd_();
      })
  );
  upd_();
}

/* ---------- Add a row (plan item / month item / product share this sheet) ---------- */
export function openRowSheet({ title, table, base, row = {}, extraFields = '', onDone }) {
  const { form } = sheet({
    title,
    body: `${field('Name', input('name', row.name || '', 'required list="dl-names" autocomplete="off"'))}${nameList()}
      ${field('Type', typeInput(row.type_id))}
      <div class="grid2">${field('Quantity', input('quantity', row.quantity ?? 1, 'inputmode="decimal"'))}${field('Unit price', moneyInput('unit_price', row.unit_price ?? ''))}</div>
      <div class="preview-box"><small>Total</small><b class="row-est">${money(lineTotal(row))}</b></div>${extraFields}`,
    submit: 'Add',
    onSubmit: async (d) => {
      if (!d.name?.trim()) return false;
      const ops = [];
      const type_id = resolveType(d.type_name, ops);
      ops.push(ins(table, { ...base, name: d.name.trim(), type_id, quantity: num(d.quantity, 1), unit_price: num(d.unit_price) }));
      await store.commit(ops);
      toast('Added');
      onDone?.();
    },
  });
  const est = () => (form.querySelector('.row-est').textContent = money(num(form.quantity.value, 1) * num(form.unit_price.value)));
  form.addEventListener('input', est);
  form.name.addEventListener('change', () => {
    const p = lastPrice(form.name.value);
    if (p != null && !form.unit_price.value) {
      form.unit_price.value = p;
      est();
    }
  });
  return form;
}

on({
  'item-new': ({ plan }) => {
    const p = getPlan(plan);
    openRowSheet({ title: `Add to ${p.name}`, table: 'plan_items', base: { plan_id: p.id, sort_order: planItems(p.id).length } });
  },
});

/* ================= Month ================= */
let viewMonth = monthKey();
const shiftMonth = (key, n) => {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + n, 1));
};

async function startMonth(period, plan) {
  if (monthByPeriod(period)) {
    if (!(await confirmSheet('Replace month?', `${fmtMonth(period)} is already tracked. Start it again from "${plan.name}"? Its ticks will be lost.`, { ok: 'Replace' }))) return;
  }
  const ops = [];
  const existing = monthByPeriod(period);
  if (existing) ops.push(del('months', existing.id));
  ops.push(ins('months', { period, plan_id: plan.id, income: num(plan.income) }));
  const ref = `@${ops.length - 1}`;
  for (const it of planItems(plan.id)) ops.push(ins('month_items', { month_id: ref, plan_item_id: it.id, name: it.name, type_id: it.type_id, quantity: it.quantity, unit_price: it.unit_price }));
  viewMonth = period;
  location.hash = '#/budget/month';
  await store.commit(ops);
  toast(`${fmtMonth(period)} started`);
}

export function renderMonth() {
  const period = viewMonth;
  const m = monthByPeriod(period);
  const nav = `<div class="month-nav">
    <button class="icon-btn" data-act="month-shift" data-n="-1" aria-label="Previous month">${icon('left')}</button>
    <b>${fmtMonth(period)}</b>
    <button class="icon-btn" data-act="month-shift" data-n="1" aria-label="Next month">${icon('right')}</button></div>`;
  const history = monthHistory();

  if (!m) {
    const plan = activePlan();
    const prev = monthByPeriod(shiftMonth(period, -1));
    return `${pageHeader('Budget')}${budgetNav('month')}${nav}
      ${emptyState('🗓️', `${fmtMonth(period)} not started`, 'Start the month from a plan (like the old "New Month"), then tick things off as you pay.',
        plan
          ? `<div class="stack-s"><button class="btn primary" data-act="month-start" data-plan="${plan.id}">${icon('plus')} Start from "${esc(plan.name)}"</button>
        ${prev ? `<button class="btn ghost" data-act="month-copy-prev">${icon('copy', 18)} Copy ${fmtMonth(prev.period)}</button>` : ''}
        ${store.t.plans.length > 1 ? `<button class="btn ghost" data-act="month-start-pick">Choose another plan</button>` : ''}</div>`
          : '<a class="btn primary" href="#/budget">Create a plan first</a>')}
      ${history}`;
  }

  const items = monthItems(m.id);
  const budget = monthBudget(m);
  const spent = monthSpent(m);
  const unpaid = sum(items.filter((i) => !i.status), lineTotal);
  const income = num(m.income);
  const plan = getPlan(m.plan_id);

  const table = dataTable(`month-${m.id}`, {
    rows: items,
    defaults: { size: 50, filters: { status: '' } },
    filters: [
      { key: 'status', label: 'Status', options: [['', 'All'], ['0', 'To pay'], ['1', 'Paid']], test: (r, v) => String(r.status) === v },
      typeFilter(),
    ],
    actions: `<button class="btn small primary" data-act="month-extra" data-id="${m.id}">${icon('plus', 16)} Add</button>`,
    rowClass: (r) => (r.status ? 'done' : ''),
    columns: [
      { key: 'status', label: '✓', value: (r) => r.status, render: (r) => cellCheck('month_items', r, 'status', 'Paid') },
      { key: 'name', label: 'Name', value: (r) => r.name, render: (r) => cellText('month_items', r, 'name') + (r.is_extra ? '<span class="kind kind-want">unplanned</span>' : ''), cls: 'c-name' },
      { key: 'type', label: 'Type', value: (r) => typeName(r.type_id), render: (r) => cellSelect('month_items', r, 'type_id', typeOptions()) },
      { key: 'qty', label: 'Qty', value: (r) => num(r.quantity), render: (r) => cellNum('month_items', r, 'quantity'), align: 'right' },
      { key: 'price', label: 'Unit price', value: (r) => num(r.unit_price), render: (r) => cellNum('month_items', r, 'unit_price'), align: 'right' },
      { key: 'budget', label: 'Budget', value: lineTotal, render: (r) => money(lineTotal(r), { bare: true }), total: (rows) => sum(rows, lineTotal), align: 'right' },
      {
        key: 'paid', label: 'Paid', value: (r) => (r.status ? itemPaidAmount(r) : 0),
        render: (r) => cellNum('month_items', r, 'actual_amount', `placeholder="${lineTotal(r)}"`),
        total: (rows) => sum(rows.filter((r) => r.status), itemPaidAmount), align: 'right',
      },
      { key: 'x', label: '', sortable: false, render: (r) => `<button class="icon-btn small" data-act="row-del" data-table="month_items" data-id="${r.id}" aria-label="Delete">${icon('trash', 16)}</button>` },
    ],
  });

  return `${pageHeader('Budget', { right: `<button class="icon-btn" data-act="month-menu" data-id="${m.id}" aria-label="Month options">${icon('dots')}</button>` })}
    ${budgetNav('month')}${nav}
    <section class="card hero">
      <small class="eyebrow">${plan ? 'From plan · ' + esc(plan.name) : 'Tracked month'}</small>
      <div class="hero-stats">
        <div><small>Paid so far</small><b>${money(spent)}</b></div>
        <div><small>Planned</small><b>${money(budget)}</b></div>
        <div><small>Still to pay</small><b>${money(unpaid)}</b></div>
      </div>
      ${bar(budget ? spent / budget : 0, 'var(--on-hero)')}
      <small class="hero-foot">${items.filter((i) => i.status).length}/${items.length} paid${income ? ` · income ${money(income)} · ${money(income - Math.max(budget, spent + unpaid))} left` : ` · <button class="link-btn" data-act="month-income" data-id="${m.id}">set income</button>`}</small>
    </section>
    <section class="section"><h2 class="section-title">${icon('list', 18)} ${fmtMonth(period)}</h2>${table}
    <p class="muted small">Tick ✓ when paid. Type the real amount in “Paid” if it differed — price changes are logged automatically.</p></section>
    ${history}`;
}

function monthHistory() {
  const months = monthsSorted().slice(0, 12).reverse();
  if (months.length < 1) return '';
  return `<section class="card"><h3 class="card-title">${icon('calendar', 18)} Month history</h3>
    ${columns(months.map((mm) => ({ label: mm.period.slice(5), full: `${fmtMonth(mm.period)} paid`, value: monthSpent(mm) })), { height: 80, highlight: months.findIndex((x) => x.period === viewMonth) })}
    <div class="list mt-s">${monthsSorted()
      .slice(0, 12)
      .map(
        (mm) => `<button class="item" data-act="month-go" data-p="${mm.period}"><span class="grow"><b>${fmtMonth(mm.period)}</b><small>${monthItems(mm.id).filter((i) => i.status).length}/${monthItems(mm.id).length} paid</small></span>
        <span class="right"><b>${money(monthSpent(mm))}</b><small>of ${compact(monthBudget(mm))}</small></span></button>`
      )
      .join('')}</div></section>`;
}

on({
  'month-shift': ({ n }) => {
    viewMonth = shiftMonth(viewMonth, +n);
    window.dispatchEvent(new Event('rerender'));
  },
  'month-go': ({ p }) => {
    viewMonth = p;
    window.dispatchEvent(new Event('rerender'));
    scrollTo(0, 0);
  },
  'month-start': ({ plan }) => startMonth(viewMonth, getPlan(plan)),
  'month-start-pick': async () => {
    const p = await pickSheet('Start from which plan?', plansSorted().map((p) => ({ id: p.id, emoji: TIERS[p.tier]?.emoji, label: p.name, sub: money(planTotal(p)) + '/mo' })));
    if (p) startMonth(viewMonth, getPlan(p.id));
  },
  'month-copy-prev': async () => {
    const prev = monthByPeriod(shiftMonth(viewMonth, -1));
    const ops = [ins('months', { period: viewMonth, plan_id: prev.plan_id, income: prev.income })];
    for (const i of monthItems(prev.id).filter((x) => !x.is_extra))
      ops.push(ins('month_items', { month_id: '@0', plan_item_id: i.plan_item_id, name: i.name, type_id: i.type_id, quantity: i.quantity, unit_price: i.unit_price }));
    await store.commit(ops);
  },
  'month-extra': ({ id }) =>
    openRowSheet({ title: 'Add to this month', table: 'month_items', base: { month_id: Number(id), is_extra: 1 } }),
  'month-income': ({ id }) => {
    const m = store.byId('months', id);
    sheet({ title: 'Income this month', body: field('Income', moneyInput('income', m.income || '')), onSubmit: (d) => store.commit(upd('months', m.id, { income: num(d.income) })) });
  },
  'month-menu': async ({ id }) => {
    const m = store.byId('months', id);
    const o = await pickSheet(fmtMonth(m.period), [
      { k: 'sync', emoji: '🔄', label: 'Add missing items from the plan' },
      { k: 'income', emoji: '💰', label: 'Set income' },
      { k: 'reset', emoji: '↩️', label: 'Untick everything' },
      { k: 'restart', emoji: '🆕', label: 'Start over from a plan' },
      { k: 'pdf', emoji: '📄', label: 'Export month to PDF' },
      { k: 'delete', emoji: '🗑️', label: 'Delete this month' },
    ]);
    if (!o) return;
    if (o.k === 'sync') {
      const plan = getPlan(m.plan_id) || activePlan();
      const have = new Set(monthItems(m.id).map((i) => i.plan_item_id));
      const ops = planItems(plan.id).filter((it) => !have.has(it.id)).map((it) => ins('month_items', { month_id: m.id, plan_item_id: it.id, name: it.name, type_id: it.type_id, quantity: it.quantity, unit_price: it.unit_price }));
      if (!ops.length) return toast('Already up to date');
      await store.commit(ops);
      toast(`Added ${ops.length} item(s)`);
    }
    if (o.k === 'income') runAction('month-income', { dataset: { id } });
    if (o.k === 'reset') store.commit(monthItems(m.id).filter((i) => i.status).map((i) => upd('month_items', i.id, { status: 0, paid_on: null, actual_amount: null })));
    if (o.k === 'restart') runAction('month-start-pick', { dataset: {} });
    if (o.k === 'pdf') exportReport({ sections: ['month'], period: m.period });
    if (o.k === 'delete' && (await confirmSheet('Delete month?', `Tracking for ${fmtMonth(m.period)} will be deleted.`))) store.commit(del('months', m.id));
  },
});

/* ================= Compare ================= */
export function renderCompare() {
  const plans = plansSorted();
  if (plans.length < 2)
    return `${pageHeader('Budget')}${budgetNav('compare')}${emptyState('⚖️', 'Need two plans to compare', 'Clone your plan into a "Living on a budget" or "Living comfortably" variation.', `<button class="btn primary" data-act="plan-new">${icon('copy')} Clone a plan</button>`)}`;
  const totals = plans.map(planTotal);
  const cheapest = Math.min(...totals);
  const typeIds = [...new Set(plans.flatMap((p) => planItems(p.id).map((i) => i.type_id || 0)))];
  const by = plans.map((p) => Object.fromEntries(byType(planItems(p.id)).map((t) => [t.type_id, t.value])));
  const rows = typeIds
    .map((tid) => ({ tid, vals: by.map((b) => b[tid] || 0) }))
    .sort((a, b) => Math.max(...b.vals) - Math.max(...a.vals));
  return `${pageHeader('Budget')}${budgetNav('compare')}
    <section class="card"><h3 class="card-title">Monthly cost by plan</h3>
      ${hbars(plans.map((p, i) => ({ name: p.name, emoji: TIERS[p.tier]?.emoji, value: totals[i], marker: num(p.income), active: !!p.is_active, color: p.is_active ? 'var(--accent)' : 'var(--accent-soft-strong)' })))}
      <small class="muted">The tick on each bar is that plan's income.</small></section>
    <section class="card pad-0"><div class="table-wrap"><table class="cmp">
      <thead><tr><th></th>${plans.map((p) => `<th><a href="#/budget/plan/${p.id}">${TIERS[p.tier]?.emoji || ''}<br>${esc(p.name)}</a></th>`).join('')}</tr></thead>
      <tbody>
        <tr class="strong"><td>Total</td>${totals.map((t) => `<td>${compact(t)}</td>`).join('')}</tr>
        <tr><td>Income</td>${plans.map((p) => `<td>${p.income ? compact(p.income) : '—'}</td>`).join('')}</tr>
        <tr class="strong"><td>Left</td>${plans.map((p, i) => (p.income ? `<td class="${p.income - totals[i] >= 0 ? 'pos' : 'neg'}">${compact(p.income - totals[i])}</td>` : '<td>—</td>')).join('')}</tr>
        <tr><td>vs cheapest</td>${totals.map((t) => `<td>${t === cheapest ? '<span class="badge good">Lowest</span>' : '+' + compact(t - cheapest)}</td>`).join('')}</tr>
        ${rows.map(({ tid, vals }) => {
          const mx = Math.max(...vals);
          const mn = Math.min(...vals);
          return `<tr><td>${typeEmoji(tid || null)} ${esc(typeName(tid || null))}</td>${vals.map((v) => `<td class="${mx !== mn && v === mx ? 'hi' : ''}">${v ? compact(v) : '·'}</td>`).join('')}</tr>`;
        }).join('')}
      </tbody></table></div></section>
    <section class="section"><h2 class="section-title">${icon('bulb', 18)} What the difference buys you</h2>
      <div class="stack">${plans
        .filter((p, i) => totals[i] > cheapest)
        .map((p) => {
          const lean = plans[totals.indexOf(cheapest)];
          const diff = planTotal(p) - cheapest;
          return `<div class="insight tone-info"><span class="insight-emoji">${TIERS[p.tier]?.emoji || '🧩'}</span><span class="grow"><b>${esc(p.name)} costs ${money(diff)} more</b><small>Living like "${esc(lean.name)}" instead saves ${money(diff * 12)} a year.</small></span></div>`;
        })
        .join('')}</div></section>
    <button class="btn ghost block" data-act="compare-pdf">${icon('file', 18)} Export comparison to PDF</button>`;
}
on({ 'compare-pdf': () => exportReport({ sections: ['compare'] }) });

export { startMonth };
