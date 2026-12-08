export function applyTheme() {
  const t = getTheme();
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0f1115' : '#f5f6f8');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

export function getTheme() {
  try {
    return localStorage.getItem('lp-theme') || 'auto';
  } catch {
    return 'auto';
  }
}
export function setTheme(t) {
  try {
    localStorage.setItem('lp-theme', t);
  } catch {}
  applyTheme();
}
