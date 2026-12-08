// Weekly meal planner: dishes with ingredient costs, a 7-day menu, daily costs and a shopping list.
import { store } from '../store.js';
import { esc, money, num, uid, compact, normName, deepClone } from '../utils.js';
import { icon } from '../icons.js';
import { on, sheet, toast, confirmSheet, field, input, moneyInput, select, columns, emptyState, pageHeader, pickSheet, emojiPicker } from '../ui.js';
import {
  SLOTS, DAYS, dishCost, dishPerServing, dishById, activeMenu, emptyMenu, dayCost, menuWeekCost, menuMonthCost, shoppingList, ingCost,
  recordPrice, activePlan, priceUsages, applyPriceEverywhere,
} from '../model.js';
import { mealInsights } from '../insights.js';
import { insightsBlock, subnav } from './common.js';
import { exportReport } from '../report.js';

const FOOD = ['🍳', '☕', '🥣', '🍞', '🥞', '🍚', '🍛', '🍲', '🥘', '🍝', '🍜', '🥗', '🥬', '🫘', '🫓', '🌮', '🍗', '🍖', '🐟', '🥚', '🍌', '🍎', '🥑', '🍠', '🌽', '🥔', '🍕', '🍔', '🥤', '🍰'];
const mealsNav = (c) => subnav([['#/meals', 'Week', 'week'], ['#/meals/dishes', 'Meals', 'dishes'], ['#/meals/shopping', 'Shopping list', 'shop']], c);

const todayIdx = () => (new Date().getDay() + 6) % 7;
let selDay = todayIdx();

/* ================= Week ================= */
export function renderWeek() {
  const s = store.state;
  let menu = activeMenu();
  if (!menu) {
    return `${pageHeader('Meals')}${mealsNav('week')}${emptyState('🍽️', 'Plan your week', 'Create a weekly menu and see what each day costs.', `<button class="btn primary" data-act="menu-new">${icon('plus')} New menu</button>`)}`;
  }
  const week = menuWeekCost(menu);
  const month = menuMonthCost(menu);
  const people = Math.max(1, num(s.settings.household, 1));
  const day = menu.days[selDay];
  const cols = menu.days.map((d, i) => ({ label: DAYS[i].slice(0, 3), full: DAYS[i], value: dayCost(d) }));

  const chips = s.meals.menus
    .map((m) => `<button class="chip ${m.id === menu.id ? 'on' : ''}" data-act="menu-select" data-id="${m.id}">🗓️ ${esc(m.name)}</button>`)
    .join('');

  const slotTile = (slot) => {
    const d = dishById(day[slot.id]);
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
        <div><small>Per month</small><b>${money(month)}</b></div>
      </div>
      <small class="hero-foot">≈ ${money(week / 7 / people)} per person per day · ${people} ${people > 1 ? 'people' : 'person'}</small>
    </section>
    <section class="card">
      <h3 class="card-title">Cost per day</h3>
      ${columns(cols, { height: 90, highlight: todayIdx() })}
    </section>
    <div class="day-tabs scroll-x">${menu.days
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
        <tbody>${menu.days
          .map(
            (d, i) => `<tr class="${i === selDay ? 'sel' : ''}" data-act="day-select" data-i="${i}"><td><b>${DAYS[i].slice(0, 3)}</b></td>${SLOTS.map((sl) => {
              const dish = dishById(d[sl.id]);
              return `<td>${dish ? `<span title="${esc(dish.name)}">${dish.emoji || '🍲'}</span><small>${compact(dishCost(dish))}</small>` : '<span class="muted">·</span>'}</td>`;
            }).join('')}<td><b>${compact(dayCost(d))}</b></td></tr>`
          )
          .join('')}</tbody></table></div>
    </section>
    ${insightsBlock(mealInsights(menu))}
    <div class="stack-s">
      <a class="btn ghost block" href="#/meals/shopping">${icon('cart', 18)} Shopping list for this week</a>
      <button class="btn ghost block" data-act="menu-to-budget">${icon('wallet', 18)} Add meal cost to my budget plan</button>
    </div>`;
}

on({
  'day-select': ({ i }) => {
    selDay = +i;
    store.update(() => {});
  },
  'menu-select': ({ id }) => store.update((s) => (s.meals.activeMenuId = id)),
  'menu-new': async () => {
    const s = store.state;
    const opts = [{ id: 'blank', emoji: '📄', label: 'Empty week' }, ...s.meals.menus.map((m) => ({ id: m.id, emoji: '🧬', label: `Clone "${m.name}"`, sub: money(menuWeekCost(m)) + ' / week' }))];
    const c = opts.length > 1 ? await pickSheet('New weekly menu', opts) : opts[0];
    if (!c) return;
    sheet({
      title: 'Name your menu',
      body: field('Name', input('name', c.id === 'blank' ? 'My week' : 'Budget week', 'required autofocus'), 'e.g. "Budget week", "Normal week", "Festive week"'),
      submit: 'Create',
      onSubmit: (d) =>
        store.update((s) => {
          const m = c.id === 'blank' ? emptyMenu(d.name) : { ...deepClone(s.meals.menus.find((x) => x.id === c.id)), id: uid(), name: d.name, shop: {} };
          s.meals.menus.push(m);
          s.meals.activeMenuId = m.id;
        }),
    });
  },
  'menu-menu': async () => {
    const menu = activeMenu();
    const o = await pickSheet(menu.name, [
      { k: 'rename', emoji: '✏️', label: 'Rename' },
      { k: 'pdf', emoji: '📄', label: 'Export week to PDF', sub: 'Menu, daily costs and shopping list' },
      { k: 'budget', emoji: '💰', label: 'Add meal cost to budget plan' },
      { k: 'clear', emoji: '🧹', label: 'Clear whole week' },
      { k: 'delete', emoji: '🗑️', label: 'Delete menu' },
    ]);
    if (!o) return;
    if (o.k === 'rename')
      sheet({ title: 'Rename menu', body: field('Name', input('name', menu.name, 'required autofocus')), onSubmit: (d) => store.update(() => (menu.name = d.name)) });
    if (o.k === 'pdf') exportReport({ sections: ['meals'] });
    if (o.k === 'budget') addMealsToBudget();
    if (o.k === 'clear' && (await confirmSheet('Clear week?', 'All meal slots will be emptied.', { ok: 'Clear' })))
      store.update(() => (menu.days = emptyMenu().days), { undo: true });
    if (o.k === 'delete' && (await confirmSheet('Delete menu?', `"${menu.name}" will be removed. Your saved meals stay.`))) {
      store.update((s) => {
        s.meals.menus = s.meals.menus.filter((m) => m.id !== menu.id);
        s.meals.activeMenuId = s.meals.menus[0]?.id || null;
      }, { undo: true });
      toast('Menu deleted', { undo: () => store.undo() });
    }
  },
  'menu-to-budget': () => addMealsToBudget(),
  'slot-pick': async ({ day, slot }) => {
    const dishes = [...store.state.meals.dishes].sort((a, b) => (a.slot === slot ? -1 : 0) - (b.slot === slot ? -1 : 0) || a.name.localeCompare(b.name));
    const cur = activeMenu().days[+day][slot];
    const opts = [
      { id: '__new', emoji: '➕', label: 'Create a new meal' },
      ...(cur ? [{ id: '__clear', emoji: '🚫', label: 'Remove meal from this slot' }] : []),
      ...dishes.map((d) => ({ id: d.id, emoji: d.emoji || '🍲', label: d.name, sub: SLOTS.find((s) => s.id === d.slot)?.label || '', right: money(dishCost(d)) })),
    ];
    const c = await pickSheet(`${DAYS[+day]} · ${SLOTS.find((s) => s.id === slot).label}`, opts, { search: dishes.length > 6 });
    if (!c) return;
    if (c.id === '__new') return openDish(null, { slot, assign: { day: +day, slot } });
    store.update(() => (activeMenu().days[+day][slot] = c.id === '__clear' ? null : c.id));
  },
  'day-copy': async ({ i }) => {
    const c = await pickSheet(`Copy ${DAYS[+i]} to…`, [...DAYS.map((d, k) => ({ k, label: d })).filter((x) => x.k !== +i), { k: 'all', label: 'Every other day' }]);
    if (!c) return;
    store.update(() => {
      const m = activeMenu();
      const src = { ...m.days[+i] };
      m.days.forEach((d, k) => {
        if (k !== +i && (c.k === 'all' || c.k === k)) m.days[k] = { ...src };
      });
    }, { undo: true });
    toast('Copied', { undo: () => store.undo() });
  },
  'day-clear': ({ i }) => store.update(() => (activeMenu().days[+i] = { breakfast: null, lunch: null, snack: null, dinner: null }), { undo: true }),
});

function addMealsToBudget() {
  const plan = activePlan();
  const menu = activeMenu();
  if (!plan) return toast('Create a budget plan first');
  const name = `Meals: ${menu.name}`;
  store.update(() => {
    let it = plan.items.find((i) => i.mealMenuId === menu.id);
    if (!it) plan.items.push((it = { id: uid(), mealMenuId: menu.id, category: 'Food', kind: 'need', qty: 1, freq: 'weekly', notes: 'Synced from meal planner' }));
    Object.assign(it, { name, price: Math.round(menuWeekCost(menu)) });
  });
  toast(`Added ${money(menuWeekCost(menu))}/week to "${plan.name}"`);
}

/* ================= Dishes ================= */
let dishQuery = '';
export function renderDishes() {
  const all = store.state.meals.dishes;
  const q = dishQuery.toLowerCase();
  const list = all.filter((d) => !q || d.name.toLowerCase().includes(q));
  const bySlot = SLOTS.map((s) => ({ s, items: list.filter((d) => d.slot === s.id).sort((a, b) => dishCost(a) - dishCost(b)) })).filter((g) => g.items.length);
  return `${pageHeader('Meals')}${mealsNav('dishes')}
    <div class="search">${icon('search', 18)}<input type="search" placeholder="Search meals…" value="${esc(dishQuery)}" data-input="dish-search"></div>
    ${
      bySlot.length
        ? bySlot
            .map(
              ({ s, items }) => `<section class="section"><h2 class="section-title">${s.emoji} ${s.label} <small class="muted">${items.length}</small></h2>
          <div class="dish-grid">${items
            .map(
              (d) => `<button class="dish-card" data-act="dish-edit" data-id="${d.id}">
            <span class="dish-emoji">${d.emoji || '🍲'}</span><b>${esc(d.name)}</b>
            <small>${d.ingredients.length} ingredient${d.ingredients.length === 1 ? '' : 's'}</small>
            <span class="dish-cost">${money(dishCost(d))}</span>
            ${num(d.servings, 1) > 1 ? `<small class="muted">${money(dishPerServing(d))} / serving</small>` : ''}</button>`
            )
            .join('')}</div></section>`
            )
            .join('')
        : emptyState('🥘', 'No meals yet', 'Add the meals you usually cook with their ingredients and costs.')
    }
    <button class="fab" data-act="dish-new" aria-label="New meal">${icon('plus', 26)}</button>`;
}

function ingRow(ing = {}) {
  return `<div class="ing-row" data-ing="${ing.id || uid()}">
    <input name="ing_name" value="${esc(ing.name || '')}" placeholder="Ingredient" list="price-names-ing" autocomplete="off" class="ing-name">
    <input name="ing_qty" value="${ing.qty ?? 1}" inputmode="decimal" class="ing-qty" aria-label="Quantity">
    <input name="ing_unit" value="${esc(ing.unit || '')}" placeholder="unit" class="ing-unit" aria-label="Unit">
    <input name="ing_price" value="${ing.price ?? ''}" inputmode="decimal" placeholder="price/unit" class="ing-price" aria-label="Price per unit">
    <button type="button" class="icon-btn small" data-rm aria-label="Remove">${icon('x', 16)}</button>
  </div>`;
}

function openDish(dish, opts = {}) {
  const isNew = !dish;
  dish ||= { name: '', emoji: '🍲', slot: opts.slot || 'lunch', servings: Math.max(1, num(store.state.settings.household, 1)), ingredients: [], extraCost: 0, notes: '' };
  const names = Object.values(store.state.prices).map((p) => `<option value="${esc(p.name)}">`).join('');
  const oldPrices = Object.fromEntries(dish.ingredients.map((i) => [normName(i.name), num(i.price)]));
  const { form } = sheet({
    title: isNew ? 'New meal' : dish.name,
    wide: true,
    body: `
      ${field('Name', input('name', dish.name, 'required placeholder="e.g. Ugali & sukuma"'))}
      ${field('Icon', emojiPicker('emoji', dish.emoji, FOOD))}
      <div class="grid2">${field('Usually for', select('slot', SLOTS.map((s) => [s.id, `${s.emoji} ${s.label}`]), dish.slot))}
      ${field('Serves', input('servings', dish.servings ?? 1, 'inputmode="numeric"'))}</div>
      <div class="field"><span class="field-label">Ingredients <small class="muted">qty × price per unit</small></span>
        <div class="ing-head"><span>Item</span><span>Qty</span><span>Unit</span><span>Price</span><span></span></div>
        <div class="ings">${(dish.ingredients.length ? dish.ingredients : [{}]).map(ingRow).join('')}</div>
        <datalist id="price-names-ing">${names}</datalist>
        <button type="button" class="btn ghost small mt-s" data-add-ing>${icon('plus', 16)} Ingredient</button>
      </div>
      ${field('Other costs (fuel, gas, transport…)', moneyInput('extraCost', dish.extraCost || ''))}
      <div class="preview-box"><small>Meal cost</small><b class="dish-est">${money(dishCost(dish))}</b><small class="muted dish-serv"></small></div>
      <label class="check-row"><input type="checkbox" name="everywhere" checked><span>If an ingredient's price changed, update it in other meals & plans too</span></label>
      ${field('Notes / recipe', `<textarea name="notes" rows="3">${esc(dish.notes || '')}</textarea>`)}`,
    submit: isNew ? 'Save meal' : 'Save',
    danger: !isNew,
    onDanger: async () => {
      if (!(await confirmSheet('Delete meal?', `"${dish.name}" will also be removed from your weekly menus.`))) return false;
      store.update((s) => {
        s.meals.dishes = s.meals.dishes.filter((d) => d.id !== dish.id);
        for (const m of s.meals.menus) for (const d of m.days) for (const k in d) if (d[k] === dish.id) d[k] = null;
      }, { undo: true });
      toast('Meal deleted', { undo: () => store.undo() });
      if (location.hash.startsWith('#/meals/dish/')) location.hash = '#/meals/dishes';
      return true;
    },
    onSubmit: (d, f) => {
      if (!d.name?.trim()) return false;
      const ings = readIngs(f);
      store.update((s) => {
        const rec = isNew ? { id: uid() } : dish;
        Object.assign(rec, { name: d.name.trim(), emoji: d.emoji || '🍲', slot: d.slot, servings: num(d.servings, 1), extraCost: num(d.extraCost), notes: d.notes, ingredients: ings });
        if (isNew) s.meals.dishes.push(rec);
        for (const ing of ings) {
          recordPrice(ing.name, ing.price, { unit: ing.unit, category: 'Groceries' });
          const k = normName(ing.name);
          if (d.everywhere && k in oldPrices && oldPrices[k] !== num(ing.price)) applyPriceEverywhere(k, ing.price);
        }
        if (opts.assign) activeMenu().days[opts.assign.day][opts.assign.slot] = rec.id;
      });
      toast(isNew ? 'Meal saved' : 'Saved');
    },
  });

  const recalc = () => {
    const tmp = { ingredients: readIngs(form), extraCost: num(form.extraCost.value), servings: num(form.servings.value, 1) };
    form.querySelector('.dish-est').textContent = money(dishCost(tmp));
    form.querySelector('.dish-serv').textContent = tmp.servings > 1 ? `${money(dishPerServing(tmp))} per serving` : '';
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
  // Pre-fill price/unit from the price book.
  form.querySelector('.ings').addEventListener('change', (e) => {
    if (!e.target.classList.contains('ing-name')) return;
    const p = store.state.prices[normName(e.target.value)];
    const row = e.target.closest('.ing-row');
    if (p) {
      if (!row.querySelector('.ing-price').value) row.querySelector('.ing-price').value = p.history.at(-1)?.price ?? '';
      if (!row.querySelector('.ing-unit').value) row.querySelector('.ing-unit').value = p.unit || '';
      recalc();
    }
  });
  recalc();
}

function readIngs(form) {
  return [...form.querySelectorAll('.ing-row')]
    .map((r) => ({
      id: r.dataset.ing,
      name: r.querySelector('.ing-name').value.trim(),
      qty: num(r.querySelector('.ing-qty').value, 1),
      unit: r.querySelector('.ing-unit').value.trim(),
      price: num(r.querySelector('.ing-price').value),
    }))
    .filter((i) => i.name);
}

on({
  'dish-new': () => openDish(null),
  'dish-edit': ({ id }) => openDish(dishById(id)),
  'dish-search': (d, el) => {
    dishQuery = el.value;
    store.update(() => {}, { keepFocus: 'dish-search' });
  },
});

/* ================= Shopping list ================= */
export function renderShopping() {
  const menu = activeMenu();
  if (!menu) return `${pageHeader('Meals')}${mealsNav('shop')}${emptyState('🛒', 'No menu yet', 'Plan a week first.')}`;
  const list = shoppingList(menu);
  menu.shop ||= {};
  const key = (i) => normName(i.name) + '|' + i.unit;
  const total = list.reduce((a, i) => a + i.cost, 0);
  const got = list.filter((i) => menu.shop[key(i)]);
  const gotCost = got.reduce((a, i) => a + i.cost, 0);
  const fmtQty = (q) => (Math.round(q * 100) / 100).toString();
  return `${pageHeader('Meals')}${mealsNav('shop')}
    <section class="card hero meals-hero">
      <small class="eyebrow">For "${esc(menu.name)}"</small>
      <div class="hero-stats"><div><small>Week's ingredients</small><b>${money(total)}</b></div><div><small>In basket</small><b>${money(gotCost)}</b></div><div><small>Items</small><b>${got.length}/${list.length}</b></div></div>
    </section>
    ${
      list.length
        ? `<div class="list">${list
            .map(
              (i) => `<div class="item month-item ${menu.shop[key(i)] ? 'paid' : ''}">
          <button class="check ${menu.shop[key(i)] ? 'on' : ''}" data-act="shop-toggle" data-k="${esc(key(i))}" aria-label="Got it">${icon('check', 16)}</button>
          <span class="grow"><b>${esc(i.name)}</b><small>${fmtQty(i.qty)} ${esc(i.unit)} · used in ${i.uses} meal${i.uses > 1 ? 's' : ''}</small></span>
          <b class="amount">${money(i.cost)}</b></div>`
            )
            .join('')}</div>
      <div class="row gap-s mt"><button class="btn ghost grow" data-act="shop-reset">${icon('refresh', 18)} Untick all</button>
      <button class="btn ghost grow" data-act="shop-pdf">${icon('file', 18)} PDF</button></div>
      <p class="muted small center">Quantities are summed across the week. Round up to pack sizes when you shop.</p>`
        : emptyState('🛒', 'Nothing to buy', 'Add meals with ingredients to your week.')
    }`;
}

on({
  'shop-toggle': ({ k }) =>
    store.update(() => {
      const m = activeMenu();
      m.shop ||= {};
      m.shop[k] = !m.shop[k];
    }),
  'shop-reset': () => store.update(() => (activeMenu().shop = {})),
  'shop-pdf': () => exportReport({ sections: ['meals'] }),
});

export { openDish };
