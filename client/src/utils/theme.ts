export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'mahsr_theme';

export const THEME_OPTIONS: Array<{
  value: ThemeMode;
  label: string;
  icon: string;
  description: string;
}> = [
  { value: 'light', label: 'Light', icon: '☀️', description: 'Bright, high-contrast daylight palette' },
  { value: 'dark', label: 'Dark', icon: '🌙', description: 'Low-glare palette for night travel' },
  { value: 'system', label: 'System', icon: '🖥️', description: 'Follow your device appearance setting' },
];

export function themeModeLabel(mode: ThemeMode): string {
  return THEME_OPTIONS.find((option) => option.value === mode)?.label ?? 'System';
}

export function nextThemeMode(mode: ThemeMode): ThemeMode {
  if (mode === 'light') return 'dark';
  if (mode === 'dark') return 'system';
  return 'light';
}

export function readStoredTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    // ignore storage errors
  }
  return 'system';
}
