import "./booking.css";
import { useState } from 'react';
import { useApp } from '../context/AppContext';

export interface LoginProps {
  navigate: (to: string) => void;
}

const PRESET_ACCOUNTS = [
  { name: 'Aarav Mehta', email: 'aarav.mehta@gmail.com', note: 'Sample account · starts with one prebooked journey' },
  { name: 'Priya Sharma', email: 'priya.sharma@gmail.com', note: 'Starts with an empty dashboard · Surat–Ahmedabad' },
  { name: 'Rohan Desai', email: 'rohan.desai@gmail.com', note: 'Starts with an empty dashboard · business traveller' },
];

export default function Login({ navigate }: LoginProps) {
  const { user, signInDemoGoogle, signOut, activeTripId } = useApp();
  const [customName, setCustomName] = useState('');
  const [customEmail, setCustomEmail] = useState('');

  const params = new URLSearchParams(window.location.search);
  const returnTo = params.get('next') || (activeTripId ? `/trip/${activeTripId}` : '/search');

  const handlePreset = (name: string, email: string) => {
    signInDemoGoogle({ name, email });
    navigate(returnTo);
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim() || !customEmail.trim()) return;
    signInDemoGoogle({ name: customName.trim(), email: customEmail.trim() });
    navigate(returnTo);
  };

  return (
    <div className="wrap booking-page booking-login">
      <div className="booking-login-intro">
        <header className="booking-heading">
          <h1>Sign in to MAHSR Connect</h1>
          <p>Use a demo profile to fill in your passenger name at checkout and keep your trip profile handy.</p>
        </header>
        <p className="status warn booking-login-notice"><strong>Demo sign-in.</strong> No real Google credentials are requested or sent.</p>
        <img className="booking-login-art" src="/art/boisar-platform.jpg" alt="Boisar station platform" />
      </div>

      {user ? (
        <section className="booking-panel booking-login-current" aria-labelledby="login-account-title">
          <div className="booking-section">
            <div className="booking-profile">
              <span className="booking-avatar" aria-hidden="true">{user.initials}</span>
              <div>
                <h2 id="login-account-title">{user.name}</h2>
                <p>{user.email} · Google Demo</p>
              </div>
            </div>
          </div>
          <div className="booking-section booking-actions">
            <button type="button" className="btn" onClick={() => navigate(returnTo)}>
              Continue to app
            </button>
            <button type="button" className="btn-outline" onClick={signOut}>
              Sign out
            </button>
          </div>
        </section>
      ) : (
        <section className="booking-panel" aria-label="Demo sign-in options">
          <div className="booking-section">
            <div className="booking-section-heading">
              <h2>Choose a demo account</h2>
            </div>
            <div className="booking-accounts">
              {PRESET_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  className="booking-choice booking-account"
                  onClick={() => handlePreset(account.name, account.email)}
                >
                  <span className="booking-avatar" aria-hidden="true">
                    {account.name.split(' ').map((part) => part[0]).join('')}
                  </span>
                  <span className="booking-account-copy">
                    <strong>{account.name}</strong>
                    <small>{account.email}</small>
                    <small>{account.note}</small>
                  </span>
                  <span className="booking-account-action">Sign in</span>
                </button>
              ))}
            </div>
          </div>

          <form className="booking-section booking-profile-form" onSubmit={handleCustomSubmit}>
            <div className="booking-section-heading"><h2>Use your own demo profile</h2></div>
            <div className="field">
              <label htmlFor="login-name">Full name</label>
              <input
                id="login-name"
                type="text"
                autoComplete="name"
                placeholder="e.g. Meera Patel"
                value={customName}
                required
                onChange={(event) => setCustomName(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="login-email">Gmail address</label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="meera.patel@gmail.com"
                value={customEmail}
                required
                onChange={(event) => setCustomEmail(event.target.value)}
              />
            </div>
            <button type="submit" className="btn" disabled={!customName.trim() || !customEmail.trim()}>
              Continue with Google (Demo)
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
