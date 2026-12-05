import { useState, useEffect, useRef, type CSSProperties } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { isPlayablePair, translateStation } from '../i18n/translations';
import { useOnboarding } from '../hooks/useOnboarding';
import { onboardingSteps } from '../utils/engagement';
import OnboardingCoach from '../components/OnboardingCoach';

interface StationOption {
  code: string;
  name: string;
}

const DEFAULT_STATIONS: StationOption[] = [
  { code: 'M', name: 'Mumbai BKC' },
  { code: 'THN', name: 'Thane' },
  { code: 'VIR', name: 'Virar' },
  { code: 'BSR', name: 'Boisar' },
  { code: 'VAP', name: 'Vapi' },
  { code: 'BLM', name: 'Bilimora' },
  { code: 'SRT', name: 'Surat' },
  { code: 'BRC', name: 'Bharuch' },
  { code: 'VDD', name: 'Vadodara' },
  { code: 'AND', name: 'Anand' },
  { code: 'ADI', name: 'Ahmedabad' },
  { code: 'SBR', name: 'Sabarmati' },
];

const MIN_DATE = '2027-01-28';
const MAX_DATE = '2027-03-29';
const DEFAULT_DATE = '2027-01-29';

interface OperatingDate {
  value: string;
  dayName: string;
  dayMonth: string;
  badge?: string;
}

const DEMO_BADGES: Record<string, string> = {
  '2027-01-28': 'Full H1',
  '2027-01-29': 'Demo',
  '2027-01-30': 'Open',
};

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar'];

function buildOperatingDates(): OperatingDate[] {
  const dates: OperatingDate[] = [];
  const start = Date.UTC(2027, 0, 28);
  const end = Date.UTC(2027, 2, 29);
  for (let ms = start; ms <= end; ms += 86400000) {
    const dt = new Date(ms);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    const value = `${y}-${m}-${d}`;
    dates.push({
      value,
      dayName: DAY_NAMES[dt.getUTCDay()],
      dayMonth: `${dt.getUTCDate()} ${MONTH_NAMES[dt.getUTCMonth()]}`,
      badge: DEMO_BADGES[value],
    });
  }
  return dates;
}

const OPERATING_DATES = buildOperatingDates();

const FIRST_MILE_OPTIONS = [
  { value: 'bus', label: 'Local B1 bus' },
  { value: 'cab', label: 'Cab' },
  { value: 'station', label: 'Already at station' },
];

const LAST_MILE_OPTIONS = [
  { value: 'bus', label: 'Local A2 bus' },
  { value: 'cab', label: 'Cab' },
  { value: 'none', label: 'None' },
];

const QUOTA_OPTIONS = [
  { value: 'General', label: 'General' },
  { value: 'Tatkal', label: 'Tatkal' },
  { value: 'Premium Tatkal', label: 'Premium Tatkal' },
  { value: 'Ladies', label: 'Ladies' },
] as const;

type QuotaOption = (typeof QUOTA_OPTIONS)[number]['value'];

function isQuotaOption(val: string | null): val is QuotaOption {
  return val === 'General' || val === 'Tatkal' || val === 'Premium Tatkal' || val === 'Ladies';
}

export default function Search({ navigate }: { navigate: (to: string) => void }) {
  const { scenario, lang, t } = useApp();
  const [stations, setStations] = useState<StationOption[]>(DEFAULT_STATIONS);

  const [from, setFrom] = useState('BSR');
  const [to, setTo] = useState('ADI');
  const [date, setDate] = useState(DEFAULT_DATE);
  const [mode, setMode] = useState<'bullet' | 'regular' | 'both'>('bullet');
  const [quota, setQuota] = useState<QuotaOption>(() => {
    try {
      const saved = sessionStorage.getItem('mahsr_quota');
      if (isQuotaOption(saved)) return saved;
    } catch {}
    return 'General';
  });
  const [firstMile, setFirstMile] = useState<'bus' | 'cab' | 'station'>('bus');
  const [lastMile, setLastMile] = useState<'bus' | 'cab' | 'none'>('bus');

  const [party, setParty] = useState('1');
  const [budget, setBudget] = useState('');
  const [budgetMode, setBudgetMode] = useState<'soft' | 'strict'>('soft');
  const [budgetScope, setBudgetScope] = useState<'rail' | 'door'>('rail');
  const [stepFree, setStepFree] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const onboarding = useOnboarding(onboardingSteps);
  const dateTrackRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (onboarding.isActive && onboarding.index === 1 && dateTrackRef.current) {
      dateTrackRef.current.open = true;
    }
  }, [onboarding.isActive, onboarding.index]);

  // Inline assisted planning state
  const [planOpen, setPlanOpen] = useState(false);
  const [planQuery, setPlanQuery] = useState('');
  const [planBusy, setPlanBusy] = useState(false);
  const [planSpoken, setPlanSpoken] = useState('');
  const [planFollowup, setPlanFollowup] = useState<string | null>(null);

  useEffect(() => {
    api
      .stations()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setStations(
            list.map((s: any) => ({
              code: s.code || s.id,
              name: s.name,
            }))
          );
        }
      })
      .catch(() => {});

    const qs = new URLSearchParams(window.location.search);
    if (qs.get('from')) setFrom(qs.get('from')!);
    if (qs.get('to')) setTo(qs.get('to')!);
    const qDate = qs.get('date');
    if (qDate && OPERATING_DATES.some((d) => d.value === qDate)) setDate(qDate);
    const qMode = qs.get('mode');
    if (qMode === 'bullet' || qMode === 'regular' || qMode === 'both') setMode(qMode);
    const qQuota = qs.get('quota');
    if (isQuotaOption(qQuota)) {
      setQuota(qQuota);
      try {
        sessionStorage.setItem('mahsr_quota', qQuota);
      } catch {}
    }
    if (qs.get('firstMile')) {
      const fm = qs.get('firstMile')!;
      if (fm === 'bus' || fm === 'cab' || fm === 'station') setFirstMile(fm);
    }
    if (qs.get('lastMile')) {
      const lm = qs.get('lastMile')!;
      if (lm === 'bus' || lm === 'cab' || lm === 'none') setLastMile(lm);
    }
    if (qs.get('party')) setParty(qs.get('party')!);
    const bt = qs.get('budget') || qs.get('budgetTarget');
    if (bt) setBudget(bt);
    if (qs.get('budgetMode') === 'strict' || qs.get('budgetMode') === 'soft') {
      setBudgetMode(qs.get('budgetMode') as 'soft' | 'strict');
    }
    if (qs.get('budgetScope') === 'door' || qs.get('budgetScope') === 'rail') {
      setBudgetScope(qs.get('budgetScope') as 'rail' | 'door');
    }
    if (qs.get('stepFree') === 'true') setStepFree(true);
  }, []);

  const handleQuotaChange = (nextQuota: QuotaOption) => {
    setQuota(nextQuota);
    try {
      sessionStorage.setItem('mahsr_quota', nextQuota);
    } catch {}
  };

  const buildSearchParams = (overrideDate?: string) => {
    const sp = new URLSearchParams({
      from,
      to,
      date: overrideDate || date || scenario?.date || '2027-01-29',
      mode,
      quota,
      party,
      firstMile,
      lastMile,
    });
    const sort = new URLSearchParams(window.location.search).get('sort');
    if (sort) sp.set('sort', sort);
    if (budget.trim()) {
      if (budgetMode === 'soft') {
        sp.set('budgetTarget', budget.trim());
      } else {
        sp.set('budget', budget.trim());
      }
      sp.set('budgetMode', budgetMode);
      sp.set('budgetScope', budgetScope);
    }
    if (stepFree) sp.set('stepFree', 'true');
    return sp;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (from === to) {
      setError('Origin and destination must be different.');
      return;
    }
    try {
      sessionStorage.setItem('mahsr_quota', quota);
    } catch {}
    setBusy(true);
    const sp = buildSearchParams();
    navigate('/results?' + sp.toString());
  };

  const handleSwap = () => {
    setFrom(to);
    setTo(from);
  };

  const handleInlinePlan = async () => {
    if (!planQuery.trim()) return;
    setPlanBusy(true);
    setPlanSpoken('');
    setPlanFollowup(null);
    try {
      const res: any = await api.guide({ query: planQuery });
      const pf = res?.parsedFields || {};
      if (pf.from) setFrom(pf.from);
      if (pf.to) setTo(pf.to);
      if (pf.date && OPERATING_DATES.some((d) => d.value === pf.date)) setDate(pf.date);
      if (pf.mode === 'bullet' || pf.mode === 'regular' || pf.mode === 'both') setMode(pf.mode);
      if (pf.budget != null) {
        setBudget(String(pf.budget));
        setBudgetMode('strict');
      }
      if (pf.stepFree) setStepFree(true);
      setPlanSpoken(res?.spoken || '');
      setPlanFollowup(res?.followup || null);
    } catch {
      setPlanSpoken('Could not parse request right now. Adjust the fields above directly.');
    } finally {
      setPlanBusy(false);
    }
  };

  const stopRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const scrollToDate = (date: string) => {
    const el = stopRefs.current[date];
    const track = el?.closest('.date-track-scroll');
    if (!el || !track || !track.clientWidth) return;
    const left = el.getBoundingClientRect().left - track.getBoundingClientRect().left;
    track.scrollTo({
      left: track.scrollLeft + left - (track.clientWidth - el.offsetWidth) / 2,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  };

  useEffect(() => scrollToDate(date), [date]);

  const activeDateIndex = Math.max(
    0,
    OPERATING_DATES.findIndex((d) => d.value === date)
  );
  const activeDateObj = OPERATING_DATES[activeDateIndex] ?? OPERATING_DATES[0];
  const sliderPercent =
    OPERATING_DATES.length > 1
      ? (activeDateIndex / (OPERATING_DATES.length - 1)) * 100
      : 0;

  return (
    <section className="search-cover" aria-label="Find a train">
      <div className="search-wrap">
        <header className="search-intro">
          <h1>{t('search.title')}</h1>
          <p>{t('search.subtitle')}</p>
          <button type="button" className="search-tour-btn" onClick={onboarding.startOnboarding}>
            <span aria-hidden="true">✦</span> Take the 30-second tour
          </button>
        </header>
        <div className="search-panel">
          <form onSubmit={handleSubmit} className="search-form">
            <div className="search-route-fields">
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="search-from">{t('search.from')}</label>
                <select id="search-from" value={from} onChange={(e) => setFrom(e.target.value)}>
                  {stations.map((s) => (
                    <option key={s.code} value={s.code} disabled={s.code === to}>
                      {translateStation(lang, s.code, s.name)} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="btn-outline"
                onClick={handleSwap}
                aria-label="Swap origin and destination"
                title="Swap origin and destination"
                style={{ padding: '0 10px', minWidth: 44 }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4" />
                </svg>
              </button>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="search-to">{t('search.to')}</label>
                <select id="search-to" value={to} onChange={(e) => setTo(e.target.value)}>
                  {stations.map((s) => (
                    <option key={s.code} value={s.code} disabled={s.code === from}>
                      {translateStation(lang, s.code, s.name)} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!isPlayablePair(from, to) && (
              <div
                className="status warn"
                role="status"
                style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 0, marginBottom: 0, fontSize: 12.5 }}
              >
                <span
                  style={{
                    display: 'inline-block',
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: 'var(--amber)',
                    color: 'var(--ink-on-amber)',
                    fontWeight: 700,
                    fontSize: 11.5,
                  }}
                >
                  {t('search.planningOnly')}
                </span>
                <span>{t('search.planningOnlyNote')}</span>
              </div>
            )}

            <div className="search-date-fields">
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="search-date">{t('search.date')}</label>
                <input
                  id="search-date"
                  type="date"
                  min={MIN_DATE}
                  max={MAX_DATE}
                  value={date}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (OPERATING_DATES.some((day) => day.value === value)) setDate(value);
                  }}
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="search-party">{t('search.travellers')}</label>
                <select id="search-party" value={party} onChange={(e) => setParty(e.target.value)}>
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={String(n)}>
                      {n} adult{n > 1 ? 's' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <details ref={dateTrackRef} className="search-date-track" onToggle={(e) => {
              if (e.currentTarget.open) scrollToDate(date);
            }}>
              <summary>{t('search.browseDateTrack')}</summary>
              <div className="date-track-picker" role="group" aria-label="Travel date">
                <div className="date-quick-bar">
                  <div className="date-month-pills" role="group" aria-label="Quick date range">
                    <button
                      type="button"
                      className="date-month-pill"
                      aria-pressed={date >= '2027-01-28' && date <= '2027-01-30'}
                      onClick={() => setDate('2027-01-29')}
                    >
                      Demo: 28–30 Jan
                    </button>
                    <button
                      type="button"
                      className="date-month-pill"
                      aria-pressed={date.startsWith('2027-02')}
                      onClick={() => setDate('2027-02-01')}
                    >
                      Feb 2027
                    </button>
                    <button
                      type="button"
                      className="date-month-pill"
                      aria-pressed={date.startsWith('2027-03')}
                      onClick={() => setDate('2027-03-01')}
                    >
                      Mar 2027
                    </button>
                  </div>
                  <div className="date-quick-actions">
                    <button
                      type="button"
                      className="date-step-btn"
                      aria-label="Previous day"
                      title="Previous day"
                      disabled={activeDateIndex <= 0}
                      onClick={() => setDate(OPERATING_DATES[Math.max(0, activeDateIndex - 1)].value)}
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      className="date-step-btn"
                      aria-label="Next day"
                      title="Next day"
                      disabled={activeDateIndex >= OPERATING_DATES.length - 1}
                      onClick={() =>
                        setDate(OPERATING_DATES[Math.min(OPERATING_DATES.length - 1, activeDateIndex + 1)].value)
                      }
                    >
                      ›
                    </button>
                  </div>
                </div>
                <div className="date-track-rail-bar">
                  <div
                    className="date-rail-slider-wrap"
                    style={{ '--slider-pct': `${sliderPercent}%` } as CSSProperties}
                  >
                    <input
                      type="range"
                      min={0}
                      max={OPERATING_DATES.length - 1}
                      step={1}
                      value={activeDateIndex}
                      role="slider"
                      aria-valuemin={0}
                      aria-valuemax={OPERATING_DATES.length - 1}
                      aria-valuenow={activeDateIndex}
                      aria-label="Slide bullet train to pick travel date"
                      aria-valuetext={`${activeDateObj.dayName}, ${activeDateObj.dayMonth}`}
                      className="date-range-slider"
                      onChange={(e) => {
                        const idx = Number(e.target.value);
                        const target = OPERATING_DATES[idx];
                        if (target) setDate(target.value);
                      }}
                      onKeyDown={(e) => {
                        const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
                        if (!step) return;
                        e.preventDefault();
                        const next = Math.min(Math.max(activeDateIndex + step, 0), OPERATING_DATES.length - 1);
                        setDate(OPERATING_DATES[next].value);
                      }}
                    />
                    <div className="date-rail-thumb-badge" aria-hidden="true">
                      <svg viewBox="0 0 36 14" width="30" height="12" className="date-train-svg">
                        <path
                          d="M2 11.5h25.5c4.2 0 6.8-2.1 6.8-4.2 0-1.9-2.8-4.3-7.6-4.8H6.5C3.6 2.5 2 4.3 2 6.8v4.7z"
                          fill="var(--teal)"
                        />
                        <path d="M5 5h17v2.4H5z" fill="#e2f2ed" opacity="0.95" />
                        <path d="M23.5 5h4.2c1.6 0 3.2.9 3.6 2.4h-7.8V5z" fill="#132744" />
                        <path d="M3 10h28.5" stroke="#F7B53B" strokeWidth="1.4" strokeLinecap="round" />
                      </svg>
                    </div>
                  </div>
                  <div className="date-rail-scale" aria-hidden="true">
                    <span>28 Jan</span>
                    <span className="date-rail-active-readout">
                      {activeDateObj.dayName}, {activeDateObj.dayMonth}
                    </span>
                    <span>29 Mar</span>
                  </div>
                </div>
                <div className="date-track-scroll">
                  <div className="date-track-inner">
                    <div className="date-track-rail" aria-hidden="true">
                      <div className="date-track-rail-line" />
                      <div
                        className="date-train-glider"
                        style={{ transform: `translateX(${activeDateIndex * 96}px)` }}
                      >
                        <div className="date-train-pill">
                          <svg viewBox="0 0 36 14" width="32" height="13" aria-hidden="true" className="date-train-svg">
                            <path
                              d="M2 11.5h25.5c4.2 0 6.8-2.1 6.8-4.2 0-1.9-2.8-4.3-7.6-4.8H6.5C3.6 2.5 2 4.3 2 6.8v4.7z"
                              fill="var(--teal)"
                            />
                            <path d="M5 5h17v2.4H5z" fill="#e2f2ed" opacity="0.95" />
                            <path d="M23.5 5h4.2c1.6 0 3.2.9 3.6 2.4h-7.8V5z" fill="#132744" />
                            <path d="M3 10h28.5" stroke="#F7B53B" strokeWidth="1.4" strokeLinecap="round" />
                          </svg>
                        </div>
                      </div>
                    </div>
                    <div className="date-track-stops">
                      {OPERATING_DATES.map((d) => (
                        <button
                          key={d.value}
                          ref={(el) => {
                            stopRefs.current[d.value] = el;
                          }}
                          type="button"
                          className={`date-stop-btn${d.badge ? ' is-demo' : ''}`}
                          aria-pressed={date === d.value}
                          onClick={() => setDate(d.value)}
                        >
                          <span className="date-stop-node" aria-hidden="true" />
                          <span className="date-stop-day">{d.dayName},</span>
                          <span className="date-stop-date">{d.dayMonth}</span>
                          {d.badge && <span className="date-stop-badge">{d.badge}</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </details>

            {/* Segmented Rail Mode */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
                {t('search.trainType')}
              </div>
              <div className="seg-group" role="group" aria-label="Train type">
                {(
                  [
                    { value: 'bullet', label: t('search.bulletOnly') },
                    { value: 'regular', label: t('search.regularOnly') },
                    { value: 'both', label: t('search.bothFallback') },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    className="seg-btn"
                    aria-pressed={mode === m.value}
                    onClick={() => setMode(m.value)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                {t('search.scopeNote')}
              </div>
            </div>

            <details className="search-prefs">
              <summary>{t('search.preferences')}</summary>
              <div className="search-prefs-body">
                {/* Booking Quota */}
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
                    Quota
                  </div>
                  <div className="quota-group" role="group" aria-label="Booking quota">
                    {QUOTA_OPTIONS.map((q) => (
                      <button
                        key={q.value}
                        type="button"
                        className="quota-pill"
                        aria-pressed={quota === q.value}
                        onClick={() => handleQuotaChange(q.value)}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Start from home & Add onward travel */}
                <div className="field-row">
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="search-first-mile">{t('search.startFromHome')}</label>
                    <select
                      id="search-first-mile"
                      value={firstMile}
                      onChange={(e) => setFirstMile(e.target.value as 'bus' | 'cab' | 'station')}
                    >
                      {FIRST_MILE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="search-last-mile">{t('search.onwardTravel')}</label>
                    <select
                      id="search-last-mile"
                      value={lastMile}
                      onChange={(e) => setLastMile(e.target.value as 'bus' | 'cab' | 'none')}
                    >
                      {LAST_MILE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="field-row">
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="search-budget">Budget (₹)</label>
                    <input
                      id="search-budget"
                      type="number"
                      min="0"
                      step="10"
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      placeholder="e.g. 1000"
                    />
                  </div>
                </div>

                <div className="field-row">
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="search-budget-mode">Budget rule</label>
                    <select
                      id="search-budget-mode"
                      value={budgetMode}
                      onChange={(e) => setBudgetMode(e.target.value as 'soft' | 'strict')}
                    >
                      <option value="soft">Soft target (show 1 faster option)</option>
                      <option value="strict">Strict cap (hide over-budget)</option>
                    </select>
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="search-budget-scope">Budget applies to</label>
                    <select
                      id="search-budget-scope"
                      value={budgetScope}
                      onChange={(e) => setBudgetScope(e.target.value as 'rail' | 'door')}
                    >
                      <option value="rail">Rail fare only</option>
                      <option value="door">Door-to-door total</option>
                    </select>
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 600, cursor: 'pointer', minHeight: 36 }}>
                  <input
                    type="checkbox"
                    checked={stepFree}
                    onChange={(e) => setStepFree(e.target.checked)}
                    style={{ width: 18, height: 18, accentColor: 'var(--teal)', minHeight: 'auto' }}
                  />
                  Step-free access required (lifts &amp; ramps only)
                </label>
              </div>
            </details>

            {error && (
              <div className="status error" role="alert">
                {error}
              </div>
            )}

            <button type="submit" className="btn" disabled={busy} style={{ width: '100%' }}>
              {busy ? 'Searching…' : `${t('search.findJourneys')} →`}
            </button>
          </form>

          {/* Inline Assisted Planning */}
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border-soft)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-outline"
                onClick={() => setPlanOpen((v) => !v)}
                aria-expanded={planOpen}
                style={{ fontSize: 13.5, padding: '8px 12px' }}
              >
                {planOpen ? 'Hide assisted planning' : t('search.describeWords')}
              </button>
              <a
                href="/plan"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/plan');
                }}
                style={{ fontSize: 13.5, fontWeight: 650 }}
              >
                Open Help me plan →
              </a>
            </div>

            {planOpen && (
              <div style={{ marginTop: 12, padding: 12, background: 'var(--bg)', borderRadius: 10, border: '1px solid var(--border)' }}>
                <label htmlFor="inline-plan-input" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase' }}>
                  Ask in plain words
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id="inline-plan-input"
                    value={planQuery}
                    onChange={(e) => setPlanQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleInlinePlan();
                      }
                    }}
                    placeholder="e.g. 28 Jan bullet under ₹1000"
                    style={{ flex: 1, minWidth: 0 }}
                  />
                  <button type="button" className="btn-ghost" onClick={handleInlinePlan} disabled={planBusy || !planQuery.trim()}>
                    {planBusy ? '…' : 'Apply'}
                  </button>
                </div>
                {planSpoken && <p style={{ fontSize: 13, marginTop: 8, color: 'var(--text)' }}>{planSpoken}</p>}
                {planFollowup && (
                  <div className="status warn" style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span>{planFollowup}</span>
                    {planFollowup.includes('29 Jan') && (
                      <button
                        type="button"
                        className="btn-outline"
                        style={{ padding: '4px 10px', fontSize: 12.5 }}
                        onClick={() => {
                          setDate('2027-01-29');
                          setPlanFollowup(null);
                        }}
                      >
                        Switch to 29 Jan
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <aside className="search-corridor" aria-labelledby="search-corridor-title">
          <figure>
            <img src="/art/mahsr-corridor-editorial.webp" width="1280" height="853" alt={t('search.corridorImage')} />
            <figcaption>{t('search.illustrative')}</figcaption>
          </figure>
          <div className="search-corridor-body">
            <h2 id="search-corridor-title">{t('search.corridorTitle')}</h2>
            <p>{t('search.corridorDetails', { count: stations.length })}</p>
            <ol className="search-corridor-line" aria-label={t('search.selectedRoute')}>
              {[from, to].map((code, index) => (
                <li key={`${code}-${index}`}>
                  <strong>{translateStation(lang, code)}</strong>
                  <span>{code}</span>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>

      <OnboardingCoach
        step={onboarding.step}
        index={onboarding.index}
        total={onboarding.total}
        onNext={onboarding.next}
        onFinish={onboarding.finish}
      />
    </section>
  );
}
