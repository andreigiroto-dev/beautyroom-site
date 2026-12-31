export type ThemeMode = 'dark' | 'light';

const STORAGE_KEY = 'br_theme';

function readInitialTheme(): ThemeMode {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.theme;
    if (attr === 'light' || attr === 'dark') return attr;
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignora bloqueio de storage
    }
  }
  return 'light';
}

function applyThemeToDom(mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = mode;
  document.documentElement.style.colorScheme = mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', mode === 'dark' ? '#16110e' : '#f8f3ec');
  }
}

let currentTheme = $state<ThemeMode>(readInitialTheme());

export const themeState = {
  get current(): ThemeMode {
    return currentTheme;
  },
  get isDark(): boolean {
    return currentTheme === 'dark';
  },
  init() {
    const next = readInitialTheme();
    currentTheme = next;
    applyThemeToDom(next);
  },
  set(mode: ThemeMode) {
    currentTheme = mode;
    applyThemeToDom(mode);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, mode);
      } catch {
        // Ignora bloqueio de storage
      }
    }
  },
  toggle() {
    this.set(currentTheme === 'dark' ? 'light' : 'dark');
  }
};
