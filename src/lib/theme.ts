export type Theme = 'system' | 'light' | 'dark';
const KEY = 'rhythmiq.theme';

export function getTheme(): Theme {
  try { return (localStorage.getItem(KEY) as Theme) || 'dark'; } catch { return 'dark'; }
}
export function applyTheme(theme: Theme = getTheme()) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#0e0a20' : '#f8f5ff'));
}
export function setTheme(theme: Theme) {
  try { localStorage.setItem(KEY, theme); } catch { /* applied for this session only */ }
  applyTheme(theme);
}
if (typeof window !== 'undefined') {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (getTheme() === 'system') applyTheme('system'); });
}
