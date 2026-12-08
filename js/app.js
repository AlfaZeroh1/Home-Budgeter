// App shell: routing, navigation, event delegation, rendering.
import { store } from './store.js';
import { icon } from './icons.js';
import { on, runAction, initTips, closeTopSheet, toast } from './ui.js';
import { applyTheme } from './theme.js';
import { activePlan, backfillPrices } from './model.js';
import { renderHome } from './views/home.js';
import { renderPlans, renderMonth, renderCompare } from './views/budget.js';
import { renderPrices, renderPriceDetail } from './views/prices.js';
import { renderWeek, renderDishes, renderShopping } from './views/meals.js';
import { renderGoals, renderGoal, renderRoadmap } from './views/goals.js';
import { renderMore, wireSettings } from './views/more.js';

const routes = [
  [/^\/?$/, renderHome, 'home'],
  [/^\/budget$/, renderPlans, 'budget'],
  [/^\/budget\/plan\/(?<id>[\w-]+)$/, renderPlans, 'budget'],
  [/^\/budget\/month$/, renderMonth, 'budget'],
  [/^\/budget\/compare$/, renderCompare, 'budget'],
  [/^\/prices$/, renderPrices, 'budget'],
  [/^\/prices\/(?<key>.+)$/, renderPriceDetail, 'budget'],
  [/^\/meals$/, renderWeek, 'meals'],
  [/^\/meals\/dishes$/, renderDishes, 'meals'],
  [/^\/meals\/shopping$/, renderShopping, 'meals'],
  [/^\/goals$/, renderGoals, 'goals'],
  [/^\/goals\/roadmap$/, renderRoadmap, 'goals'],
  [/^\/goals\/(?<id>[\w-]+)$/, renderGoal, 'goals'],
  [/^\/more$/, renderMore, 'more'],
];

const TABS = [
  ['home', '#/', 'home', 'Home'],
  ['budget', '#/budget', 'wallet', 'Budget'],
  ['meals', '#/meals', 'utensils', 'Meals'],
  ['goals', '#/goals', 'target', 'Goals'],
  ['more', '#/more', 'grid', 'More'],
];

const main = document.getElementById('main');
const nav = document.getElementById('tabbar');
let lastPath = null;

function currentRoute() {
  const path = (location.hash.replace(/^#/, '') || '/').split('?')[0];
  for (const [re, fn, tab] of routes) {
    const m = path.match(re);
    if (m) return { path, fn, tab, params: m.groups || {} };
  }
  return { path, fn: renderHome, tab: 'home', params: {} };
}

function render(opts = {}) {
  if (opts.silent) return;
  const r = currentRoute();
  const sameView = r.path === lastPath;
  const scroll = scrollY;
  // Remember focus (e.g. search boxes) across re-renders.
  const focusKey = opts.keepFocus || document.activeElement?.dataset?.input;
  const caret = document.activeElement?.selectionStart;

  main.innerHTML = r.fn(r.params);
  nav.innerHTML = TABS.map(
    ([k, href, ic, label]) => `<a href="${href}" class="${r.tab === k ? 'on' : ''}" aria-label="${label}">${icon(ic, 23)}<span>${label}</span></a>`
  ).join('');
  document.body.dataset.tab = r.tab;
  wireSettings(main);

  if (sameView) scrollTo(0, scroll);
  else {
    scrollTo(0, 0);
    main.classList.remove('enter');
    void main.offsetWidth;
    main.classList.add('enter');
  }
  lastPath = r.path;

  if (focusKey) {
    const el = main.querySelector(`[data-input="${focusKey}"]`);
    if (el) {
      el.focus();
      if (caret != null) el.setSelectionRange(caret, caret);
    }
  }
}

/* ---------- Delegated events ---------- */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.closest('.sheet')) return; // sheets wire their own handlers
  e.preventDefault();
  runAction(el.dataset.act, el, e);
});
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-input]');
  if (el && !el.closest('.sheet')) runAction(el.dataset.input, el, e);
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el && !el.closest('.sheet')) runAction(el.dataset.change, el, e);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeTopSheet();
});
// Android back button / swipe closes an open sheet first.
addEventListener('popstate', () => closeTopSheet());

on({
  'quick-item': () => {
    const p = activePlan();
    if (!p) return (location.hash = '#/budget');
    runAction('item-new', { dataset: { plan: p.id } });
  },
});

/* ---------- Boot ---------- */
(async function boot() {
  await store.load();
  backfillPrices();
  store.save();
  applyTheme();
  initTips();
  store.subscribe(render);
  addEventListener('hashchange', () => render());
  render();
  document.getElementById('splash')?.remove();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
})().catch((err) => {
  console.error(err);
  main.innerHTML = `<div class="empty"><div class="empty-emoji">😵</div><h3>Something went wrong</h3><p class="muted">${String(err.message || err)}</p></div>`;
  toast('Failed to start');
});
