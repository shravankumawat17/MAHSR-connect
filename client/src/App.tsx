import { useState, useEffect, useCallback, useRef } from 'react';
import { DEMO_SEQUENCE, useApp } from './context/AppContext';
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
import Dashboard from './pages/Dashboard';
import History from './pages/History';
import Settings from './pages/Settings';
import Notifications from './pages/Notifications';
import Support from './pages/Support';
import Navbar from './components/Navbar';
import { SettingsModal } from './components/SettingsModal';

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
  { path: '/dashboard', component: Dashboard },
  { path: '/history', component: History },
  { path: '/settings', component: Settings },
  { path: '/notifications', component: Notifications },
  { path: '/support', component: Support },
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
  if (pathname === '/') {
    return 'Welcome to MAHSR Connect. Plan a journey on the Mumbai Ahmedabad corridor, compare bullet and regular trains, and see door to door fares.';
  }
  if (pathname === '/search') {
    return 'Find a train between Boisar, Surat, and Ahmedabad. Choose your date, rail mode, and home or onward travel.';
  }
  if (pathname === '/dashboard') {
    return 'Your travel dashboard. Journey statistics, badges, next trip, notifications and quick actions.';
  }
  if (pathname === '/history') {
    return 'Your journey history. Filter completed, upcoming, active and cancelled journeys, then open a live trip or ticket.';
  }
  if (pathname === '/settings') {
    return 'Settings. Change theme, reduce motion, notification preferences, journey defaults and privacy options.';
  }
  if (pathname === '/notifications') {
    return 'Notifications. Journey events, platform changes, delays and first run tips.';
  }
  if (pathname === '/support') {
    return 'Raise an issue. Choose a category, dictate or type your complaint, and prepare an email draft to send from your own email app.';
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

export default function App() {
  const {
    ready,
    activeTripId,
    demoState,
    demoActions,
    speak,
    stopSpeaking,
    speaking,
    ttsSupported,
    lang,
    t,
  } = useApp();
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
  const [settingsOpen, setSettingsOpen] = useState(false);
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

  const focusSearch = useCallback(() => {
    if (window.location.pathname !== '/search') {
      navigate('/search');
    }
    window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>('#search-from');
      target?.focus();
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 120);
  }, [navigate]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        focusSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusSearch]);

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
  const tripId = activeTripId;
  const tripHref = tripId ? `/trip/${tripId}` : '/trip';

  const isSearchActive = ['/', '/search', '/results', '/seat', '/review'].includes(pathname);
  const isPlanActive = pathname === '/plan' || pathname === '/guide';
  const isFullBleedSearch = pathname === '/search';
  const bookingSteps = [
    { path: '/results', label: t('booking.trains') },
    { path: '/seat', label: t('booking.seats') },
    { path: '/review', label: t('booking.review') },
    { path: '/ticket', label: t('booking.ticket') },
  ];
  const bookingStep = bookingSteps.findIndex(({ path }) => pathname === path || pathname.startsWith(path + '/'));
  const pageKey = `${pathname}${
    pathname === '/results' || pathname === '/search' ? search : ''
  }`;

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

      <Navbar
        navigate={navigate}
        pathname={pathname}
        tripHref={tripHref}
        speaking={speaking}
        onVoiceToggle={handleVoiceToggle}
        onOpenSettings={() => setSettingsOpen(true)}
        activeTripId={activeTripId}
      />

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      <main
        ref={mainRef}
        id="main-content"
        tabIndex={-1}
        className={isFullBleedSearch ? 'main-full-bleed' : undefined}
      >
        {demoError && <div className="status error" role="alert">{demoError}</div>}
        {bookingStep >= 0 && (
          <ol className="booking-progress" aria-label={t('booking.progress')}>
            {bookingSteps.map((step, index) => {
              const done = index < bookingStep;
              return (
                <li
                  key={step.path}
                  aria-current={index === bookingStep ? 'step' : undefined}
                  className={done ? 'is-complete' : undefined}
                >
                  <span className="booking-step-index" aria-hidden="true">
                    {done ? '✓' : index + 1}
                  </span>
                  <span className="booking-step-label">
                    {step.label}
                    <small aria-hidden="true">{index + 1}/{bookingSteps.length}</small>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <div key={pageKey} className="page-transition">
          <Component {...params} navigate={navigate} />
        </div>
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
          href="/dashboard"
          className={pathname === '/dashboard' ? 'active' : ''}
          aria-current={pathname === '/dashboard' ? 'page' : undefined}
          onClick={(e) => {
            e.preventDefault();
            navigate('/dashboard');
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="7" height="9" rx="1.5" />
            <rect x="14" y="3" width="7" height="5" rx="1.5" />
            <rect x="14" y="12" width="7" height="9" rx="1.5" />
            <rect x="3" y="16" width="7" height="5" rx="1.5" />
          </svg>
          <span>Account</span>
        </a>
      </nav>
    </div>
  );
}
