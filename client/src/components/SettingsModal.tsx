import { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { clearHistory } from '../utils/history';
import { THEME_OPTIONS, type ThemeMode } from '../utils/theme';

export interface NotificationPrefs {
  journeyAlerts: boolean;
  platformChanges: boolean;
  delays: boolean;
  stepFree: boolean;
  productTips: boolean;
}

export interface JourneyPrefs {
  autoTrack: boolean;
  rememberSearch: boolean;
  stepFreeByDefault: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  journeyAlerts: true,
  platformChanges: true,
  delays: true,
  stepFree: true,
  productTips: true,
};

export const DEFAULT_JOURNEY_PREFS: JourneyPrefs = {
  autoTrack: true,
  rememberSearch: true,
  stepFreeByDefault: false,
};

const NOTIFICATION_PREFS_KEY = 'mahsr_notification_prefs';
const JOURNEY_PREFS_KEY = 'mahsr_journey_prefs';
const READ_KEY = 'mahsr_read_notifications';

function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="settings-toggle">
      <span className="settings-toggle-copy">
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      <span className={`switch${checked ? ' is-on' : ''}`}>
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="switch-track" aria-hidden="true">
          <span className="switch-thumb" />
        </span>
      </span>
    </label>
  );
}

export function SettingsPanel({ compact = false }: { compact?: boolean }) {
  const {
    themeMode,
    resolvedTheme,
    setThemeMode,
    a11y,
    setReducedMotion,
    toggleHighContrast,
    cycleFontScale,
    user,
    signOut,
  } = useApp();
  const [notificationPrefs, setNotificationPrefs] = useLocalStorage<NotificationPrefs>(
    NOTIFICATION_PREFS_KEY,
    DEFAULT_NOTIFICATION_PREFS
  );
  const [journeyPrefs, setJourneyPrefs] = useLocalStorage<JourneyPrefs>(
    JOURNEY_PREFS_KEY,
    DEFAULT_JOURNEY_PREFS
  );
  const [cleared, setCleared] = useState('');

  const updateNotification = (key: keyof NotificationPrefs, value: boolean) =>
    setNotificationPrefs((previous) => ({ ...previous, [key]: value }));

  const updateJourney = (key: keyof JourneyPrefs, value: boolean) =>
    setJourneyPrefs((previous) => ({ ...previous, [key]: value }));

  const handleClearHistory = () => {
    clearHistory();
    setCleared('Journey history cleared.');
    window.setTimeout(() => setCleared(''), 3200);
  };

  const handleClearNotifications = () => {
    try {
      localStorage.removeItem(READ_KEY);
    } catch {
      // ignore
    }
    setCleared('Notification read state reset.');
    window.setTimeout(() => setCleared(''), 3200);
  };

  return (
    <div className={`settings-panel${compact ? ' is-compact' : ''}`}>
      <section className="settings-section">
        <header>
          <h3>Appearance</h3>
          <p>Choose how MAHSR Connect looks on this device.</p>
        </header>
        <div className="theme-options" role="radiogroup" aria-label="Theme">
          {THEME_OPTIONS.map((option) => {
            const selected = themeMode === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`theme-option${selected ? ' is-selected' : ''}`}
                onClick={() => setThemeMode(option.value as ThemeMode)}
              >
                <span className="theme-option-icon" aria-hidden="true">
                  {option.icon}
                </span>
                <span className="theme-option-copy">
                  <strong>{option.label}</strong>
                  <small>{option.description}</small>
                </span>
                {selected && (
                  <span className="theme-option-check" aria-hidden="true">
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="settings-note">
          Currently showing the <strong>{resolvedTheme}</strong> palette.
        </p>
        <Toggle
          label="Reduce motion"
          hint="Turn off page and panel animations."
          checked={a11y.reducedMotion}
          onChange={setReducedMotion}
        />
        <Toggle
          label="High contrast"
          hint="Stronger borders and a black-on-white palette."
          checked={a11y.highContrast}
          onChange={() => toggleHighContrast()}
        />
        <button type="button" className="settings-inline-btn" onClick={cycleFontScale}>
          Text size: <strong>{a11y.fontScale}</strong>
          <span aria-hidden="true">↻</span>
        </button>
      </section>

      <section className="settings-section">
        <header>
          <h3>Notifications</h3>
          <p>Pick the journey updates you want to see.</p>
        </header>
        <Toggle
          label="Journey alerts"
          hint="Boarding, arrival and on-board updates."
          checked={notificationPrefs.journeyAlerts}
          onChange={(value) => updateNotification('journeyAlerts', value)}
        />
        <Toggle
          label="Platform changes"
          hint="Know immediately when your platform moves."
          checked={notificationPrefs.platformChanges}
          onChange={(value) => updateNotification('platformChanges', value)}
        />
        <Toggle
          label="Delay updates"
          hint="Revised arrival and connection estimates."
          checked={notificationPrefs.delays}
          onChange={(value) => updateNotification('delays', value)}
        />
        <Toggle
          label="Step-free access"
          hint="Lift closures and accessible route changes."
          checked={notificationPrefs.stepFree}
          onChange={(value) => updateNotification('stepFree', value)}
        />
        <Toggle
          label="Tips and product updates"
          hint="Occasional guidance while the demo evolves."
          checked={notificationPrefs.productTips}
          onChange={(value) => updateNotification('productTips', value)}
        />
      </section>

      <section className="settings-section">
        <header>
          <h3>Journey</h3>
          <p>Defaults that make repeat bookings faster.</p>
        </header>
        <Toggle
          label="Auto-track bookings"
          hint="Save each ticket to your journey history."
          checked={journeyPrefs.autoTrack}
          onChange={(value) => updateJourney('autoTrack', value)}
        />
        <Toggle
          label="Remember last search"
          hint="Restore your route and date when you return."
          checked={journeyPrefs.rememberSearch}
          onChange={(value) => updateJourney('rememberSearch', value)}
        />
        <Toggle
          label="Step-free by default"
          hint="Pre-select lifts and ramps only on every search."
          checked={journeyPrefs.stepFreeByDefault}
          onChange={(value) => updateJourney('stepFreeByDefault', value)}
        />
      </section>

      <section className="settings-section">
        <header>
          <h3>Privacy</h3>
          <p>Everything here stays in this browser. No account required.</p>
        </header>
        <div className="settings-account">
          {user ? (
            <>
              <span className="settings-avatar" aria-hidden="true">
                {user.initials}
              </span>
              <span>
                <strong>{user.name}</strong>
                <small>{user.email}</small>
              </span>
            </>
          ) : (
            <span className="settings-anon">
              <strong>Guest traveller</strong>
              <small>Sign in only if you want a demo profile.</small>
            </span>
          )}
        </div>
        <div className="settings-actions">
          <button type="button" className="btn-outline settings-danger" onClick={handleClearHistory}>
            Clear journey history
          </button>
          <button type="button" className="btn-outline" onClick={handleClearNotifications}>
            Reset notification read state
          </button>
          {user && (
            <button type="button" className="btn-outline settings-danger" onClick={signOut}>
              Sign out of demo profile
            </button>
          )}
        </div>
        {cleared && (
          <p className="settings-note is-success" role="status">
            {cleared}
          </p>
        )}
      </section>
    </div>
  );
}

export function SettingsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => dialogRef.current?.focus(), 30);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(timer);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="settings-modal-backdrop" onMouseDown={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        tabIndex={-1}
        className="settings-modal animate-scale-in"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="settings-modal-head">
          <div>
            <span className="eyebrow">Preferences</span>
            <h2 id="settings-modal-title">Settings</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close settings">
            ✕
          </button>
        </header>
        <div className="settings-modal-body">
          <SettingsPanel />
        </div>
      </div>
    </div>
  );
}
