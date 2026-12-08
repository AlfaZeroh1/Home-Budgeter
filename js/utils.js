// Small shared helpers.
import { store } from './store.js';

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const num = (v, d = 0) => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : d;
};

export function money(v, opts = {}) {
  const cur = store.settings.currency || 'KES';
  const n = Math.round(num(v));
  const s = Math.abs(n).toLocaleString('en-US');
  const sign = n < 0 ? '−' : opts.plus && n > 0 ? '+' : '';
  return opts.bare ? `${sign}${s}` : `${sign}${cur} ${s}`;
}

export function compact(v) {
  const n = num(v);
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'K';
  return String(Math.round(n));
}

export const pct = (v, d = 0) => `${(num(v) * 100).toFixed(d)}%`;

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export function fmtDate(iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!iso) return '';
  const d = new Date(iso.length <= 7 ? iso + '-01' : iso);
  if (isNaN(d)) return '';
  return d.toLocaleDateString('en-GB', opts);
}
export const fmtMonth = (key) => fmtDate(key + '-01', { month: 'long', year: 'numeric' });

export function daysBetween(a, b) {
  return Math.round((new Date(b) - new Date(a)) / 86400000);
}
export function addMonths(iso, n) {
  const d = new Date(iso);
  d.setMonth(d.getMonth() + n);
  return d.toISOString().slice(0, 10);
}

// How many times a frequency happens in a month.
export const FREQ = {
  monthly: { label: 'Monthly', short: '/mo', perMonth: 1 },
  weekly: { label: 'Weekly', short: '/wk', perMonth: 52 / 12 },
  daily: { label: 'Daily', short: '/day', perMonth: 365 / 12 },
  quarterly: { label: 'Quarterly', short: '/qtr', perMonth: 1 / 3 },
  yearly: { label: 'Yearly', short: '/yr', perMonth: 1 / 12 },
};

export const normName = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

export function groupBy(list, fn) {
  const m = new Map();
  for (const x of list) {
    const k = fn(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

export const sum = (list, fn = (x) => x) => list.reduce((a, x) => a + num(fn(x)), 0);

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

export function debounce(fn, ms = 250) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

export const deepClone = (o) => JSON.parse(JSON.stringify(o));

// Resize a picked image file into a compact JPEG data URL.
export function imageToDataURL(file, max = 900, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function download(filename, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
}

export const itemsCsvEscape = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
