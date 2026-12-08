// Settings, export (PDF / backup / CSV) and data import.
import { store, emptyState as blankState } from '../store.js';
import { esc, money, num, download, todayISO, itemsCsvEscape } from '../utils.js';
import { icon } from '../icons.js';
import { on, sheet, toast, confirmSheet, field, input, select, segmented, pageHeader } from '../ui.js';
import { exportReport, REPORT_SECTIONS } from '../report.js';
import { parseProducts, legacyToState } from '../legacy.js';
import { seedState } from '../seed.js';
import { itemMonthly, planTotal } from '../model.js';
import { applyTheme } from '../theme.js';

const CURRENCIES = ['KES', 'UGX', 'TZS', 'RWF', 'NGN', 'ZAR', 'GHS', 'USD', 'EUR', 'GBP'];

export function renderMore() {
  const s = store.state;
  const counts = {
    plans: s.plans.length,
    items: s.plans.reduce((a, p) => a + p.items.length, 0),
    dishes: s.meals.dishes.length,
    goals: s.goals.length,
    prices: Object.keys(s.prices).length,
  };
  const row = (act, ic, title, sub, cls = '') =>
    `<button class="item ${cls}" data-act="${act}"><span class="item-ic">${icon(ic)}</span><span class="grow"><b>${title}</b><small>${sub}</small></span>${icon('right', 18, 'muted')}</button>`;
  return `${pageHeader('More')}
    <section class="section"><h2 class="section-title">Export</h2><div class="list">
      ${row('open-export', 'file', 'Export to PDF', 'Budget, comparison, month, meals, goals, prices')}
      ${row('export-csv', 'download', 'Export budget to CSV', 'Opens in Excel / Google Sheets')}
      ${row('backup', 'database', 'Download backup', 'All your data as a .json file')}
      ${row('restore', 'upload', 'Restore from backup', 'Replace data with a .json backup')}
    </div></section>

    <section class="section"><h2 class="section-title">Preferences</h2>
    <form class="card stack-s" data-settings>
      ${field('Your name', input('name', s.settings.name, 'placeholder="For greetings & reports"'))}
      <div class="grid2">${field('Currency', select('currency', CURRENCIES, s.settings.currency))}
      ${field('People in household', input('household', s.settings.household, 'inputmode="numeric"'))}</div>
      ${field('Appearance', segmented('theme', [['auto', `${icon('settings', 14)} Auto`], ['light', `${icon('sun', 14)} Light`], ['dark', `${icon('moon', 14)} Dark`]], s.settings.theme))}
    </form></section>

    <section class="section"><h2 class="section-title">Your data</h2><div class="list">
      ${row('import-legacy', 'refresh', 'Import from old Home-Budgeter', 'Brings in your products, monthly lists & phases')}
      ${row('load-sample', 'sparkles', 'Load sample data', 'See how everything fits together')}
      ${row('reset-all', 'trash', 'Start fresh', 'Erase everything on this device', 'danger')}
    </div>
    <p class="muted small">Stored privately on this device: ${counts.plans} plans · ${counts.items} budget items · ${counts.dishes} meals · ${counts.goals} goals · ${counts.prices} tracked prices. Download a backup now and then.</p>
    </section>

    <section class="section"><h2 class="section-title">Install on your phone</h2>
      <div class="card small">
        <p><b>iPhone:</b> open in Safari → Share ${icon('share', 14)} → <i>Add to Home Screen</i>.</p>
        <p><b>Android:</b> open in Chrome → menu ⋮ → <i>Install app</i> / <i>Add to Home screen</i>.</p>
        <p class="muted">It then opens full-screen like a normal app and works offline.</p>
      </div>
    </section>`;
}

on({
  'open-export': () =>
    sheet({
      title: 'Export to PDF',
      body: `<p class="muted small">Pick what to include. Your phone's print screen opens — choose <b>Save as PDF</b> (Android) or tap <b>Share → Save to Files</b> (iPhone).</p>
        <div class="stack-s">${REPORT_SECTIONS.map(([k, l]) => `<label class="check-row card-row"><input type="checkbox" name="${k}" ${['budget', 'meals', 'goals'].includes(k) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`,
      submit: 'Create PDF',
      onSubmit: (d) => {
        const sections = REPORT_SECTIONS.map(([k]) => k).filter((k) => d[k]);
        if (!sections.length) return false;
        setTimeout(() => exportReport({ sections }), 260);
      },
    }),

  backup: () => {
    download(`life-planner-backup-${todayISO()}.json`, JSON.stringify(store.state, null, 2));
    toast('Backup downloaded');
  },

  restore: () => pickFile('.json,application/json', async (text) => {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return toast('That file is not a valid backup');
    }
    if (!data || !Array.isArray(data.plans)) return toast('That file is not a Life Planner backup');
    if (!(await confirmSheet('Restore backup?', 'Your current data on this device will be replaced.', { ok: 'Restore' }))) return;
    store.replace(data);
    toast('Backup restored', { undo: () => store.undo() });
  }),

  'export-csv': () => {
    const rows = [['Plan', 'Item', 'Category', 'Type', 'Qty', 'Price', 'Frequency', 'Per month', 'Notes']];
    for (const p of store.state.plans) for (const it of p.items) rows.push([p.name, it.name, it.category, it.kind, it.qty, it.price, it.freq, Math.round(itemMonthly(it)), it.notes || '']);
    download(`budget-${todayISO()}.csv`, rows.map((r) => r.map(itemsCsvEscape).join(',')).join('\n'), 'text/csv');
  },

  'import-legacy': async () => {
    const { form, close } = sheet({
      title: 'Import old Home-Budgeter',
      body: `<p class="muted small">Brings in the <code>products</code> table: phase −2 becomes a monthly plan, phase −1 becomes a lean plan + this month's tracking (with purchased ticks), and phases 1+ become a goal with one phase each.</p>
        <div class="stack-s">
          <button type="button" class="btn primary block" data-repo>${icon('database', 18)} Use the SQL dump in this project</button>
          <label class="btn ghost block">${icon('upload', 18)} Upload a .sql file<input type="file" accept=".sql,text/plain" hidden data-file></label>
        </div>
        ${field('Then', segmented('mode', [['merge', 'Add to my data'], ['replace', 'Replace my data']], store.state.isSample ? 'replace' : 'merge'))}`,
      footer: false,
    });
    const go = async (sql) => {
      const products = parseProducts(sql);
      if (!products.length) return toast('No products found in that file');
      const replace = form.querySelector('[name=mode]:checked').value === 'replace';
      const base = replace ? blankState() : JSON.parse(JSON.stringify(store.state));
      if (replace) base.settings = { ...store.state.settings };
      const { state, counts } = legacyToState(products, base);
      delete state.isSample;
      store.replace(state);
      close();
      toast(`Imported ${products.length} items: ${counts.plans} plans, ${counts.goalItems} goal needs`, { undo: () => store.undo() });
      location.hash = '#/';
    };
    form.querySelector('[data-repo]').onclick = async () => {
      try {
        const res = await fetch('legacy/sql/latest.sql', { cache: 'no-store' });
        if (!res.ok) throw new Error(res.status);
        go(await res.text());
      } catch {
        toast('Could not find legacy/sql/latest.sql — upload the file instead');
      }
    };
    form.querySelector('[data-file]').onchange = async (e) => e.target.files[0] && go(await e.target.files[0].text());
  },

  'load-sample': async () => {
    if (!(await confirmSheet('Load sample data?', 'This replaces what is on this device (you can undo right after).', { ok: 'Load sample', danger: false }))) return;
    store.replace(seedState());
    toast('Sample data loaded', { undo: () => store.undo() });
  },

  'reset-all': async () => {
    if (!(await confirmSheet('Erase everything?', 'All plans, meals, goals and prices on this device will be deleted. Download a backup first if unsure.', { ok: 'Erase all' }))) return;
    const st = blankState();
    st.settings = { ...store.state.settings };
    store.replace(st);
    toast('All clear — fresh start', { undo: () => store.undo() });
    location.hash = '#/';
  },

  'dismiss-sample': () => store.update((s) => delete s.isSample),
});

// Settings form saves on change.
export function wireSettings(root) {
  const f = root.querySelector('[data-settings]');
  if (!f) return;
  f.addEventListener('change', () => {
    const d = Object.fromEntries(new FormData(f).entries());
    store.update((s) => {
      s.settings.name = d.name.trim();
      s.settings.currency = d.currency;
      s.settings.household = Math.max(1, num(d.household, 1));
      s.settings.theme = d.theme;
    }, { silent: true });
    applyTheme();
    toast('Saved');
  });
}

function pickFile(accept, cb) {
  const i = document.createElement('input');
  i.type = 'file';
  i.accept = accept;
  i.onchange = async () => i.files[0] && cb(await i.files[0].text());
  i.click();
}
