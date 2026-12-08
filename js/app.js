// App shell: sign-in, routing, navigation, event delegation, rendering.
import { store, api } from './store.js';
import { icon } from './icons.js';
import { esc } from './utils.js';
import { on, runAction, initTips, closeTopSheet, toast } from './ui.js';
import { applyTheme } from './theme.js';
import { activePlan } from './model.js';
import { renderHome } from './views/home.js';
import { renderPlans, renderMonth, renderCompare } from './views/budget.js';
import { renderPrices, renderPriceDetail } from './views/prices.js';
import { renderWeek, renderDishes, renderShopping } from './views/meals.js';
import { renderGoals, renderGoal, renderGoalProducts, renderRoadmap } from './views/goals.js';
import { renderMore, wireSettings } from './views/more.js';

const routes = [
  [/^\/?$/, renderHome, 'home'],
  [/^\/budget$/, renderPlans, 'budget'],
  [/^\/budget\/plan\/(?<id>\d+)$/, renderPlans, 'budget'],
  [/^\/budget\/month$/, renderMonth, 'budget'],
  [/^\/budget\/compare$/, renderCompare, 'budget'],
  [/^\/prices$/, renderPrices, 'budget'],
  [/^\/prices\/(?<key>.+)$/, renderPriceDetail, 'budget'],
  [/^\/meals$/, renderWeek, 'meals'],
  [/^\/meals\/dishes$/, renderDishes, 'meals'],
  [/^\/meals\/shopping$/, renderShopping, 'meals'],
  [/^\/goals$/, renderGoals, 'goals'],
  [/^\/goals\/products$/, renderGoalProducts, 'goals'],
  [/^\/goals\/roadmap$/, renderRoadmap, 'goals'],
  [/^\/goals\/(?<id>\d+)$/, renderGoal, 'goals'],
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

function render() {
  if (!store.ready) return;
  const r = currentRoute();
  const sameView = r.path === lastPath;
  const scroll = scrollY;
  // Keep focus (search boxes, table cells) across re-renders.
  const active = document.activeElement;
  const focusKey = active?.dataset?.fk;
  const caret = active && 'selectionStart' in active ? active.selectionStart : null;
  // Keep horizontal scroll of tables and boards.
  const hScroll = [...main.querySelectorAll('.dt-wrap, .board')].map((el) => el.scrollLeft);

  main.innerHTML = r.fn(r.params);
  nav.innerHTML = TABS.map(([k, href, ic, label]) => `<a href="${href}" class="${r.tab === k ? 'on' : ''}" aria-label="${label}">${icon(ic, 23)}<span>${label}</span></a>`).join('');
  document.body.dataset.tab = r.tab;
  wireSettings(main);

  if (sameView) {
    scrollTo(0, scroll);
    main.querySelectorAll('.dt-wrap, .board').forEach((el, i) => hScroll[i] && (el.scrollLeft = hScroll[i]));
  } else {
    scrollTo(0, 0);
    main.classList.remove('enter');
    void main.offsetWidth;
    main.classList.add('enter');
  }
  lastPath = r.path;

  if (focusKey) {
    const el = main.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (caret != null && el.setSelectionRange && el.type !== 'number') try { el.setSelectionRange(caret, caret); } catch {}
    }
  }
}

function syncBadge() {
  document.body.classList.toggle('syncing', store.syncing > 0);
}

/* ---------- Delegated events ---------- */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.closest('.sheet') || el.closest('.auth')) return; // sheets wire their own handlers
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
  // Enter in a table cell saves it and moves down like a spreadsheet.
  if (e.key === 'Enter' && e.target.matches('input.cell')) {
    e.preventDefault();
    const td = e.target.closest('td');
    const idx = [...td.parentElement.children].indexOf(td);
    const next = td.parentElement.nextElementSibling?.children[idx]?.querySelector('input.cell');
    e.target.blur();
    if (next) setTimeout(() => main.querySelector(`[data-fk="${CSS.escape(next.dataset.fk)}"]`)?.focus(), 0);
  }
});
addEventListener('popstate', () => closeTopSheet());
addEventListener('rerender', render);
addEventListener('api-error', (e) => {
  const err = e.detail;
  if (err?.code === 'needs_login' || err?.code === 'needs_setup') return authScreen(err.code === 'needs_setup');
  toast(err?.message || 'Could not save. Check your connection.', { duration: 5000 });
});

on({
  'quick-item': () => {
    const p = activePlan();
    if (!p) return (location.hash = '#/budget');
    runAction('item-new', { dataset: { plan: p.id } });
  },
});

/* ---------- Sign-in / first run ---------- */
function messageScreen(emoji, title, html) {
  document.getElementById('splash')?.remove();
  nav.innerHTML = '';
  main.innerHTML = `<div class="auth"><div class="auth-card"><div class="auth-logo">${emoji}</div><h1>${title}</h1>${html}</div></div>`;
}

function authScreen(setup) {
  store.ready = false;
  messageScreen(
    '◎',
    setup ? 'Welcome to Life Planner' : 'Welcome back',
    `<p class="muted">${setup ? 'Choose a password. You will use it to open your planner on your phone and any other device.' : 'Enter your password to open your planner.'}</p>
    <form class="stack-s" data-auth>
      <input type="text" name="username" autocomplete="username" value="life-planner" hidden>
      <input type="password" name="password" placeholder="Password" autocomplete="${setup ? 'new-password' : 'current-password'}" required minlength="${setup ? 4 : 1}" autofocus>
      ${setup ? '<input type="password" name="confirm" placeholder="Repeat password" autocomplete="new-password" required>' : ''}
      <p class="auth-err neg small" hidden></p>
      <button class="btn primary block" type="submit">${setup ? 'Set password and start' : 'Sign in'}</button>
    </form>`
  );
  const f = main.querySelector('[data-auth]');
  const err = f.querySelector('.auth-err');
  f.password.focus();
  f.onsubmit = async (e) => {
    e.preventDefault();
    err.hidden = true;
    if (setup && f.password.value !== f.confirm.value) {
      err.textContent = 'The passwords do not match';
      err.hidden = false;
      return;
    }
    const btn = f.querySelector('button');
    btn.disabled = true;
    try {
      await api(setup ? 'setup' : 'login', { password: f.password.value });
      await start();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      btn.disabled = false;
      f.password.select();
    }
  };
}

let started = false;
async function start() {
  await store.load();
  if (!started) {
    started = true;
    store.subscribe((opts) => (opts.syncOnly ? syncBadge() : (syncBadge(), render())));
    addEventListener('hashchange', render);
  }
  lastPath = null;
  render();
  document.getElementById('splash')?.remove();
}

/* ---------- Boot ---------- */
(async function boot() {
  applyTheme();
  initTips();
  let s;
  try {
    s = await api('session');
  } catch (err) {
    if (err.code === 'no_config')
      return messageScreen('🔌', 'Connect your database', `<p class="muted">Copy <code>php/DB_Eg.php</code> to <code>php/DB.php</code> and put in your MySQL details.</p><p class="muted small">${esc(err.message)}</p>`);
    throw err;
  }
  if (!s.ready)
    return messageScreen('🛠️', 'Database upgrade needed', `<p class="muted">Run <code>sql/dbchanges.sql</code> on your database once (take a backup first), then reload this page.</p><p class="muted small">New install? Run <code>sql/schema.sql</code> instead.</p><button class="btn primary block" onclick="location.reload()">Reload</button>`);
  if (s.needs_setup || !s.logged_in) return authScreen(s.needs_setup);
  await start();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})().catch((err) => {
  console.error(err);
  messageScreen('😵', 'Something went wrong', `<p class="muted">${esc(err.message || err)}</p><button class="btn primary block" onclick="location.reload()">Try again</button>`);
});
