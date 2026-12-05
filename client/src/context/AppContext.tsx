import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { LANG_LABELS, translate, type Lang } from '../i18n/translations';
import { api } from '../services/api';
import type {
  DemoEventRequest,
  DemoState,
  Scenario,
  TripEvent,
  TripSnapshot,
} from '../types/api';

export type { Scenario };

export interface DemoStepSpec {
  key: string;
  label: string;
  serviceTime: string;
  type: DemoEventRequest['type'];
  current?: string;
  previous?: string;
}

export const DEMO_SEQUENCE: DemoStepSpec[] = [
  {
    key: '08:00_reminder',
    label: '08:00 · Departure in 30 min',
    serviceTime: '08:00',
    type: 'departure_in_30',
    current: 'Departure in 30 minutes from Boisar.',
  },
  {
    key: '08:05_boarding',
    label: '08:05 · Proceed to platform',
    serviceTime: '08:05',
    type: 'boarding_open',
    current: 'Proceed to current platform. Boarding closes at 08:25.',
  },
  {
    key: '08:10_platform_change',
    label: '08:10 · Platform 1 → 2',
    serviceTime: '08:10',
    type: 'platform_change',
    previous: '1',
    current: '2',
  },
  {
    key: '08:30_board',
    label: '08:30 · Board train',
    serviceTime: '08:30',
    type: 'board',
    current: 'boarded',
  },
  {
    key: '09:30_delay',
    label: '09:30 · +5 min delay',
    serviceTime: '09:30',
    type: 'delay_minutes',
    current: '5',
  },
  {
    key: '10:55_approaching',
    label: '10:55 · Approaching Ahmedabad',
    serviceTime: '10:55',
    type: 'destination_approaching',
    current: 'approaching',
  },
  {
    key: '11:05_arrive',
    label: '11:05 · Arrive Ahmedabad',
    serviceTime: '11:05',
    type: 'arrive',
    current: 'arrived',
  },
];

const DEMO_STATE_KEY = 'mahsr_demo_state';
const SESSION_ID_KEY = 'mahsr_session_id';
const LANG_KEY = 'mahsr_lang';
const USER_KEY = 'mahsr_demo_user';
const A11Y_KEY = 'mahsr_a11y';
const THEME_KEY = 'mahsr_theme';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export interface A11yState {
  highContrast: boolean;
  fontScale: 'normal' | 'large' | 'xl';
  stepFree: boolean;
  reducedMotion: boolean;
}

function loadThemeMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    // ignore
  }
  // The app opens in light mode by default; "system" remains available in Settings.
  return 'light';
}

function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function systemPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function loadA11yState(): A11yState {
  try {
    const raw = localStorage.getItem(A11Y_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        highContrast: Boolean(parsed?.highContrast),
        fontScale:
          parsed?.fontScale === 'large' || parsed?.fontScale === 'xl'
            ? parsed.fontScale
            : 'normal',
        stepFree: Boolean(parsed?.stepFree),
        reducedMotion:
          typeof parsed?.reducedMotion === 'boolean'
            ? parsed.reducedMotion
            : systemPrefersReducedMotion(),
      };
    }
  } catch {
    // ignore
  }
  return {
    highContrast: false,
    fontScale: 'normal',
    stepFree: false,
    reducedMotion: systemPrefersReducedMotion(),
  };
}

export interface DemoUser {
  name: string;
  email: string;
  initials: string;
  provider: 'google-demo';
}

function loadDemoUser(): DemoUser | null {
  try {
    const raw = sessionStorage.getItem(USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.name === 'string' && typeof parsed.email === 'string') {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function loadLang(): Lang {
  try {
    const saved = sessionStorage.getItem(LANG_KEY);
    if (saved === 'en' || saved === 'hi' || saved === 'mr' || saved === 'gu') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'en';
}

function getOrCreateSessionId(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_ID_KEY);
    if (existing) return existing;
    const created = 'sess_' + Math.random().toString(36).slice(2, 12);
    sessionStorage.setItem(SESSION_ID_KEY, created);
    return created;
  } catch {
    return 'sess_' + Math.random().toString(36).slice(2, 12);
  }
}

function loadDemoState(defaultClock: string, defaultPlatform: number): DemoState {
  try {
    const raw = sessionStorage.getItem(DEMO_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DemoState>;
      return {
        stageIndex: typeof parsed.stageIndex === 'number' ? parsed.stageIndex : 0,
        clock: parsed.clock || defaultClock,
        platform: typeof parsed.platform === 'number' ? parsed.platform : defaultPlatform,
        previousPlatform: parsed.previousPlatform ?? null,
        delayMinutes: typeof parsed.delayMinutes === 'number' ? parsed.delayMinutes : 0,
        liftClosed: Boolean(parsed.liftClosed),
        connectionUnavailable: Boolean(parsed.connectionUnavailable),
        seenEventIds: Array.isArray(parsed.seenEventIds) ? parsed.seenEventIds : [],
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    stageIndex: 0,
    clock: defaultClock,
    platform: defaultPlatform,
    previousPlatform: null,
    delayMinutes: 0,
    liftClosed: false,
    connectionUnavailable: false,
    seenEventIds: [],
  };
}

export interface DemoActions {
  nextEvent: (tripId?: string) => Promise<DemoStepSpec | null>;
  changePlatform: (tripId: string, toPlatform?: number) => Promise<void>;
  addDelay: (tripId: string, minutes?: number) => Promise<void>;
  toggleLift: (tripId: string) => Promise<void>;
  makeConnectionUnavailable: (tripId: string) => Promise<void>;
  boardTrain: (tripId: string) => Promise<void>;
  arriveAtDestination: (tripId: string) => Promise<void>;
  resetDemo: () => Promise<void>;
}

export interface AppCtx {
  scenario: Scenario | null;
  sessionId: string;
  ready: boolean;
  activeTripId: string | null;
  setActiveTripId: (id: string | null) => void;
  trip: TripSnapshot | null;
  tripEvents: TripEvent[];
  refreshTrip: (id: string) => Promise<TripSnapshot>;
  refreshEvents: (id: string) => Promise<TripEvent[]>;
  clock: string;
  setClock: (clock: string) => void;
  demoState: DemoState;
  demoActions: DemoActions;
  speak: (text: string) => void;
  stopSpeaking: () => void;
  speaking: boolean;
  ttsSupported: boolean;
  lastSpoken: string;
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
  user: DemoUser | null;
  signInDemoGoogle: (profile?: { name: string; email: string }) => DemoUser;
  signOut: () => void;
  a11y: A11yState;
  toggleHighContrast: () => void;
  cycleFontScale: () => void;
  toggleStepFree: () => void;
  setStepFreeGlobal: (next: boolean) => void;
  setReducedMotion: (next: boolean) => void;
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  setThemeMode: (mode: ThemeMode) => void;
  cycleTheme: () => void;
}

const Ctx = createContext<AppCtx | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [ready, setReady] = useState(false);
  const sessionId = useMemo(() => getOrCreateSessionId(), []);

  const [activeTripId, setActiveTripIdState] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('mahsr_booking_id');
    } catch {
      return null;
    }
  });
  const [trip, setTrip] = useState<TripSnapshot | null>(null);
  const [tripEvents, setTripEvents] = useState<TripEvent[]>([]);
  const [user, setUser] = useState<DemoUser | null>(() => loadDemoUser());

  const signInDemoGoogle = useCallback((profile?: { name: string; email: string }): DemoUser => {
    const name = (profile?.name || 'Aarav Mehta').trim();
    const email = (profile?.email || 'aarav.mehta@gmail.com').trim();
    const parts = name.split(/\s+/).filter(Boolean);
    const initials = ((parts[0]?.[0] || 'A') + (parts[1]?.[0] || '')).toUpperCase();
    const next: DemoUser = { name, email, initials, provider: 'google-demo' };
    setUser(next);
    try {
      sessionStorage.setItem(USER_KEY, JSON.stringify(next));
      sessionStorage.setItem('mahsr_passenger_name', name);
    } catch {
      // ignore
    }
    return next;
  }, []);

  const signOut = useCallback(() => {
    setUser(null);
    try {
      sessionStorage.removeItem(USER_KEY);
    } catch {
      // ignore
    }
  }, []);
  const [demoState, setDemoState] = useState<DemoState>(() => loadDemoState('07:35', 1));

  // Language state
  const [lang, setLangState] = useState<Lang>(() => loadLang());
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      sessionStorage.setItem(LANG_KEY, l);
    } catch {
      // ignore
    }
  }, []);
  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang]
  );

  // Theme state (light / dark / system), persisted in localStorage.
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => loadThemeMode());
  const [systemDark, setSystemDark] = useState<boolean>(() => systemPrefersDark());
  const resolvedTheme: ResolvedTheme =
    themeMode === 'system' ? (systemDark ? 'dark' : 'light') : themeMode;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    setSystemDark(mq.matches);
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else mq.removeListener(onChange);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, themeMode);
    } catch {
      // ignore
    }
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = resolvedTheme;
      document.documentElement.style.colorScheme = resolvedTheme;
    }
  }, [themeMode, resolvedTheme]);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
  }, []);

  // The navbar exposes a single light/dark toggle. If Settings is set to
  // "system", the first tap flips to the opposite of the resolved palette.
  const cycleTheme = useCallback(() => {
    setThemeModeState((prev) =>
      prev === 'light' ? 'dark' : prev === 'dark' ? 'light' : resolvedTheme === 'dark' ? 'light' : 'dark'
    );
  }, [resolvedTheme]);

  // Accessibility state (persisted in localStorage + applied to <html>)
  const [a11y, setA11y] = useState<A11yState>(() => loadA11yState());

  useEffect(() => {
    try {
      localStorage.setItem(A11Y_KEY, JSON.stringify(a11y));
    } catch {
      // ignore
    }
    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      root.classList.toggle('high-contrast', a11y.highContrast);
      root.classList.toggle('reduce-motion', a11y.reducedMotion);
      root.classList.remove('font-large', 'font-xl');
      if (a11y.fontScale === 'large') root.classList.add('font-large');
      if (a11y.fontScale === 'xl') root.classList.add('font-xl');
    }
  }, [a11y]);

  const toggleHighContrast = useCallback(() => {
    setA11y((prev) => ({ ...prev, highContrast: !prev.highContrast }));
  }, []);

  const cycleFontScale = useCallback(() => {
    setA11y((prev) => ({
      ...prev,
      fontScale:
        prev.fontScale === 'normal'
          ? 'large'
          : prev.fontScale === 'large'
          ? 'xl'
          : 'normal',
    }));
  }, []);

  const toggleStepFree = useCallback(() => {
    setA11y((prev) => ({ ...prev, stepFree: !prev.stepFree }));
  }, []);

  const setStepFreeGlobal = useCallback((next: boolean) => {
    setA11y((prev) => ({ ...prev, stepFree: next }));
  }, []);

  const setReducedMotion = useCallback((next: boolean) => {
    setA11y((prev) => ({ ...prev, reducedMotion: next }));
  }, []);

  // TTS state
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [speaking, setSpeaking] = useState(false);
  const [lastSpoken, setLastSpoken] = useState('');
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const persistDemoState = useCallback((updater: (prev: DemoState) => DemoState) => {
    setDemoState((prev) => {
      const next = updater(prev);
      try {
        sessionStorage.setItem(DEMO_STATE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const setActiveTripId = useCallback((id: string | null) => {
    setActiveTripIdState(id);
    try {
      if (id) sessionStorage.setItem('mahsr_booking_id', id);
      else sessionStorage.removeItem('mahsr_booking_id');
    } catch {
      // ignore
    }
  }, []);

  const setClock = useCallback(
    (clock: string) => {
      persistDemoState((prev) => ({ ...prev, clock }));
    },
    [persistDemoState]
  );

  useEffect(() => {
    api
      .scenario()
      .then((sc) => {
        setScenario(sc);
        persistDemoState((prev) => {
          const hasSaved = Boolean(sessionStorage.getItem(DEMO_STATE_KEY));
          if (hasSaved) return prev;
          return {
            ...prev,
            clock: sc.clock || '07:35',
            platform: sc.initialPlatform ?? 1,
          };
        });
      })
      .finally(() => setReady(true));
  }, [persistDemoState]);

  const refreshEvents = useCallback(async (id: string): Promise<TripEvent[]> => {
    const res = await api.events(id);
    const list = res.events || [];
    setTripEvents(list);
    return list;
  }, []);

  const refreshTrip = useCallback(
    async (id: string): Promise<TripSnapshot> => {
      const t = await api.trip(id);
      setTrip(t);
      setActiveTripIdState(t.tripId || id);
      persistDemoState((prev) => ({
        ...prev,
        platform: typeof t.platform === 'number' ? t.platform : prev.platform,
        delayMinutes: typeof t.delayMinutes === 'number' ? t.delayMinutes : prev.delayMinutes,
        liftClosed: typeof t.liftClosed === 'boolean' ? t.liftClosed : prev.liftClosed,
        connectionUnavailable:
          typeof t.connectionUnavailable === 'boolean'
            ? t.connectionUnavailable
            : prev.connectionUnavailable,
      }));
      refreshEvents(id).catch(() => {});
      return t;
    },
    [persistDemoState, refreshEvents]
  );

  const dispatchDemoEvent = useCallback(
    async (req: DemoEventRequest) => {
      if (req.eventId && demoState.seenEventIds.includes(req.eventId)) {
        return;
      }
      const res = await api.demoEvent(req);
      persistDemoState((prev) => {
        let nextPlatform = prev.platform;
        let nextPrevPlatform = prev.previousPlatform;
        let nextDelay = prev.delayMinutes;
        let nextLift = prev.liftClosed;
        let nextConn = prev.connectionUnavailable;

        if (req.type === 'platform_change' && req.current) {
          nextPrevPlatform = prev.platform;
          nextPlatform = parseInt(req.current, 10) || prev.platform;
        } else if (req.type === 'delay_minutes' && req.current) {
          nextDelay = parseInt(req.current, 10) || prev.delayMinutes;
        } else if (req.type === 'close_lift' || req.type === 'lift_closed') {
          nextLift = true;
        } else if (req.type === 'open_lift' || req.type === 'lift_opened') {
          nextLift = false;
        } else if (req.type === 'make_connection_unavailable' || req.type === 'connection_unavailable') {
          nextConn = true;
        }

        if (typeof res?.delayMinutes === 'number') {
          nextDelay = res.delayMinutes;
        }

        const nextSeen =
          req.eventId && !prev.seenEventIds.includes(req.eventId)
            ? [...prev.seenEventIds, req.eventId]
            : prev.seenEventIds;

        return {
          ...prev,
          clock: req.serviceTime || prev.clock,
          platform: nextPlatform,
          previousPlatform: nextPrevPlatform,
          delayMinutes: nextDelay,
          liftClosed: nextLift,
          connectionUnavailable: nextConn,
          seenEventIds: nextSeen,
        };
      });
      if (req.tripId) {
        await refreshTrip(req.tripId).catch(() => {});
      }
    },
    [demoState.seenEventIds, persistDemoState, refreshTrip]
  );

  const nextEvent = useCallback(
    async (tripIdArg?: string): Promise<DemoStepSpec | null> => {
      const targetId = tripIdArg || activeTripId;
      const idx = demoState.stageIndex;
      if (idx >= DEMO_SEQUENCE.length) return null;
      const step = DEMO_SEQUENCE[idx];
      if (targetId) {
        await dispatchDemoEvent({
          tripId: targetId,
          type: step.type,
          current: step.current,
          previous: step.previous,
          serviceTime: step.serviceTime,
          eventId: step.key,
        });
      } else {
        persistDemoState((prev) => ({
          ...prev,
          clock: step.serviceTime,
        }));
      }
      persistDemoState((prev) => ({
        ...prev,
        stageIndex: Math.min(idx + 1, DEMO_SEQUENCE.length),
      }));
      return step;
    },
    [activeTripId, demoState.stageIndex, dispatchDemoEvent, persistDemoState]
  );

  const changePlatform = useCallback(
    async (tripId: string, toPlatform?: number) => {
      const target = toPlatform ?? (demoState.platform === 1 ? 2 : 1);
      await dispatchDemoEvent({
        tripId,
        type: 'platform_change',
        previous: String(demoState.platform),
        current: String(target),
        serviceTime: demoState.clock === '07:35' ? '08:10' : demoState.clock,
      });
    },
    [demoState.clock, demoState.platform, dispatchDemoEvent]
  );

  const addDelay = useCallback(
    async (tripId: string, minutes = 5) => {
      await dispatchDemoEvent({
        tripId,
        type: 'delay_minutes',
        current: String(minutes),
        serviceTime: demoState.clock === '07:35' ? '09:30' : demoState.clock,
      });
    },
    [demoState.clock, dispatchDemoEvent]
  );

  const toggleLift = useCallback(
    async (tripId: string) => {
      const closing = !demoState.liftClosed;
      await dispatchDemoEvent({
        tripId,
        type: closing ? 'close_lift' : 'open_lift',
        current: closing ? 'closed' : 'open',
        serviceTime: demoState.clock,
      });
    },
    [demoState.clock, demoState.liftClosed, dispatchDemoEvent]
  );

  const makeConnectionUnavailable = useCallback(
    async (tripId: string) => {
      await dispatchDemoEvent({
        tripId,
        type: 'make_connection_unavailable',
        current: 'unavailable',
        serviceTime: demoState.clock,
      });
    },
    [demoState.clock, dispatchDemoEvent]
  );

  const boardTrain = useCallback(
    async (tripId: string) => {
      await dispatchDemoEvent({
        tripId,
        type: 'board',
        current: 'boarded',
        serviceTime: '08:30',
      });
    },
    [dispatchDemoEvent]
  );

  const arriveAtDestination = useCallback(
    async (tripId: string) => {
      await dispatchDemoEvent({
        tripId,
        type: 'arrive',
        current: 'arrived',
        serviceTime: demoState.delayMinutes > 0 ? '11:05' : '11:00',
      });
    },
    [demoState.delayMinutes, dispatchDemoEvent]
  );

  const resetDemo = useCallback(async () => {
    try {
      await api.resetDemo();
    } catch {
      // ignore server reset errors so local reset still proceeds
    }
    try {
      sessionStorage.removeItem('mahsr_booking_id');
      sessionStorage.removeItem('mahsr_stage');
      sessionStorage.removeItem(DEMO_STATE_KEY);
    } catch {
      // ignore
    }
    setActiveTripIdState(null);
    setTrip(null);
    setTripEvents([]);
    setDemoState({
      stageIndex: 0,
      clock: scenario?.clock || '07:35',
      platform: scenario?.initialPlatform ?? 1,
      previousPlatform: null,
      delayMinutes: 0,
      liftClosed: false,
      connectionUnavailable: false,
      seenEventIds: [],
    });
    window.location.href = '/';
  }, [scenario]);

  const stopSpeaking = useCallback(() => {
    if (ttsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    utteranceRef.current = null;
    setSpeaking(false);
  }, [ttsSupported]);

  const speak = useCallback(
    (text: string) => {
      if (!text) return;
      setLastSpoken(text);
      if (!ttsSupported) return;
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = LANG_LABELS[lang].speechLang;
        u.rate = 0.96;
        u.onstart = () => setSpeaking(true);
        u.onend = () => setSpeaking(false);
        u.onerror = () => setSpeaking(false);
        utteranceRef.current = u;
        setSpeaking(true);
        window.speechSynthesis.speak(u);
      } catch {
        setSpeaking(false);
      }
    },
    [lang, ttsSupported]
  );

  useEffect(() => {
    return () => {
      if (ttsSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [ttsSupported]);

  const demoActions: DemoActions = useMemo(
    () => ({
      nextEvent,
      changePlatform,
      addDelay,
      toggleLift,
      makeConnectionUnavailable,
      boardTrain,
      arriveAtDestination,
      resetDemo,
    }),
    [
      nextEvent,
      changePlatform,
      addDelay,
      toggleLift,
      makeConnectionUnavailable,
      boardTrain,
      arriveAtDestination,
      resetDemo,
    ]
  );

  return (
    <Ctx.Provider
      value={{
        scenario,
        sessionId,
        ready,
        activeTripId,
        setActiveTripId,
        trip,
        tripEvents,
        refreshTrip,
        refreshEvents,
        clock: demoState.clock,
        setClock,
        demoState,
        demoActions,
        speak,
        stopSpeaking,
        speaking,
        ttsSupported,
        lastSpoken,
        lang,
        setLang,
        t,
        user,
        signInDemoGoogle,
        signOut,
        a11y,
        toggleHighContrast,
        cycleFontScale,
        toggleStepFree,
        setStepFreeGlobal,
        setReducedMotion,
        themeMode,
        resolvedTheme,
        setThemeMode,
        cycleTheme,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp used outside AppProvider');
  return c;
}
