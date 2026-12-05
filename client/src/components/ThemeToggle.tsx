import { useApp } from '../context/AppContext';
import { themeModeLabel } from '../utils/theme';

export default function ThemeToggle({ showLabel = false }: { showLabel?: boolean }) {
  const { themeMode, resolvedTheme, cycleTheme } = useApp();

  const label = `Theme: ${themeModeLabel(themeMode)}${themeMode === 'system' ? ` (${resolvedTheme})` : ''}. Click to change.`;

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={cycleTheme}
      aria-label={label}
      title={label}
    >
      <span className="theme-toggle-icon" aria-hidden="true">
        {themeMode === 'system' ? (
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2.5" y="4" width="19" height="13" rx="2" />
            <path d="M8 21h8M12 17v4" />
          </svg>
        ) : resolvedTheme === 'dark' ? (
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a7 7 0 0 0 10.7 10.7Z" />
          </svg>
        ) : (
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2.5v2M12 19.5v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2.5 12h2M19.5 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" />
          </svg>
        )}
      </span>
      {showLabel && <span className="theme-toggle-label">{themeModeLabel(themeMode)}</span>}
    </button>
  );
}
