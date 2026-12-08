// Client-side cache of the server database. All reads come from here; all writes
// go to the API (api/?action=batch) and the cache is refreshed from the server.

export const TABLE_NAMES = [
  'types', 'plans', 'plan_items', 'months', 'month_items', 'price_history', 'goals', 'phases', 'products',
  'dishes', 'dish_ingredients', 'menus', 'menu_slots', 'shopping_checks',
];

// Columns that are numbers (MySQL returns DECIMAL/INT as strings).
const NUMERIC = new Set([
  'id', 'quantity', 'unit_price', 'income', 'actual_amount', 'is_extra', 'status', 'is_active', 'sort_order',
  'saved_amount', 'number', 'servings', 'extra_cost', 'price', 'day_of_week', 'cloned_from',
]);
// (goals/phases use text statuses, so only convert values that look numeric)
const toNum = (k, v) =>
  v == null || v === '' ? null : (NUMERIC.has(k) || k.endsWith('_id')) && /^-?\d+(\.\d+)?$/.test(String(v)) ? Number(v) : v;

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function api(action, body, opts = {}) {
  if (window.__MOCK_API) return window.__MOCK_API(action, body, opts);
  const init = { method: body ? 'POST' : 'GET', credentials: 'same-origin', headers: {} };
  if (body instanceof FormData) init.body = body;
  else if (body) {
    init.body = JSON.stringify(body);
    init.headers['Content-Type'] = 'application/json';
  }
  let res;
  try {
    res = await fetch(`api/?action=${action}`, init);
  } catch {
    throw new ApiError('No connection to the server. Check your internet.', 0, 'offline');
  }
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ApiError(text.replace(/<[^>]+>/g, ' ').trim().slice(0, 300) || `Server error ${res.status}`, res.status, 'bad_response');
  }
  if (!res.ok) throw new ApiError(data.error || `Server error ${res.status}`, res.status, data.code);
  return data;
}

const listeners = new Set();
let queue = Promise.resolve();

export const store = {
  t: Object.fromEntries(TABLE_NAMES.map((n) => [n, []])),
  settings: { currency: 'KES', household: '1', owner_name: '' },
  today: new Date().toISOString().slice(0, 10),
  ready: false,
  syncing: 0,

  async load() {
    const data = await api('bootstrap');
    for (const name of TABLE_NAMES) {
      this.t[name] = (data.tables[name] || []).map((row) => {
        const r = {};
        for (const k in row) r[k] = toNum(k, row[k]);
        return r;
      });
    }
    this.settings = { ...this.settings, ...data.settings };
    if (data.today) this.today = data.today;
    this.ready = true;
  },

  /**
   * Send operations to the server in one transaction, then reload.
   * Updates/deletes are applied locally first so the screen reacts instantly.
   * Returns the ids the server assigned (one per op).
   */
  commit(ops, { optimistic = true } = {}) {
    if (!Array.isArray(ops)) ops = [ops];
    if (optimistic) {
      for (const op of ops) applyLocal(this.t, op);
      emit();
    }
    this.syncing++;
    emit({ syncOnly: true });
    const run = queue.then(async () => {
      try {
        const res = await api('batch', { ops });
        await this.load();
        return res.ids;
      } finally {
        this.syncing--;
        emit();
      }
    });
    queue = run.catch(() => {});
    run.catch(async (err) => {
      window.dispatchEvent(new CustomEvent('api-error', { detail: err }));
      try {
        await this.load();
      } catch {}
      emit();
    });
    return run;
  },

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  /* ---- convenience ---- */
  byId(table, id) {
    return this.t[table].find((r) => r.id === Number(id));
  },
  where(table, fn) {
    return this.t[table].filter(fn);
  },
};

function emit(opts = {}) {
  listeners.forEach((l) => l(opts));
}

function applyLocal(t, op) {
  if (op.op === 'update') {
    const row = t[op.table]?.find((r) => r.id === Number(op.id));
    if (row) for (const k in op.data) row[k] = toNum(k, op.data[k]);
  } else if (op.op === 'delete') {
    if (t[op.table]) t[op.table] = t[op.table].filter((r) => r.id !== Number(op.id));
  } else if (op.op === 'delete_where') {
    if (t[op.table]) t[op.table] = t[op.table].filter((r) => !Object.entries(op.where).every(([k, v]) => String(r[k]) === String(v)));
  } else if (op.op === 'setting') {
    store.settings[op.name] = op.value;
  }
}

/* Op builders */
export const ins = (table, data) => ({ op: 'insert', table, data });
export const upd = (table, id, data) => ({ op: 'update', table, id, data });
export const del = (table, id) => ({ op: 'delete', table, id });
export const delWhere = (table, where) => ({ op: 'delete_where', table, where });
export const upsert = (table, data) => ({ op: 'upsert', table, data });
export const setSetting = (name, value) => ({ op: 'setting', name, value });
