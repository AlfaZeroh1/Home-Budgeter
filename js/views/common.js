import { esc, normName } from '../utils.js';
import { icon } from '../icons.js';
import { store, ins } from '../store.js';
import { typesSorted, findTypeByName } from '../model.js';

export function insightCard(i) {
  const tag = i.href ? 'a' : i.act ? 'button' : 'div';
  const attrs = i.href ? `href="${i.href}"` : i.act ? `type="button" data-act="${i.act}" data-id="${esc(i.id || '')}"` : '';
  return `<${tag} class="insight tone-${i.tone}" ${attrs}>
    <span class="insight-emoji">${i.emoji}</span>
    <span class="grow"><b>${esc(i.title)}</b><small>${esc(i.text)}</small></span>
    ${i.href || i.act ? icon('right', 18, 'muted') : ''}</${tag}>`;
}

export function insightsBlock(list, title = 'Suggestions') {
  if (!list.length) return '';
  return `<section class="section"><h2 class="section-title">${icon('bulb', 18)} ${esc(title)}</h2>
    <div class="stack">${list.map(insightCard).join('')}</div></section>`;
}

export function subnav(items, current) {
  return `<nav class="subnav">${items.map(([href, label, key]) => `<a href="${href}" class="${key === current ? 'on' : ''}">${label}</a>`).join('')}</nav>`;
}

export const budgetNav = (cur) =>
  subnav(
    [
      ['#/budget', 'Plans', 'plans'],
      ['#/budget/month', 'Month', 'month'],
      ['#/budget/compare', 'Compare', 'compare'],
      ['#/prices', 'Prices', 'prices'],
    ],
    cur
  );

export const goalsNav = (cur) =>
  subnav(
    [
      ['#/goals', 'Goals', 'list'],
      ['#/goals/products', 'Products', 'products'],
      ['#/goals/roadmap', 'Roadmap', 'roadmap'],
    ],
    cur
  );

/** Text field with the existing types as suggestions (type a new one to create it). */
export function typeInput(typeId, name = 'type_name') {
  const cur = store.byId('types', typeId)?.name || '';
  return `<input name="${name}" value="${esc(cur)}" list="dl-types" autocomplete="off" placeholder="e.g. Monthly, Grocery, Savings">
    <datalist id="dl-types">${typesSorted().map((t) => `<option value="${esc(t.name)}">`).join('')}</datalist>`;
}

/** Turn a typed type name into a type id (or an insert op to prepend). */
export function resolveType(name, ops) {
  const n = String(name || '').trim();
  if (!n) return null;
  const t = findTypeByName(n);
  if (t) return t.id;
  const k = normName(n);
  const kind = /saving/.test(k) ? 'saving' : /credit|debt|loan/.test(k) ? 'debt' : 'need';
  const emoji = kind === 'saving' ? '🏦' : kind === 'debt' ? '💳' : /food|meal|grocer/.test(k) ? '🍲' : '🏷️';
  ops.push(ins('types', { name: n, kind, emoji }));
  return `@${ops.length - 1}`;
}

/** Datalist of every name used anywhere, for quick re-entry. */
export function nameList(id = 'dl-names') {
  const names = new Set();
  for (const t of ['plan_items', 'products', 'month_items']) store.t[t].forEach((r) => names.add(r.name));
  store.t.price_history.forEach((h) => names.add(h.item_name));
  return `<datalist id="${id}">${[...names].sort().map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`;
}

export function lastPrice(name) {
  const k = normName(name);
  const h = store.t.price_history.filter((x) => normName(x.item_name) === k).sort((a, b) => a.recorded_on.localeCompare(b.recorded_on) || a.id - b.id);
  return h.length ? h[h.length - 1].price : null;
}
