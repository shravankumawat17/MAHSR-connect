import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AppProvider } from './context/AppContext';
import './index.css';
import './passenger-ui.css';
import './styles/animations.css';
import './styles/hero.css';
import './styles/navbar.css';
import './styles/livemap.css';
import './styles/dashboard.css';

// Surface any client-side JS error visibly instead of a blank page.
let errorBanner: HTMLElement | null = null;
function showError(msg: string) {
  if (!errorBanner) {
    errorBanner = document.createElement('div');
    errorBanner.style.cssText = 'position:fixed;top:0;left:0;right:0;background:#8a1f1f;color:#fff;padding:14px;font-family:system-ui;font-size:14px;z-index:99999;white-space:pre-wrap;border-bottom:4px solid #132744;';
    document.body.insertBefore(errorBanner, document.body.firstChild);
  }
  errorBanner.textContent = 'MAHSR Connect client error: ' + msg;
  console.error('CLIENT ERROR:', msg);
}
window.onerror = (msg: string | Event) => { showError(String(msg)); return true; };
window.onunhandledrejection = (e: any) => { showError(String(e?.reason ?? e)); };

// React error boundary so a render error doesn't leave a blank page.
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    showError(error.message + '\n' + (errorInfo.componentStack || '').slice(0, 1500));
    console.error('REACT ERROR', error, errorInfo);
  }
  render() {
    if (this.state.error) {
      return React.createElement('div', {
        style: { padding: 24, fontFamily: 'system-ui', color: '#8a1f1f', background: '#fff0f0', border: '2px solid #8a1f1f', borderRadius: 12, maxWidth: 700, margin: '40px auto' }
      }, React.createElement('h2', null, 'MAHSR Connect — client error'), React.createElement('pre', null, this.state.error!.message));
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppProvider>
      <ErrorBoundary><App /></ErrorBoundary>
    </AppProvider>
  </React.StrictMode>
);
