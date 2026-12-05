import { SettingsPanel } from '../components/SettingsModal';

export default function Settings() {
  return (
    <div className="account-page settings-page">
      <header className="account-page-head">
        <div>
          <span className="eyebrow">Preferences</span>
          <h1>Settings</h1>
          <p>Change how the app looks, what it tells you, and what it remembers.</p>
        </div>
      </header>
      <div className="settings-page-card">
        <SettingsPanel />
      </div>
    </div>
  );
}
