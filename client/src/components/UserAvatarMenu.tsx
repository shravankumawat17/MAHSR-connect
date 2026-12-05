import { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { getHistory } from '../utils/history';
import { themeModeLabel } from '../utils/theme';

export interface UserAvatarMenuProps {
  onNavigate: (to: string) => void;
  onOpenSettings: () => void;
}

export default function UserAvatarMenu({ onNavigate, onOpenSettings }: UserAvatarMenuProps) {
  const { user, signOut, themeMode, resolvedTheme } = useApp();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const bookings = getHistory(user).length;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const go = (to: string) => {
    setOpen(false);
    onNavigate(to);
  };

  return (
    <div className="avatar-menu" ref={wrapRef}>
      <button
        type="button"
        className={`avatar-trigger${open ? ' is-open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={user ? `Account menu for ${user.name}` : 'Account menu'}
        onClick={() => setOpen((value) => !value)}
      >
        {user ? (
          <span className="avatar-initials" aria-hidden="true">
            {user.initials}
          </span>
        ) : (
          <span className="avatar-guest" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="8" r="3.6" />
              <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
            </svg>
          </span>
        )}
        <span className="avatar-name">{user ? user.name.split(' ')[0] : 'Sign in'}</span>
        <svg className="avatar-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div className="avatar-dropdown animate-slide-down" role="menu" aria-label="Account">
          <div className="avatar-dropdown-head">
            {user ? (
              <>
                <span className="avatar-large" aria-hidden="true">
                  {user.initials}
                </span>
                <span>
                  <strong>{user.name}</strong>
                  <small>{user.email}</small>
                </span>
              </>
            ) : (
              <>
                <span className="avatar-large is-guest" aria-hidden="true">
                  ✦
                </span>
                <span>
                  <strong>Guest traveller</strong>
                  <small>Search, book and travel without signing in.</small>
                </span>
              </>
            )}
          </div>

          <div className="avatar-stats">
            <span>
              <strong>{bookings}</strong>
              <small>journeys</small>
            </span>
            <span>
              <strong>{themeModeLabel(themeMode)}</strong>
              <small>{resolvedTheme} theme</small>
            </span>
          </div>

          <div className="avatar-menu-list">
            <button type="button" role="menuitem" onClick={() => go('/dashboard')}>
              <span aria-hidden="true">📊</span> Dashboard
            </button>
            <button type="button" role="menuitem" onClick={() => go('/history')}>
              <span aria-hidden="true">🧳</span> Journey history
            </button>
            <button type="button" role="menuitem" onClick={() => go('/notifications')}>
              <span aria-hidden="true">🔔</span> Notifications
            </button>
            <button type="button" role="menuitem" onClick={() => go('/support')}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <circle cx="12" cy="12" r="3.5" />
                <path d="m5.6 5.6 3.8 3.8M14.6 14.6l3.8 3.8M18.4 5.6l-3.8 3.8M9.4 14.6l-3.8 3.8" />
              </svg>
              Raise an issue
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
            >
              <span aria-hidden="true">⚙️</span> Settings
            </button>
          </div>

          <div className="avatar-menu-foot">
            {user ? (
              <button
                type="button"
                role="menuitem"
                className="avatar-signout"
                onClick={() => {
                  signOut();
                  setOpen(false);
                }}
              >
                Sign out
              </button>
            ) : (
              <button type="button" role="menuitem" className="avatar-signin" onClick={() => go('/login')}>
                Sign in with Google Demo
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
