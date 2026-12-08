// Price book: every item/ingredient price you've entered, with history and trends.
import { store } from '../store.js';
import { esc, money, num, pct, fmtDate, todayISO, normName } from '../utils.js';
import { icon } from '../icons.js';
import { on, sheet, toast, confirmSheet, field, input, moneyInput, select, sparkline, lineChart, emptyState, pageHeader } from '../ui.js';
import { priceTrend, priceUsages, applyPriceEverywhere, recordPrice, CATEGORIES, catEmoji } from '../model.js';
import { budgetNav } from './common.js';

let query = '';
let sortBy = 'change';

export function renderPrices() {
  const entries = Object.entries(store.state.prices).map(([key, p]) => ({ key, p, t: priceTrend(p) }));
  const q = query.toLowerCase();
  const list = entries.filter((e) => !q || e.p.name.toLowerCase().includes(q));
  list.sort((a, b) =>
    sortBy === 'name' ? a.p.name.localeCompare(b.p.name) : sortBy === 'recent' ? (b.p.history.at(-1)?.date || '').localeCompare(a.p.history.at(-1)?.date || '') : Math.abs(b.t.ratio) - Math.abs(a.t.ratio)
  );
  const up = entries.filter((e) => e.t.ratio > 0.001).length;
  const down = entries.filter((e) => e.t.ratio < -0.001).length;

  return `${pageHeader('Budget')}${budgetNav('prices')}
    <div class="stat-row">
      <div class="stat"><small>Tracked</small><b>${entries.length}</b></div>
      <div class="stat"><small>Went up</small><b class="neg">${up} ${icon('up', 16)}</b></div>
      <div class="stat"><small>Went down</small><b class="pos">${down} ${icon('downTrend', 16)}</b></div>
    </div>
    <div class="row gap-s">
      <div class="search grow">${icon('search', 18)}<input type="search" placeholder="Search prices…" value="${esc(query)}" data-input="price-search"></div>
      <select class="mini-select" data-change="price-sort" aria-label="Sort">
        ${[['change', 'Biggest change'], ['recent', 'Recently updated'], ['name', 'A–Z']].map(([v, l]) => `<option value="${v}" ${v === sortBy ? 'selected' : ''}>${l}</option>`).join('')}
      </select>
    </div>
    ${
      list.length
        ? `<div class="list mt-s">${list
            .map(
              ({ key, p, t }) => `<a class="item" href="#/prices/${encodeURIComponent(key)}">
          <span class="item-emoji">${catEmoji(p.category)}</span>
          <span class="grow"><b>${esc(p.name)}</b><small>${p.history.length} record${p.history.length > 1 ? 's' : ''} · ${fmtDate(p.history.at(-1)?.date)}</small></span>
          ${sparkline(p.history.map((h) => h.price), { w: 64, h: 26 })}
          <span class="price-col"><b>${money(p.history.at(-1)?.price)}</b>${
            t.ratio ? `<small class="${t.ratio > 0 ? 'neg' : 'pos'}">${t.ratio > 0 ? '▲' : '▼'} ${pct(Math.abs(t.ratio))}</small>` : '<small class="muted">—</small>'
          }</span></a>`
            )
            .join('')}</div>`
        : emptyState('🏷️', query ? 'No matches' : 'No prices yet', 'Prices are logged automatically when you add or change items, ingredients and goal needs.')
    }
    <button class="fab" data-act="price-new" aria-label="Track a price">${icon('plus', 26)}</button>`;
}

export function renderPriceDetail({ key }) {
  key = decodeURIComponent(key);
  const p = store.state.prices[key];
  if (!p) return `${pageHeader('Price', { back: '#/prices' })}${emptyState('🤷', 'Not found', 'This price entry no longer exists.')}`;
  const t = priceTrend(p, 99999);
  const uses = priceUsages(key);
  const hist = [...p.history].map((h, i) => ({ ...h, i })).reverse();
  return `${pageHeader(esc(p.name), { back: '#/prices', sub: `${catEmoji(p.category)} ${esc(p.category || 'Uncategorised')}${p.unit ? ' · per ' + esc(p.unit) : ''}`, right: `<button class="icon-btn" data-act="price-meta" data-key="${esc(key)}" aria-label="Edit">${icon('edit')}</button>` })}
    <section class="card">
      <div class="row between">
        <div><small class="muted">Latest</small><div class="big">${money(p.history.at(-1)?.price)}</div></div>
        ${t.ratio ? `<div class="right"><small class="muted">Since ${fmtDate(p.history[0].date)}</small><div class="big ${t.ratio > 0 ? 'neg' : 'pos'}">${t.ratio > 0 ? '+' : ''}${pct(t.ratio, 1)}</div></div>` : ''}
      </div>
      ${lineChart(p.history)}
    </section>
    <button class="btn primary block" data-act="price-log" data-key="${esc(key)}">${icon('tag', 18)} Log new price</button>
    <section class="section">
      <h2 class="section-title">History</h2>
      <div class="list">${hist
        .map(
          (h, idx) => `<div class="item"><span class="grow"><b>${money(h.price)}</b><small>${fmtDate(h.date)}${h.note ? ' · ' + esc(h.note) : ''}</small></span>
          ${idx < hist.length - 1 ? (() => {
            const prev = hist[idx + 1].price;
            const r = prev ? (h.price - prev) / prev : 0;
            return r ? `<small class="${r > 0 ? 'neg' : 'pos'}">${r > 0 ? '▲' : '▼'} ${pct(Math.abs(r))}</small>` : '';
          })() : '<small class="muted">first</small>'}
          <button class="icon-btn small" data-act="price-del" data-key="${esc(key)}" data-i="${h.i}" aria-label="Delete record">${icon('trash', 16)}</button></div>`
        )
        .join('')}</div>
    </section>
    <section class="section">
      <h2 class="section-title">Used in</h2>
      ${
        uses.length
          ? `<div class="list">${uses
              .map((u) => `<div class="item"><span class="item-emoji">${u.kind === 'plan' ? '💰' : u.kind === 'dish' ? '🍲' : '🎯'}</span><span class="grow"><b>${esc(u.where)}</b><small>${u.kind === 'plan' ? 'Budget plan' : u.kind === 'dish' ? 'Meal' : 'Goal need'}</small></span><b>${money(u.ref.price)}</b></div>`)
              .join('')}</div>`
          : '<p class="muted small">Not used in any plan, meal or goal right now.</p>'
      }
    </section>
    <button class="btn ghost danger block" data-act="price-remove" data-key="${esc(key)}">${icon('trash', 18)} Stop tracking</button>`;
}

on({
  'price-search': (d, el) => {
    query = el.value;
    store.update(() => {}, { keepFocus: 'price-search' });
  },
  'price-sort': (d, el) => {
    sortBy = el.value;
    store.update(() => {});
  },
  'price-log': ({ key }) => {
    const p = store.state.prices[key];
    const uses = priceUsages(key);
    sheet({
      title: `New price · ${p.name}`,
      body: `<div class="grid2">${field('Price', moneyInput('price', '', 'required autofocus'))}${field('Date', input('date', todayISO(), 'type="date"'))}</div>
        ${field('Note', input('note', '', 'placeholder="Shop, offer, brand…"'))}
        ${uses.length ? `<label class="check-row"><input type="checkbox" name="everywhere" checked><span>Update the price in ${uses.length} place${uses.length > 1 ? 's' : ''} where it's used</span></label>` : ''}`,
      submit: 'Log price',
      onSubmit: (d) => {
        if (!(num(d.price) > 0)) return false;
        store.update(() => {
          p.history.push({ date: d.date || todayISO(), price: num(d.price), note: d.note || '' });
          p.history.sort((a, b) => a.date.localeCompare(b.date));
          if (d.everywhere) applyPriceEverywhere(key, num(d.price));
        });
        toast('Price logged');
      },
    });
  },
  'price-del': ({ key, i }) =>
    store.update((s) => {
      const p = s.prices[key];
      p.history.splice(+i, 1);
      if (!p.history.length) {
        delete s.prices[key];
        location.hash = '#/prices';
      }
    }, { undo: true }),
  'price-remove': async ({ key }) => {
    if (!(await confirmSheet('Stop tracking?', 'The price history will be deleted. Items using this name keep their current price.'))) return;
    store.update((s) => delete s.prices[key], { undo: true });
    location.hash = '#/prices';
    toast('Removed', { undo: () => store.undo() });
  },
  'price-meta': ({ key }) => {
    const p = store.state.prices[key];
    sheet({
      title: 'Edit tracked item',
      body: `${field('Name', input('name', p.name, 'required'))}
        <div class="grid2">${field('Category', select('category', ['', ...Object.keys(CATEGORIES)], p.category))}${field('Unit', input('unit', p.unit, 'placeholder="kg, pack, litre…"'))}</div>`,
      onSubmit: (d) =>
        store.update((s) => {
          p.name = d.name.trim();
          p.category = d.category;
          p.unit = d.unit;
          const nk = normName(p.name);
          if (nk !== key && !s.prices[nk]) {
            s.prices[nk] = p;
            delete s.prices[key];
            location.hash = `#/prices/${encodeURIComponent(nk)}`;
          }
        }),
    });
  },
  'price-new': () =>
    sheet({
      title: 'Track a price',
      body: `${field('Item', input('name', '', 'required autofocus placeholder="e.g. Maize flour 2kg"'))}
        <div class="grid2">${field('Price', moneyInput('price', '', 'required'))}${field('Unit', input('unit', '', 'placeholder="pack"'))}</div>
        ${field('Category', select('category', Object.keys(CATEGORIES), 'Groceries'))}`,
      submit: 'Start tracking',
      onSubmit: (d) => {
        if (!d.name.trim() || !(num(d.price) > 0)) return false;
        store.update(() => recordPrice(d.name, num(d.price), { unit: d.unit, category: d.category }));
        location.hash = `#/prices/${encodeURIComponent(normName(d.name))}`;
      },
    }),
});
