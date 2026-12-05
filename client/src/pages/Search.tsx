import { useState, useEffect, useRef, type CSSProperties } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { isPlayablePair, translateStation } from '../i18n/translations';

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
  const isFirstDateRender = useRef(true);

  useEffect(() => {
    if (isFirstDateRender.current) {
      isFirstDateRender.current = false;
      return;
    }
    const el = stopRefs.current[date];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [date]);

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
      <style>{`
        .search-cover {
          position: relative;
          min-height: calc(100svh - 73px);
          background-color: #dce7e4;
          background-image: url('/art/corridor.png');
          background-size: cover;
          background-position: right 22%;
          background-repeat: no-repeat;
          display: flex;
          align-items: center;
          padding: 24px clamp(16px, 4vw, 48px) 56px;
        }
        .search-cover::before {
          content: '';
          position: absolute;
          inset: 0;
          pointer-events: none;
          z-index: 0;
          background:
            linear-gradient(180deg, rgba(19, 39, 68, 0) 68%, rgba(19, 39, 68, 0.22) 100%),
            linear-gradient(95deg, rgba(19, 39, 68, 0.26) 0%, rgba(19, 39, 68, 0.08) 48%, rgba(19, 39, 68, 0) 78%);
        }
        .search-wrap {
          position: relative;
          z-index: 1;
          width: min(1280px, 100%);
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 12px;
        }
        .search-phone-art {
          display: none;
          position: relative;
          width: 100%;
          height: 192px;
          background-image: url('/art/corridor.png');
          background-size: cover;
          background-position: 65% 65%;
          background-repeat: no-repeat;
          border-radius: 16px;
          border: 1px solid rgba(255, 255, 255, 0.85);
          box-shadow: 0 10px 28px rgba(19, 39, 68, 0.12);
          overflow: hidden;
        }
        .search-phone-art::after {
          content: '';
          position: absolute;
          inset: 0;
          pointer-events: none;
          background: linear-gradient(180deg, rgba(19, 39, 68, 0) 52%, rgba(250, 248, 243, 0.9) 100%);
        }
        .search-panel {
          width: 100%;
          max-width: 480px;
          min-width: 0;
          background: #ffffff;
          border: 1px solid rgba(255, 255, 255, 0.9);
          border-radius: var(--radius);
          box-shadow: 0 24px 60px rgba(19, 39, 68, 0.22), 0 2px 8px rgba(19, 39, 68, 0.08);
          padding: 20px 22px;
        }
        .search-caption {
          position: absolute;
          right: clamp(16px, 4vw, 48px);
          bottom: 18px;
          z-index: 1;
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.01em;
          color: #132744;
          background: rgba(255, 255, 255, 0.78);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          padding: 6px 14px;
          border-radius: 999px;
          border: 1px solid rgba(255, 255, 255, 0.65);
          box-shadow: 0 4px 16px rgba(19, 39, 68, 0.12);
        }
        .seg-group {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 6px;
        }
        .seg-btn {
          min-height: var(--touch);
          padding: 8px 10px;
          border: 1px solid var(--border-strong);
          border-radius: var(--radius-sm);
          background: #fff;
          color: var(--text);
          font-size: 13.5px;
          font-weight: 600;
          text-align: center;
          line-height: 1.25;
        }
        .seg-btn[aria-pressed="true"] {
          background: var(--teal-soft);
          border-color: var(--teal);
          color: var(--teal-dark);
          font-weight: 700;
        }
        .search-prefs {
          border: 1px solid var(--border);
          border-radius: var(--radius-sm);
          padding: 10px 12px;
          background: var(--bg);
        }
        .search-prefs summary {
          cursor: pointer;
          font-size: 13.5px;
          font-weight: 650;
          color: var(--teal-dark);
          min-height: 28px;
          display: flex;
          align-items: center;
        }
        @media (max-width: 720px) {
          .search-cover {
            background-image: none;
            background-color: var(--bg);
            min-height: auto;
            padding: 14px 12px 24px;
            display: block;
          }
          .search-cover::before {
            display: none;
          }
          .search-phone-art {
            display: block;
          }
          .search-panel {
            max-width: 100%;
            padding: 18px 16px;
            border: 1px solid var(--border);
            box-shadow: var(--shadow);
          }
          .search-caption {
            position: static;
            display: inline-block;
            margin-top: 12px;
            margin-left: 0;
            background: rgba(255, 255, 255, 0.88);
            border: 1px solid var(--border);
            box-shadow: none;
          }
        }
      `}</style>

      <div className="search-wrap">
        <div
          role="img"
          aria-label="Illustrative Mumbai–Ahmedabad high-speed rail corridor"
          className="search-phone-art"
        />

        <div className="search-panel">
          <div className="eyebrow">{t('search.eyebrow')}</div>
          <h1 style={{ fontSize: 'clamp(22px, 2.6vw, 30px)', marginBottom: 2 }}>{t('search.title')}</h1>
          <p style={{ fontSize: 13.5, marginBottom: 12 }}>
            {t('search.subtitle')}
          </p>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {/* Route */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 8, alignItems: 'end' }}>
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
                ⇄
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

            {/* 2-Month Scrollable Dates (61 days) — Animated Bullet-Train Track */}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
                {t('search.date')}
              </div>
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
                    <input
                      type="date"
                      className="date-jump-input"
                      min={MIN_DATE}
                      max={MAX_DATE}
                      value={date}
                      aria-label="Jump to travel date"
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val && OPERATING_DATES.some((d) => d.value === val)) {
                          setDate(val);
                        }
                      }}
                    />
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
                      aria-label="Slide bullet train to pick travel date"
                      aria-valuetext={`${activeDateObj.dayName}, ${activeDateObj.dayMonth}`}
                      className="date-range-slider"
                      onChange={(e) => {
                        const idx = Number(e.target.value);
                        const target = OPERATING_DATES[idx];
                        if (target) setDate(target.value);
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
            </div>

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

            {/* Optional preferences folded */}
            <details className="search-prefs">
              <summary>Optional preferences (budget, step-free, party)</summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
                <div className="field-row">
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="search-party">Travellers</label>
                    <select id="search-party" value={party} onChange={(e) => setParty(e.target.value)}>
                      {[1, 2, 3, 4, 5, 6].map((n) => (
                        <option key={n} value={String(n)}>
                          {n} adult{n > 1 ? 's' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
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

      </div>

      <span className="search-caption">Mumbai BKC → Boisar → Surat → Ahmedabad → Sabarmati · 12-station corridor · IST</span>
    </section>
  );
}
