export type Theme = 'light' | 'dark';

export function getTheme(): Theme {
  const value = localStorage.getItem('theme');
  if (value === 'dark') return 'dark';
  return 'light';
}

export function setTheme(theme: Theme) {
  localStorage.setItem('theme', theme);
  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
  window.dispatchEvent(new Event('theme-changed'));
}

export function toggleTheme() {
  setTheme(getTheme() === 'dark' ? 'light' : 'dark');
}
