// Smart table: search, column sorting, filters, paging, totals, CSV, inline editing.
import { store, upd } from './store.js';
import { esc, money, num, download, itemsCsvEscape, todayISO } from './utils.js';
import { icon } from './icons.js';
import { on, toast } from './ui.js';

const states = {};
const st = (id, defaults = {}) => (states[id] ||= { sort: defaults.sort || null, q: '', filters: { ...(defaults.filters || {}) }, page: 0, size: defaults.size ?? 25 });

/**
 * columns: [{ key, label, value(row) → sort/search value, render(row) → html, total(rows) → number,
 *             align: 'right', cls, sortable (default true), csv(row) }]
 * filters: [{ key, label, options: [[value, label]…], test(row, value) → bool }]  ('' = all)
 */
export function dataTable(id, { columns, rows, filters = [], defaults = {}, empty = 'Nothing here yet', actions = '', rowClass, sizes = [10, 25, 50, 0] }) {
  const s = st(id, defaults);
  // Filter
  let list = rows.filter((r) => filters.every((f) => s.filters[f.key] == null || s.filters[f.key] === '' || f.test(r, s.filters[f.key])));
  if (s.q) {
    const q = s.q.toLowerCase();
    list = list.filter((r) => columns.some((c) => String(c.search ? c.search(r) : c.value ? c.value(r) : '').toLowerCase().includes(q)));
  }
  // Sort
  if (s.sort) {
    const col = columns.find((c) => c.key === s.sort.key);
    if (col?.value) {
      const dir = s.sort.dir === 'desc' ? -1 : 1;
      list = [...list].sort((a, b) => {
        const x = col.value(a);
        const y = col.value(b);
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), undefined, { numeric: true })) * dir;
      });
    }
  }
  const total = list.length;
  const size = s.size || total || 1;
  const pages = Math.max(1, Math.ceil(total / size));
  s.page = Math.min(s.page, pages - 1);
  const shown = s.size ? list.slice(s.page * size, s.page * size + size) : list;
  s.last = { columns, list };

  const head = columns
    .map((c) => {
      const sorted = s.sort?.key === c.key;
      const arrow = sorted ? (s.sort.dir === 'desc' ? '▼' : '▲') : '↕';
      return c.sortable === false || !c.value
        ? `<th class="${c.align === 'right' ? 'r' : ''} ${c.cls || ''}">${c.label}</th>`
        : `<th class="${c.align === 'right' ? 'r' : ''} ${c.cls || ''}"><button type="button" class="th-sort ${sorted ? 'on' : ''}" data-act="dt-sort" data-dt="${id}" data-key="${c.key}">${c.label}<i>${arrow}</i></button></th>`;
    })
    .join('');
  const body = shown.length
    ? shown.map((r) => `<tr class="${rowClass ? rowClass(r) : ''}">${columns.map((c) => `<td class="${c.align === 'right' ? 'r' : ''} ${c.cls || ''}">${c.render ? c.render(r) : esc(c.value?.(r) ?? '')}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${columns.length}" class="dt-empty">${esc(empty)}</td></tr>`;
  const hasTotals = columns.some((c) => c.total);
  const labelAt = Math.max(0, columns.findIndex((c) => (c.cls || '').includes('c-name')));
  const foot = hasTotals
    ? `<tfoot><tr>${columns.map((c, i) => `<td class="${c.align === 'right' ? 'r' : ''} ${c.cls || ''}">${c.total ? `<b>${money(c.total(list), { bare: true })}</b>` : i === labelAt ? `<b>Total</b> <small class="muted">${total} row${total === 1 ? '' : 's'}</small>` : ''}</td>`).join('')}</tr></tfoot>`
    : '';

  return `<div class="dt" id="dt-${id}">
    <div class="dt-tools">
      <div class="dt-row">
        <div class="search dt-search">${icon('search', 16)}<input type="search" placeholder="Search…" value="${esc(s.q)}" data-input="dt-search" data-dt="${id}" data-fk="dt-search-${id}"></div>
        ${actions}
      </div>
      ${filters.length ? `<div class="dt-filters scroll-x">${filters
        .map(
          (f) => `<select class="mini-select ${s.filters[f.key] ? 'on' : ''}" data-change="dt-filter" data-dt="${id}" data-key="${f.key}" data-resets="${(f.resets || []).join(',')}" aria-label="${esc(f.label)}">
          ${f.options.map(([v, l]) => `<option value="${esc(v)}" ${String(s.filters[f.key] ?? '') === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
        )
        .join('')}</div>` : ''}
    </div>
    <div class="dt-wrap"><table class="dt-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table></div>
    <div class="dt-foot">
      <span class="muted small">${total ? `${s.size ? s.page * size + 1 : 1}–${s.size ? Math.min(total, s.page * size + size) : total} of ${total}` : '0 rows'}</span>
      <span class="row gap-s">
        <select class="mini-select small" data-change="dt-size" data-dt="${id}" aria-label="Rows per page">${sizes.map((n) => `<option value="${n}" ${n === s.size ? 'selected' : ''}>${n || 'All'}</option>`).join('')}</select>
        <button type="button" class="icon-btn small" data-act="dt-page" data-dt="${id}" data-dir="-1" ${s.page <= 0 ? 'disabled' : ''} aria-label="Previous page">${icon('left', 16)}</button>
        <button type="button" class="icon-btn small" data-act="dt-page" data-dt="${id}" data-dir="1" ${s.page >= pages - 1 ? 'disabled' : ''} aria-label="Next page">${icon('right', 16)}</button>
        <button type="button" class="icon-btn small" data-act="dt-csv" data-dt="${id}" aria-label="Download CSV" title="Download CSV">${icon('download', 16)}</button>
      </span>
    </div>
  </div>`;
}

export const dtFilter = (id, key) => states[id]?.filters?.[key];
export function setDtFilter(id, key, value) {
  st(id).filters[key] = value;
  st(id).page = 0;
}

on({
  'dt-sort': ({ dt, key }) => {
    const s = st(dt);
    s.sort = s.sort?.key === key ? (s.sort.dir === 'asc' ? { key, dir: 'desc' } : null) : { key, dir: 'asc' };
    rerender();
  },
  'dt-search': ({ dt }, el) => {
    st(dt).q = el.value;
    st(dt).page = 0;
    rerender();
  },
  'dt-filter': ({ dt, key, resets }, el) => {
    setDtFilter(dt, key, el.value);
    for (const k of (resets || '').split(',').filter(Boolean)) setDtFilter(dt, k, '');
    rerender();
  },
  'dt-size': ({ dt }, el) => {
    st(dt).size = +el.value;
    st(dt).page = 0;
    rerender();
  },
  'dt-page': ({ dt, dir }) => {
    st(dt).page = Math.max(0, st(dt).page + +dir);
    rerender();
  },
  'dt-csv': ({ dt }) => {
    const last = st(dt).last;
    if (!last) return;
    const cols = last.columns.filter((c) => c.value || c.csv);
    const rows = [cols.map((c) => c.label.replace(/<[^>]+>/g, '')), ...last.list.map((r) => cols.map((c) => (c.csv ? c.csv(r) : c.value(r))))];
    download(`${dt}-${todayISO()}.csv`, rows.map((r) => r.map(itemsCsvEscape).join(',')).join('\n'), 'text/csv');
  },
});

function rerender() {
  window.dispatchEvent(new Event('rerender'));
}

/* ---------- Inline-edit cells ---------- */
const fk = (table, row, field) => `${table}:${row.id}:${field}`;

export function cellText(table, row, field, attrs = '') {
  return `<input class="cell" value="${esc(row[field] ?? '')}" data-change="cell" data-table="${table}" data-id="${row.id}" data-field="${field}" data-fk="${fk(table, row, field)}" ${attrs}>`;
}
export function cellNum(table, row, field, attrs = '') {
  return `<input class="cell num" value="${row[field] ?? ''}" inputmode="decimal" data-change="cell" data-kind="num" data-table="${table}" data-id="${row.id}" data-field="${field}" data-fk="${fk(table, row, field)}" ${attrs}>`;
}
export function cellSelect(table, row, field, options, attrs = '') {
  return `<select class="cell" data-change="cell" data-kind="${field.endsWith('_id') ? 'id' : 'text'}" data-table="${table}" data-id="${row.id}" data-field="${field}" data-fk="${fk(table, row, field)}" ${attrs}>
    ${options.map(([v, l]) => `<option value="${esc(v ?? '')}" ${String(v ?? '') === String(row[field] ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
}
export function cellCheck(table, row, field = 'status', label = '') {
  return `<label class="cell-check"><input type="checkbox" ${row[field] ? 'checked' : ''} data-change="cell" data-kind="bool" data-table="${table}" data-id="${row.id}" data-field="${field}" data-fk="${fk(table, row, field)}" aria-label="${esc(label || field)}"><span>${icon('check', 14)}</span></label>`;
}

const DATE_FOR_STATUS = { products: 'purchased_on', month_items: 'paid_on' };

on({
  cell: ({ table, id, field, kind }, el) => {
    let value = kind === 'bool' ? (el.checked ? 1 : 0) : kind === 'num' ? num(el.value) : kind === 'id' ? (el.value ? Number(el.value) : null) : el.value.trim();
    if (kind !== 'bool' && field === 'name' && !value) {
      toast('Name cannot be empty');
      return rerender();
    }
    const row = store.byId(table, id);
    if (row && String(row[field] ?? '') === String(value ?? '')) return;
    const data = { [field]: value };
    if (field === 'status' && DATE_FOR_STATUS[table]) data[DATE_FOR_STATUS[table]] = value ? todayISO() : null;
    if (field === 'unit_price' && row) data.name = row.name; // so the price log uses the right name
    store.commit(upd(table, id, data));
  },
});
