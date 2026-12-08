// Goals side: goals → named phases with timelines → needs (items with costs).
import { store } from '../store.js';
import { esc, money, num, uid, compact, pct, fmtDate, todayISO, addMonths, imageToDataURL, daysBetween } from '../utils.js';
import { icon } from '../icons.js';
import { on, runAction, sheet, toast, confirmSheet, field, input, moneyInput, select, segmented, emptyState, pageHeader, pickSheet, emojiPicker, bar, ring } from '../ui.js';
import {
  GOAL_STATUS, PHASE_STATUS, needCost, phaseCost, phaseDone, goalCost, goalProgress, goalSpan, currentPhase, monthlyNeeded, recordPrice,
} from '../model.js';
import { goalInsights } from '../insights.js';
import { insightsBlock, subnav } from './common.js';
import { exportReport } from '../report.js';

const COLORS = { teal: ['#0f766e', '#14b8a6'], indigo: ['#4338ca', '#818cf8'], rose: ['#be123c', '#fb7185'], amber: ['#b45309', '#fbbf24'], violet: ['#6d28d9', '#a78bfa'], sky: ['#0369a1', '#38bdf8'], green: ['#15803d', '#4ade80'], slate: ['#334155', '#94a3b8'] };
const grad = (c) => {
  const [a, b] = COLORS[c] || COLORS.teal;
  return `linear-gradient(135deg, ${a}, ${b})`;
};
const PRIORITY = { high: '🔴 High', medium: '🟡 Medium', low: '🟢 Low' };
const goalsNav = (c) => subnav([['#/goals', 'Goals', 'list'], ['#/goals/roadmap', 'Roadmap', 'roadmap']], c);
const getGoal = (id) => store.state.goals.find((g) => g.id === id);
let filter = 'open';

function cover(g, cls = '') {
  return `<div class="cover ${cls}" style="background:${g.image ? `center/cover no-repeat url('${g.image}')` : grad(g.color)}">${g.image ? '' : `<span class="cover-emoji">${g.emoji || '🎯'}</span>`}</div>`;
}

/* ================= List ================= */
export function renderGoals() {
  const all = store.state.goals;
  const list = all.filter((g) => (filter === 'open' ? g.status !== 'done' : filter === 'all' ? true : g.status === filter));
  const totals = all.filter((g) => g.status !== 'done').reduce((a, g) => {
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
    return `<a class="goal-card" href="#/goals/${g.id}">
      ${cover(g)}
      <div class="goal-body">
        <div class="row between"><small class="eyebrow">${GOAL_STATUS[g.status]?.emoji} ${GOAL_STATUS[g.status]?.label} · ${g.phases.length} phase${g.phases.length === 1 ? '' : 's'}</small>${g.priority ? `<small>${PRIORITY[g.priority].split(' ')[0]}</small>` : ''}</div>
        <h3>${esc(g.title)}</h3>
        ${ph ? `<small class="muted">Now: <b>${esc(ph.name)}</b>${ph.end ? ` · until ${fmtDate(ph.end, { day: 'numeric', month: 'short' })}` : ''}</small>` : ''}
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
        : emptyState('🎯', 'Dream it, then plan it', 'Create a goal, break it into named phases with timelines, and list everything you need.')
    }
    <button class="fab" data-act="goal-new" aria-label="New goal">${icon('plus', 26)}</button>`;
}

/* ================= Detail ================= */
const openPhases = new Set();
export function renderGoal({ id }) {
  const g = getGoal(id);
  if (!g) return `${pageHeader('Goal', { back: '#/goals' })}${emptyState('🤷', 'Goal not found', 'It may have been deleted.')}`;
  const p = goalProgress(g);
  const mn = monthlyNeeded(g);
  const cur = currentPhase(g);
  if (cur && !openPhases.size) openPhases.add(cur.id);

  const phaseCard = (ph, idx) => {
    const cost = phaseCost(ph);
    const done = phaseDone(ph);
    const open = openPhases.has(ph.id);
    const late = ph.end && ph.status !== 'done' && ph.end < todayISO();
    return `<div class="phase ${open ? 'open' : ''} st-${ph.status}">
      <button class="phase-head" data-act="phase-toggle" data-id="${ph.id}">
        <span class="phase-num">${ph.status === 'done' ? icon('check', 16) : idx + 1}</span>
        <span class="grow"><b>${esc(ph.name)}</b>
          <small>${ph.start || ph.end ? `${fmtDate(ph.start, { day: 'numeric', month: 'short' })} → ${fmtDate(ph.end, { day: 'numeric', month: 'short', year: 'numeric' })}` : 'No dates'}${late ? ' · <span class="neg">overdue</span>' : ''}</small></span>
        <span class="right"><b>${compact(cost)}</b><small>${ph.needs.filter((n) => n.done).length}/${ph.needs.length}</small></span>
        ${icon('down', 18, 'chev')}
      </button>
      ${
        open
          ? `<div class="phase-body">
        ${bar(cost ? done / cost : 0)}
        <div class="row between small muted"><span>${PHASE_STATUS[ph.status].emoji} ${PHASE_STATUS[ph.status].label}</span><span>${money(done)} of ${money(cost)} done</span></div>
        ${ph.notes ? `<p class="small">${esc(ph.notes)}</p>` : ''}
        <div class="list">${ph.needs
          .map(
            (n) => `<div class="item month-item ${n.done ? 'paid' : ''}">
          <button class="check ${n.done ? 'on' : ''}" data-act="need-toggle" data-g="${g.id}" data-p="${ph.id}" data-id="${n.id}" aria-label="Done">${icon('check', 16)}</button>
          <button class="grow item-main" data-act="need-edit" data-g="${g.id}" data-p="${ph.id}" data-id="${n.id}">
            <b>${esc(n.name)}</b><small>${num(n.qty, 1) !== 1 ? num(n.qty, 1) + ' × ' + money(n.price) : money(n.price)}${n.category ? ' · ' + esc(n.category) : ''}${n.notes ? ' · ' + esc(n.notes) : ''}</small></button>
          <b class="amount">${money(needCost(n))}</b></div>`
          )
          .join('') || '<p class="muted small">No needs yet.</p>'}</div>
        <div class="row gap-s mt-s">
          <button class="btn small grow" data-act="need-new" data-g="${g.id}" data-p="${ph.id}">${icon('plus', 16)} Add need</button>
          <button class="btn ghost small" data-act="phase-edit" data-g="${g.id}" data-id="${ph.id}">${icon('edit', 16)} Phase</button>
        </div></div>`
          : ''
      }</div>`;
  };

  return `<div class="goal-detail">
    <div class="goal-cover-wrap">${cover(g, 'big')}
      <div class="cover-bar"><a class="icon-btn glass" href="#/goals" aria-label="Back">${icon('left', 22)}</a><span class="grow"></span>
      <button class="icon-btn glass" data-act="goal-menu" data-id="${g.id}" aria-label="Goal options">${icon('dots')}</button></div>
    </div>
    <div class="goal-head card">
      <small class="eyebrow">${GOAL_STATUS[g.status]?.emoji} ${GOAL_STATUS[g.status]?.label}${g.category ? ' · ' + esc(g.category) : ''}${g.priority ? ' · ' + PRIORITY[g.priority] : ''}</small>
      <h1>${g.image ? '' : ''}${esc(g.title)}</h1>
      ${g.description ? `<p>${esc(g.description)}</p>` : ''}
      ${g.why ? `<p class="why">💭 <i>${esc(g.why)}</i></p>` : ''}
      <div class="row gap goal-stats">
        ${ring(p.money, { size: 70, stroke: 7 })}
        <div class="grow stat-grid">
          <div><small>Total</small><b>${money(p.cost)}</b></div>
          <div><small>Covered</small><b>${money(p.funded)}</b></div>
          <div><small>Remaining</small><b>${money(p.remaining)}</b></div>
          <div><small>${mn ? 'Save / month' : 'Items done'}</small><b>${mn ? money(mn) : `${p.doneNeeds}/${p.needs}`}</b></div>
        </div>
      </div>
      <div class="row gap-s mt-s"><button class="btn small grow" data-act="goal-save" data-id="${g.id}">${icon('wallet', 16)} Add savings${num(g.saved) ? ` <small>(${compact(g.saved)})</small>` : ''}</button>
      <button class="btn ghost small" data-act="goal-edit" data-id="${g.id}">${icon('edit', 16)} Edit</button></div>
    </div>
    ${g.phases.length ? `<section class="card"><h3 class="card-title">${icon('calendar', 18)} Timeline</h3>${gantt([{ g, phases: g.phases }])}</section>` : ''}
    <section class="section">
      <div class="row between"><h2 class="section-title">${icon('layers', 18)} Phases</h2><button class="btn small" data-act="phase-new" data-g="${g.id}">${icon('plus', 16)} Phase</button></div>
      <div class="phases">${g.phases.map(phaseCard).join('') || emptyState('🪜', 'Break it into phases', 'Give each phase a name and a timeline, e.g. "Phase 1: Kitchen basics, Jan–Feb".')}</div>
    </section>
  </div>`;
}

/* ---------- Gantt / roadmap ---------- */
function gantt(rows) {
  const phases = rows.flatMap((r) => r.phases.filter((p) => p.start && p.end));
  if (!phases.length) return '<p class="muted small">Add start and end dates to phases to see the timeline.</p>';
  let start = phases.map((p) => p.start).sort()[0];
  let end = phases.map((p) => p.end).sort().at(-1);
  start = start.slice(0, 8) + '01';
  const e = new Date(end);
  end = new Date(e.getFullYear(), e.getMonth() + 1, 0).toISOString().slice(0, 10);
  const span = Math.max(1, daysBetween(start, end));
  const pos = (d) => Math.max(0, Math.min(100, (daysBetween(start, d) / span) * 100));
  const months = [];
  for (let d = new Date(start); d <= new Date(end); d.setMonth(d.getMonth() + 1)) months.push(d.toISOString().slice(0, 10));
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
        .filter((p) => p.start && p.end)
        .map((p) => {
          const l = pos(p.start);
          const w = Math.max(3, pos(p.end) - l);
          const c = phaseCost(p);
          const tip = `${esc(p.name)}: ${esc(fmtDate(p.start))} → ${esc(fmtDate(p.end))} · ${esc(money(c))}`;
          const inside = w >= 30;
          const outside = inside ? '' : l + w <= 60
            ? `<span class="gantt-label" style="left:calc(${l + w}% + 6px)">${esc(p.name)}</span>`
            : `<span class="gantt-label" style="right:calc(${100 - l}% + 6px)">${esc(p.name)}</span>`;
          return `<div class="gantt-row"><div class="gantt-bar st-${p.status}" style="left:${l}%;width:${w}%;--g:${grad(g.color)}" data-tip="${tip}">
            ${inside ? `<span>${esc(p.name)}</span>` : ''}</div>${outside}</div>`;
        })
        .join('')}`
      )
      .join('')}
  </div>`;
}

export function renderRoadmap() {
  const goals = store.state.goals.filter((g) => g.status !== 'done');
  const t = todayISO();
  const upcoming = goals
    .flatMap((g) => g.phases.filter((p) => p.status !== 'done' && p.end).map((p) => ({ g, p })))
    .sort((a, b) => a.p.end.localeCompare(b.p.end))
    .slice(0, 8);
  return `${pageHeader('Goals')}${goalsNav('roadmap')}
    <section class="card"><h3 class="card-title">${icon('calendar', 18)} All phases</h3>${gantt(goals.map((g) => ({ g, phases: g.phases, label: true })))}</section>
    <section class="section"><h2 class="section-title">${icon('clock', 18)} Coming up</h2>
    ${
      upcoming.length
        ? `<div class="list">${upcoming
            .map(
              ({ g, p }) => `<a class="item" href="#/goals/${g.id}"><span class="item-emoji">${g.emoji || '🎯'}</span>
        <span class="grow"><b>${esc(p.name)}</b><small>${esc(g.title)} · ${money(phaseCost(p) - phaseDone(p))} to go</small></span>
        <span class="right"><b class="${p.end < t ? 'neg' : ''}">${fmtDate(p.end, { day: 'numeric', month: 'short' })}</b><small>${p.end < t ? 'overdue' : daysBetween(t, p.end) + ' days'}</small></span></a>`
            )
            .join('')}</div>`
        : '<p class="muted">No dated phases yet.</p>'
    }</section>`;
}

/* ---------- Goal sheets ---------- */
function goalForm(g) {
  return `
    <div class="cover-pick">
      <div class="cover-preview" style="background:${g.image ? `center/cover url('${g.image}')` : grad(g.color)}">${g.image ? '' : `<span>${g.emoji || '🎯'}</span>`}</div>
      <div class="stack-s grow">
        <label class="btn ghost small">${icon('image', 16)} ${g.image ? 'Change photo' : 'Add a photo'}<input type="file" accept="image/*" hidden data-img></label>
        ${g.image ? `<button type="button" class="btn ghost small" data-img-rm>Remove photo</button>` : ''}
      </div>
    </div>
    <input type="hidden" name="image" value="">
    ${field('Goal', input('title', g.title || '', 'required placeholder="e.g. Buy a plot, Finish uni, Furnish home"'))}
    ${field('Icon', emojiPicker('emoji', g.emoji || '🎯'))}
    ${field('Colour', `<div class="color-pick">${Object.keys(COLORS).map((c) => `<label><input type="radio" name="color" value="${c}" ${c === (g.color || 'teal') ? 'checked' : ''}><span style="background:${grad(c)}"></span></label>`).join('')}</div>`)}
    <div class="grid2">${field('Status', select('status', Object.entries(GOAL_STATUS).map(([k, v]) => [k, `${v.emoji} ${v.label}`]), g.status || 'planning'))}
    ${field('Priority', select('priority', Object.entries(PRIORITY), g.priority || 'medium'))}</div>
    ${field('Category', input('category', g.category || '', 'placeholder="Home, Education, Family, Car…"'))}
    ${field('Description', `<textarea name="description" rows="2">${esc(g.description || '')}</textarea>`)}
    ${field('Why it matters', `<textarea name="why" rows="2" placeholder="Your motivation">${esc(g.why || '')}</textarea>`)}
    <div class="grid2">${field('Already saved', moneyInput('saved', g.saved || ''))}${field('Extra target', moneyInput('extraTarget', g.extraTarget || ''), 'Money needed beyond listed items')}</div>`;
}

function wireImage(form, g) {
  let img = g.image || '';
  form.image.value = '__keep';
  const prev = form.querySelector('.cover-preview');
  form.querySelector('[data-img]').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    img = await imageToDataURL(f);
    form.image.value = img;
    prev.style.background = `center/cover url('${img}')`;
    prev.innerHTML = '';
  };
  const rm = form.querySelector('[data-img-rm]');
  if (rm) rm.onclick = () => {
    form.image.value = '';
    prev.style.background = grad(form.querySelector('[name=color]:checked')?.value);
    prev.innerHTML = `<span>${form.querySelector('[name=emoji]:checked')?.value || '🎯'}</span>`;
    rm.remove();
  };
}

function applyGoal(g, d) {
  Object.assign(g, {
    title: d.title.trim(), emoji: d.emoji || '🎯', color: d.color, status: d.status, priority: d.priority, category: d.category,
    description: d.description, why: d.why, saved: num(d.saved), extraTarget: num(d.extraTarget),
  });
  if (d.image !== '__keep') g.image = d.image || null;
}

function goalWizard() {
  const tmp = { color: 'teal', status: 'planning', priority: 'medium' };
  const { form } = sheet({
    title: 'New goal',
    body: goalForm(tmp) + `
      <div class="field"><span class="field-label">Quick phases</span>
      <div class="grid2">${field('How many phases?', select('nPhases', [0, 1, 2, 3, 4, 5, 6].map((n) => [n, n === 0 ? 'Add later' : n]), 3))}
      ${field('Each phase lasts', select('phaseLen', [[1, '1 month'], [2, '2 months'], [3, '3 months'], [6, '6 months'], [12, '1 year']], 2))}</div>
      ${field('Starting', input('start', todayISO().slice(0, 8) + '01', 'type="date"'))}</div>`,
    submit: 'Create goal',
    onSubmit: (d) => {
      if (!d.title?.trim()) return false;
      const g = { id: uid(), createdAt: new Date().toISOString(), phases: [], image: null };
      applyGoal(g, d);
      let s0 = d.start || todayISO();
      for (let i = 0; i < num(d.nPhases); i++) {
        const e = addMonths(s0, num(d.phaseLen, 1));
        const end = new Date(new Date(e).getTime() - 86400000).toISOString().slice(0, 10);
        g.phases.push({ id: uid(), name: `Phase ${i + 1}`, status: i === 0 ? 'doing' : 'todo', start: s0, end, notes: '', needs: [] });
        s0 = e;
      }
      store.update((s) => s.goals.unshift(g));
      location.hash = `#/goals/${g.id}`;
      toast('Goal created — rename phases and add what you need');
    },
  });
  wireImage(form, tmp);
}

on({
  'goal-filter': ({ k }) => {
    filter = k;
    store.update(() => {});
  },
  'goal-new': () => goalWizard(),
  'goals-pdf': () => exportReport({ sections: ['goals'] }),
  'goal-edit': ({ id }) => {
    const g = getGoal(id);
    const { form } = sheet({
      title: 'Edit goal',
      body: goalForm(g),
      onSubmit: (d) => {
        if (!d.title?.trim()) return false;
        store.update(() => applyGoal(g, d));
      },
    });
    wireImage(form, g);
  },
  'goal-save': ({ id }) => {
    const g = getGoal(id);
    sheet({
      title: `Add savings · ${g.title}`,
      body: `${field('Amount', moneyInput('amount', '', 'autofocus required'), `Currently saved: ${money(g.saved)}`)}`,
      submit: 'Add',
      onSubmit: (d) => {
        store.update(() => (g.saved = num(g.saved) + num(d.amount)));
        toast(`+${money(d.amount)} saved 🎉`);
      },
    });
  },
  'goal-menu': async ({ id }) => {
    const g = getGoal(id);
    const o = await pickSheet(g.title, [
      { k: 'edit', emoji: '✏️', label: 'Edit goal & photo' },
      { k: 'dup', emoji: '🧬', label: 'Duplicate goal' },
      { k: 'pdf', emoji: '📄', label: 'Export goal to PDF' },
      { k: 'done', emoji: '🏆', label: g.status === 'done' ? 'Mark as active again' : 'Mark as achieved' },
      { k: 'delete', emoji: '🗑️', label: 'Delete goal' },
    ]);
    if (!o) return;
    if (o.k === 'edit') return runAction('goal-edit', { dataset: { id } });
    if (o.k === 'pdf') return exportReport({ sections: ['goals'], goalId: id });
    if (o.k === 'done') {
      store.update(() => (g.status = g.status === 'done' ? 'active' : 'done'));
      if (g.status === 'done') toast('Goal achieved! 🏆');
    }
    if (o.k === 'dup') {
      const c = JSON.parse(JSON.stringify(g));
      c.id = uid();
      c.title += ' (copy)';
      c.phases.forEach((p) => ((p.id = uid()), p.needs.forEach((n) => (n.id = uid()))));
      store.update((s) => s.goals.unshift(c));
      location.hash = `#/goals/${c.id}`;
    }
    if (o.k === 'delete' && (await confirmSheet('Delete goal?', `"${g.title}" with all its phases and needs will be removed.`))) {
      store.update((s) => (s.goals = s.goals.filter((x) => x.id !== id)), { undo: true });
      location.hash = '#/goals';
      toast('Goal deleted', { undo: () => store.undo() });
    }
  },
  'phase-toggle': ({ id }) => {
    openPhases.has(id) ? openPhases.delete(id) : openPhases.add(id);
    store.update(() => {});
  },
  'phase-new': ({ g }) => openPhase(getGoal(g)),
  'phase-edit': ({ g, id }) => {
    const goal = getGoal(g);
    openPhase(goal, goal.phases.find((p) => p.id === id));
  },
  'need-new': ({ g, p }) => openNeed(getGoal(g), p),
  'need-edit': ({ g, p, id }) => {
    const goal = getGoal(g);
    openNeed(goal, p, goal.phases.find((x) => x.id === p).needs.find((n) => n.id === id));
  },
  'need-toggle': ({ g, p, id }) =>
    store.update(() => {
      const n = getGoal(g).phases.find((x) => x.id === p).needs.find((x) => x.id === id);
      n.done = !n.done;
      n.doneAt = n.done ? todayISO() : null;
      const ph = getGoal(g).phases.find((x) => x.id === p);
      if (ph.needs.length && ph.needs.every((x) => x.done)) {
        ph.status = 'done';
        toast(`"${ph.name}" complete! ✅`);
      } else if (ph.status === 'done') ph.status = 'doing';
    }),
});
function openPhase(g, ph) {
  const isNew = !ph;
  const last = g.phases.at(-1);
  ph ||= { name: `Phase ${g.phases.length + 1}`, status: 'todo', start: last?.end ? addMonths(last.end, 0) : todayISO(), end: '', notes: '', needs: [] };
  if (isNew && !ph.end) ph.end = addMonths(ph.start, 2);
  sheet({
    title: isNew ? 'New phase' : 'Edit phase',
    body: `${field('Phase name', input('name', ph.name, 'required autofocus placeholder="e.g. Foundation, Kitchen basics, Semester 1"'))}
      <div class="grid2">${field('Starts', input('start', ph.start || '', 'type="date"'))}${field('Ends', input('end', ph.end || '', 'type="date"'))}</div>
      ${field('Status', segmented('status', Object.entries(PHASE_STATUS).map(([k, v]) => [k, `${v.emoji} ${v.label}`]), ph.status))}
      ${field('Notes', `<textarea name="notes" rows="2">${esc(ph.notes || '')}</textarea>`)}
      ${!isNew ? `<div class="row gap-s"><button type="button" class="btn ghost small grow" data-move="-1">${icon('left', 16)} Move earlier</button><button type="button" class="btn ghost small grow" data-move="1">Move later ${icon('right', 16)}</button></div>` : ''}`,
    submit: isNew ? 'Add phase' : 'Save',
    danger: !isNew,
    onDanger: async () => {
      if (!(await confirmSheet('Delete phase?', `"${ph.name}" and its ${ph.needs.length} needs will be removed.`))) return false;
      store.update(() => (g.phases = g.phases.filter((x) => x.id !== ph.id)), { undo: true });
      toast('Phase deleted', { undo: () => store.undo() });
      return true;
    },
    onSubmit: (d) => {
      if (d.end && d.start && d.end < d.start) {
        toast('End date is before start date');
        return false;
      }
      store.update(() => {
        const rec = isNew ? { id: uid(), needs: [] } : ph;
        Object.assign(rec, { name: d.name.trim() || rec.name, start: d.start, end: d.end, status: d.status, notes: d.notes });
        if (isNew) {
          g.phases.push(rec);
          openPhases.add(rec.id);
        }
      });
    },
    onOpen: (form, close) =>
      form.querySelectorAll('[data-move]').forEach(
        (b) =>
          (b.onclick = () => {
            const i = g.phases.indexOf(ph);
            const j = i + +b.dataset.move;
            if (j < 0 || j >= g.phases.length) return;
            store.update(() => ([g.phases[i], g.phases[j]] = [g.phases[j], g.phases[i]]));
            close();
          })
      ),
  });
}

function openNeed(g, phaseId, n) {
  const isNew = !n;
  n ||= { qty: 1, done: false };
  const ph = g.phases.find((p) => p.id === phaseId);
  const names = Object.values(store.state.prices).map((p) => `<option value="${esc(p.name)}">`).join('');
  const { form } = sheet({
    title: isNew ? `Add to ${ph.name}` : 'Edit need',
    body: `${field('What do you need?', input('name', n.name || '', 'required autofocus list="need-names" autocomplete="off" placeholder="e.g. Microwave, Semester fees, Cement x20"'))}
      <datalist id="need-names">${names}</datalist>
      <div class="grid2">${field('Price', moneyInput('price', n.price ?? ''))}${field('Quantity', input('qty', n.qty ?? 1, 'inputmode="decimal"'))}</div>
      ${field('Area / category', input('category', n.category || '', 'placeholder="Kitchen, Fees, Materials…"'))}
      ${field('Phase', select('phase', g.phases.map((p) => [p.id, p.name]), phaseId))}
      ${field('Notes / where to buy', input('notes', n.notes || ''))}
      <label class="check-row"><input type="checkbox" name="done" ${n.done ? 'checked' : ''}><span>Got it / paid</span></label>`,
    submit: isNew ? 'Add' : 'Save',
    danger: !isNew,
    onDanger: () => {
      store.update(() => (ph.needs = ph.needs.filter((x) => x.id !== n.id)), { undo: true });
      toast('Removed', { undo: () => store.undo() });
      return true;
    },
    onSubmit: (d) => {
      if (!d.name?.trim()) return false;
      store.update(() => {
        const rec = isNew ? { id: uid() } : n;
        Object.assign(rec, { name: d.name.trim(), price: num(d.price), qty: num(d.qty, 1), category: d.category, notes: d.notes, done: d.done });
        if (isNew) ph.needs.push(rec);
        if (d.phase !== phaseId) {
          ph.needs = ph.needs.filter((x) => x.id !== rec.id);
          g.phases.find((p) => p.id === d.phase).needs.push(rec);
          openPhases.add(d.phase);
        }
        recordPrice(rec.name, rec.price, {});
      });
      if (isNew) setTimeout(() => toast('Added — add another?'), 50);
    },
  });
  form.name.addEventListener('change', () => {
    const p = store.state.prices[form.name.value.trim().toLowerCase()];
    if (p && !form.price.value) form.price.value = p.history.at(-1)?.price ?? '';
  });
}
