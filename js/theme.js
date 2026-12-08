import { store } from './store.js';

export function applyTheme() {
  const t = store.state.settings.theme || 'auto';
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  try { localStorage.setItem('lp-theme', t); } catch {}
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0f1115' : '#f5f6f8');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
