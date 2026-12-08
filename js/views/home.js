// Dashboard: a one-screen overview of money, this month, meals and goals.
import { store } from '../store.js';
import { esc, money, num, pct, monthKey, fmtMonth, compact } from '../utils.js';
import { icon } from '../icons.js';
import { ring, bar } from '../ui.js';
import {
  activePlan, planTotal, monthByPeriod, monthBudget, monthSpent, monthItems, activeMenu, menuGrid, SLOTS, dishCost, dayCost,
  menuWeekCost, goalsSorted, goalProgress, currentPhase, TIERS, lineTotal,
} from '../model.js';
import { allInsights } from '../insights.js';
import { insightCard } from './common.js';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function renderHome() {
  const plan = activePlan();
  const total = planTotal(plan);
  const income = num(plan?.income);
  const left = income - total;
  const m = monthByPeriod(monthKey());
  const mItems = m ? monthItems(m.id) : [];
  const menu = activeMenu();
  const today = menu ? menuGrid(menu)[(new Date().getDay() + 6) % 7] : null;
  const goals = goalsSorted().filter((g) => g.status !== 'done').slice(0, 3);
  const tips = allInsights().slice(0, 4);
  const toBuy = store.t.products.filter((p) => !p.status);
  const name = store.settings.owner_name;

  return `
  <header class="home-head">
    <div><small class="muted">${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</small>
    <h1>${greeting()}${name ? ', ' + esc(name) : ''} 👋</h1></div>
    <a class="icon-btn" href="#/more" aria-label="Settings">${icon('settings')}</a>
  </header>

  ${
    plan
      ? `<a class="card hero home-hero" href="#/budget/plan/${plan.id}">
    <div class="row between"><small class="eyebrow">${TIERS[plan.tier]?.emoji || ''} ${esc(plan.name)}</small>${icon('right', 18)}</div>
    <div class="row gap center-y">
      ${ring(income ? Math.min(1, total / income) : 0, { size: 84, stroke: 9, color: left < 0 ? 'var(--bad-on-hero)' : 'var(--on-hero)', label: income ? pct(total / income) : '—' })}
      <div class="grow">
        <small>Monthly cost</small><div class="hero-big">${money(total)}</div>
        <small>${income ? (left >= 0 ? `${money(left)} left of ${money(income)}` : `${money(-left)} over your ${money(income)} income`) : 'Set an income to see what is left'}</small>
      </div>
    </div></a>`
      : `<a class="card hero home-hero" href="#/budget"><b>Create your first budget plan →</b></a>`
  }

  <div class="tiles">
    <a class="tile" href="#/budget/month">
      <span class="tile-ic c-blue">${icon('calendar')}</span>
      <small>${fmtMonth(monthKey())}</small>
      ${m ? `<b>${money(monthSpent(m))}</b><small class="muted">of ${compact(monthBudget(m))} · ${mItems.filter((i) => i.status).length}/${mItems.length} paid</small>${bar(monthBudget(m) ? monthSpent(m) / monthBudget(m) : 0)}` : '<b>Not started</b><small class="muted">Tap to start tracking</small>'}
    </a>
    <a class="tile" href="#/goals/products">
      <span class="tile-ic c-purple">${icon('target')}</span>
      <small>Goals: still to buy</small>
      <b>${money(toBuy.reduce((a, p) => a + lineTotal(p), 0))}</b><small class="muted">${toBuy.length} product${toBuy.length === 1 ? '' : 's'}</small>
    </a>
    <a class="tile" href="#/meals">
      <span class="tile-ic c-orange">${icon('utensils')}</span>
      <small>Meals this week</small>
      ${menu ? `<b>${money(menuWeekCost(menu))}</b><small class="muted">${money(menuWeekCost(menu) / 7)} / day avg</small>` : '<b>No menu</b><small class="muted">Plan your week</small>'}
    </a>
    <a class="tile" href="#/prices">
      <span class="tile-ic c-green">${icon('tag')}</span>
      <small>Prices tracked</small>
      <b>${new Set(store.t.price_history.map((h) => h.item_name.trim().toLowerCase())).size}</b><small class="muted">See what went up</small>
    </a>
  </div>

  ${
    today && SLOTS.some((s) => today[s.id])
      ? `<section class="card">
    <div class="row between"><h3 class="card-title">${icon('utensils', 18)} Today's meals</h3><b>${money(dayCost(today))}</b></div>
    <div class="today-meals">${SLOTS.map((sl) => {
      const d = today[sl.id];
      return `<a href="#/meals" class="today-meal ${d ? '' : 'empty'}"><span>${d ? d.emoji || '🍲' : sl.emoji}</span><small>${sl.label}</small><b>${d ? esc(d.name) : '—'}</b>${d ? `<small class="muted">${money(dishCost(d))}</small>` : ''}</a>`;
    }).join('')}</div></section>`
      : ''
  }

  <section class="section">
    <div class="row between"><h2 class="section-title">${icon('target', 18)} Goals</h2><a class="link" href="#/goals">See all</a></div>
    ${
      goals.length
        ? `<div class="stack">${goals
            .map((g) => {
              const p = goalProgress(g);
              const ph = currentPhase(g);
              return `<a class="goal-mini" href="#/goals/${g.id}"><span class="goal-mini-ic" style="${g.image_path ? `background:center/cover url('${esc(g.image_path)}')` : ''}">${g.image_path ? '' : g.emoji || '🎯'}</span>
            <span class="grow"><b>${esc(g.title)}</b><small class="muted">${ph ? esc(ph.name) + ' · ' : ''}${money(p.remaining)} to go</small>${bar(p.money)}</span><b>${pct(p.money)}</b></a>`;
            })
            .join('')}</div>`
        : `<a class="card dashed center" href="#/goals">${icon('plus')} Add your first goal</a>`
    }
  </section>

  ${tips.length ? `<section class="section"><h2 class="section-title">${icon('bulb', 18)} Suggestions for you</h2><div class="stack">${tips.map(insightCard).join('')}</div></section>` : ''}

  <section class="section">
    <h2 class="section-title">Quick actions</h2>
    <div class="quick">
      <button data-act="quick-item">${icon('wallet')}<span>Add budget item</span></button>
      <button data-act="product-new">${icon('target')}<span>Add goal product</span></button>
      <button data-act="price-new">${icon('tag')}<span>Log a price</span></button>
      <button data-act="dish-new">${icon('utensils')}<span>New meal</span></button>
      <button data-act="open-export">${icon('file')}<span>Export PDF</span></button>
      <a href="#/budget/compare">${icon('layers')}<span>Compare plans</span></a>
    </div>
  </section>`;
}
