// UI primitives: bottom sheets, toasts, confirm, charts, and the action registry.
import { esc, money, compact, num } from './utils.js';
import { icon } from './icons.js';

/* ---------- Action registry (event delegation) ---------- */
const actions = {};
export function on(map) {
  Object.assign(actions, map);
}
export function runAction(name, el, ev) {
  const fn = actions[name];
  if (!fn) return console.warn('No action', name);
  return fn(el.dataset, el, ev);
}

/* ---------- Toasts ---------- */
let toastTimer;
export function toast(msg, opts = {}) {
  const el = document.getElementById('toast');
  el.innerHTML = `<span>${esc(msg)}</span>${opts.undo ? `<button type="button" class="toast-btn" id="toast-undo">Undo</button>` : ''}`;
  el.classList.add('show');
  if (opts.undo) document.getElementById('toast-undo').onclick = () => {
    opts.undo();
    el.classList.remove('show');
  };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), opts.duration || (opts.undo ? 5000 : 2600));
}

/* ---------- Bottom sheet ---------- */
let sheetStack = [];

export function sheet({ title, body, submit = 'Save', onSubmit, onOpen, danger, onDanger, dangerLabel = 'Delete', wide, footer }) {
  const root = document.getElementById('sheets');
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `
    <div class="sheet-backdrop"></div>
    <form class="sheet ${wide ? 'wide' : ''}" novalidate>
      <div class="sheet-grip"></div>
      <header class="sheet-head">
        <h2>${esc(title)}</h2>
        <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
      </header>
      <div class="sheet-body">${body}</div>
      ${
        footer !== false && (onSubmit || danger)
          ? `<footer class="sheet-foot">
        ${danger ? `<button type="button" class="btn ghost danger" data-danger>${icon('trash', 18)} ${esc(dangerLabel)}</button>` : '<span></span>'}
        ${onSubmit ? `<button type="submit" class="btn primary">${esc(submit)}</button>` : ''}
      </footer>`
          : ''
      }
    </form>`;
  root.appendChild(wrap);
  document.body.classList.add('sheet-open');
  const form = wrap.querySelector('form');
  const close = () => {
    wrap.classList.remove('open');
    setTimeout(() => wrap.remove(), 220);
    sheetStack = sheetStack.filter((s) => s !== close);
    if (!sheetStack.length) document.body.classList.remove('sheet-open');
  };
  sheetStack.push(close);
  wrap.querySelector('.sheet-backdrop').onclick = close;
  wrap.querySelector('[data-close]').onclick = close;
  if (danger) wrap.querySelector('[data-danger]').onclick = async () => {
    if (await onDanger?.(form)) close();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    form.querySelectorAll('input[type=checkbox][name]').forEach((c) => (data[c.name] = c.checked));
    const res = await onSubmit?.(data, form);
    if (res !== false) close();
  };
  requestAnimationFrame(() => {
    wrap.classList.add('open');
    onOpen?.(form, close);
    const first = form.querySelector('[autofocus]');
    if (first && !matchMedia('(pointer:coarse)').matches) first.focus();
  });
  return { form, close };
}

export function closeTopSheet() {
  const top = sheetStack[sheetStack.length - 1];
  if (top) {
    top();
    return true;
  }
  return false;
}

export function confirmSheet(title, message, { ok = 'Delete', danger = true } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const { form, close } = sheet({
      title,
      body: `<p class="muted">${esc(message)}</p>
        <div class="row gap mt"><button type="button" class="btn ghost grow" data-no>Cancel</button>
        <button type="button" class="btn grow ${danger ? 'danger-solid' : 'primary'}" data-yes>${esc(ok)}</button></div>`,
      footer: false,
    });
    form.querySelector('[data-no]').onclick = () => {
      answered = true;
      resolve(false);
      close();
    };
    form.querySelector('[data-yes]').onclick = () => {
      answered = true;
      resolve(true);
      close();
    };
    form.closest('.sheet-wrap').querySelector('.sheet-backdrop').addEventListener('click', () => !answered && resolve(false));
  });
}

// Pick from a list of options in a sheet.
export function pickSheet(title, options, { search = false, empty = 'Nothing here yet' } = {}) {
  return new Promise((resolve) => {
    const body = `${search ? `<div class="search">${icon('search', 18)}<input type="search" placeholder="Search…" data-q></div>` : ''}
      <div class="pick-list">${
        options.length
          ? options
              .map(
                (o, i) => `<button type="button" class="pick" data-i="${i}" data-text="${esc((o.label + ' ' + (o.sub || '')).toLowerCase())}">
          <span class="pick-emoji">${o.emoji || ''}</span><span class="grow"><b>${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span>${o.right ? `<span class="pick-right">${o.right}</span>` : ''}</button>`
              )
              .join('')
          : `<p class="muted center">${esc(empty)}</p>`
      }</div>`;
    const { form, close } = sheet({ title, body, footer: false });
    form.querySelectorAll('.pick').forEach((b) => (b.onclick = () => {
      resolve(options[+b.dataset.i]);
      close();
    }));
    const q = form.querySelector('[data-q]');
    if (q) q.oninput = () => form.querySelectorAll('.pick').forEach((b) => (b.style.display = b.dataset.text.includes(q.value.toLowerCase()) ? '' : 'none'));
  });
}

/* ---------- Form field helpers ---------- */
export function field(label, input, hint = '') {
  return `<label class="field"><span class="field-label">${esc(label)}</span>${input}${hint ? `<small class="hint">${hint}</small>` : ''}</label>`;
}
export const input = (name, value = '', attrs = '') => `<input name="${name}" value="${esc(value)}" ${attrs}>`;
export const moneyInput = (name, value = '', attrs = '') =>
  `<input name="${name}" value="${value === '' || value == null ? '' : esc(value)}" inputmode="decimal" type="text" pattern="[0-9.,]*" placeholder="0" ${attrs}>`;
export function select(name, options, value) {
  return `<select name="${name}">${options
    .map((o) => {
      const [v, l] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`;
    })
    .join('')}</select>`;
}
export function segmented(name, options, value) {
  return `<div class="segmented">${options
    .map(([v, l]) => `<label><input type="radio" name="${name}" value="${esc(v)}" ${String(v) === String(value) ? 'checked' : ''}><span>${l}</span></label>`)
    .join('')}</div>`;
}
const EMOJIS = ['🏡', '🚗', '🎓', '💍', '👶', '✈️', '💼', '🏦', '📱', '💻', '🛋️', '🧳', '🏥', '🌱', '🎯', '💪', '📚', '🎁', '🏖️', '🐄', '🌾', '🏗️', '🛠️', '❤️'];
export function emojiPicker(name, value, list = EMOJIS) {
  return `<div class="emoji-pick">${list
    .map((e) => `<label><input type="radio" name="${name}" value="${e}" ${e === value ? 'checked' : ''}><span>${e}</span></label>`)
    .join('')}</div>`;
}

/* ---------- Charts (SVG) ---------- */
// Fixed categorical order; color follows the category, never its rank.
export const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];

export function donut(segments, { size = 168, thickness = 22, center = '', sub = '' } = {}) {
  const total = segments.reduce((a, s) => a + s.value, 0) || 1;
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const gap = segments.length > 1 ? 2 : 0;
  let off = 0;
  const arcs = segments
    .map((s) => {
      const len = (s.value / total) * c;
      const el = `<circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="${s.color}" stroke-width="${thickness}"
        stroke-dasharray="${Math.max(0, len - gap)} ${c}" stroke-dashoffset="${-off}" data-tip="${esc(s.name)}: ${esc(money(s.value))} (${Math.round((s.value / total) * 100)}%)"><title>${esc(s.name)}</title></circle>`;
      off += len;
      return el;
    })
    .join('');
  return `<div class="donut" style="width:${size}px;height:${size}px">
    <svg viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg)">
      <circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="var(--track)" stroke-width="${thickness}"/>${arcs}</svg>
    <div class="donut-center"><b>${center}</b><small>${esc(sub)}</small></div></div>`;
}

export function legend(segments, total) {
  return `<ul class="legend">${segments
    .map(
      (s) => `<li><i style="background:${s.color}"></i><span class="grow">${s.emoji ? s.emoji + ' ' : ''}${esc(s.name)}</span>
      <b>${money(s.value)}</b>${total ? `<small>${Math.round((s.value / total) * 100)}%</small>` : ''}</li>`
    )
    .join('')}</ul>`;
}

export function ring(ratio, { size = 54, stroke = 6, color = 'var(--accent)', label } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, ratio || 0));
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg)">
      <circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="var(--track)" stroke-width="${stroke}"/>
      <circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${v * c} ${c}"/>
    </svg><span>${label ?? Math.round(v * 100) + '%'}</span></div>`;
}

export function bar(ratio, color = 'var(--accent)', over = false) {
  const v = Math.max(0, Math.min(1, ratio || 0));
  return `<div class="bar ${over ? 'over' : ''}"><i style="width:${v * 100}%;background:${color}"></i></div>`;
}

// Horizontal comparison bars (one per row).
export function hbars(rows, { max } = {}) {
  const m = max || Math.max(1, ...rows.map((r) => r.value));
  return `<div class="hbars">${rows
    .map(
      (r) => `<div class="hbar-row ${r.active ? 'active' : ''}" data-tip="${esc(r.name)}: ${esc(money(r.value))}">
        <div class="hbar-label">${r.emoji || ''} ${esc(r.name)}</div>
        <div class="hbar-track"><i style="width:${(r.value / m) * 100}%;background:${r.color || 'var(--accent)'}"></i>${
          r.marker ? `<b class="hbar-marker" style="left:${Math.min(100, (r.marker / m) * 100)}%" title="Income"></b>` : ''
        }</div>
        <div class="hbar-val">${compact(r.value)}</div></div>`
    )
    .join('')}</div>`;
}

// Vertical columns (e.g. cost per day of week).
export function columns(rows, { height = 120, highlight = -1 } = {}) {
  const m = Math.max(1, ...rows.map((r) => r.value));
  return `<div class="cols" style="height:${height + 34}px">${rows
    .map(
      (r, i) => `<div class="col ${i === highlight ? 'hl' : ''}" data-tip="${esc(r.full || r.label)}: ${esc(money(r.value))}">
        <small class="col-val">${r.value ? compact(r.value) : ''}</small>
        <div class="col-bar" style="height:${Math.max(r.value ? 3 : 0, (r.value / m) * height)}px"></div>
        <small class="col-label">${esc(r.label)}</small></div>`
    )
    .join('')}</div>`;
}

export function sparkline(points, { w = 96, h = 30, color } = {}) {
  if (!points || points.length < 2) return `<svg width="${w}" height="${h}"></svg>`;
  const vals = points.map(num);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const pts = vals.map((v, i) => [(i / (vals.length - 1)) * (w - 6) + 3, h - 4 - ((v - min) / span) * (h - 8)]);
  const up = vals[vals.length - 1] > vals[0];
  const col = color || (up ? 'var(--bad)' : vals[vals.length - 1] < vals[0] ? 'var(--good)' : 'var(--muted)');
  const [lx, ly] = pts[pts.length - 1];
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${pts
    .map((p) => p.join(','))
    .join(' ')}"/><circle cx="${lx}" cy="${ly}" r="3" fill="${col}"/></svg>`;
}

// Line chart with dated points and hover tips.
export function lineChart(points, { h = 160 } = {}) {
  if (points.length < 2) return '<p class="muted small">Log at least two prices to see a trend.</p>';
  const w = 320;
  const pad = { l: 8, r: 8, t: 14, b: 22 };
  const vals = points.map((p) => num(p.price));
  const min = Math.min(...vals) * 0.95;
  const max = Math.max(...vals) * 1.05;
  const t0 = new Date(points[0].date).getTime();
  const t1 = new Date(points[points.length - 1].date).getTime() || t0 + 1;
  const x = (d) => pad.l + ((new Date(d).getTime() - t0) / Math.max(1, t1 - t0)) * (w - pad.l - pad.r);
  const y = (v) => pad.t + (1 - (v - min) / (max - min || 1)) * (h - pad.t - pad.b);
  const line = points.map((p) => `${x(p.date)},${y(num(p.price))}`).join(' ');
  return `<svg class="linechart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <line x1="${pad.l}" x2="${w - pad.r}" y1="${h - pad.b}" y2="${h - pad.b}" stroke="var(--line)"/>
    <polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>
    ${points
      .map(
        (p) => `<circle cx="${x(p.date)}" cy="${y(num(p.price))}" r="4.5" fill="var(--accent)" stroke="var(--card)" stroke-width="2"/>
      <circle cx="${x(p.date)}" cy="${y(num(p.price))}" r="14" fill="transparent" data-tip="${esc(p.date)}: ${esc(money(p.price))}"/>`
      )
      .join('')}
    <text x="${pad.l}" y="${h - 6}" class="axis">${esc(points[0].date)}</text>
    <text x="${w - pad.r}" y="${h - 6}" class="axis" text-anchor="end">${esc(points[points.length - 1].date)}</text>
  </svg>`;
}

/* ---------- Hover / tap tooltips for anything with data-tip ---------- */
export function initTips() {
  const tip = document.getElementById('tip');
  const show = (el, x, y) => {
    tip.textContent = el.dataset.tip;
    tip.style.display = 'block';
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x - r.width / 2)) + 'px';
    tip.style.top = Math.max(8, y - r.height - 12) + 'px';
  };
  const hide = () => (tip.style.display = 'none');
  document.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (el && e.pointerType === 'mouse') show(el, e.clientX, e.clientY);
    else if (e.pointerType === 'mouse') hide();
  });
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (el && e.pointerType !== 'mouse') {
      show(el, e.clientX, e.clientY);
      setTimeout(hide, 1800);
    } else if (!el) hide();
  });
  addEventListener('scroll', hide, { passive: true });
}

/* ---------- Misc ---------- */
export function emptyState(emoji, title, text, actionHtml = '') {
  return `<div class="empty"><div class="empty-emoji">${emoji}</div><h3>${esc(title)}</h3><p class="muted">${esc(text)}</p>${actionHtml}</div>`;
}

export function pageHeader(title, { sub = '', back = '', right = '' } = {}) {
  return `<header class="page-head">
    ${back ? `<a class="icon-btn" href="${back}" aria-label="Back">${icon('left', 22)}</a>` : ''}
    <div class="grow"><h1>${title}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div>
    <div class="row gap-s">${right}</div></header>`;
}
