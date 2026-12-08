// Settings (stored in the database), types manager, exports and account.
import { store, api, setSetting, del, ins } from '../store.js';
import { esc, num, download, todayISO, itemsCsvEscape } from '../utils.js';
import { icon } from '../icons.js';
import { on, sheet, toast, confirmSheet, field, input, select, segmented, pageHeader } from '../ui.js';
import { exportReport, REPORT_SECTIONS } from '../report.js';
import { KINDS, lineTotal, typeName, productPhase, productGoal, typesSorted } from '../model.js';
import { getTheme, setTheme } from '../theme.js';
import { dataTable, cellText, cellSelect } from '../datatable.js';

const CURRENCIES = ['KES', 'UGX', 'TZS', 'RWF', 'NGN', 'ZAR', 'GHS', 'USD', 'EUR', 'GBP'];
const TYPE_TABLES = ['plan_items', 'month_items', 'products'];
const typeUses = (id) => TYPE_TABLES.reduce((a, t) => a + store.t[t].filter((r) => r.type_id === id).length, 0);

export function renderMore() {
  const s = store.settings;
  const t = store.t;
  const row = (act, ic, title, sub, cls = '') =>
    `<button class="item ${cls}" data-act="${act}"><span class="item-ic">${icon(ic)}</span><span class="grow"><b>${title}</b><small>${sub}</small></span>${icon('right', 18, 'muted')}</button>`;
  return `${pageHeader('More')}
    <section class="section"><h2 class="section-title">Preferences</h2>
    <form class="card stack-s" data-settings>
      ${field('Your name', input('owner_name', s.owner_name || '', 'placeholder="For greetings and reports"'))}
      <div class="grid2">${field('Currency', select('currency', CURRENCIES.includes(s.currency) ? CURRENCIES : [s.currency, ...CURRENCIES], s.currency))}
      ${field('People in household', input('household', s.household || 1, 'inputmode="numeric"'))}</div>
      ${field('Appearance (this device)', segmented('theme', [['auto', `${icon('settings', 14)} Auto`], ['light', `${icon('sun', 14)} Light`], ['dark', `${icon('moon', 14)} Dark`]], getTheme()))}
    </form></section>

    <section class="section"><h2 class="section-title">Types</h2>
      <p class="muted small">Types group your budget lines and goal products (e.g. Monthly, Grocery, Electronics). The kind decides how they count: needs, wants, savings or debt.</p>
      ${dataTable('types', {
        rows: t.types,
        defaults: { sort: { key: 'name', dir: 'asc' }, size: 10 },
        filters: [{ key: 'kind', label: 'Kind', options: [['', 'All kinds'], ...Object.entries(KINDS).map(([k, v]) => [k, v.label])], test: (r, v) => r.kind === v }],
        actions: `<button class="btn small primary" data-act="type-new">${icon('plus', 16)} Type</button>`,
        columns: [
          { key: 'emoji', label: '', sortable: false, render: (r) => cellText('types', r, 'emoji', 'maxlength="8" aria-label="Emoji"'), cls: 'c-emoji' },
          { key: 'name', label: 'Name', value: (r) => r.name, render: (r) => cellText('types', r, 'name'), cls: 'c-name' },
          { key: 'kind', label: 'Kind', value: (r) => r.kind, render: (r) => cellSelect('types', r, 'kind', Object.entries(KINDS).map(([k, v]) => [k, v.label])) },
          { key: 'uses', label: 'Used', value: (r) => typeUses(r.id), align: 'right' },
          { key: 'del', label: '', sortable: false, render: (r) => `<button class="icon-btn small" data-act="type-del" data-id="${r.id}" aria-label="Delete ${esc(r.name)}">${icon('trash', 16)}</button>`, cls: 'c-act' },
        ],
      })}
    </section>

    <section class="section"><h2 class="section-title">Export</h2><div class="list">
      ${row('open-export', 'file', 'Export to PDF', 'Budget, comparison, month, meals, goals, prices')}
      ${row('export-csv', 'download', 'Export to CSV', 'Budget plans and goal products, for Excel or Google Sheets')}
      ${row('backup', 'database', 'Download backup', 'Everything as a .json file')}
    </div></section>

    <section class="section"><h2 class="section-title">Account</h2><div class="list">
      ${row('password-change', 'lock', 'Change password', 'Used to sign in on any device')}
      ${row('logout', 'logout', 'Sign out', 'On this device only')}
    </div>
    <p class="muted small">Stored in your database, so every device sees the same data: ${t.plans.length} plans · ${t.plan_items.length} budget lines · ${t.months.length} months · ${t.goals.length} goals · ${t.products.length} products · ${t.dishes.length} meals · ${t.price_history.length} price records.</p>
    </section>

    <section class="section"><h2 class="section-title">Install on your phone</h2>
      <div class="card small">
        <p><b>iPhone:</b> open in Safari → Share ${icon('share', 14)} → <i>Add to Home Screen</i>.</p>
        <p><b>Android:</b> open in Chrome → menu ⋮ → <i>Install app</i> or <i>Add to Home screen</i>.</p>
        <p class="muted">It then opens full-screen like a normal app.</p>
      </div>
    </section>`;
}

/** Settings form saves on change (called by the app after each render). */
export function wireSettings(root) {
  const f = root.querySelector('[data-settings]');
  if (!f) return;
  f.addEventListener('change', (e) => {
    const el = e.target;
    if (el.name === 'theme') return setTheme(el.value);
    if (el.name === 'household') el.value = Math.max(1, Math.round(num(el.value, 1)));
    store.commit(setSetting(el.name, el.value.trim()));
    toast('Saved');
  });
}

on({
  'type-new': () =>
    sheet({
      title: 'New type',
      body: `${field('Name', input('name', '', 'required autofocus placeholder="e.g. Electronics"'))}
        <div class="grid2">${field('Kind', select('kind', Object.entries(KINDS).map(([k, v]) => [k, v.label]), 'need'))}${field('Emoji', input('emoji', '🏷️', 'maxlength="8"'))}</div>`,
      submit: 'Add',
      onSubmit: async (d) => {
        const name = d.name?.trim();
        if (!name) return false;
        if (typesSorted().some((t) => t.name.toLowerCase() === name.toLowerCase())) {
          toast('That type already exists');
          return false;
        }
        await store.commit(ins('types', { name, kind: d.kind, emoji: d.emoji || '🏷️' }));
      },
    }),
  'type-del': async ({ id }) => {
    const t = store.byId('types', id);
    const n = typeUses(t.id);
    if (!(await confirmSheet('Delete type?', n ? `"${t.name}" is used by ${n} line${n > 1 ? 's' : ''}. They will become untyped.` : `"${t.name}" will be removed.`))) return;
    store.commit(del('types', t.id));
  },

  'open-export': () =>
    sheet({
      title: 'Export to PDF',
      body: `<p class="muted small">Pick what to include. Your phone's print screen opens: choose <b>Save as PDF</b> (Android) or <b>Share → Save to Files</b> (iPhone).</p>
        <div class="stack-s">${REPORT_SECTIONS.map(([k, l]) => `<label class="check-row card-row"><input type="checkbox" name="${k}" ${['budget', 'goals'].includes(k) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`,
      submit: 'Create PDF',
      onSubmit: (d) => {
        const sections = REPORT_SECTIONS.map(([k]) => k).filter((k) => d[k]);
        if (!sections.length) return false;
        setTimeout(() => exportReport({ sections }), 260);
      },
    }),

  backup: async () => {
    try {
      const data = await api('export');
      download(`life-planner-backup-${todayISO()}.json`, JSON.stringify(data, null, 2));
      toast('Backup downloaded');
    } catch (e) {
      toast(e.message);
    }
  },

  'export-csv': () => {
    const rows = [['Section', 'Group', 'Sub-group', 'Name', 'Type', 'Quantity', 'Unit price', 'Total', 'Done']];
    for (const it of store.t.plan_items) rows.push(['Budget plan', store.byId('plans', it.plan_id)?.name || '', '', it.name, typeName(it.type_id), it.quantity, it.unit_price, lineTotal(it), '']);
    for (const p of store.t.products) rows.push(['Goal product', productGoal(p)?.title || '', productPhase(p)?.name || '', p.name, typeName(p.type_id), p.quantity, p.unit_price, lineTotal(p), p.status ? 'yes' : 'no']);
    download(`life-planner-${todayISO()}.csv`, rows.map((r) => r.map(itemsCsvEscape).join(',')).join('\n'), 'text/csv');
  },

  'password-change': () =>
    sheet({
      title: 'Change password',
      body: `${field('Current password', input('current', '', 'type="password" autocomplete="current-password" required'))}
        ${field('New password', input('password', '', 'type="password" autocomplete="new-password" required minlength="4"'))}`,
      submit: 'Change',
      onSubmit: async (d) => {
        try {
          await api('password', { current: d.current, password: d.password });
          toast('Password changed');
        } catch (e) {
          toast(e.message);
          return false;
        }
      },
    }),

  logout: async () => {
    if (!(await confirmSheet('Sign out?', 'You will need your password to open the app again on this device.', { ok: 'Sign out', danger: false }))) return;
    await api('logout', {}).catch(() => {});
    location.hash = '#/';
    location.reload();
  },
});
