import { useState, useEffect, useCallback, useRef } from 'react';
import { DEMO_SEQUENCE, useApp } from './context/AppContext';
import { LANG_LABELS, type Lang } from './i18n/translations';
import Home from './pages/Home';
import Search from './pages/Search';
import HelpMePlan from './pages/HelpMePlan';
import Results from './pages/Results';
import SeatSelection from './pages/SeatSelection';
import Review from './pages/Review';
import Ticket from './pages/Ticket';
import MyTrip from './pages/MyTrip';
import StationBoarding from './pages/StationBoarding';
import Onboard from './pages/Onboard';
import Arrival from './pages/Arrival';
import Guide from './pages/Guide';
import Login from './pages/Login';
import DemoControls from './components/DemoControls';

type Route = { path: string; component: React.ComponentType<any> };

function matchRoute(pathname: string, routePath: string): RegExpMatchArray | null {
  const re = new RegExp('^' + routePath.replace(/:(\w+)/g, '([^/?#]+)') + '$');
  return re.exec(pathname);
}

const ROUTES: Route[] = [
  { path: '/', component: Home },
  { path: '/search', component: Search },
  { path: '/plan', component: HelpMePlan },
  { path: '/results', component: Results },
  { path: '/seat', component: SeatSelection },
  { path: '/review', component: Review },
  { path: '/ticket/:id', component: Ticket },
  { path: '/trip', component: MyTrip },
  { path: '/trip/:id', component: MyTrip },
  { path: '/station/:id', component: StationBoarding },
  { path: '/onboard/:id', component: Onboard },
  { path: '/arrival/:id', component: Arrival },
  { path: '/guide', component: Guide },
  { path: '/login', component: Login },
];

function resolve(pathname: string) {
  for (const r of ROUTES) {
    const m = matchRoute(pathname, r.path);
    if (m) {
      const paramNames = Array.from(r.path.matchAll(/:(\w+)/g), (mm) => mm[1]);
      const params = Object.fromEntries(paramNames.map((name, i) => [name, m[i + 1]]));
      return { Component: r.component, params };
    }
  }
  return { Component: Home, params: {} };
}

function pageSummary(pathname: string, tripId: string | null, platform: number, zone: string, delayMinutes: number): string {
  if (pathname === '/' || pathname === '/search') {
    return 'Find a train between Boisar, Surat, and Ahmedabad. Choose your date, rail mode, and home or onward travel.';
  }
  if (pathname === '/plan' || pathname === '/guide') {
    return 'Assisted planning and voice guide. Type a plain-language request or tap a question chip.';
  }
  if (pathname === '/results') {
    return 'Compare matching journeys by cheapest door total, earliest arrival, or least effort. Select an option to inspect the route map, then continue to seats.';
  }
  if (pathname === '/seat') {
    return 'Choose your coach and seat. Gold marks your selected seat; crossed-out seats are taken.';
  }
  if (pathname === '/review') {
    return 'Review your passenger details, rail fare, and external travel estimates before confirming.';
  }
  if (pathname.startsWith('/trip') || pathname.startsWith('/station')) {
    const delayNote = delayMinutes > 0 ? ` Current delay is ${delayMinutes} minutes.` : '';
    return tripId
      ? `My Trip ${tripId}. Current boarding is Platform ${platform}, Zone ${zone}.${delayNote}`
      : 'No active trip yet. Search for a train to start your sample journey.';
  }
  if (pathname.startsWith('/onboard')) {
    return `On board. Check your next stop, expected arrival, and onward connection.${delayMinutes > 0 ? ` Running ${delayMinutes} minutes late.` : ''}`;
  }
  if (pathname.startsWith('/arrival')) {
    return 'Arrived at Ahmedabad. Follow Exit 2 to Bay B for your onward bus or cab.';
  }
  return 'MAHSR Connect sample journey.';
}

function A11yToggle() {
  const { a11y, toggleHighContrast, cycleFontScale, toggleStepFree } = useApp();
  const fontLabel = a11y.fontScale === 'normal' ? 'A' : a11y.fontScale === 'large' ? 'A+' : 'A++';

  return (
    <div className="a11y-toggle" role="group" aria-label="Accessibility controls">
      <button
        type="button"
        className="a11y-btn"
        aria-pressed={a11y.highContrast}
        onClick={toggleHighContrast}
        title="Toggle high contrast mode"
        aria-label={`High contrast ${a11y.highContrast ? 'on' : 'off'}`}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
        </svg>
        <span className="a11y-btn-label">Contrast</span>
      </button>
      <button
        type="button"
        className="a11y-btn"
        aria-pressed={a11y.fontScale !== 'normal'}
        onClick={cycleFontScale}
        title={`Font size: ${a11y.fontScale} (click to cycle)`}
        aria-label={`Font size ${a11y.fontScale}, cycle`}
      >
        <span>{fontLabel}</span>
      </button>
      <button
        type="button"
        className="a11y-btn"
        aria-pressed={a11y.stepFree}
        onClick={toggleStepFree}
        title="Toggle step-free routing preference"
        aria-label={`Step-free routing ${a11y.stepFree ? 'on' : 'off'}`}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M16 18a6 6 0 1 1-9-7m3-3 1 6h6l3 6 2-1M11 11h5" />
          <circle cx="10" cy="4" r="1" fill="currentColor" />
        </svg>
        <span className="a11y-btn-label">Step-Free</span>
      </button>
    </div>
  );
}

export default function App() {
  const { ready, activeTripId, demoState, demoActions, speak, stopSpeaking, speaking, ttsSupported, lang, setLang, t, user } = useApp();
  const [location, setLocation] = useState(() => ({
    pathname: window.location.pathname,
    search: window.location.search,
  }));
  const { pathname, search } = location;
  const mainRef = useRef<HTMLElement>(null);
  const isFirstRender = useRef(true);
  const demoStepRunning = useRef(false);
  const [demoError, setDemoError] = useState('');
  const [demoPulse, setDemoPulse] = useState(0);
  const fullDemo = new URLSearchParams(search).get('demo') === 'full';

  const navigate = useCallback((to: string) => {
    window.history.pushState({}, '', to);
    setLocation({ pathname: window.location.pathname, search: window.location.search });
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const onPop = () => setLocation({ pathname: window.location.pathname, search: window.location.search });
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (!ready || !fullDemo || !pathname.startsWith('/ticket/') || !activeTripId || demoError) return;
    if (decodeURIComponent(pathname.slice('/ticket/'.length)) !== activeTripId) return;
    if (demoState.stageIndex >= DEMO_SEQUENCE.length) return;
    if (demoStepRunning.current) return;
    const timer = window.setTimeout(async () => {
      demoStepRunning.current = true;
      try {
        await demoActions.nextEvent(activeTripId);
      } catch (error) {
        setDemoError(error instanceof Error ? error.message : 'Demo sequence failed');
      } finally {
        demoStepRunning.current = false;
        setDemoPulse((pulse) => pulse + 1);
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [ready, pathname, fullDemo, activeTripId, demoState.stageIndex, demoActions, demoError, demoPulse]);

  useEffect(() => {
    if (!ready) return;
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const h1 = mainRef.current?.querySelector('h1') as HTMLElement | null;
    const target = h1 || mainRef.current;
    if (target) {
      if (!target.hasAttribute('tabindex')) {
        target.setAttribute('tabindex', '-1');
      }
      target.focus({ preventScroll: true });
    }
  }, [pathname, search, ready]);

  if (!ready) return null;

  const { Component, params } = resolve(pathname);
  const tripId = activeTripId || sessionStorage.getItem('mahsr_booking_id');
  const tripHref = tripId ? `/trip/${tripId}` : '/trip';

  const isSearchActive = ['/', '/search', '/results', '/seat', '/review'].includes(pathname);
  const isPlanActive = pathname === '/plan' || pathname === '/guide';
  const isTripActive =
    pathname.startsWith('/trip') ||
    pathname.startsWith('/station') ||
    pathname.startsWith('/onboard') ||
    pathname.startsWith('/arrival') ||
    pathname.startsWith('/ticket');
  const isFullBleedSearch = pathname === '/' || pathname === '/search';
  const bookingSteps = [
    { path: '/results', label: t('booking.trains') },
    { path: '/seat', label: t('booking.seats') },
    { path: '/review', label: t('booking.review') },
    { path: '/ticket', label: t('booking.ticket') },
  ];
  const bookingStep = bookingSteps.findIndex(({ path }) => pathname === path || pathname.startsWith(path + '/'));

  const handleVoiceToggle = () => {
    if (!ttsSupported) {
      navigate('/guide');
      return;
    }
    if (speaking) {
      stopSpeaking();
    } else {
      speak(
        pageSummary(
          pathname,
          tripId,
          demoState.platform,
          demoState.platform === 2 ? 'B' : 'D',
          demoState.delayMinutes
        )
      );
    }
  };

  return (
    <div className="shell">
      <a href="#main-content" className="skip">
        Skip to content
      </a>

      <header className="header">
        <a
          href="/search"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            navigate('/search');
          }}
        >
          <svg viewBox="0 0 38 22" width="38" height="22" aria-hidden="true">
            <path
              fill="var(--brand-mark)"
              d="M2 16C13 12 22 2 33 5c2.5.8 4 3 4.5 6.5-8-4.5-15-4-23 0L3 18Z"
            />
            <path
              fill="var(--brand-stripe)"
              d="M4 20c12-3 19-11 31-8-8.5-.5-14.5 6.5-24 8Z"
            />
          </svg>
          <span>MAHSR Connect</span>
        </a>

        <nav className="nav" aria-label="Primary navigation">
          <a
            href="/search"
            className={`nav-link hide-on-phone ${isSearchActive ? 'active' : ''}`}
            aria-current={isSearchActive ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              navigate('/search');
            }}
          >
            {t('nav.findTrain')}
          </a>
          <a
            href="/plan"
            className={`nav-link hide-on-phone ${isPlanActive ? 'active' : ''}`}
            aria-current={isPlanActive ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              navigate('/plan');
            }}
          >
            {t('nav.helpPlan')}
          </a>
          <a
            href={tripHref}
            className={`nav-link hide-on-phone ${isTripActive ? 'active' : ''}`}
            aria-current={isTripActive ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              navigate(tripHref);
            }}
          >
            {t('nav.myTrip')}
          </a>

          <button
            type="button"
            className="nav-link utility"
            onClick={handleVoiceToggle}
            aria-pressed={speaking}
            aria-label={speaking ? 'Stop voice guide' : t('nav.voiceGuide')}
            title={speaking ? 'Stop voice guide' : 'Read current page summary aloud'}
            style={{ gap: 6 }}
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
            <span>{speaking ? 'Stop voice' : t('nav.voiceGuide')}</span>
          </button>

          <DemoControls tripId={tripId || undefined} navigate={navigate} />
        </nav>

        <div className="header-right">
          {activeTripId && (
            <span className="demo-mode-badge" title="Sample trip data">
              🎬 Demo Mode
            </span>
          )}
          <A11yToggle />
          <button
            type="button"
            className="user-chip-btn"
            onClick={() => navigate('/login')}
            aria-label={user ? `Account: ${user.name}` : 'Sign in with Google Demo'}
            title={user ? `${user.name} (${user.email})` : 'Sign in with Google (Demo)'}
          >
            {user ? (
              <>
                <span
                  aria-hidden="true"
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    background: 'var(--teal)',
                    color: '#fff',
                    display: 'inline-grid',
                    placeItems: 'center',
                    fontSize: 11,
                    fontWeight: 800,
                  }}
                >
                  {user.initials}
                </span>
                <span className="hide-on-phone">{user.name.split(' ')[0]}</span>
              </>
            ) : (
              <span>Sign in</span>
            )}
          </button>
          <select
            className="lang-select"
            aria-label="Language"
            value={lang}
            onChange={(e) => setLang(e.target.value as Lang)}
          >
            {(Object.keys(LANG_LABELS) as Lang[]).map((code) => (
              <option key={code} value={code}>
                {code === 'en' ? LANG_LABELS[code].code : LANG_LABELS[code].name}
              </option>
            ))}
          </select>
        </div>
      </header>

      <main
        ref={mainRef}
        id="main-content"
        tabIndex={-1}
        className={isFullBleedSearch ? 'main-full-bleed' : undefined}
      >
        {demoError && <div className="status error" role="alert">{demoError}</div>}
        {bookingStep >= 0 && (
          <ol className="booking-progress" aria-label={t('booking.progress')}>
            {bookingSteps.map((step, index) => (
              <li
                key={step.path}
                aria-current={index === bookingStep ? 'step' : undefined}
                className={index < bookingStep ? 'is-complete' : undefined}
              >
                {step.label}
              </li>
            ))}
          </ol>
        )}
        <Component key={pathname === '/results' || pathname === '/search' ? search : undefined} {...params} navigate={navigate} />
      </main>

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <a
          href="/search"
          className={isSearchActive ? 'active' : ''}
          aria-current={isSearchActive ? 'page' : undefined}
          onClick={(e) => {
            e.preventDefault();
            navigate('/search');
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <span>{t('nav.findTrain')}</span>
        </a>
        <a
          href="/plan"
          className={isPlanActive ? 'active' : ''}
          aria-current={isPlanActive ? 'page' : undefined}
          onClick={(e) => {
            e.preventDefault();
            navigate('/plan');
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span>{t('nav.helpPlan')}</span>
        </a>
        <a
          href={tripHref}
          className={isTripActive ? 'active' : ''}
          aria-current={isTripActive ? 'page' : undefined}
          onClick={(e) => {
            e.preventDefault();
            navigate(tripHref);
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="M3 10h18" />
          </svg>
          <span>{t('nav.myTrip')}</span>
        </a>
      </nav>
    </div>
  );
}
