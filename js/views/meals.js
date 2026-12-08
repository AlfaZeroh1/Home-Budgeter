// Weekly meal planner: meals with ingredient costs, a 7-day menu, daily costs and a shopping list.
import { store, ins, upd, del, delWhere, upsert } from '../store.js';
import { esc, money, num, compact, normName, sum } from '../utils.js';
import { icon } from '../icons.js';
import { on, sheet, toast, confirmSheet, field, input, moneyInput, select, columns, emptyState, pageHeader, pickSheet, emojiPicker } from '../ui.js';
import {
  SLOTS, DAYS, dishCost, dishPerServing, dishIngredients, activeMenu, menuGrid, dayCost, menuWeekCost, menuMonthCost, shoppingList,
  activePlan, planItems, priceUsages, priceGroups,
} from '../model.js';
import { mealInsights } from '../insights.js';
import { insightsBlock, subnav, resolveType } from './common.js';
import { dataTable } from '../datatable.js';
import { exportReport } from '../report.js';

const FOOD = ['🍳', '☕', '🥣', '🍞', '🥞', '🍚', '🍛', '🍲', '🥘', '🍝', '🍜', '🥗', '🥬', '🫘', '🫓', '🌮', '🍗', '🍖', '🐟', '🥚', '🍌', '🍎', '🥑', '🍠', '🌽', '🥔', '🍕', '🍔', '🥤', '🍰'];
const mealsNav = (c) => subnav([['#/meals', 'Week', 'week'], ['#/meals/dishes', 'Meals', 'dishes'], ['#/meals/shopping', 'Shopping list', 'shop']], c);
const rerender = () => window.dispatchEvent(new Event('rerender'));
const dishById = (id) => store.byId('dishes', id);

const todayIdx = () => (new Date().getDay() + 6) % 7;
let selDay = todayIdx();

/* ================= Week ================= */
export function renderWeek() {
  const menu = activeMenu();
  if (!menu)
    return `${pageHeader('Meals')}${mealsNav('week')}${emptyState('🍽️', 'Plan your week', 'Create a weekly menu, add your usual meals with ingredient prices, and see what each meal and day costs.', `<button class="btn primary" data-act="menu-new">${icon('plus')} New menu</button>`)}`;
  const grid = menuGrid(menu);
  const week = menuWeekCost(menu);
  const people = Math.max(1, num(store.settings.household, 1));
  const day = grid[selDay];
  const cols = grid.map((d, i) => ({ label: DAYS[i].slice(0, 3), full: DAYS[i], value: dayCost(d) }));
  const chips = store.t.menus.map((m) => `<button class="chip ${m.id === menu.id ? 'on' : ''}" data-act="menu-select" data-id="${m.id}">🗓️ ${esc(m.name)}</button>`).join('');

  const slotTile = (slot) => {
    const d = day[slot.id];
    return `<button class="slot ${d ? '' : 'empty'}" data-act="slot-pick" data-day="${selDay}" data-slot="${slot.id}">
      <small class="slot-label">${slot.emoji} ${slot.label}</small>
      ${d ? `<span class="slot-emoji">${d.emoji || '🍲'}</span><b>${esc(d.name)}</b><small class="slot-cost">${money(dishCost(d))}</small>` : `<span class="slot-add">${icon('plus', 22)}</span><small>Add</small>`}
    </button>`;
  };

  return `${pageHeader('Meals', { right: `<button class="icon-btn" data-act="menu-menu" aria-label="Menu options">${icon('dots')}</button>` })}
    ${mealsNav('week')}
    <div class="chips scroll-x">${chips}<button class="chip add" data-act="menu-new">${icon('plus', 16)} New</button></div>
    <section class="card hero meals-hero">
      <small class="eyebrow">${esc(menu.name)}</small>
      <div class="hero-stats">
        <div><small>Per week</small><b>${money(week)}</b></div>
        <div><small>Per day</small><b>${money(week / 7)}</b></div>
        <div><small>Per month</small><b>${money(menuMonthCost(menu))}</b></div>
      </div>
      <small class="hero-foot">≈ ${money(week / 7 / people)} per person per day · ${people} ${people > 1 ? 'people' : 'person'}</small>
    </section>
    <section class="card"><h3 class="card-title">Cost per day</h3>${columns(cols, { height: 90, highlight: todayIdx() })}</section>
    <div class="day-tabs scroll-x">${grid
      .map((d, i) => `<button class="day-tab ${i === selDay ? 'on' : ''} ${i === todayIdx() ? 'today' : ''}" data-act="day-select" data-i="${i}"><b>${DAYS[i].slice(0, 3)}</b><small>${compact(dayCost(d))}</small></button>`)
      .join('')}</div>
    <section class="card day-card">
      <div class="row between"><h3 class="card-title">${DAYS[selDay]}${selDay === todayIdx() ? ' <span class="badge">Today</span>' : ''}</h3><b>${money(dayCost(day))}</b></div>
      <div class="slots">${SLOTS.map(slotTile).join('')}</div>
      <div class="row gap-s mt-s"><button class="btn ghost small grow" data-act="day-copy" data-i="${selDay}">${icon('copy', 16)} Copy day to…</button>
      <button class="btn ghost small grow" data-act="day-clear" data-i="${selDay}">${icon('x', 16)} Clear day</button></div>
    </section>
    <section class="card pad-0">
      <div class="table-wrap"><table class="week-grid">
        <thead><tr><th></th>${SLOTS.map((s) => `<th>${s.emoji}</th>`).join('')}<th>Total</th></tr></thead>
        <tbody>${grid
          .map(
            (d, i) => `<tr class="${i === selDay ? 'sel' : ''}" data-act="day-select" data-i="${i}"><td><b>${DAYS[i].slice(0, 3)}</b></td>${SLOTS.map((sl) =>
              d[sl.id] ? `<td><span title="${esc(d[sl.id].name)}">${d[sl.id].emoji || '🍲'}</span><small>${compact(dishCost(d[sl.id]))}</small></td>` : '<td><span class="muted">·</span></td>'
            ).join('')}<td><b>${compact(dayCost(d))}</b></td></tr>`
          )
          .join('')}</tbody></table></div>
    </section>
    ${insightsBlock(mealInsights(menu))}
    <div class="stack-s">
      <a class="btn ghost block" href="#/meals/shopping">${icon('cart', 18)} Shopping list for this week</a>
      <button class="btn ghost block" data-act="menu-to-budget">${icon('wallet', 18)} Add meal cost to my budget plan</button>
    </div>`;
}

const setSlot = (menu, day, slot, dishId) => upsert('menu_slots', { menu_id: menu.id, day_of_week: day, slot, dish_id: dishId || null });

async function newMenu() {
  const menus = store.t.menus;
  const opts = [{ id: 'blank', emoji: '📄', label: 'Empty week' }, ...menus.map((m) => ({ id: m.id, emoji: '🧬', label: `Clone "${m.name}"`, sub: money(menuWeekCost(m)) + ' / week' }))];
  const c = opts.length > 1 ? await pickSheet('New weekly menu', opts) : opts[0];
  if (!c) return;
  sheet({
    title: 'Name your menu',
    body: field('Name', input('name', c.id === 'blank' ? 'My week' : 'Budget week', 'required autofocus'), 'e.g. "Budget week", "Normal week", "Festive week"'),
    submit: 'Create',
    onSubmit: async (d) => {
      if (!d.name?.trim()) return false;
      const ops = menus.filter((m) => m.is_active).map((m) => upd('menus', m.id, { is_active: 0 }));
      ops.push(ins('menus', { name: d.name.trim(), is_active: 1 }));
      const ref = `@${ops.length - 1}`;
      if (c.id !== 'blank') for (const s of store.t.menu_slots.filter((s) => s.menu_id === c.id && s.dish_id)) ops.push(ins('menu_slots', { menu_id: ref, day_of_week: s.day_of_week, slot: s.slot, dish_id: s.dish_id }));
      await store.commit(ops);
      toast('Menu created');
    },
  });
}

function addMealsToBudget() {
  const plan = activePlan();
  const menu = activeMenu();
  if (!plan) return toast('Create a budget plan first');
  if (!menu) return;
  const name = `Meals: ${menu.name}`;
  const amount = Math.round(menuMonthCost(menu));
  const ops = [];
  const existing = planItems(plan.id).find((i) => normName(i.name) === normName(name));
  if (existing) ops.push(upd('plan_items', existing.id, { name, quantity: 1, unit_price: amount }));
  else ops.push(ins('plan_items', { plan_id: plan.id, name, type_id: resolveType('Food', ops), quantity: 1, unit_price: amount, sort_order: planItems(plan.id).length }));
  store.commit(ops);
  toast(`${money(amount)}/month set in "${plan.name}"`);
}

on({
  'day-select': ({ i }) => {
    selDay = +i;
    rerender();
  },
  'menu-select': ({ id }) => store.commit(store.t.menus.map((m) => upd('menus', m.id, { is_active: m.id === Number(id) ? 1 : 0 }))),
  'menu-new': () => newMenu(),
  'menu-to-budget': () => addMealsToBudget(),
  'menu-menu': async () => {
    const menu = activeMenu();
    if (!menu) return;
    const o = await pickSheet(menu.name, [
      { k: 'rename', emoji: '✏️', label: 'Rename' },
      { k: 'pdf', emoji: '📄', label: 'Export week to PDF', sub: 'Menu, daily costs and shopping list' },
      { k: 'budget', emoji: '💰', label: 'Add meal cost to budget plan' },
      { k: 'clear', emoji: '🧹', label: 'Clear whole week' },
      { k: 'delete', emoji: '🗑️', label: 'Delete menu' },
    ]);
    if (!o) return;
    if (o.k === 'rename')
      sheet({ title: 'Rename menu', body: field('Name', input('name', menu.name, 'required autofocus')), onSubmit: (d) => (d.name?.trim() ? store.commit(upd('menus', menu.id, { name: d.name.trim() })) : false) });
    if (o.k === 'pdf') exportReport({ sections: ['meals'] });
    if (o.k === 'budget') addMealsToBudget();
    if (o.k === 'clear' && (await confirmSheet('Clear week?', 'All meal slots will be emptied. Your saved meals stay.', { ok: 'Clear' }))) store.commit(delWhere('menu_slots', { menu_id: menu.id }));
    if (o.k === 'delete' && (await confirmSheet('Delete menu?', `"${menu.name}" will be removed. Your saved meals stay.`))) {
      const next = store.t.menus.find((m) => m.id !== menu.id);
      await store.commit([del('menus', menu.id), ...(next ? [upd('menus', next.id, { is_active: 1 })] : [])]);
      toast('Menu deleted');
    }
  },
  'slot-pick': async ({ day, slot }) => {
    const menu = activeMenu();
    const dishes = [...store.t.dishes].sort((a, b) => (a.slot === slot ? -1 : 0) - (b.slot === slot ? -1 : 0) || a.name.localeCompare(b.name));
    const cur = menuGrid(menu)[+day][slot];
    const opts = [
      { id: '__new', emoji: '➕', label: 'Create a new meal' },
      ...(cur ? [{ id: '__clear', emoji: '🚫', label: 'Remove meal from this slot' }] : []),
      ...dishes.map((d) => ({ id: d.id, emoji: d.emoji || '🍲', label: d.name, sub: SLOTS.find((s) => s.id === d.slot)?.label || '', right: money(dishCost(d)) })),
    ];
    const c = await pickSheet(`${DAYS[+day]} · ${SLOTS.find((s) => s.id === slot).label}`, opts, { search: dishes.length > 6 });
    if (!c) return;
    if (c.id === '__new') return openDish(null, { slot, assign: { day: +day, slot } });
    store.commit(setSlot(menu, +day, slot, c.id === '__clear' ? null : c.id));
  },
  'day-copy': async ({ i }) => {
    const c = await pickSheet(`Copy ${DAYS[+i]} to…`, [...DAYS.map((d, k) => ({ k, label: d })).filter((x) => x.k !== +i), { k: 'all', label: 'Every other day' }]);
    if (!c) return;
    const menu = activeMenu();
    const src = menuGrid(menu)[+i];
    const ops = [];
    DAYS.forEach((_, k) => {
      if (k !== +i && (c.k === 'all' || c.k === k)) for (const s of SLOTS) ops.push(setSlot(menu, k, s.id, src[s.id]?.id));
    });
    await store.commit(ops);
    toast('Copied');
  },
  'day-clear': ({ i }) => store.commit(delWhere('menu_slots', { menu_id: activeMenu().id, day_of_week: +i })),
});

/* ================= Meals (dishes) ================= */
export function renderDishes() {
  const all = store.t.dishes;
  const grid = menuGrid(activeMenu());
  const timesThisWeek = (d) => grid.reduce((a, day) => a + SLOTS.filter((s) => day[s.id]?.id === d.id).length, 0);
  return `${pageHeader('Meals')}${mealsNav('dishes')}
    ${
      all.length
        ? dataTable('dishes', {
            rows: all,
            defaults: { sort: { key: 'cost', dir: 'asc' }, size: 25 },
            filters: [{ key: 'slot', label: 'Meal', options: [['', 'All meals'], ...SLOTS.map((s) => [s.id, `${s.emoji} ${s.label}`])], test: (d, v) => d.slot === v }],
            actions: `<button class="btn small primary" data-act="dish-new">${icon('plus', 16)} New</button>`,
            columns: [
              { key: 'name', label: 'Meal', value: (d) => d.name, render: (d) => `<button class="link-cell" data-act="dish-edit" data-id="${d.id}">${d.emoji || '🍲'} ${esc(d.name)}</button>`, cls: 'c-name' },
              { key: 'slot', label: 'For', value: (d) => SLOTS.findIndex((s) => s.id === d.slot), render: (d) => SLOTS.find((s) => s.id === d.slot)?.label || '', csv: (d) => d.slot },
              { key: 'ings', label: 'Ingredients', value: (d) => dishIngredients(d.id).length, align: 'right' },
              { key: 'cost', label: 'Cost', value: (d) => dishCost(d), render: (d) => `<b>${money(dishCost(d), { bare: true })}</b>`, align: 'right' },
              { key: 'serv', label: 'Per serving', value: (d) => dishPerServing(d), render: (d) => money(dishPerServing(d), { bare: true }), align: 'right' },
              { key: 'week', label: 'This week', value: timesThisWeek, render: (d) => (timesThisWeek(d) ? `${timesThisWeek(d)}×` : '<span class="muted">–</span>'), align: 'right' },
            ],
          })
        : emptyState('🥘', 'No meals yet', 'Add the meals you usually cook with their ingredients and prices.', `<button class="btn primary" data-act="dish-new">${icon('plus')} New meal</button>`)
    }`;
}

function ingRow(ing = {}) {
  return `<div class="ing-row">
    <input value="${esc(ing.name || '')}" placeholder="Ingredient" list="dl-ing" autocomplete="off" class="ing-name" aria-label="Ingredient">
    <input value="${ing.quantity ?? 1}" inputmode="decimal" class="ing-qty" aria-label="Quantity">
    <input value="${esc(ing.unit || '')}" placeholder="unit" class="ing-unit" aria-label="Unit">
    <input value="${ing.unit_price ?? ''}" inputmode="decimal" placeholder="price/unit" class="ing-price" aria-label="Price per unit">
    <button type="button" class="icon-btn small" data-rm aria-label="Remove">${icon('x', 16)}</button>
  </div>`;
}

function readIngs(form) {
  return [...form.querySelectorAll('.ing-row')]
    .map((r) => ({
      name: r.querySelector('.ing-name').value.trim(),
      quantity: num(r.querySelector('.ing-qty').value, 1),
      unit: r.querySelector('.ing-unit').value.trim() || null,
      unit_price: num(r.querySelector('.ing-price').value),
    }))
    .filter((i) => i.name);
}

export function openDish(dish, opts = {}) {
  const isNew = !dish;
  const cur = dish || { name: '', emoji: '🍲', slot: opts.slot || 'lunch', servings: Math.max(1, num(store.settings.household, 1)), extra_cost: 0, notes: '' };
  const ings = dish ? dishIngredients(dish.id) : [];
  const oldPrices = Object.fromEntries(ings.map((i) => [normName(i.name), num(i.unit_price)]));
  const names = [...priceGroups().values()].map((g) => `<option value="${esc(g.name)}">`).join('');
  const { form } = sheet({
    title: isNew ? 'New meal' : cur.name,
    wide: true,
    body: `
      ${field('Name', input('name', cur.name, 'required placeholder="e.g. Ugali and sukuma"'))}
      ${field('Icon', emojiPicker('emoji', cur.emoji, FOOD))}
      <div class="grid2">${field('Usually for', select('slot', SLOTS.map((s) => [s.id, `${s.emoji} ${s.label}`]), cur.slot))}
      ${field('Serves', input('servings', cur.servings ?? 1, 'inputmode="numeric"'))}</div>
      <div class="field"><span class="field-label">Ingredients <small class="muted">qty × price per unit</small></span>
        <div class="ing-head"><span>Item</span><span>Qty</span><span>Unit</span><span>Price</span><span></span></div>
        <div class="ings">${(ings.length ? ings : [{}]).map(ingRow).join('')}</div>
        <datalist id="dl-ing">${names}</datalist>
        <button type="button" class="btn ghost small mt-s" data-add-ing>${icon('plus', 16)} Ingredient</button>
      </div>
      ${field('Other costs (fuel, gas, transport…)', moneyInput('extra_cost', cur.extra_cost || ''))}
      <div class="preview-box"><small>Meal cost</small><b class="dish-est">${money(dishCost(dish))}</b><small class="muted dish-serv"></small></div>
      ${isNew ? '' : `<label class="check-row"><input type="checkbox" name="everywhere" checked><span>If an ingredient's price changed, update it in other meals and plans too</span></label>`}
      ${field('Notes or recipe', `<textarea name="notes" rows="3">${esc(cur.notes || '')}</textarea>`)}`,
    submit: isNew ? 'Save meal' : 'Save',
    danger: !isNew,
    onDanger: async () => {
      if (!(await confirmSheet('Delete meal?', `"${cur.name}" will also be removed from your weekly menus.`))) return false;
      await store.commit(del('dishes', dish.id));
      toast('Meal deleted');
      return true;
    },
    onSubmit: async (d, f) => {
      if (!d.name?.trim()) return false;
      const list = readIngs(f);
      const data = { name: d.name.trim(), emoji: d.emoji || '🍲', slot: d.slot, servings: Math.max(1, num(d.servings, 1)), extra_cost: num(d.extra_cost), notes: d.notes || null };
      const ops = [];
      let ref;
      if (isNew) {
        ops.push(ins('dishes', data));
        ref = '@0';
      } else {
        ops.push(upd('dishes', dish.id, data), delWhere('dish_ingredients', { dish_id: dish.id }));
        ref = dish.id;
      }
      for (const i of list) ops.push(ins('dish_ingredients', { ...i, dish_id: ref }));
      if (d.everywhere)
        for (const i of list) {
          const k = normName(i.name);
          if (k in oldPrices && oldPrices[k] !== i.unit_price)
            for (const u of priceUsages(k)) if (!(u.table === 'dish_ingredients' && u.row.dish_id === dish.id)) ops.push(upd(u.table, u.row.id, { unit_price: i.unit_price, name: u.row.name }));
        }
      const ids = await store.commit(ops);
      if (opts.assign && ids?.[0]) await store.commit(setSlot(activeMenu(), opts.assign.day, opts.assign.slot, ids[0]));
      toast(isNew ? 'Meal saved' : 'Saved');
    },
  });

  const recalc = () => {
    const list = readIngs(form);
    const total = sum(list, (i) => i.quantity * i.unit_price) + num(form.extra_cost.value);
    const serv = Math.max(1, num(form.servings.value, 1));
    form.querySelector('.dish-est').textContent = money(total);
    form.querySelector('.dish-serv').textContent = serv > 1 ? `${money(total / serv)} per serving` : '';
  };
  form.addEventListener('input', recalc);
  form.querySelector('[data-add-ing]').onclick = () => {
    form.querySelector('.ings').insertAdjacentHTML('beforeend', ingRow({}));
    form.querySelector('.ings .ing-row:last-child .ing-name').focus();
  };
  form.querySelector('.ings').addEventListener('click', (e) => {
    if (e.target.closest('[data-rm]')) {
      e.target.closest('.ing-row').remove();
      recalc();
    }
  });
  // Pre-fill price and unit from what you paid last time.
  form.querySelector('.ings').addEventListener('change', (e) => {
    if (!e.target.classList.contains('ing-name')) return;
    const k = normName(e.target.value);
    const row = e.target.closest('.ing-row');
    const g = priceGroups().get(k);
    const prevIng = store.t.dish_ingredients.find((i) => normName(i.name) === k);
    if (g && !row.querySelector('.ing-price').value) row.querySelector('.ing-price').value = g.history[g.history.length - 1].price;
    if (prevIng?.unit && !row.querySelector('.ing-unit').value) row.querySelector('.ing-unit').value = prevIng.unit;
    recalc();
  });
  recalc();
}

on({
  'dish-new': () => openDish(null),
  'dish-edit': ({ id }) => openDish(dishById(id)),
});

/* ================= Shopping list ================= */
export function renderShopping() {
  const menu = activeMenu();
  if (!menu) return `${pageHeader('Meals')}${mealsNav('shop')}${emptyState('🛒', 'No menu yet', 'Plan a week first.')}`;
  const list = shoppingList(menu);
  const checked = new Set(store.t.shopping_checks.filter((c) => c.menu_id === menu.id).map((c) => c.item_key));
  const total = sum(list, (i) => i.cost);
  const got = list.filter((i) => checked.has(i.key));
  const fmtQty = (q) => String(Math.round(q * 100) / 100);
  return `${pageHeader('Meals')}${mealsNav('shop')}
    <section class="card hero meals-hero">
      <small class="eyebrow">For "${esc(menu.name)}"</small>
      <div class="hero-stats"><div><small>Week's ingredients</small><b>${money(total)}</b></div><div><small>In basket</small><b>${money(sum(got, (i) => i.cost))}</b></div><div><small>Items</small><b>${got.length}/${list.length}</b></div></div>
    </section>
    ${
      list.length
        ? `<div class="list">${list
            .map((i) => {
              const on_ = checked.has(i.key);
              return `<div class="item month-item ${on_ ? 'paid' : ''}">
          <button class="check ${on_ ? 'on' : ''}" data-act="shop-toggle" data-k="${esc(i.key)}" aria-label="Got it">${icon('check', 16)}</button>
          <span class="grow"><b>${esc(i.name)}</b><small>${fmtQty(i.qty)} ${esc(i.unit)} · used in ${i.uses} meal${i.uses > 1 ? 's' : ''}</small></span>
          <b class="amount">${money(i.cost)}</b></div>`;
            })
            .join('')}</div>
      <div class="row gap-s mt"><button class="btn ghost grow" data-act="shop-reset">${icon('refresh', 18)} Untick all</button>
      <button class="btn ghost grow" data-act="shop-pdf">${icon('file', 18)} PDF</button></div>
      <p class="muted small center">Quantities are summed across the week. Round up to pack sizes when you shop.</p>`
        : emptyState('🛒', 'Nothing to buy', 'Add meals with ingredients to your week.')
    }`;
}

on({
  'shop-toggle': ({ k }) => {
    const menu = activeMenu();
    const row = store.t.shopping_checks.find((c) => c.menu_id === menu.id && c.item_key === k);
    if (row) store.commit(del('shopping_checks', row.id));
    else {
      store.t.shopping_checks.push({ id: -Date.now(), menu_id: menu.id, item_key: k }); // instant tick; replaced on reload
      store.commit(upsert('shopping_checks', { menu_id: menu.id, item_key: k }));
    }
  },
  'shop-reset': () => store.commit(delWhere('shopping_checks', { menu_id: activeMenu().id })),
  'shop-pdf': () => exportReport({ sections: ['meals'] }),
});
