import { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import RouteMap from '../components/RouteMap';
import { isPlayablePair, translateStation } from '../i18n/translations';

function fmtFare(n: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(n);
}

function fmtDateLabel(iso: string): string {
  if (iso === '2027-01-28') return 'Thu, 28 January 2027';
  if (iso === '2027-01-29') return 'Fri, 29 January 2027';
  if (iso === '2027-01-30') return 'Sat, 30 January 2027';
  return iso;
}

function fmtDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

function railChip(t: string) {
  const isBullet = t === 'bullet';
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        fontSize: 11.5,
        fontWeight: 700,
        padding: '3px 9px',
        borderRadius: 999,
        background: isBullet ? 'var(--teal-soft)' : 'var(--blue-soft)',
        color: isBullet ? 'var(--teal-dark)' : '#1d4e89',
        border: isBullet ? '1px solid #b7dfdd' : '1px solid #d7e3f5',
        textTransform: 'uppercase',
        letterSpacing: '0.04em',
      }}
    >
      {isBullet ? '● Bullet' : '● Regular'}
    </span>
  );
}

export default function Results({ navigate }: { navigate: (to: string) => void }) {
  const { scenario, lang, t } = useApp();
  const cityName = (code: string) => translateStation(lang, code);
  const initialQs = useMemo(() => new URLSearchParams(window.location.search), []);

  const from = initialQs.get('from') || 'BSR';
  const to = initialQs.get('to') || 'ADI';
  const playable = isPlayablePair(from, to);
  const [date, setDate] = useState(initialQs.get('date') || scenario?.date || '2027-01-29');
  const [mode, setMode] = useState(initialQs.get('mode') || 'bullet');
  const party = initialQs.get('party') || '1';
  const [firstMile, setFirstMile] = useState(initialQs.get('firstMile') || 'bus');
  const [lastMile, setLastMile] = useState(initialQs.get('lastMile') || 'bus');
  const [sort, setSort] = useState<'fastest' | 'cheapest' | 'effort'>(() => {
    const s = initialQs.get('sort');
    if (s === 'cheapest' || s === 'effort' || s === 'fastest') return s;
    return 'fastest';
  });

  const [budget, setBudget] = useState(
    initialQs.get('budget') || initialQs.get('budgetTarget') || ''
  );
  const [budgetMode, setBudgetMode] = useState<'soft' | 'strict'>(() => {
    if (initialQs.get('budgetMode') === 'strict') return 'strict';
    if (initialQs.get('budgetMode') === 'soft') return 'soft';
    return initialQs.get('budget') && !initialQs.get('budgetTarget') ? 'strict' : 'soft';
  });
  const [budgetScope, setBudgetScope] = useState<'rail' | 'door'>(
    initialQs.get('budgetScope') === 'door' ? 'door' : 'rail'
  );
  const stepFree = initialQs.get('stepFree') === 'true';
  const [filtersOpen, setFiltersOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth > 720 : true
  );

  const modeLabel =
    mode === 'bullet' ? 'Bullet only' : mode === 'regular' ? 'Regular only' : 'Both';

  const [journeys, setJourneys] = useState<any[]>([]);
  const [excluded, setExcluded] = useState<Array<{ journeyId?: string; id?: string; reason: string; detail?: string }>>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError('');
    const sp = new URLSearchParams({
      from,
      to,
      mode,
      party,
      date,
      firstMile,
      lastMile,
      sort,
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

    api
      .search(sp)
      .then((res: any) => {
        if (cancelled) return;
        const list = res?.journeys || [];
        setJourneys(list);
        setExcluded(res?.excluded || []);
        setSelectedIdx(0);
      })
      .catch((e: any) => {
        if (!cancelled) setError(e?.message || 'Search failed');
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });

    return () => {
      cancelled = true;
    };
  }, [from, to, mode, party, date, firstMile, lastMile, sort, budget, budgetMode, budgetScope, stepFree]);

  const selectedJourney = journeys[selectedIdx] || null;

  const handleContinue = (j: any) => {
    sessionStorage.setItem('mahsr_selected_journey', JSON.stringify(j));
    sessionStorage.setItem('mahsr_party', party);
    sessionStorage.setItem('mahsr_first_mile', firstMile);
    sessionStorage.setItem('mahsr_last_mile', lastMile);
    sessionStorage.setItem('mahsr_search_date', date);
    sessionStorage.setItem('mahsr_date', date);
    navigate('/seat');
  };

  const suratStopTime = useMemo(() => {
    if (!selectedJourney?.legs?.length) return '09:40';
    if (selectedJourney.legs.length > 1) {
      return selectedJourney.legs[0].arr;
    }
    const stops = selectedJourney.legs[0].stops;
    if (Array.isArray(stops)) {
      const s = stops.find((st: any) => st.station === 'SRT');
      if (s?.arr || s?.dep) return s.arr || s.dep;
    }
    return '09:40';
  }, [selectedJourney]);

  const firstMileLabel = useMemo(() => {
    const fm = selectedJourney?.firstMileOption;
    if (!fm) return undefined;
    if (fm.mode === 'station') return 'Already at Boisar station';
    if (fm.mode === 'cab') return `Cab · Leave ${fm.leaveBy || 'on time'} (~₹${fm.fare})`;
    return `${fm.name || 'Local B1'} · Leave ${fm.leaveBy || 'on time'} (₹${fm.fare})`;
  }, [selectedJourney]);

  const lastMileLabel = useMemo(() => {
    const lm = selectedJourney?.lastMileOption;
    if (!lm) return undefined;
    if (lm.mode === 'none') return 'Station arrival only (Exit 2, Bay B)';
    if (lm.mode === 'cab') return `Cab from Exit 2, Bay B → Home ${lm.homeArrival || ''} (~₹${lm.fare})`;
    return `${lm.name || 'Local A2'} · Home ${lm.homeArrival || 'later'} (₹${lm.fare})`;
  }, [selectedJourney]);

  return (
    <div className="wrap">
      <style>{`
        .results-split {
          display: grid;
          grid-template-columns: minmax(0, 0.45fr) minmax(0, 0.55fr);
          gap: 20px;
          align-items: start;
          margin-top: 16px;
        }
        .option-card {
          width: 100%;
          text-align: left;
          padding: 16px 18px;
          border: 1.5px solid var(--border);
          border-radius: 14px;
          background: #fff;
          display: flex;
          flex-direction: column;
          gap: 10px;
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        .option-card:hover {
          border-color: var(--teal);
        }
        .option-card.selected {
          border: 2px solid var(--teal);
          background: #f5fbf9;
          box-shadow: var(--shadow);
        }
        .option-select-btn {
          width: 100%;
          text-align: left;
          background: transparent;
          border: 0;
          padding: 0;
          margin: 0;
          font: inherit;
          color: inherit;
          display: flex;
          flex-direction: column;
          gap: 10px;
          cursor: pointer;
        }
        .sort-bar {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 8px;
        }
        .sort-btn {
          min-height: var(--touch);
          padding: 8px 10px;
          border: 1px solid var(--border-strong);
          border-radius: var(--radius-sm);
          background: #fff;
          font-size: 13.5px;
          font-weight: 600;
          color: var(--text);
        }
        .sort-btn[aria-pressed="true"] {
          background: var(--amber);
          border-color: #b37910;
          color: var(--ink-on-amber);
          font-weight: 750;
        }
        @media (max-width: 900px) {
          .results-split {
            grid-template-columns: minmax(0, 1fr);
          }
        }
      `}</style>

      <div className="eyebrow">
        {fmtDateLabel(date)} · {party} adult{Number(party) > 1 ? 's' : ''}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h1 style={{ marginBottom: 4 }}>
          {cityName(from)} to {cityName(to)}
        </h1>
        <button type="button" className="btn-outline" onClick={() => navigate('/search?' + window.location.search.replace(/^\?/, ''))}>
          Edit search
        </button>
      </div>

          {/* Controls Bar: Sort always visible; secondary filters collapsible on mobile */}
      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-body" style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
              Sort by
            </div>
            <div className="sort-bar" role="group" aria-label="Sort journeys">
              {(
                [
                  { id: 'cheapest', label: t('results.cheapest') },
                  { id: 'fastest', label: t('results.earliest') },
                  { id: 'effort', label: t('results.effort') },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="sort-btn"
                  aria-pressed={sort === s.id}
                  onClick={() => setSort(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <details open={typeof window !== 'undefined' ? window.innerWidth > 720 : true} className="results-filters-fold">
            <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 700, color: 'var(--teal-dark)', padding: '6px 0' }}>
              Filters &amp; feeders · {date} · {mode === 'bullet' ? 'Bullet' : mode === 'regular' ? 'Regular' : 'Both'}
            </summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 10, borderTop: '1px solid var(--border-soft)' }}>
              <div className="results-filter-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="res-date">Date</label>
                  <input
                    id="res-date"
                    type="date"
                    min="2027-01-28"
                    max="2027-03-29"
                    value={date}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v >= '2027-01-28' && v <= '2027-03-29') setDate(v);
                    }}
                  />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="res-mode">Train type</label>
                  <select id="res-mode" value={mode} onChange={(e) => setMode(e.target.value)}>
                    <option value="bullet">Bullet only</option>
                    <option value="regular">Regular only</option>
                    <option value="both">Both</option>
                  </select>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="res-budget">Budget (₹)</label>
                  <input
                    id="res-budget"
                    type="number"
                    min="0"
                    step="10"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    placeholder="No limit"
                  />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="res-budget-mode">Budget rule</label>
                  <select
                    id="res-budget-mode"
                    value={budgetMode}
                    onChange={(e) => setBudgetMode(e.target.value as 'soft' | 'strict')}
                  >
                    <option value="soft">Soft target</option>
                    <option value="strict">Strict cap</option>
                  </select>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="res-budget-scope">Budget scope</label>
                  <select
                    id="res-budget-scope"
                    value={budgetScope}
                onChange={(e) => setBudgetScope(e.target.value as 'rail' | 'door')}
              >
                <option value="rail">Rail only</option>
                <option value="door">Door-to-door</option>
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="res-first-mile">Start from home</label>
              <select id="res-first-mile" value={firstMile} onChange={(e) => setFirstMile(e.target.value)}>
                <option value="bus">Local B1 bus (₹20)</option>
                <option value="cab">Cab (~₹140)</option>
                <option value="station">Already at station</option>
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="res-last-mile">Onward travel</label>
              <select id="res-last-mile" value={lastMile} onChange={(e) => setLastMile(e.target.value)}>
                <option value="bus">Local A2 bus (₹30)</option>
                <option value="cab">Cab (~₹180)</option>
                <option value="none">None</option>
              </select>
            </div>
              </div>
            </div>
          </details>
        </div>
      </div>

      {busy && (
        <div className="card" style={{ marginTop: 16, padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
          Loading journeys…
        </div>
      )}

      {!busy && error && (
        <div className="status error" role="alert" style={{ marginTop: 16 }}>
          {error}
        </div>
      )}

      {!busy && !error && (
        <div className="results-split">
          {/* Left 45%: Options list */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>
                {t('results.title')} · {journeys.length} option{journeys.length !== 1 ? 's' : ''}
              </h2>
              <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Click an option to inspect map
              </span>
            </div>

            {journeys.length === 0 ? (
              <div className="card empty">
                {!playable || excluded.some((e) => e.reason === 'planning_only') ? (
                  <>
                    <div style={{ marginBottom: 10 }}>
                      <span
                        className="chip"
                        style={{
                          background: 'var(--amber-soft)',
                          borderColor: '#d9a441',
                          color: '#6b4c05',
                          fontWeight: 800,
                          textTransform: 'uppercase',
                        }}
                      >
                        {t('search.planningOnly')}
                      </span>
                    </div>
                    <h3>{cityName(from)} → {cityName(to)} (Planning only)</h3>
                    <p>{t('search.planningOnlyNote')}</p>
                    <div style={{ marginTop: 14, display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => navigate(`/results?from=BSR&to=ADI&date=${encodeURIComponent(date)}&mode=${encodeURIComponent(mode)}&party=${encodeURIComponent(party)}`)}
                      >
                        Search bookable Boisar → Ahmedabad →
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h3>No matching services</h3>
                    <p>Try switching to “Both”, changing the date to 29 Jan, or relaxing your budget cap.</p>
                    <div style={{ marginTop: 14, display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                      <button type="button" className="btn" onClick={() => setMode('both')}>
                        Show Both rail types
                      </button>
                      {budgetMode === 'strict' && budget && (
                        <button type="button" className="btn-outline" onClick={() => setBudgetMode('soft')}>
                          Switch to soft budget
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            ) : (
              journeys.map((j, idx) => {
                const firstLeg = j.legs[0];
                const lastLeg = j.legs[j.legs.length - 1];
                const isSelected = idx === selectedIdx;
                const exc = j.exception || j.budgetException;
                const homeArr = j.lastMileOption?.homeArrival || lastLeg.arr;
                const hasExternal = (j.externalFareEstimate || 0) > 0;

                return (
                  <div
                    key={j.journeyId || idx}
                    className={`option-card${isSelected ? ' selected' : ''}`}
                  >
                    <button
                      type="button"
                      className="option-select-btn"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedIdx(idx)}
                    >
                      {/* Top row: Times & Fares */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', width: '100%' }}>
                        <div>
                          <div className="tabular" style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)' }}>
                            {firstLeg.dep} → {lastLeg.arr}
                          </div>
                          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                            Train arrival at {cityName(lastLeg.to)}: <strong className="tabular">{lastLeg.arr}</strong>
                            {' · '}
                            {lastMile === 'none' ? (
                              <span>Station only</span>
                            ) : (
                              <span>
                                Home arrival: <strong className="tabular">{homeArr}</strong>
                              </span>
                            )}
                          </div>
                        </div>

                        <div style={{ textAlign: 'right' }}>
                          <div className="tabular" style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)' }}>
                            {fmtFare(j.railFare)}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {t('results.railPayable')}
                            {hasExternal ? ` · ${fmtFare(j.doorTotal)} ${t('results.doorTotal')}` : ''}
                          </div>
                        </div>
                      </div>

                      {/* Services & transfer */}
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
                        {j.legs.map((l: any, k: number) => (
                          <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <strong>{l.serviceId}</strong>
                            {railChip(l.railType)}
                            {k < j.legs.length - 1 && <span style={{ color: 'var(--text-muted)' }}>→</span>}
                          </span>
                        ))}
                        <span style={{ color: 'var(--text-muted)' }}>
                          · {fmtDuration(j.duration)} ·{' '}
                          {j.changes === 0
                            ? 'Direct'
                            : `1 change at ${cityName(firstLeg.to)} (${j.interchange} min)`}
                        </span>
                      </div>

                      {/* Deciding difference in words */}
                      {j.decidingDifference && (
                        <div style={{ fontSize: 13, color: 'var(--text)', background: 'var(--bg)', padding: '6px 10px', borderRadius: 8 }}>
                          {j.decidingDifference}
                        </div>
                      )}

                      {/* Soft budget exception badge */}
                      {exc && (
                        <div
                          style={{
                            fontSize: 12.5,
                            fontWeight: 650,
                            color: '#6b4c05',
                            background: 'var(--amber-soft)',
                            padding: '6px 10px',
                            borderRadius: 8,
                          }}
                        >
                          Worthwhile exception: +{fmtFare(exc.extraCost)} above {exc.scope === 'door' ? 'door' : 'rail'} target
                          {exc.timeSaved > 0 ? ` · arrives ${exc.timeSaved} min earlier` : ''}
                        </div>
                      )}
                    </button>

                    {/* Separate Continue button */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingTop: 4 }}>
                      <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        {j.effortBreakdown
                          ? `${j.effortBreakdown.changes} change · ${j.effortBreakdown.stairsCount} stairs · ${j.effortBreakdown.walkingMinutes} min walk`
                          : ''}
                      </span>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '8px 16px', fontSize: 14 }}
                        onClick={() => handleContinue(j)}
                      >
                        {t('results.continueSeats')} →
                      </button>
                    </div>
                  </div>
                );
              })
            )}

            {/* Why options were excluded */}
            {excluded.length > 0 && (
              <details className="card" style={{ padding: '12px 16px' }}>
                <summary style={{ cursor: 'pointer', fontSize: 13.5, fontWeight: 650, color: 'var(--teal-dark)' }}>
                  Why {excluded.length} option{excluded.length !== 1 ? 's were' : ' was'} excluded
                </summary>
                <ul style={{ marginTop: 10, paddingLeft: 18, fontSize: 13, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {excluded.map((ex, i) => (
                    <li key={i}>
                      <strong>{ex.journeyId || ex.id}</strong> ({ex.reason.replace(/_/g, ' ')}): {ex.detail}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>

          {/* Right 55%: Selected Corridor Map & Timeline */}
          <div className="card" style={{ minWidth: 0 }}>
            <div className="card-body">
              {selectedJourney ? (
                <>
                  <div className="eyebrow">
                    Selected route · {selectedJourney.legs.map((l: any) => l.serviceId).join(' + ')}
                  </div>
                  <h2 style={{ marginBottom: 4 }}>
                    {selectedJourney.changes === 0
                      ? `Direct · ${fmtDuration(selectedJourney.duration)}`
                      : `1 change at ${cityName(selectedJourney.legs[0].to)} · ${fmtDuration(selectedJourney.duration)}`}
                  </h2>
                  <p style={{ fontSize: 13.5, marginBottom: 14 }}>
                    {selectedJourney.explain}
                  </p>

                  <RouteMap
                    legs={selectedJourney.legs}
                    serviceName={selectedJourney.legs.map((l: any) => l.serviceId).join(' + ')}
                    dep={selectedJourney.legs[0].dep}
                    suratTime={suratStopTime}
                    arr={selectedJourney.legs[selectedJourney.legs.length - 1].arr}
                    firstMileLabel={firstMileLabel}
                    lastMileLabel={lastMileLabel}
                    interactive={true}
                    showDeviceOption={false}
                  />

                  {/* Leg-by-leg & door-to-door timeline */}
                  <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-soft)' }}>
                    <h3 style={{ fontSize: 15, marginBottom: 8 }}>Door-to-door timeline</h3>
                    <ol className="steps" style={{ fontSize: 14, color: 'var(--text)' }}>
                      <li>
                        <strong>Home → {cityName(from)}:</strong>{' '}
                        {selectedJourney.firstMileOption?.mode === 'station'
                          ? 'Already at Boisar East entrance'
                          : selectedJourney.firstMileOption?.reachable === false
                          ? selectedJourney.firstMileOption?.reason
                          : `Leave home by ${selectedJourney.firstMileOption?.leaveBy || '07:35'} (${selectedJourney.firstMileOption?.name || firstMile})`}
                      </li>
                      {selectedJourney.legs.map((leg: any, idx: number) => (
                        <li key={idx}>
                          <strong>
                            {leg.serviceId} ({leg.railType === 'bullet' ? 'Bullet' : 'Regular'}):
                          </strong>{' '}
                          {cityName(leg.from)} {leg.dep} → {cityName(leg.to)} {leg.arr} ({fmtFare(leg.fare)})
                        </li>
                      ))}
                      <li>
                        <strong>{cityName(to)} → Home:</strong>{' '}
                        {selectedJourney.lastMileOption?.mode === 'none'
                          ? `Arrive ${cityName(to)} station at ${selectedJourney.legs[selectedJourney.legs.length - 1].arr}`
                          : `Exit 2, Bay B → Home arrival ${selectedJourney.lastMileOption?.homeArrival || selectedJourney.legs[selectedJourney.legs.length - 1].arr} (${selectedJourney.lastMileOption?.name || lastMile})`}
                      </li>
                    </ol>
                  </div>

                  <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="button" className="btn" onClick={() => handleContinue(selectedJourney)}>
                      Continue to seat selection →
                    </button>
                  </div>
                </>
              ) : (
                <div className="empty">
                  <h3>Select a journey</h3>
                  <p>Pick an available option on the left to inspect its corridor route and timeline.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
