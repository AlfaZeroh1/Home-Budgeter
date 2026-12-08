// App state: kept in memory, persisted to IndexedDB (falls back to localStorage).
import { seedState } from './seed.js';

const DB_NAME = 'life-planner';
const STORE = 'kv';
const KEY = 'state';
export const SCHEMA = 2;

function idb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('no idb'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbGet(key) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const r = db.transaction(STORE).objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idbSet(key, val) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(val, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function emptyState() {
  return {
    schema: SCHEMA,
    settings: { currency: 'KES', name: '', household: 1, theme: 'auto' },
    plans: [],
    activePlanId: null,
    months: {},
    prices: {},
    meals: { dishes: [], menus: [], activeMenuId: null },
    goals: [],
    createdAt: new Date().toISOString(),
  };
}

// Fill in anything missing so older saves and imports keep working.
export function normalize(s) {
  const base = emptyState();
  const out = { ...base, ...s };
  out.settings = { ...base.settings, ...(s.settings || {}) };
  out.meals = { ...base.meals, ...(s.meals || {}) };
  out.plans ||= [];
  out.goals ||= [];
  out.months ||= {};
  out.prices ||= {};
  for (const g of out.goals) {
    g.phases ||= [];
    for (const p of g.phases) p.needs ||= [];
  }
  if (!out.plans.find((p) => p.id === out.activePlanId)) out.activePlanId = out.plans[0]?.id || null;
  if (!out.meals.menus.find((m) => m.id === out.meals.activeMenuId)) out.meals.activeMenuId = out.meals.menus[0]?.id || null;
  out.schema = SCHEMA;
  return out;
}

const listeners = new Set();
let saveTimer = null;
let undoStack = [];

export const store = {
  state: emptyState(),
  ready: false,

  async load() {
    let saved = null;
    try {
      saved = await idbGet(KEY);
    } catch {
      try {
        saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      } catch {}
    }
    this.state = normalize(saved || seedState());
    this.ready = true;
    if (!saved) this.save();
    return this.state;
  },

  save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const data = JSON.parse(JSON.stringify(this.state));
      try {
        await idbSet(KEY, data);
      } catch {
        try {
          localStorage.setItem(KEY, JSON.stringify(data));
        } catch (e) {
          console.error('Could not save', e);
        }
      }
    }, 150);
  },

  // Mutate state, persist and re-render. Pass {undo:true} to allow undo.
  update(fn, opts = {}) {
    if (opts.undo) {
      undoStack.push(JSON.stringify(this.state));
      if (undoStack.length > 10) undoStack.shift();
    }
    fn(this.state);
    this.save();
    listeners.forEach((l) => l(opts));
  },

  undo() {
    const prev = undoStack.pop();
    if (!prev) return false;
    this.state = JSON.parse(prev);
    this.save();
    listeners.forEach((l) => l({}));
    return true;
  },

  replace(newState) {
    undoStack.push(JSON.stringify(this.state));
    this.state = normalize(newState);
    this.save();
    listeners.forEach((l) => l({}));
  },

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
