import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { LANG_LABELS, type Lang } from '../i18n/translations';
import DemoControls from './DemoControls';
import A11yControls from './A11yControls';
import ThemeToggle from './ThemeToggle';
import UserAvatarMenu from './UserAvatarMenu';
import NotificationsPanel from './NotificationsPanel';
import { useNotifications } from '../hooks/useNotifications';

export interface NavbarProps {
  navigate: (to: string) => void;
  pathname: string;
  tripHref: string;
  speaking: boolean;
  onVoiceToggle: () => void;
  onSearchShortcut: () => void;
  onOpenSettings: () => void;
  activeTripId: string | null;
}

const NAV_ITEMS = [
  { path: '/', label: 'Home', match: (path: string) => path === '/' },
  {
    path: '/search',
    label: 'Find a train',
    match: (path: string) => ['/search', '/results', '/seat', '/review'].includes(path),
  },
  {
    path: '/plan',
    label: 'Help me plan',
    match: (path: string) => path === '/plan' || path === '/guide',
  },
];

export default function Navbar({
  navigate,
  pathname,
  tripHref,
  speaking,
  onVoiceToggle,
  onSearchShortcut,
  onOpenSettings,
  activeTripId,
}: NavbarProps) {
  const { lang, setLang, t } = useApp();
  const { unreadCount } = useNotifications();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const tripActive =
    pathname.startsWith('/trip') ||
    pathname.startsWith('/station') ||
    pathname.startsWith('/onboard') ||
    pathname.startsWith('/arrival') ||
    pathname.startsWith('/ticket');
  const accountActive = ['/dashboard', '/history', '/settings', '/notifications'].includes(pathname);

  const go = (to: string) => {
    setMobileOpen(false);
    setNotificationsOpen(false);
    navigate(to);
  };

  return (
    <header className="header navbar">
      <a
        href="/"
        className="brand navbar-brand"
        onClick={(event) => {
          event.preventDefault();
          go('/');
        }}
        aria-label="MAHSR Connect home"
      >
        <span className="brand-mark-glow" aria-hidden="true" />
        <svg viewBox="0 0 38 22" width="38" height="22" aria-hidden="true">
          <path
            fill="var(--brand-mark)"
            d="M2 16C13 12 22 2 33 5c2.5.8 4 3 4.5 6.5-8-4.5-15-4-23 0L3 18Z"
          />
          <path fill="var(--brand-stripe)" d="M4 20c12-3 19-11 31-8-8.5-.5-14.5 6.5-24 8Z" />
        </svg>
        <span className="brand-copy">
          <span className="brand-name">MAHSR Connect</span>
          <span className="brand-tagline">Boisar · Surat · Ahmedabad</span>
        </span>
      </a>

      <nav className="nav navbar-links" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const active = item.match(pathname);
          return (
            <a
              key={item.path}
              href={item.path}
              className={`nav-link${active ? ' active' : ''} ${
                item.path === '/search' ? 'hide-on-phone' : ''
              }`}
              aria-current={active ? 'page' : undefined}
              onClick={(event) => {
                event.preventDefault();
                go(item.path);
              }}
            >
              {item.label}
            </a>
          );
        })}
        <a
          href={tripHref}
          className={`nav-link hide-on-phone${tripActive ? ' active' : ''}`}
          aria-current={tripActive ? 'page' : undefined}
          onClick={(event) => {
            event.preventDefault();
            go(tripHref);
          }}
        >
          {t('nav.myTrip')}
        </a>
        <a
          href="/dashboard"
          className={`nav-link hide-on-phone${accountActive ? ' active' : ''}`}
          aria-current={accountActive ? 'page' : undefined}
          onClick={(event) => {
            event.preventDefault();
            go('/dashboard');
          }}
        >
          My account
        </a>

        <button
          type="button"
          className={`nav-link utility voice-nav-btn${speaking ? ' is-speaking' : ''}`}
          onClick={onVoiceToggle}
          aria-pressed={speaking}
          aria-label={speaking ? 'Stop voice guide' : t('nav.voiceGuide')}
          title={speaking ? 'Stop voice guide' : 'Read the current page summary aloud'}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            {speaking ? (
              <line x1="23" y1="9" x2="17" y2="15" />
            ) : (
              <>
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </>
            )}
          </svg>
          <span className="voice-nav-label">{speaking ? 'Stop voice' : t('nav.voiceGuide')}</span>
        </button>

        <DemoControls tripId={activeTripId || undefined} navigate={navigate} />
      </nav>

      <div className="header-right navbar-actions">
        {activeTripId && (
          <span className="demo-mode-badge" title="Sample trip data">
            <span className="pulse-dot" aria-hidden="true" />
            Demo live
          </span>
        )}

        <button
          type="button"
          className="search-shortcut"
          onClick={onSearchShortcut}
          aria-label="Focus train search (Control K)"
          title="Search trains (Ctrl/Cmd + K)"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7.5" />
            <path d="m21 21-4.4-4.4" />
          </svg>
          <span className="search-shortcut-label">Search</span>
          <kbd>⌘K</kbd>
        </button>

        <div className="navbar-notifications">
          <button
            type="button"
            className={`notifications-bell${notificationsOpen ? ' is-open' : ''}`}
            aria-label={`Notifications, ${unreadCount} unread`}
            aria-haspopup="dialog"
            aria-expanded={notificationsOpen}
            aria-controls="notifications-panel"
            onClick={() => setNotificationsOpen((value) => !value)}
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
              <path d="M13.7 21a2 2 0 0 1-3.4 0" />
            </svg>
            {unreadCount > 0 && (
              <span className="unread-dot" aria-label={`${unreadCount} unread notifications`}>
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
          <NotificationsPanel
            open={notificationsOpen}
            onClose={() => setNotificationsOpen(false)}
            onNavigate={go}
          />
        </div>

        <div className="navbar-theme">
          <ThemeToggle />
        </div>

        <div className="navbar-a11y">
          <A11yControls />
        </div>

        <UserAvatarMenu onNavigate={go} onOpenSettings={onOpenSettings} />

        <select
          className="lang-select"
          aria-label="Language"
          value={lang}
          onChange={(event) => setLang(event.target.value as Lang)}
        >
          {(Object.keys(LANG_LABELS) as Lang[]).map((code) => (
            <option key={code} value={code}>
              {code === 'en' ? LANG_LABELS[code].code : LANG_LABELS[code].name}
            </option>
          ))}
        </select>

        <button
          type="button"
          className={`navbar-burger${mobileOpen ? ' is-open' : ''}`}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((value) => !value)}
        >
          <span />
          <span />
          <span />
        </button>
      </div>

      {mobileOpen && (
        <div className="navbar-mobile-menu animate-slide-down">
          <div className="navbar-mobile-links">
            {[
              ...NAV_ITEMS,
              { path: tripHref, label: t('nav.myTrip'), match: () => tripActive },
              { path: '/dashboard', label: 'Dashboard', match: () => pathname === '/dashboard' },
              { path: '/history', label: 'Journey history', match: () => pathname === '/history' },
              { path: '/notifications', label: 'Notifications', match: () => pathname === '/notifications' },
            ].map((item, index) => {
              const active = item.match(pathname);
              return (
                <a
                  key={`${item.path}-${index}`}
                  href={item.path}
                  className={active ? 'active' : undefined}
                  aria-current={active ? 'page' : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    go(item.path);
                  }}
                >
                  {item.label}
                </a>
              );
            })}
          </div>
          <div className="navbar-mobile-tools">
            <button type="button" className="btn-outline" onClick={() => { setMobileOpen(false); onVoiceToggle(); }}>
              {speaking ? 'Stop voice guide' : 'Voice guide'}
            </button>
            <button
              type="button"
              className="btn-outline"
              onClick={() => {
                setMobileOpen(false);
                onOpenSettings();
              }}
            >
              Settings
            </button>
            <button
              type="button"
              className="btn-outline"
              onClick={() => {
                setMobileOpen(false);
                onSearchShortcut();
              }}
            >
              Search trains
            </button>
            <A11yControls />
          </div>
        </div>
      )}
    </header>
  );
}
