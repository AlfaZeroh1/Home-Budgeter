// Price tracker: every price ever entered (logged by the server), trends and history.
import { store, ins, upd, del } from '../store.js';
import { esc, money, num, pct, fmtDate, todayISO, normName } from '../utils.js';
import { icon } from '../icons.js';
import { on, sheet, toast, confirmSheet, field, input, moneyInput, sparkline, lineChart, emptyState, pageHeader } from '../ui.js';
import { priceGroups, priceTrend, priceUsages } from '../model.js';
import { budgetNav } from './common.js';
import { dataTable } from '../datatable.js';

export function renderPrices() {
  const groups = [...priceGroups().values()].map((g) => ({ ...g, t: priceTrend(g) }));
  const up = groups.filter((g) => g.t.ratio > 0.001).length;
  const down = groups.filter((g) => g.t.ratio < -0.001).length;
  const last = (g) => g.history[g.history.length - 1];
  return `${pageHeader('Budget')}${budgetNav('prices')}
    <div class="stat-row">
      <div class="stat"><small>Tracked</small><b>${groups.length}</b></div>
      <div class="stat"><small>Went up</small><b class="neg">${up} ${icon('up', 16)}</b></div>
      <div class="stat"><small>Went down</small><b class="pos">${down} ${icon('downTrend', 16)}</b></div>
    </div>
    ${
      groups.length
        ? dataTable('prices', {
            rows: groups,
            defaults: { sort: { key: 'change', dir: 'desc' }, size: 25 },
            filters: [{ key: 'trend', label: 'Trend', options: [['', 'All'], ['up', 'Went up'], ['down', 'Went down'], ['flat', 'No change']], test: (g, v) => (v === 'up' ? g.t.ratio > 0 : v === 'down' ? g.t.ratio < 0 : !g.t.ratio) }],
            actions: `<button class="btn small primary" data-act="price-new">${icon('plus', 16)} Log</button>`,
            columns: [
              { key: 'name', label: 'Item', value: (g) => g.name, render: (g) => `<a class="link-cell" href="#/prices/${encodeURIComponent(g.key)}">${esc(g.name)}</a>`, cls: 'c-name' },
              { key: 'trend', label: 'Trend', sortable: false, render: (g) => sparkline(g.history.map((h) => h.price), { w: 64, h: 22 }) },
              { key: 'first', label: 'First', value: (g) => num(g.t.first), render: (g) => money(g.t.first, { bare: true }), align: 'right' },
              { key: 'latest', label: 'Latest', value: (g) => num(last(g).price), render: (g) => `<b>${money(last(g).price, { bare: true })}</b>`, align: 'right' },
              { key: 'change', label: 'Change', value: (g) => g.t.ratio, render: (g) => (g.t.ratio ? `<span class="${g.t.ratio > 0 ? 'neg' : 'pos'}">${g.t.ratio > 0 ? '▲' : '▼'} ${pct(Math.abs(g.t.ratio), 1)}</span>` : '<span class="muted">—</span>'), align: 'right', csv: (g) => (g.t.ratio * 100).toFixed(1) + '%' },
              { key: 'n', label: 'Records', value: (g) => g.history.length, align: 'right' },
              { key: 'date', label: 'Updated', value: (g) => last(g).recorded_on, render: (g) => fmtDate(last(g).recorded_on, { day: 'numeric', month: 'short' }) },
            ],
          })
        : emptyState('🏷️', 'No prices yet', 'Prices are logged automatically whenever you add or change a price anywhere in the app.')
    }`;
}

export function renderPriceDetail({ key }) {
  key = decodeURIComponent(key);
  const g = priceGroups().get(key);
  if (!g) return `${pageHeader('Price', { back: '#/prices' })}${emptyState('🤷', 'Not found', 'No price records for this item.')}`;
  const t = priceTrend(g);
  const uses = priceUsages(key);
  const hist = [...g.history].reverse();
  return `${pageHeader(esc(g.name), { back: '#/prices' })}
    <section class="card">
      <div class="row between">
        <div><small class="muted">Latest</small><div class="big">${money(g.history[g.history.length - 1].price)}</div></div>
        ${t.ratio ? `<div class="right"><small class="muted">Since ${fmtDate(t.since)}</small><div class="big ${t.ratio > 0 ? 'neg' : 'pos'}">${t.ratio > 0 ? '+' : ''}${pct(t.ratio, 1)}</div></div>` : ''}
      </div>
      ${lineChart(g.history.map((h) => ({ date: h.recorded_on, price: h.price })))}
    </section>
    <button class="btn primary block" data-act="price-log" data-key="${esc(key)}">${icon('tag', 18)} Log new price</button>
    <section class="section"><h2 class="section-title">History</h2>
      <div class="list">${hist
        .map((h, i) => {
          const prev = hist[i + 1];
          const r = prev && num(prev.price) ? (num(h.price) - num(prev.price)) / num(prev.price) : 0;
          return `<div class="item"><span class="grow"><b>${money(h.price)}</b><small>${fmtDate(h.recorded_on)}${h.source ? ' · ' + esc(h.source.replace('_', ' ')) : ''}${h.note ? ' · ' + esc(h.note) : ''}</small></span>
          ${prev ? (r ? `<small class="${r > 0 ? 'neg' : 'pos'}">${r > 0 ? '▲' : '▼'} ${pct(Math.abs(r))}</small>` : '') : '<small class="muted">first</small>'}
          <button class="icon-btn small" data-act="price-del" data-id="${h.id}" aria-label="Delete record">${icon('trash', 16)}</button></div>`;
        })
        .join('')}</div></section>
    <section class="section"><h2 class="section-title">Used in</h2>
      ${uses.length ? `<div class="list">${uses.map((u) => `<div class="item"><span class="item-emoji">${{ plan_items: '💰', products: '🎯', dish_ingredients: '🍲', month_items: '🗓️' }[u.table]}</span><span class="grow"><b>${esc(u.where)}</b><small>${u.table.replace('_', ' ')}</small></span><b>${money(u.row.unit_price)}</b></div>`).join('')}</div>` : '<p class="muted small">Not used in any plan, goal, meal or this month right now.</p>'}
    </section>`;
}

function logPriceSheet(name, key) {
  const uses = key ? priceUsages(key) : [];
  sheet({
    title: name ? `New price · ${name}` : 'Log a price',
    body: `${name ? '' : field('Item', input('name', '', 'required placeholder="e.g. Unga 2kg"'))}
      <div class="grid2">${field('Price', moneyInput('price', '', 'required'))}${field('Date', input('date', todayISO(), 'type="date"'))}</div>
      ${field('Note', input('note', '', 'placeholder="Shop, offer, brand…"'))}
      ${uses.length ? `<label class="check-row"><input type="checkbox" name="everywhere" checked><span>Also update the price in ${uses.length} place${uses.length > 1 ? 's' : ''} where it's used</span></label>` : ''}`,
    submit: 'Log price',
    onSubmit: async (d) => {
      const itemName = name || d.name.trim();
      if (!itemName || !(num(d.price) > 0)) return false;
      const ops = [ins('price_history', { item_name: itemName, price: num(d.price), recorded_on: d.date || todayISO(), source: 'manual', note: d.note || null })];
      if (d.everywhere) for (const u of uses) ops.push(upd(u.table, u.row.id, { unit_price: num(d.price), name: u.row.name }));
      await store.commit(ops);
      toast('Price logged');
      if (!name) location.hash = `#/prices/${encodeURIComponent(normName(itemName))}`;
    },
  });
}

on({
  'price-new': () => logPriceSheet(),
  'price-log': ({ key }) => logPriceSheet(priceGroups().get(key)?.name, key),
  'price-del': async ({ id }) => {
    if (!(await confirmSheet('Delete this record?', 'It will be removed from the price history.'))) return;
    store.commit(del('price_history', id));
  },
});
