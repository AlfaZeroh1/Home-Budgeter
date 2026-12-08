// Goals side: goals → named phases with timelines → products (name, type, quantity, price).
import { store, api, ins, upd, del } from '../store.js';
import { esc, money, num, compact, pct, fmtDate, todayISO, addMonths, daysBetween, sum } from '../utils.js';
import { icon } from '../icons.js';
import { on, runAction, sheet, toast, confirmSheet, field, input, moneyInput, select, segmented, emptyState, pageHeader, pickSheet, emojiPicker, bar, ring } from '../ui.js';
import {
  GOAL_STATUS, PHASE_STATUS, goalsSorted, goalPhases, phaseProducts, goalProducts, phaseCost, phaseDone, goalProgress, goalSpan,
  currentPhase, monthlyNeeded, lineTotal, typeName, typeEmoji, typesSorted, productPhase, productGoal,
} from '../model.js';
import { goalInsights } from '../insights.js';
import { insightsBlock, goalsNav, typeInput, resolveType, nameList, lastPrice } from './common.js';
import { dataTable, cellText, cellNum, cellSelect, cellCheck, dtFilter } from '../datatable.js';
import { exportReport } from '../report.js';

const COLORS = { teal: ['#0f766e', '#14b8a6'], indigo: ['#4338ca', '#818cf8'], rose: ['#be123c', '#fb7185'], amber: ['#b45309', '#fbbf24'], violet: ['#6d28d9', '#a78bfa'], sky: ['#0369a1', '#38bdf8'], green: ['#15803d', '#4ade80'], slate: ['#334155', '#94a3b8'] };
const grad = (c) => {
  const [a, b] = COLORS[c] || COLORS.teal;
  return `linear-gradient(135deg, ${a}, ${b})`;
};
const getGoal = (id) => store.byId('goals', id);
const shortDate = (d) => fmtDate(d, { day: 'numeric', month: 'short' });
let filter = 'open';

function cover(g, cls = '') {
  return `<div class="cover ${cls}" style="background:${g.image_path ? `center/cover no-repeat url('${esc(g.image_path)}')` : grad(g.color)}">${g.image_path ? '' : `<span class="cover-emoji">${g.emoji || '🎯'}</span>`}</div>`;
}

/** Every phase, labelled with its goal when there is more than one goal. */
function phaseOptions() {
  const many = store.t.goals.length > 1;
  return goalsSorted().flatMap((g) => goalPhases(g.id).map((ph) => [ph.id, many ? `${g.title} · ${ph.name}` : ph.name]));
}

/* ================= Goals list ================= */
export function renderGoals() {
  const all = goalsSorted();
  const list = all.filter((g) => (filter === 'open' ? g.status !== 'done' : filter === 'all' ? true : g.status === filter));
  const totals = all
    .filter((g) => g.status !== 'done')
    .reduce((a, g) => {
      const p = goalProgress(g);
      a.cost += p.cost;
      a.funded += p.funded;
      return a;
    }, { cost: 0, funded: 0 });

  const card = (g) => {
    const p = goalProgress(g);
    const span = goalSpan(g);
    const ph = currentPhase(g);
    const mn = monthlyNeeded(g);
    const n = goalPhases(g.id).length;
    return `<a class="goal-card" href="#/goals/${g.id}">
      ${cover(g)}
      <div class="goal-body">
        <small class="eyebrow">${GOAL_STATUS[g.status]?.emoji} ${GOAL_STATUS[g.status]?.label} · ${n} phase${n === 1 ? '' : 's'} · ${p.doneCount}/${p.count} bought</small>
        <h3>${esc(g.title)}</h3>
        ${ph ? `<small class="muted">Now: <b>${esc(ph.name)}</b>${ph.end_date ? ` · until ${shortDate(ph.end_date)}` : ''}</small>` : ''}
        ${bar(p.money, 'var(--accent)')}
        <div class="row between small"><span>${money(p.funded)} <span class="muted">of ${money(p.cost)}</span></span><b>${pct(p.money)}</b></div>
        ${span.end || mn ? `<small class="muted">${span.start ? fmtDate(span.start, { month: 'short', year: 'numeric' }) + ' → ' : ''}${span.end ? fmtDate(span.end, { month: 'short', year: 'numeric' }) : ''}${mn ? ` · ${money(mn)}/mo needed` : ''}</small>` : ''}
      </div></a>`;
  };

  return `${pageHeader('Goals', { right: `<button class="icon-btn" data-act="goals-pdf" aria-label="Export PDF">${icon('file')}</button>` })}
    ${goalsNav('list')}
    ${
      all.length
        ? `<section class="card hero goals-hero">
      <small class="eyebrow">Open goals</small>
      <div class="hero-stats"><div><small>Total needed</small><b>${money(totals.cost)}</b></div><div><small>Covered</small><b>${money(totals.funded)}</b></div><div><small>Remaining</small><b>${money(totals.cost - totals.funded)}</b></div></div>
      ${bar(totals.cost ? totals.funded / totals.cost : 0, 'var(--on-hero)')}
    </section>
    <div class="chips scroll-x">${[['open', 'Open'], ['active', '🔥 Active'], ['planning', '📝 Planning'], ['paused', '⏸️ Paused'], ['done', '🏆 Achieved'], ['all', 'All']]
      .map(([k, l]) => `<button class="chip ${filter === k ? 'on' : ''}" data-act="goal-filter" data-k="${k}">${l}</button>`)
      .join('')}</div>
    <div class="goal-list">${list.map(card).join('') || '<p class="muted center">No goals in this view.</p>'}</div>
    ${insightsBlock(goalInsights())}`
        : emptyState('🎯', 'Dream it, then plan it', 'Create a goal, break it into named phases with timelines, and list the products each phase needs.')
    }
    <button class="fab" data-act="goal-new" aria-label="New goal">${icon('plus', 26)}</button>`;
}

/* ================= Products table (the classic view) ================= */
function productColumns({ showPhase = true, phaseOpts } = {}) {
  const typeOpts = [['', '—'], ...typesSorted().map((t) => [t.id, `${t.emoji || ''} ${t.name}`])];
  const cols = [
    { key: 'status', label: '✓', value: (r) => (r.status ? 1 : 0), render: (r) => cellCheck('products', r, 'status', 'Purchased'), cls: 'c-check' },
    { key: 'name', label: 'Name', value: (r) => r.name, render: (r) => cellText('products', r, 'name'), cls: 'c-name' },
    { key: 'type', label: 'Type', value: (r) => typeName(r.type_id), render: (r) => cellSelect('products', r, 'type_id', typeOpts), cls: 'c-type' },
    { key: 'qty', label: 'Qty', value: (r) => num(r.quantity), render: (r) => cellNum('products', r, 'quantity'), align: 'right', cls: 'c-qty' },
    { key: 'price', label: 'Unit price', value: (r) => num(r.unit_price), render: (r) => cellNum('products', r, 'unit_price'), align: 'right', cls: 'c-money' },
    { key: 'total', label: 'Total', value: (r) => lineTotal(r), render: (r) => `<b>${money(lineTotal(r), { bare: true })}</b>`, total: (rows) => sum(rows, lineTotal), align: 'right' },
  ];
  if (showPhase)
    cols.push({
      key: 'phase',
      label: 'Phase',
      value: (r) => {
        const ph = productPhase(r);
        return `${productGoal(r)?.title || ''} ${String(ph?.number ?? 0).padStart(3, '0')}`;
      },
      search: (r) => productPhase(r)?.name || '',
      csv: (r) => productPhase(r)?.name || '',
      render: (r) => cellSelect('products', r, 'phase_id', phaseOpts),
      cls: 'c-phase',
    });
  cols.push({ key: 'del', label: '', sortable: false, render: (r) => `<button class="icon-btn small" data-act="product-del" data-id="${r.id}" aria-label="Delete ${esc(r.name)}">${icon('trash', 16)}</button>`, cls: 'c-act' });
  return cols;
}

const statusFilter = { key: 'status', label: 'Status', options: [['', 'All'], ['0', 'Not yet'], ['1', 'Purchased']], test: (r, v) => String(r.status ? 1 : 0) === v };
const typeFilter = (rows) => {
  const ids = [...new Set(rows.map((r) => r.type_id || 0))];
  return { key: 'type', label: 'Type', options: [['', 'All types'], ...ids.map((id) => [String(id), typeName(id || null)]).sort((a, b) => a[1].localeCompare(b[1]))], test: (r, v) => String(r.type_id || 0) === v };
};

export function renderGoalProducts() {
  const goals = goalsSorted();
  const phaseOpts = phaseOptions();
  const rows = store.t.products;
  const goalF = dtFilter('products', 'goal');
  const board = goals.filter((g) => !goalF || String(g.id) === goalF);
  const notYet = rows.filter((r) => !r.status);
  return `${pageHeader('Goals', { right: `<button class="icon-btn" data-act="goals-pdf" aria-label="Export PDF">${icon('file')}</button>` })}
    ${goalsNav('products')}
    <div class="stat-row">
      <div class="stat"><small>Still to buy</small><b>${money(sum(notYet, lineTotal))}</b></div>
      <div class="stat"><small>Bought</small><b class="pos">${money(sum(rows.filter((r) => r.status), lineTotal))}</b></div>
      <div class="stat"><small>Products</small><b>${rows.length - notYet.length}/${rows.length}</b></div>
    </div>
    ${
      phaseOpts.length
        ? dataTable('products', {
            rows,
            defaults: { sort: { key: 'phase', dir: 'asc' }, filters: { status: '0' }, size: 25 },
            filters: [
              { key: 'goal', label: 'Goal', options: [['', 'All goals'], ...goals.map((g) => [String(g.id), `${g.emoji || '🎯'} ${g.title}`])], test: (r, v) => String(productGoal(r)?.id) === v, resets: ['phase'] },
              { key: 'phase', label: 'Phase', options: [['', 'All phases'], ...phaseOpts.filter(([id]) => !goalF || String(store.byId('phases', id)?.goal_id) === goalF).map(([id, l]) => [String(id), l])], test: (r, v) => String(r.phase_id) === v },
              typeFilter(rows),
              statusFilter,
            ],
            actions: `<button class="btn small primary" data-act="product-new">${icon('plus', 16)} Add</button>`,
            columns: productColumns({ phaseOpts }),
            rowClass: (r) => (r.status ? 'is-done' : ''),
            empty: 'No products match these filters',
          })
        : emptyState('🪜', 'No phases yet', 'Create a goal with phases first, then list the products each phase needs.', `<a class="btn primary" href="#/goals">Go to goals</a>`)
    }
    ${board.map((g) => (goalPhases(g.id).length ? `<section class="section"><div class="row between"><h2 class="section-title">${g.emoji || '🎯'} ${esc(g.title)} · phases</h2><a class="btn ghost small" href="#/goals/${g.id}">Open</a></div>${phaseBoard(g)}</section>` : '')).join('')}`;
}

/* ---------- Phase board: one column per phase, products grouped by type ---------- */
const closedGroups = new Set();
function phaseBoard(g) {
  const phases = goalPhases(g.id);
  return `<div class="board">${phases
    .map((ph) => {
      const prods = phaseProducts(ph.id);
      const cost = phaseCost(ph);
      const done = phaseDone(ph);
      const groups = new Map();
      for (const p of prods) {
        const k = p.type_id || 0;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(p);
      }
      const late = ph.end_date && ph.status !== 'done' && ph.end_date < todayISO();
      return `<div class="board-col st-${ph.status}">
        <button class="board-head" data-act="phase-edit" data-id="${ph.id}">
          <span class="row between"><b>${esc(ph.name)}</b><span class="pill st-${ph.status}">${PHASE_STATUS[ph.status]?.emoji} ${PHASE_STATUS[ph.status]?.label}</span></span>
          <small>${ph.start_date || ph.end_date ? `${shortDate(ph.start_date)} → ${shortDate(ph.end_date)}` : 'No dates'}${late ? ' · <span class="neg">overdue</span>' : ''}</small>
        </button>
        <div class="board-total"><b>${money(cost)}</b><small>${money(done, { bare: true })} bought · ${prods.filter((p) => p.status).length}/${prods.length}</small>${bar(cost ? done / cost : 0)}</div>
        ${[...groups.entries()]
          .sort((a, b) => sum(b[1], lineTotal) - sum(a[1], lineTotal))
          .map(([t, list]) => {
            const key = `${ph.id}:${t}`;
            const closed = closedGroups.has(key);
            return `<div class="board-group ${closed ? 'closed' : ''}">
              <button class="board-group-head" data-act="board-group" data-k="${key}">${icon('down', 14, 'chev')}<span class="grow">${typeEmoji(t || null)} ${esc(typeName(t || null))}</span><b>${compact(sum(list, lineTotal))}</b></button>
              ${closed ? '' : `<ul>${list
                .sort((a, b) => lineTotal(b) - lineTotal(a))
                .map((p) => `<li class="${p.status ? 'is-done' : ''}"><button class="board-item" data-act="product-edit" data-id="${p.id}"><span class="grow">${esc(p.name)}<small>${num(p.quantity, 1) !== 1 ? `${num(p.quantity, 1)} × ${money(p.unit_price, { bare: true })}` : ''}</small></span><b>${money(lineTotal(p), { bare: true })}</b></button></li>`)
                .join('')}</ul>`}
            </div>`;
          })
          .join('') || '<p class="muted small center">No products</p>'}
        <button class="btn ghost small block" data-act="product-new" data-phase="${ph.id}">${icon('plus', 16)} Add product</button>
      </div>`;
    })
    .join('')}
    <button class="board-col board-add" data-act="phase-new" data-g="${g.id}">${icon('plus', 22)}<span>New phase</span></button>
  </div>`;
}

/* ================= Goal detail ================= */
const goalView = {}; // goal id → 'board' | 'table'
export function renderGoal({ id }) {
  const g = getGoal(Number(id));
  if (!g) return `${pageHeader('Goal', { back: '#/goals' })}${emptyState('🤷', 'Goal not found', 'It may have been deleted.')}`;
  const p = goalProgress(g);
  const mn = monthlyNeeded(g);
  const phases = goalPhases(g.id);
  const view = goalView[g.id] || 'board';
  const tableId = `goal-${g.id}`;
  const rows = goalProducts(g.id);

  return `<div class="goal-detail">
    <div class="goal-cover-wrap">${cover(g, 'big')}
      <div class="cover-bar"><a class="icon-btn glass" href="#/goals" aria-label="Back">${icon('left', 22)}</a><span class="grow"></span>
      <button class="icon-btn glass" data-act="goal-menu" data-id="${g.id}" aria-label="Goal options">${icon('dots')}</button></div>
    </div>
    <div class="goal-head card">
      <small class="eyebrow">${GOAL_STATUS[g.status]?.emoji} ${GOAL_STATUS[g.status]?.label}</small>
      <h1>${esc(g.title)}</h1>
      ${g.description ? `<p>${esc(g.description)}</p>` : ''}
      ${g.why ? `<p class="why">💭 <i>${esc(g.why)}</i></p>` : ''}
      <div class="row gap goal-stats">
        ${ring(p.money, { size: 70, stroke: 7 })}
        <div class="grow stat-grid">
          <div><small>Total</small><b>${money(p.cost)}</b></div>
          <div><small>Covered</small><b>${money(p.funded)}</b></div>
          <div><small>Remaining</small><b>${money(p.remaining)}</b></div>
          <div><small>${mn ? 'Save / month' : 'Bought'}</small><b>${mn ? money(mn) : `${p.doneCount}/${p.count}`}</b></div>
        </div>
      </div>
      <div class="row gap-s mt-s"><button class="btn small grow" data-act="goal-save" data-id="${g.id}">${icon('wallet', 16)} Savings${num(g.saved_amount) ? ` <small>(${compact(g.saved_amount)})</small>` : ''}</button>
      <button class="btn ghost small" data-act="goal-edit" data-id="${g.id}">${icon('edit', 16)} Edit</button></div>
    </div>
    ${phases.some((ph) => ph.start_date && ph.end_date) ? `<section class="card"><h3 class="card-title">${icon('calendar', 18)} Timeline</h3>${gantt([{ g, phases }])}</section>` : ''}
    <section class="section">
      <div class="row between wrap gap-s"><h2 class="section-title">${icon('layers', 18)} Phases & products</h2>
        <div class="seg-mini">${[['board', 'Board'], ['table', 'Table']].map(([k, l]) => `<button class="${view === k ? 'on' : ''}" data-act="goal-view" data-id="${g.id}" data-v="${k}">${l}</button>`).join('')}</div></div>
      ${
        !phases.length
          ? emptyState('🪜', 'Break it into phases', 'Give each phase a name and a timeline, e.g. "Kitchen basics, Jan to Feb".', `<button class="btn primary" data-act="phase-new" data-g="${g.id}">${icon('plus', 16)} Add phase</button>`)
          : view === 'board'
            ? phaseBoard(g)
            : dataTable(tableId, {
                rows,
                defaults: { sort: { key: 'phase', dir: 'asc' }, size: 25 },
                filters: [
                  { key: 'phase', label: 'Phase', options: [['', 'All phases'], ...phases.map((ph) => [String(ph.id), ph.name])], test: (r, v) => String(r.phase_id) === v },
                  typeFilter(rows),
                  statusFilter,
                ],
                actions: `<button class="btn small primary" data-act="product-new" data-goal="${g.id}">${icon('plus', 16)} Add</button>`,
                columns: productColumns({ phaseOpts: phases.map((ph) => [ph.id, ph.name]) }),
                rowClass: (r) => (r.status ? 'is-done' : ''),
              })
      }
    </section>
  </div>`;
}

/* ---------- Gantt / roadmap ---------- */
function gantt(rows) {
  const phases = rows.flatMap((r) => r.phases.filter((p) => p.start_date && p.end_date));
  if (!phases.length) return '<p class="muted small">Add start and end dates to phases to see the timeline.</p>';
  let start = phases.map((p) => p.start_date).sort()[0];
  let end = phases.map((p) => p.end_date).sort().at(-1);
  start = start.slice(0, 8) + '01';
  const e = new Date(end + 'T00:00:00');
  const last = new Date(e.getFullYear(), e.getMonth() + 1, 0);
  end = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
  const span = Math.max(1, daysBetween(start, end));
  const pos = (d) => Math.max(0, Math.min(100, (daysBetween(start, d) / span) * 100));
  const months = [];
  for (let m = start; m <= end; m = addMonths(m, 1)) months.push(m);
  const step = Math.ceil(months.length / 6);
  const t = todayISO();
  return `<div class="gantt">
    <div class="gantt-axis">${months.map((m, i) => (i % step === 0 ? `<span style="left:${pos(m)}%">${fmtDate(m, { month: 'short' })}${m.slice(5, 7) === '01' || i === 0 ? ' ’' + m.slice(2, 4) : ''}</span>` : '')).join('')}</div>
    ${months.map((m) => `<i class="gantt-line" style="left:${pos(m)}%"></i>`).join('')}
    ${t >= start && t <= end ? `<div class="gantt-today" style="left:${pos(t)}%"></div>` : ''}
    ${rows
      .map(
        ({ g, phases, label }) => `${label ? `<a class="gantt-group" href="#/goals/${g.id}">${g.emoji || '🎯'} ${esc(g.title)}</a>` : ''}
      ${phases
        .filter((p) => p.start_date && p.end_date)
        .map((p) => {
          const l = pos(p.start_date);
          const w = Math.max(3, pos(p.end_date) - l);
          const tip = `${esc(p.name)}: ${esc(fmtDate(p.start_date))} → ${esc(fmtDate(p.end_date))} · ${esc(money(phaseCost(p)))}`;
          const inside = w >= 30;
          const outside = inside
            ? ''
            : l + w <= 60
              ? `<span class="gantt-label" style="left:calc(${l + w}% + 6px)">${esc(p.name)}</span>`
              : `<span class="gantt-label" style="right:calc(${100 - l}% + 6px)">${esc(p.name)}</span>`;
          return `<div class="gantt-row"><div class="gantt-bar st-${p.status}" style="left:${l}%;width:${w}%;--g:${grad(g.color)}" data-tip="${tip}">${inside ? `<span>${esc(p.name)}</span>` : ''}</div>${outside}</div>`;
        })
        .join('')}`
      )
      .join('')}
  </div>`;
}

export function renderRoadmap() {
  const goals = goalsSorted().filter((g) => g.status !== 'done');
  const t = todayISO();
  const upcoming = goals
    .flatMap((g) => goalPhases(g.id).filter((p) => p.status !== 'done' && p.end_date).map((p) => ({ g, p })))
    .sort((a, b) => a.p.end_date.localeCompare(b.p.end_date))
    .slice(0, 10);
  const undated = goals.flatMap((g) => goalPhases(g.id).filter((p) => p.status !== 'done' && !p.end_date).map((p) => ({ g, p })));
  return `${pageHeader('Goals')}${goalsNav('roadmap')}
    <section class="card"><h3 class="card-title">${icon('calendar', 18)} All phases</h3>${gantt(goals.map((g) => ({ g, phases: goalPhases(g.id), label: true })))}</section>
    <section class="section"><h2 class="section-title">${icon('clock', 18)} Coming up</h2>
    ${
      upcoming.length
        ? `<div class="list">${upcoming
            .map(
              ({ g, p }) => `<a class="item" href="#/goals/${g.id}"><span class="item-emoji">${g.emoji || '🎯'}</span>
        <span class="grow"><b>${esc(p.name)}</b><small>${esc(g.title)} · ${money(phaseCost(p) - phaseDone(p))} to go</small></span>
        <span class="right"><b class="${p.end_date < t ? 'neg' : ''}">${shortDate(p.end_date)}</b><small>${p.end_date < t ? 'overdue' : daysBetween(t, p.end_date) + ' days'}</small></span></a>`
            )
            .join('')}</div>`
        : '<p class="muted">No dated phases yet.</p>'
    }</section>
    ${
      undated.length
        ? `<section class="section"><h2 class="section-title">📆 Phases without dates</h2><div class="list">${undated
            .map(({ g, p }) => `<button class="item" data-act="phase-edit" data-id="${p.id}"><span class="item-emoji">${g.emoji || '🎯'}</span><span class="grow"><b>${esc(p.name)}</b><small>${esc(g.title)} · ${money(phaseCost(p) - phaseDone(p))} to go</small></span>${icon('right', 18, 'muted')}</button>`)
            .join('')}</div></section>`
        : ''
    }`;
}

/* ================= Sheets ================= */
function goalForm(g) {
  return `
    <div class="cover-pick">
      <div class="cover-preview" style="background:${g.image_path ? `center/cover url('${esc(g.image_path)}')` : grad(g.color)}">${g.image_path ? '' : `<span>${g.emoji || '🎯'}</span>`}</div>
      <div class="stack-s grow">
        <label class="btn ghost small">${icon('image', 16)} ${g.image_path ? 'Change photo' : 'Add a photo'}<input type="file" accept="image/jpeg,image/png,image/webp" hidden data-img></label>
        <button type="button" class="btn ghost small" data-img-rm ${g.image_path ? '' : 'hidden'}>Remove photo</button>
      </div>
    </div>
    <input type="hidden" name="image_path" value="${esc(g.image_path || '')}">
    ${field('Goal', input('title', g.title || '', 'required placeholder="e.g. Buy a plot, Finish uni, Furnish home"'))}
    ${field('Icon', emojiPicker('emoji', g.emoji || '🎯'))}
    ${field('Colour', `<div class="color-pick">${Object.keys(COLORS).map((c) => `<label><input type="radio" name="color" value="${c}" ${c === (g.color || 'teal') ? 'checked' : ''}><span style="background:${grad(c)}"></span></label>`).join('')}</div>`)}
    ${field('Status', select('status', Object.entries(GOAL_STATUS).map(([k, v]) => [k, `${v.emoji} ${v.label}`]), g.status || 'planning'))}
    ${field('Description', `<textarea name="description" rows="2">${esc(g.description || '')}</textarea>`)}
    ${field('Why it matters', `<textarea name="why" rows="2" placeholder="Your motivation">${esc(g.why || '')}</textarea>`)}
    ${field('Already saved towards it', moneyInput('saved_amount', g.saved_amount || ''))}`;
}

function wireImage(form) {
  const prev = form.querySelector('.cover-preview');
  const rm = form.querySelector('[data-img-rm]');
  form.querySelector('[data-img]').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const fd = new FormData();
    fd.append('image', f);
    prev.classList.add('loading');
    try {
      const { path } = await api('upload', fd);
      form.image_path.value = path;
      prev.style.background = `center/cover url('${path}')`;
      prev.innerHTML = '';
      rm.hidden = false;
    } catch (err) {
      toast(err.message || 'Upload failed');
    } finally {
      prev.classList.remove('loading');
    }
  };
  rm.onclick = () => {
    form.image_path.value = '';
    prev.style.background = grad(form.querySelector('[name=color]:checked')?.value);
    prev.innerHTML = `<span>${form.querySelector('[name=emoji]:checked')?.value || '🎯'}</span>`;
    rm.hidden = true;
  };
}

const goalData = (d) => ({
  title: d.title.trim(),
  emoji: d.emoji || '🎯',
  color: d.color || 'teal',
  status: d.status,
  description: d.description || null,
  why: d.why || null,
  saved_amount: num(d.saved_amount),
  image_path: d.image_path || null,
});

function goalWizard() {
  const { form } = sheet({
    title: 'New goal',
    body: `${goalForm({ color: 'teal', status: 'planning' })}
      <div class="field"><span class="field-label">Quick phases</span>
      <div class="grid2">${field('How many phases?', select('nPhases', [0, 1, 2, 3, 4, 5, 6].map((n) => [n, n === 0 ? 'Add later' : n]), 3))}
      ${field('Each phase lasts', select('phaseLen', [[1, '1 month'], [2, '2 months'], [3, '3 months'], [6, '6 months'], [12, '1 year']], 2))}</div>
      ${field('Starting', input('start', todayISO().slice(0, 8) + '01', 'type="date"'))}</div>`,
    submit: 'Create goal',
    onSubmit: async (d) => {
      if (!d.title?.trim()) return false;
      const ops = [ins('goals', { ...goalData(d), sort_order: store.t.goals.length ? Math.min(...store.t.goals.map((g) => num(g.sort_order))) - 1 : 0 })];
      let s0 = d.start || todayISO();
      for (let i = 0; i < num(d.nPhases); i++) {
        const next = addMonths(s0, num(d.phaseLen, 1));
        ops.push(ins('phases', { goal_id: '@0', number: i + 1, name: `Phase ${i + 1}`, status: i === 0 ? 'doing' : 'todo', start_date: s0, end_date: addDays(next, -1) }));
        s0 = next;
      }
      const ids = await store.commit(ops);
      if (ids?.[0]) location.hash = `#/goals/${ids[0]}`;
      toast('Goal created. Rename the phases and add products.');
    },
  });
  wireImage(form);
}

function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function openPhase(g, ph) {
  const isNew = !ph;
  const phases = goalPhases(g.id);
  const prev = phases[phases.length - 1];
  const start = ph?.start_date || (prev?.end_date ? addDays(prev.end_date, 1) : todayISO());
  const cur = ph || { name: `Phase ${phases.length + 1}`, status: 'todo', start_date: start, end_date: addDays(addMonths(start, 2), -1), notes: '' };
  const idx = phases.findIndex((x) => x.id === ph?.id);
  const count = ph ? phaseProducts(ph.id).length : 0;
  sheet({
    title: isNew ? `New phase · ${g.title}` : 'Edit phase',
    body: `${field('Phase name', input('name', cur.name, 'required autofocus placeholder="e.g. Foundation, Kitchen basics, Semester 1"'))}
      <div class="grid2">${field('Starts', input('start_date', cur.start_date || '', 'type="date"'))}${field('Ends', input('end_date', cur.end_date || '', 'type="date"'))}</div>
      ${field('Status', segmented('status', Object.entries(PHASE_STATUS).map(([k, v]) => [k, `${v.emoji} ${v.label}`]), cur.status))}
      ${field('Notes', `<textarea name="notes" rows="2">${esc(cur.notes || '')}</textarea>`)}
      ${!isNew && phases.length > 1 ? `<div class="row gap-s"><button type="button" class="btn ghost small grow" data-move="-1" ${idx <= 0 ? 'disabled' : ''}>${icon('left', 16)} Move earlier</button><button type="button" class="btn ghost small grow" data-move="1" ${idx >= phases.length - 1 ? 'disabled' : ''}>Move later ${icon('right', 16)}</button></div>` : ''}`,
    submit: isNew ? 'Add phase' : 'Save',
    danger: !isNew,
    onDanger: async () => {
      if (!(await confirmSheet('Delete phase?', `"${ph.name}" and its ${count} product${count === 1 ? '' : 's'} will be removed.`))) return false;
      await store.commit(del('phases', ph.id));
      toast('Phase deleted');
      return true;
    },
    onOpen: (form, close) => {
      form.querySelectorAll('[data-move]').forEach((b) => {
        b.onclick = async () => {
          const other = phases[idx + Number(b.dataset.move)];
          if (!other) return;
          close();
          await store.commit([upd('phases', ph.id, { number: other.number }), upd('phases', other.id, { number: ph.number })]);
        };
      });
    },
    onSubmit: async (d) => {
      if (!d.name?.trim()) return false;
      if (d.start_date && d.end_date && d.end_date < d.start_date) {
        toast('The end date is before the start date');
        return false;
      }
      const data = { name: d.name.trim(), start_date: d.start_date || null, end_date: d.end_date || null, status: d.status || 'todo', notes: d.notes || null };
      if (isNew) await store.commit(ins('phases', { ...data, goal_id: g.id, number: (phases.length ? Math.max(...phases.map((x) => num(x.number))) : 0) + 1 }));
      else await store.commit(upd('phases', ph.id, data));
    },
  });
}

function pickPhaseFirst({ goal } = {}) {
  const opts = goal ? goalPhases(Number(goal)).map((ph) => [ph.id, ph.name]) : phaseOptions();
  return opts;
}

function openProduct({ phaseId, product, goal } = {}) {
  const opts = pickPhaseFirst({ goal: goal || (product ? productGoal(product)?.id : null) });
  if (!opts.length) return toast('Add a phase first');
  const row = product || {};
  const defPhase = phaseId || row.phase_id || (goal ? currentPhase(getGoal(Number(goal)))?.id : null) || opts[0][0];
  const { form } = sheet({
    title: product ? 'Edit product' : 'Add product',
    body: `${field('Name', input('name', row.name || '', 'required list="dl-names" autocomplete="off" placeholder="e.g. Fridge, Curtains, Tiles"'))}${nameList()}
      ${field('Type', typeInput(row.type_id))}
      <div class="grid2">${field('Quantity', input('quantity', row.quantity ?? 1, 'inputmode="decimal"'))}${field('Unit price', moneyInput('unit_price', row.unit_price ?? ''))}</div>
      <div class="preview-box"><small>Total</small><b class="row-est">${money(lineTotal(row))}</b></div>
      ${field('Phase', select('phase_id', opts, defPhase))}
      ${product ? `<label class="check-row"><input type="checkbox" name="status" ${row.status ? 'checked' : ''}><span>Purchased${row.purchased_on ? ` on ${fmtDate(row.purchased_on)}` : ''}</span></label>` : ''}`,
    submit: product ? 'Save' : 'Add',
    danger: !!product,
    onDanger: async () => {
      if (!(await confirmSheet('Delete product?', `"${row.name}" will be removed.`))) return false;
      await store.commit(del('products', row.id));
      return true;
    },
    onSubmit: async (d) => {
      if (!d.name?.trim()) return false;
      const ops = [];
      const type_id = resolveType(d.type_name, ops);
      const data = { name: d.name.trim(), type_id, quantity: num(d.quantity, 1), unit_price: num(d.unit_price), phase_id: Number(d.phase_id) };
      if (product) {
        const status = d.status ? 1 : 0;
        data.status = status;
        if (status !== (row.status ? 1 : 0)) data.purchased_on = status ? todayISO() : null;
        ops.push(upd('products', row.id, data));
      } else ops.push(ins('products', { ...data, status: 0 }));
      await store.commit(ops);
      toast(product ? 'Saved' : 'Added');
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
}

on({
  'goal-filter': ({ k }) => {
    filter = k;
    window.dispatchEvent(new Event('rerender'));
  },
  'goal-view': ({ id, v }) => {
    goalView[id] = v;
    window.dispatchEvent(new Event('rerender'));
  },
  'board-group': ({ k }) => {
    closedGroups.has(k) ? closedGroups.delete(k) : closedGroups.add(k);
    window.dispatchEvent(new Event('rerender'));
  },
  'goal-new': () => goalWizard(),
  'goals-pdf': () => exportReport({ sections: ['goals'] }),
  'goal-edit': ({ id }) => {
    const g = getGoal(Number(id));
    const { form } = sheet({
      title: 'Edit goal',
      body: goalForm(g),
      onSubmit: async (d) => {
        if (!d.title?.trim()) return false;
        await store.commit(upd('goals', g.id, goalData(d)));
      },
    });
    wireImage(form);
  },
  'goal-save': ({ id }) => {
    const g = getGoal(Number(id));
    sheet({
      title: `Savings · ${g.title}`,
      body: `${field('Add to savings', moneyInput('amount', '', 'autofocus'), `Currently saved: ${money(g.saved_amount)}. Use a minus amount to take money out.`)}`,
      submit: 'Update',
      onSubmit: async (d) => {
        if (!num(d.amount)) return false;
        await store.commit(upd('goals', g.id, { saved_amount: Math.max(0, num(g.saved_amount) + num(d.amount)) }));
        toast(num(d.amount) > 0 ? `+${money(d.amount)} saved 🎉` : 'Savings updated');
      },
    });
  },
  'goal-menu': async ({ id }) => {
    const g = getGoal(Number(id));
    const o = await pickSheet(g.title, [
      { k: 'edit', emoji: '✏️', label: 'Edit goal and photo' },
      { k: 'phase', emoji: '🪜', label: 'Add a phase' },
      { k: 'dup', emoji: '🧬', label: 'Duplicate goal' },
      { k: 'pdf', emoji: '📄', label: 'Export goal to PDF' },
      { k: 'done', emoji: '🏆', label: g.status === 'done' ? 'Mark as active again' : 'Mark as achieved' },
      { k: 'delete', emoji: '🗑️', label: 'Delete goal' },
    ]);
    if (!o) return;
    if (o.k === 'edit') return runAction('goal-edit', { dataset: { id } });
    if (o.k === 'phase') return openPhase(g);
    if (o.k === 'pdf') return exportReport({ sections: ['goals'], goalId: g.id });
    if (o.k === 'done') {
      await store.commit(upd('goals', g.id, { status: g.status === 'done' ? 'active' : 'done' }));
      if (g.status !== 'done') toast('Goal achieved! 🏆');
    }
    if (o.k === 'dup') {
      const ops = [ins('goals', { ...goalData({ ...g, title: g.title + ' (copy)' }), status: 'planning', saved_amount: 0 })];
      for (const ph of goalPhases(g.id)) {
        ops.push(ins('phases', { goal_id: '@0', number: ph.number, name: ph.name, start_date: ph.start_date, end_date: ph.end_date, status: 'todo', notes: ph.notes }));
        const ref = `@${ops.length - 1}`;
        for (const p of phaseProducts(ph.id)) ops.push(ins('products', { phase_id: ref, name: p.name, type_id: p.type_id, quantity: p.quantity, unit_price: p.unit_price, status: 0 }));
      }
      const ids = await store.commit(ops);
      if (ids?.[0]) location.hash = `#/goals/${ids[0]}`;
      toast('Goal duplicated');
    }
    if (o.k === 'delete' && (await confirmSheet('Delete goal?', `"${g.title}" with all its phases and ${goalProducts(g.id).length} products will be removed for good.`))) {
      location.hash = '#/goals';
      await store.commit(del('goals', g.id));
      toast('Goal deleted');
    }
  },
  'phase-new': ({ g }) => openPhase(getGoal(Number(g))),
  'phase-edit': ({ id }) => {
    const ph = store.byId('phases', Number(id));
    if (ph) openPhase(getGoal(ph.goal_id), ph);
  },
  'product-new': ({ phase, goal }) => {
    const fromFilter = dtFilter('products', 'phase');
    openProduct({ phaseId: phase ? Number(phase) : fromFilter ? Number(fromFilter) : null, goal: goal || dtFilter('products', 'goal') || null });
  },
  'product-edit': ({ id }) => {
    const p = store.byId('products', Number(id));
    if (p) openProduct({ product: p });
  },
  'product-del': async ({ id }) => {
    const p = store.byId('products', Number(id));
    if (!p || !(await confirmSheet('Delete product?', `"${p.name}" will be removed.`))) return;
    store.commit(del('products', p.id));
  },
});
