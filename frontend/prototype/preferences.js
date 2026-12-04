const themeKey = 'flowdesk.theme';
export const systemTheme = matchMedia('(prefers-color-scheme: dark)');

export function legacyPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem('flowdesk.workspace.v1'));
    return {
      theme: typeof saved?.theme === 'string' ? saved.theme : null,
      collapsed: typeof saved?.collapsed === 'boolean' ? saved.collapsed : null,
    };
  } catch {
    return { theme: null, collapsed: null };
  }
}

export function applyTheme() {
  let theme;
  try {
    theme = localStorage.getItem(themeKey);
    if (!theme) theme = legacyPreferences().theme;
  } catch {
    // Browser storage may be unavailable or contain invalid JSON.
  }
  const dark = theme === 'dark' || (theme !== 'light' && systemTheme.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  return dark;
}

export function toggleTheme() {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem(themeKey, theme);
  } catch {
    document.documentElement.dataset.theme = theme;
    return theme === 'dark';
  }
  return applyTheme();
}
