// Budget side: plans (variations), monthly tracking and comparison.
import { store } from '../store.js';
import { esc, money, num, uid, FREQ, compact, pct, monthKey, fmtMonth, normName, sum } from '../utils.js';
import { icon } from '../icons.js';
import {
  on, runAction, sheet, toast, confirmSheet, field, input, moneyInput, select, segmented, donut, legend, hbars, bar, SERIES, emptyState, pageHeader, pickSheet,
} from '../ui.js';
import {
  CATEGORIES, catEmoji, KINDS, TIERS, itemMonthly, planTotal, planByCategory, planByKind, clonePlan, activePlan,
  startMonth, monthBudget, monthSpent, recordPrice, priceUsages, applyPriceEverywhere,
} from '../model.js';
import { budgetInsights } from '../insights.js';
import { insightsBlock, budgetNav } from './common.js';
import { exportReport } from '../report.js';

// Color follows the category (stable), never its rank.
// Slots are handed out over the categories actually in use (across all plans), so
// the same category keeps its colour on every plan and no two in-use ones collide (up to 8).
export function catColor(name) {
  const used = new Set(store.state.plans.flatMap((p) => p.items.map((i) => i.category || 'Other')));
  const order = Object.keys(CATEGORIES).filter((c) => used.has(c));
  const i = order.indexOf(name);
  return i < 0 ? 'var(--muted-2)' : SERIES[i % SERIES.length];
}

function topCats(plan, n = 6) {
  const cats = planByCategory(plan);
  const head = cats.slice(0, n).map((c) => ({ ...c, color: catColor(c.name), emoji: catEmoji(c.name) }));
  const rest = cats.slice(n);
  if (rest.length) head.push({ name: 'Other', value: sum(rest, (r) => r.value), color: 'var(--muted-2)', emoji: '📦' });
  return head;
}

let viewPlanId = null;
const getPlan = (id) => store.state.plans.find((p) => p.id === id);

/* ================= Plans ================= */
export function renderPlans({ id } = {}) {
  const s = store.state;
  if (id && getPlan(id)) viewPlanId = id;
  const plan = getPlan(viewPlanId) || activePlan();
  if (!plan)
    return (
      pageHeader('Budget') + budgetNav('plans') +
      emptyState('💰', 'No budget plans yet', 'Create your first monthly plan, then clone it into variations.', `<button class="btn primary" data-act="plan-new">${icon('plus')} New plan</button>`)
    );
  viewPlanId = plan.id;

  const total = planTotal(plan);
  const income = num(plan.income);
  const left = income - total;
  const kinds = planByKind(plan);
  const cats = topCats(plan);
  const isActive = plan.id === s.activePlanId;

  const chips = s.plans
    .map(
      (p) => `<a class="chip ${p.id === plan.id ? 'on' : ''}" href="#/budget/plan/${p.id}">
      <span>${p.emoji || TIERS[p.tier]?.emoji || '🧩'}</span> ${esc(p.name)} ${p.id === s.activePlanId ? '<i class="dot" title="Active"></i>' : ''}</a>`
    )
    .join('');

  const groups = new Map();
  for (const it of plan.items) {
    const c = it.category || 'Other';
    if (!groups.has(c)) groups.set(c, []);
    groups.get(c).push(it);
  }
  const groupHtml = [...groups.entries()]
    .sort((a, b) => sum(b[1], itemMonthly) - sum(a[1], itemMonthly))
    .map(
      ([cat, items]) => `<div class="group">
      <div class="group-head"><span class="cat-dot" style="background:${catColor(cat)}"></span><b>${catEmoji(cat)} ${esc(cat)}</b><span class="grow"></span><b>${money(sum(items, itemMonthly))}</b></div>
      ${items
        .map(
          (it) => `<button class="item" data-act="item-edit" data-plan="${plan.id}" data-id="${it.id}">
          <span class="grow"><b>${esc(it.name)}</b>
          <small>${num(it.qty, 1) !== 1 ? `${num(it.qty, 1)} × ` : ''}${money(it.price)}${it.freq !== 'monthly' ? ' ' + FREQ[it.freq]?.short : ''}
          <span class="kind kind-${it.kind}">${KINDS[it.kind]?.label || ''}</span></small></span>
          <b class="amount">${money(itemMonthly(it))}</b></button>`
        )
        .join('')}</div>`
    )
    .join('');

  const kindBar = total
    ? `<div class="stackbar">${Object.entries(kinds)
        .filter(([, v]) => v > 0)
        .map(([k, v]) => `<i style="flex:${v};background:${KINDS[k].color}" data-tip="${KINDS[k].label}: ${esc(money(v))}"></i>`)
        .join('')}</div>
      <div class="kind-legend">${Object.entries(kinds)
        .filter(([, v]) => v > 0)
        .map(([k, v]) => `<span><i style="background:${KINDS[k].color}"></i>${KINDS[k].label} <b>${income ? pct(v / income) : compact(v)}</b></span>`)
        .join('')}</div>`
    : '';

  return `
  ${pageHeader('Budget', { right: `<button class="icon-btn" data-act="plan-pdf" data-id="${plan.id}" aria-label="Export PDF">${icon('file')}</button>` })}
  ${budgetNav('plans')}
  <div class="chips scroll-x">${chips}<button class="chip add" data-act="plan-new">${icon('plus', 16)} New</button></div>

  <section class="card hero tier-${plan.tier}">
    <div class="row between">
      <div><small class="eyebrow">${TIERS[plan.tier]?.label || 'Plan'}${isActive ? ' · Active' : ''}</small>
      <h2 class="hero-title">${plan.emoji || ''} ${esc(plan.name)}</h2></div>
      <button class="icon-btn on-hero" data-act="plan-menu" data-id="${plan.id}" aria-label="Plan options">${icon('dots')}</button>
    </div>
    <div class="hero-stats">
      <div><small>Monthly cost</small><b>${money(total)}</b></div>
      <div><small>Income</small><b>${income ? money(income) : '<button class="link-btn" data-act="plan-edit" data-id="' + plan.id + '">Set</button>'}</b></div>
      <div><small>${left >= 0 ? 'Left over' : 'Short by'}</small><b class="${left >= 0 ? 'pos' : 'neg'}">${income ? money(Math.abs(left)) : '—'}</b></div>
    </div>
    ${income ? bar(total / income, left >= 0 ? 'var(--on-hero)' : 'var(--bad)', left < 0) : ''}
    ${!isActive ? `<button class="btn on-hero-btn mt-s" data-act="plan-activate" data-id="${plan.id}">${icon('check', 18)} Use this plan</button>` : ''}
  </section>

  ${
    total
      ? `<section class="card">
    <h3 class="card-title">Where it goes</h3>
    <div class="donut-row">${donut(cats, { center: compact(total), sub: 'per month' })}${legend(cats, total)}</div>
    <h3 class="card-title mt">Needs · Wants · Savings</h3>${kindBar}
  </section>`
      : ''
  }

  <section class="section">
    <div class="row between"><h2 class="section-title">${icon('list', 18)} Items <small class="muted">${plan.items.length}</small></h2>
    <button class="btn small" data-act="item-new" data-plan="${plan.id}">${icon('plus', 16)} Add</button></div>
    ${plan.items.length ? groupHtml : emptyState('🧾', 'No items yet', 'Add rent, food, transport, savings…')}
  </section>

  ${insightsBlock(budgetInsights(plan))}
  <button class="fab" data-act="item-new" data-plan="${plan.id}" aria-label="Add item">${icon('plus', 26)}</button>`;
}

/* ---------- Plan sheets ---------- */
function planForm(p = {}) {
  return `
    ${field('Plan name', input('name', p.name || '', 'required autofocus placeholder="e.g. Living normal"'))}
    ${field('Style', segmented('tier', Object.entries(TIERS).map(([k, t]) => [k, `${t.emoji} ${t.label.replace('Living ', '')}`]), p.tier || 'custom'))}
    ${field('Monthly income', moneyInput('income', p.income ?? ''), 'Salary + side income for this scenario.')}
    ${field('Notes', `<textarea name="notes" rows="2" placeholder="Optional">${esc(p.notes || '')}</textarea>`)}`;
}

on({
  'plan-new': async () => {
    const s = store.state;
    const choice = await pickSheet('New plan', [
      { id: 'blank', emoji: '📄', label: 'Start blank', sub: 'An empty plan' },
      ...s.plans.map((p) => ({ id: p.id, emoji: p.emoji || '🧩', label: `Clone "${p.name}"`, sub: `${money(planTotal(p))}/mo · ${p.items.length} items` })),
    ]);
    if (!choice) return;
    if (choice.id === 'blank') {
      sheet({
        title: 'New plan',
        body: planForm({ tier: 'custom' }),
        submit: 'Create',
        onSubmit: (d) => {
          const p = { id: uid(), name: d.name || 'New plan', tier: d.tier, emoji: TIERS[d.tier]?.emoji, income: num(d.income), notes: d.notes, items: [], createdAt: new Date().toISOString() };
          store.update((s) => s.plans.push(p));
          location.hash = `#/budget/plan/${p.id}`;
        },
      });
    } else openClone(choice.id);
  },

  'plan-menu': async ({ id }) => {
    const p = getPlan(id);
    const opt = await pickSheet(p.name, [
      { k: 'edit', emoji: '✏️', label: 'Edit name, style & income' },
      { k: 'clone', emoji: '🧬', label: 'Clone into a variation', sub: 'Budget / normal / comfortable…' },
      { k: 'activate', emoji: '⭐', label: 'Use as my active plan', sub: 'Drives Home & This month' },
      { k: 'month', emoji: '🗓️', label: 'Start this month from this plan' },
      { k: 'pdf', emoji: '📄', label: 'Export plan to PDF' },
      { k: 'delete', emoji: '🗑️', label: 'Delete plan' },
    ]);
    if (!opt) return;
    const map = { edit: 'plan-edit', clone: 'plan-clone', activate: 'plan-activate', pdf: 'plan-pdf', delete: 'plan-delete' };
    if (opt.k === 'month') {
      store.update((s) => (s.months[monthKey()] = startMonth(monthKey(), p)));
      location.hash = '#/budget/month';
      return;
    }
    runAction(map[opt.k], { dataset: { id } });
  },

  'plan-edit': ({ id }) => {
    const p = getPlan(id);
    sheet({
      title: 'Edit plan',
      body: planForm(p),
      onSubmit: (d) =>
        store.update(() => {
          p.name = d.name || p.name;
          if (p.tier !== d.tier) p.emoji = TIERS[d.tier]?.emoji || p.emoji;
          p.tier = d.tier;
          p.income = num(d.income);
          p.notes = d.notes;
        }),
    });
  },

  'plan-clone': ({ id }) => openClone(id),

  'plan-activate': ({ id }) => {
    store.update((s) => (s.activePlanId = id));
    toast('Active plan updated');
  },

  'plan-pdf': ({ id }) => exportReport({ sections: ['budget'], planId: id }),

  'plan-delete': async ({ id }) => {
    const p = getPlan(id);
    if (!(await confirmSheet('Delete plan?', `"${p.name}" and its ${p.items.length} items will be removed.`))) return;
    store.update((s) => {
      s.plans = s.plans.filter((x) => x.id !== id);
      if (s.activePlanId === id) s.activePlanId = s.plans[0]?.id || null;
    }, { undo: true });
    viewPlanId = null;
    location.hash = '#/budget';
    toast('Plan deleted', { undo: () => store.undo() });
  },
});

function openClone(id) {
  const p = getPlan(id);
  const total = planTotal(p);
  const presets = [
    ['lean', '🌱 Budget', 0.8],
    ['normal', '🏡 Normal', 1],
    ['comfort', '✨ Comfortable', 1.25],
    ['custom', '🧩 Custom', 1],
  ];
  const { form } = sheet({
    title: `Clone "${p.name}"`,
    body: `
      ${field('Variation', segmented('tier', presets.map(([k, l]) => [k, l]), 'lean'))}
      ${field('New name', input('name', `${TIERS.lean.label}`, 'required'))}
      ${field('Scale prices', `<div class="row gap"><input type="range" name="factor" min="50" max="160" step="5" value="80" class="grow"><b class="factor-out">80%</b></div>`,
        'Needs scale by this %, wants a bit harder. Rent, savings & debt stay the same. You can fine-tune each item afterwards.')}
      <div class="preview-box"><small>Estimated monthly cost</small><b class="clone-est">${money(total * 0.8)}</b><small class="muted">from ${money(total)}</small></div>`,
    submit: 'Create variation',
    onSubmit: (d) => {
      const copy = clonePlan(p, { name: d.name, tier: d.tier, factor: num(d.factor) / 100 });
      store.update((s) => s.plans.push(copy));
      toast('Variation created');
      location.hash = `#/budget/plan/${copy.id}`;
    },
  });
  const upd = () => {
    const f = num(form.factor.value) / 100;
    form.querySelector('.factor-out').textContent = Math.round(f * 100) + '%';
    form.querySelector('.clone-est').textContent = money(planTotal(clonePlan(p, { factor: f })));
  };
  form.factor.oninput = upd;
  form.querySelectorAll('[name=tier]').forEach((r) =>
    (r.onchange = () => {
      const pre = presets.find(([k]) => k === r.value);
      form.factor.value = Math.round(pre[2] * 100);
      form.name.value = r.value === 'custom' ? `${p.name} (variation)` : TIERS[r.value].label;
      upd();
    })
  );
  upd();
}

/* ---------- Item sheet ---------- */
function itemForm(it, plan) {
  const names = Object.values(store.state.prices).map((p) => `<option value="${esc(p.name)}">`).join('');
  return `
    ${field('Name', input('name', it.name || '', 'required autofocus list="price-names" autocomplete="off" placeholder="e.g. Rent, Electricity, Rice 5kg"'))}
    <datalist id="price-names">${names}</datalist>
    <div class="grid2">
      ${field('Category', select('category', Object.keys(CATEGORIES).map((c) => [c, `${catEmoji(c)} ${c}`]), it.category || 'Other'))}
      ${field('How often', select('freq', Object.entries(FREQ).map(([k, f]) => [k, f.label]), it.freq || 'monthly'))}
    </div>
    ${field('Type', segmented('kind', Object.entries(KINDS).map(([k, v]) => [k, v.label]), it.kind || 'need'))}
    <div class="grid2">
      ${field('Price', moneyInput('price', it.price ?? '', 'required'))}
      ${field('Quantity', input('qty', it.qty ?? 1, 'inputmode="decimal"'))}
    </div>
    <div class="preview-box"><small>Per month</small><b class="item-est">${money(itemMonthly(it))}</b></div>
    <label class="check-row hidden" data-everywhere><input type="checkbox" name="everywhere" checked><span>Price changed — update it everywhere this item is used <small class="muted" data-uses></small></span></label>
    ${field('Notes', `<textarea name="notes" rows="2" placeholder="Brand, shop, account no…">${esc(it.notes || '')}</textarea>`)}`;
}

function openItem(plan, it) {
  const isNew = !it;
  it ||= { qty: 1, freq: 'monthly', kind: 'need', category: 'Other' };
  const oldPrice = num(it.price);
  const { form } = sheet({
    title: isNew ? `Add to ${plan.name}` : 'Edit item',
    body: itemForm(it, plan),
    submit: isNew ? 'Add item' : 'Save',
    danger: !isNew,
    onDanger: () => {
      store.update(() => (plan.items = plan.items.filter((x) => x.id !== it.id)), { undo: true });
      toast('Item removed', { undo: () => store.undo() });
      return true;
    },
    onSubmit: (d) => {
      if (!d.name?.trim()) return false;
      store.update(() => {
        const rec = isNew ? { id: uid() } : it;
        Object.assign(rec, { name: d.name.trim(), category: d.category, freq: d.freq, kind: d.kind, price: num(d.price), qty: num(d.qty, 1), notes: d.notes });
        if (isNew) plan.items.push(rec);
        recordPrice(rec.name, rec.price, { category: rec.category });
        if (!isNew && d.everywhere && num(d.price) !== oldPrice) applyPriceEverywhere(normName(rec.name), rec.price);
      });
      toast(isNew ? 'Item added' : 'Saved');
    },
  });
  const upd = () => {
    const tmp = { qty: num(form.qty.value, 1), price: num(form.price.value), freq: form.freq.value };
    form.querySelector('.item-est').textContent = money(itemMonthly(tmp));
    const others = priceUsages(normName(form.name.value)).filter((u) => u.ref !== it);
    const show = !isNew && num(form.price.value) !== oldPrice && others.length > 0;
    form.querySelector('[data-everywhere]').classList.toggle('hidden', !show);
    form.querySelector('[data-uses]').textContent = show ? `(${others.length} other place${others.length > 1 ? 's' : ''})` : '';
  };
  form.addEventListener('input', upd);
  // Picking a tracked name pre-fills its latest price and category.
  form.name.addEventListener('change', () => {
    const p = store.state.prices[normName(form.name.value)];
    if (p && isNew) {
      if (!form.price.value) form.price.value = p.history.at(-1)?.price ?? '';
      if (p.category && CATEGORIES[p.category]) form.category.value = p.category;
      upd();
    }
  });
}

on({
  'item-new': ({ plan }) => openItem(getPlan(plan)),
  'item-edit': ({ plan, id }) => {
    const p = getPlan(plan);
    openItem(p, p.items.find((i) => i.id === id));
  },
});

/* ================= This month ================= */
let viewMonth = monthKey();
function shiftMonth(key, n) {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + n, 1));
}

export function renderMonth() {
  const s = store.state;
  const key = viewMonth;
  const m = s.months[key];
  const nav = `<div class="month-nav">
    <button class="icon-btn" data-act="month-shift" data-n="-1" aria-label="Previous month">${icon('left')}</button>
    <b>${fmtMonth(key)}</b>
    <button class="icon-btn" data-act="month-shift" data-n="1" aria-label="Next month">${icon('right')}</button></div>`;

  if (!m) {
    const plan = activePlan();
    const prevKey = shiftMonth(key, -1);
    return `${pageHeader('Budget')}${budgetNav('month')}${nav}
      ${emptyState('🗓️', `Nothing tracked for ${fmtMonth(key)}`, 'Start the month from a plan, then tick things off as you pay them.',
        plan ? `<div class="stack-s"><button class="btn primary" data-act="month-start" data-plan="${plan.id}">${icon('plus')} Start from "${esc(plan.name)}"</button>
        ${s.months[prevKey] ? `<button class="btn ghost" data-act="month-copy-prev">${icon('copy', 18)} Copy ${fmtMonth(prevKey)}</button>` : ''}
        ${s.plans.length > 1 ? `<button class="btn ghost" data-act="month-start-pick">Choose another plan</button>` : ''}</div>` : '<a class="btn primary" href="#/budget">Create a plan first</a>')}`;
  }

  const budget = monthBudget(m);
  const spent = monthSpent(m);
  const paidCount = m.items.filter((i) => i.paid).length;
  const income = num(m.income);
  const unpaid = m.items.filter((i) => !i.paid);
  const paid = m.items.filter((i) => i.paid);
  const row = (i) => `<div class="item month-item ${i.paid ? 'paid' : ''}">
      <button class="check ${i.paid ? 'on' : ''}" data-act="month-toggle" data-id="${i.id}" aria-label="Mark paid">${icon('check', 16)}</button>
      <button class="grow item-main" data-act="month-item" data-id="${i.id}">
        <b>${catEmoji(i.category)} ${esc(i.name)}</b>
        <small>Budget ${money(i.budget)}${i.paid && i.actual != null && i.actual !== i.budget ? ` · <span class="${i.actual > i.budget ? 'neg' : 'pos'}">${money(i.actual - i.budget, { plus: true })}</span>` : ''}${i.extra ? ' · <span class="kind kind-want">Unplanned</span>' : ''}</small>
      </button>
      <b class="amount">${money(i.paid ? (i.actual ?? i.budget) : i.budget)}</b></div>`;

  const overspent = sum(paid, (i) => Math.max(0, (i.actual ?? i.budget) - i.budget));

  return `${pageHeader('Budget', { right: `<button class="icon-btn" data-act="month-menu" aria-label="Month options">${icon('dots')}</button>` })}
    ${budgetNav('month')}${nav}
    <section class="card hero">
      <small class="eyebrow">From plan · ${esc(m.planName || '')}</small>
      <div class="hero-stats">
        <div><small>Paid so far</small><b>${money(spent)}</b></div>
        <div><small>Planned</small><b>${money(budget)}</b></div>
        <div><small>Still to pay</small><b>${money(sum(unpaid, (i) => i.budget))}</b></div>
      </div>
      ${bar(budget ? spent / budget : 0, 'var(--on-hero)')}
      <small class="hero-foot">${paidCount}/${m.items.length} paid${income ? ` · Income ${money(income)} · ${money(income - Math.max(budget, spent))} left` : ''}${overspent ? ` · <b>${money(overspent)} over on paid items</b>` : ''}</small>
    </section>
    <section class="section">
      <div class="row between"><h2 class="section-title">To pay <small class="muted">${unpaid.length}</small></h2>
      <button class="btn small" data-act="month-extra">${icon('plus', 16)} Unplanned</button></div>
      ${unpaid.length ? `<div class="list">${unpaid.map(row).join('')}</div>` : '<p class="muted center">🎉 Everything is paid!</p>'}
    </section>
    ${paid.length ? `<section class="section"><h2 class="section-title">Paid <small class="muted">${paid.length}</small></h2><div class="list">${paid.map(row).join('')}</div></section>` : ''}
    <p class="muted small center">Tip: tap an item to log what you actually paid — price changes are tracked automatically.</p>`;
}

on({
  'month-shift': ({ n }) => {
    viewMonth = shiftMonth(viewMonth, +n);
    store.update(() => {});
  },
  'month-start': ({ plan }) => store.update((s) => (s.months[viewMonth] = startMonth(viewMonth, getPlan(plan)))),
  'month-start-pick': async () => {
    const p = await pickSheet('Start from which plan?', store.state.plans.map((p) => ({ id: p.id, emoji: p.emoji, label: p.name, sub: money(planTotal(p)) + '/mo' })));
    if (p) store.update((s) => (s.months[viewMonth] = startMonth(viewMonth, getPlan(p.id))));
  },
  'month-copy-prev': () =>
    store.update((s) => {
      const prev = JSON.parse(JSON.stringify(s.months[shiftMonth(viewMonth, -1)]));
      prev.key = viewMonth;
      prev.createdAt = new Date().toISOString();
      prev.items.forEach((i) => {
        i.id = uid();
        i.paid = false;
        if (i.actual != null) i.budget = i.actual; // carry forward real costs
        i.actual = null;
      });
      prev.items = prev.items.filter((i) => !i.extra);
      s.months[viewMonth] = prev;
    }),
  'month-toggle': ({ id }) =>
    store.update((s) => {
      const i = s.months[viewMonth].items.find((x) => x.id === id);
      i.paid = !i.paid;
      if (!i.paid) i.actual = null;
    }),
  'month-item': ({ id }) => {
    const m = store.state.months[viewMonth];
    const i = m.items.find((x) => x.id === id);
    sheet({
      title: i.name,
      body: `${field('Actually paid', moneyInput('actual', i.actual ?? i.budget, 'autofocus'), `Budgeted ${money(i.budget)}`)}
        <label class="check-row"><input type="checkbox" name="paid" checked><span>Mark as paid</span></label>`,
      submit: 'Save',
      danger: true,
      dangerLabel: 'Remove',
      onDanger: () => {
        store.update(() => (m.items = m.items.filter((x) => x !== i)), { undo: true });
        return true;
      },
      onSubmit: (d) =>
        store.update(() => {
          i.paid = d.paid;
          i.actual = d.paid ? num(d.actual) : null;
          // Feed the price tracker: per-unit price where we know the plan's quantity.
          const plan = getPlan(m.planId);
          const src = plan?.items.find((x) => x.id === i.srcId);
          if (d.paid && src && num(d.actual) !== i.budget) {
            const perUnit = num(d.actual) / Math.max(1, num(src.qty, 1) * (FREQ[src.freq]?.perMonth || 1));
            recordPrice(src.name, Math.round(perUnit), { category: src.category, note: 'Paid ' + fmtMonth(viewMonth) });
          }
        }),
    });
  },
  'month-extra': () =>
    sheet({
      title: 'Unplanned expense',
      body: `${field('What was it?', input('name', '', 'required autofocus placeholder="e.g. Car repair"'))}
        <div class="grid2">${field('Amount', moneyInput('amount', '', 'required'))}${field('Category', select('category', Object.keys(CATEGORIES), 'Other'))}</div>`,
      submit: 'Add',
      onSubmit: (d) =>
        store.update((s) =>
          s.months[viewMonth].items.push({ id: uid(), name: d.name, category: d.category, kind: 'want', budget: 0, actual: num(d.amount), paid: true, extra: true })
        ),
    }),
  'month-menu': async () => {
    const o = await pickSheet(fmtMonth(viewMonth), [
      { k: 'sync', emoji: '🔄', label: 'Re-sync with plan', sub: 'Adds new plan items, updates unpaid amounts' },
      { k: 'reset', emoji: '↩️', label: 'Untick everything' },
      { k: 'pdf', emoji: '📄', label: 'Export month to PDF' },
      { k: 'delete', emoji: '🗑️', label: 'Delete this month' },
    ]);
    if (!o) return;
    const m = store.state.months[viewMonth];
    if (o.k === 'sync') {
      const plan = getPlan(m.planId) || activePlan();
      store.update(() => {
        for (const it of plan.items) {
          const ex = m.items.find((i) => i.srcId === it.id);
          if (!ex) m.items.push({ id: uid(), srcId: it.id, name: it.name, category: it.category, kind: it.kind, budget: Math.round(itemMonthly(it)), actual: null, paid: false });
          else if (!ex.paid) Object.assign(ex, { name: it.name, budget: Math.round(itemMonthly(it)) });
        }
        m.income = num(plan.income);
      });
      toast('Synced with plan');
    }
    if (o.k === 'reset') store.update(() => m.items.forEach((i) => ((i.paid = false), (i.actual = null))));
    if (o.k === 'pdf') exportReport({ sections: ['month'], monthKey: viewMonth });
    if (o.k === 'delete' && (await confirmSheet('Delete month?', `Tracking for ${fmtMonth(viewMonth)} will be removed.`))) {
      store.update((s) => delete s.months[viewMonth], { undo: true });
      toast('Month deleted', { undo: () => store.undo() });
    }
  },
});

/* ================= Compare ================= */
export function renderCompare() {
  const s = store.state;
  if (s.plans.length < 2)
    return `${pageHeader('Budget')}${budgetNav('compare')}${emptyState('⚖️', 'Need two plans to compare', 'Clone your plan into a "Living on a budget" or "Living comfortably" variation.', `<button class="btn primary" data-act="plan-new">${icon('copy')} Clone a plan</button>`)}`;
  const plans = s.plans;
  const totals = plans.map(planTotal);
  const rows = plans.map((p, i) => ({ name: p.name, emoji: p.emoji, value: totals[i], marker: num(p.income), active: p.id === s.activePlanId, color: p.id === s.activePlanId ? 'var(--accent)' : 'var(--accent-soft-strong)' }));
  const cats = [...new Set(plans.flatMap((p) => p.items.map((i) => i.category || 'Other')))];
  const byCat = plans.map((p) => Object.fromEntries(planByCategory(p).map((c) => [c.name, c.value])));
  const cheapest = Math.min(...totals);

  return `${pageHeader('Budget')}${budgetNav('compare')}
    <section class="card">
      <h3 class="card-title">Monthly cost by plan</h3>
      ${hbars(rows)}
      <small class="muted">The tick on each bar is that plan's income.</small>
    </section>
    <section class="card pad-0">
      <div class="table-wrap"><table class="cmp">
        <thead><tr><th></th>${plans.map((p) => `<th><a href="#/budget/plan/${p.id}">${p.emoji || ''}<br>${esc(p.name)}</a></th>`).join('')}</tr></thead>
        <tbody>
          <tr class="strong"><td>Total</td>${totals.map((t) => `<td>${compact(t)}</td>`).join('')}</tr>
          <tr><td>Income</td>${plans.map((p) => `<td>${p.income ? compact(p.income) : '—'}</td>`).join('')}</tr>
          <tr class="strong"><td>Left</td>${plans.map((p, i) => (p.income ? `<td class="${p.income - totals[i] >= 0 ? 'pos' : 'neg'}">${compact(p.income - totals[i])}</td>` : '<td>—</td>')).join('')}</tr>
          <tr><td>vs cheapest</td>${totals.map((t) => `<td>${t === cheapest ? '<span class="badge good">Lowest</span>' : '+' + compact(t - cheapest)}</td>`).join('')}</tr>
          ${cats
            .map((c) => {
              const vals = byCat.map((b) => b[c] || 0);
              const mx = Math.max(...vals);
              const mn = Math.min(...vals);
              return `<tr><td>${catEmoji(c)} ${esc(c)}</td>${vals.map((v) => `<td class="${mx !== mn && v === mx ? 'hi' : ''}">${v ? compact(v) : '·'}</td>`).join('')}</tr>`;
            })
            .join('')}
        </tbody></table></div>
    </section>
    <section class="section">
      <h2 class="section-title">${icon('bulb', 18)} What the difference buys you</h2>
      <div class="stack">${plans
        .filter((p, i) => totals[i] > cheapest)
        .map((p) => {
          const lean = plans[totals.indexOf(cheapest)];
          const diff = planTotal(p) - cheapest;
          return `<div class="insight tone-info"><span class="insight-emoji">${p.emoji || '🧩'}</span><span class="grow"><b>${esc(p.name)} costs ${money(diff)} more</b>
          <small>Living like "${esc(lean.name)}" instead saves ${money(diff * 12)} a year.</small></span></div>`;
        })
        .join('')}</div>
    </section>
    <button class="btn ghost block" data-act="compare-pdf">${icon('file', 18)} Export comparison to PDF</button>`;
}

on({ 'compare-pdf': () => exportReport({ sections: ['compare'] }) });
