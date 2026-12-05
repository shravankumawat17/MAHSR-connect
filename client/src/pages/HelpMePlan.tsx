import { useState } from 'react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import { ALL_STATION_CODES, translateStation } from '../i18n/translations';

const QUICK_PROMPTS = [
  'Boisar to Ahmedabad on 29 Jan',
  'Mumbai BKC to Vadodara on 14 Feb',
  '28 Jan bullet under ₹1000',
  'Step-free Boisar to Ahmedabad',
  'Cheapest Boisar to Ahmedabad',
];

export default function HelpMePlan({ navigate }: { navigate: (to: string) => void }) {
  const { lang } = useApp();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [spoken, setSpoken] = useState('');
  const [followup, setFollowup] = useState<string | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [hasParsed, setHasParsed] = useState(false);

  // Editable chip state
  const [from, setFrom] = useState('BSR');
  const [to, setTo] = useState('ADI');
  const [date, setDate] = useState('2027-01-29');
  const [mode, setMode] = useState<'bullet' | 'regular' | 'both'>('bullet');
  const [budget, setBudget] = useState('');
  const [sort, setSort] = useState<'fastest' | 'cheapest' | 'effort'>('fastest');
  const [stepFree, setStepFree] = useState(false);

  interface PlannedFields {
    from: string;
    to: string;
    date: string;
    mode: 'bullet' | 'regular' | 'both';
    budget: string;
    sort: 'fastest' | 'cheapest' | 'effort';
    stepFree: boolean;
  }

  const persistToSession = (fields: PlannedFields) => {
    try {
      sessionStorage.setItem('mahsr_search_date', fields.date);
      sessionStorage.setItem('mahsr_date', fields.date);
      sessionStorage.setItem('mahsr_party', '1');
      sessionStorage.setItem('mahsr_first_mile', 'bus');
      sessionStorage.setItem('mahsr_last_mile', 'bus');
      sessionStorage.setItem('mahsr_planned_search', JSON.stringify(fields));
    } catch {}
  };

  const buildParamsFrom = (fields: PlannedFields) => {
    const sp = new URLSearchParams({
      from: fields.from,
      to: fields.to,
      date: fields.date,
      mode: fields.mode,
      sort: fields.sort,
      party: '1',
      firstMile: 'bus',
      lastMile: 'bus',
    });
    if (fields.budget.trim()) {
      sp.set('budget', fields.budget.trim());
      sp.set('budgetMode', 'strict');
      sp.set('budgetScope', 'rail');
    }
    if (fields.stepFree) sp.set('stepFree', 'true');
    return sp;
  };

  const currentFields = (overrideDate?: string): PlannedFields => ({
    from,
    to,
    date: overrideDate || date,
    mode,
    budget,
    sort,
    stepFree,
  });

  const goToResultsWith = (fields: PlannedFields) => {
    if (fields.from === fields.to) return;
    persistToSession(fields);
    navigate('/results?' + buildParamsFrom(fields).toString());
  };

  const goToResults = (overrideDate?: string) => {
    goToResultsWith(currentFields(overrideDate));
  };

  const goToSearch = () => {
    const fields = currentFields();
    persistToSession(fields);
    navigate('/search?' + buildParamsFrom(fields).toString());
  };

  const runGuide = async (text: string, autoOpenResults = false) => {
    if (!text.trim()) return;
    setBusy(true);
    setSpoken('');
    setFollowup(null);
    setProvider(null);
    try {
      const res: any = await api.guide({ query: text });
      const pf = res?.parsedFields || {};
      const nextFrom = pf.from && (ALL_STATION_CODES as readonly string[]).includes(pf.from) ? pf.from : from;
      const nextTo = pf.to && (ALL_STATION_CODES as readonly string[]).includes(pf.to) ? pf.to : to;
      const nextDate = pf.date || date;
      const normalizedMode = pf.mode === 'all' ? 'both' : pf.mode;
      const nextMode: 'bullet' | 'regular' | 'both' =
        normalizedMode === 'bullet' || normalizedMode === 'regular' || normalizedMode === 'both'
          ? normalizedMode
          : mode;
      const nextBudget = pf.budget != null ? String(pf.budget) : budget;
      const nextSort: 'fastest' | 'cheapest' | 'effort' =
        pf.sort === 'fastest' || pf.sort === 'cheapest' || pf.sort === 'effort' ? pf.sort : sort;
      const nextStepFree = typeof pf.stepFree === 'boolean' ? pf.stepFree : stepFree;

      setFrom(nextFrom);
      setTo(nextTo);
      setDate(nextDate);
      setMode(nextMode);
      setBudget(nextBudget);
      setSort(nextSort);
      setStepFree(nextStepFree);
      setHasParsed(true);
      setSpoken(res?.spoken || '');
      setFollowup(res?.followup || null);
      setProvider(res?.provider || null);

      const resolved: PlannedFields = {
        from: nextFrom,
        to: nextTo,
        date: nextDate,
        mode: nextMode,
        budget: nextBudget,
        sort: nextSort,
        stepFree: nextStepFree,
      };
      persistToSession(resolved);

      if (autoOpenResults && resolved.from !== resolved.to) {
        navigate('/results?' + buildParamsFrom(resolved).toString());
      }
    } catch {
      setSpoken('Unable to parse right now. Edit the journey chips below and view results directly.');
      setHasParsed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wrap" style={{ maxWidth: 820 }}>
      <div className="eyebrow">Assisted planning</div>
      <h1>Help me plan</h1>
      <p style={{ marginBottom: 20 }}>
        Describe your trip in plain words or tap a suggestion. Recognized values become editable chips before you search.
      </p>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-body">
          <label htmlFor="plan-query" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
            Your request
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              id="plan-query"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') runGuide(query);
              }}
              placeholder="e.g. Boisar to Ahmedabad on 28 Jan under ₹1000"
              style={{ flex: 1, minWidth: 220 }}
            />
            <button type="button" className="btn-outline" disabled={busy || !query.trim()} onClick={() => runGuide(query)}>
              {busy ? 'Checking…' : 'Check options'}
            </button>
            <button type="button" className="btn" disabled={busy || !query.trim()} onClick={() => runGuide(query, true)}>
              {busy ? 'Planning…' : 'Plan & go to Results →'}
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            {QUICK_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                className="btn-outline"
                style={{ padding: '6px 12px', fontSize: 13 }}
                onClick={() => {
                  setQuery(p);
                  runGuide(p);
                }}
              >
                {p}
              </button>
            ))}
          </div>

          {spoken && (
            <div className="call" role="status" style={{ marginBottom: 0 }}>
              {spoken}
            </div>
          )}

          {(provider === 'nemotron-3.5-super-vl' || provider === 'rules') && (
            <div style={{ marginTop: 8 }}>
              <span
                style={{
                  display: 'inline-block',
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  borderRadius: 999,
                  padding: '2px 10px',
                }}
              >
                {provider === 'nemotron-3.5-super-vl' ? 'Nemotron 3.5 Super VL · Grounded' : 'Grounded rules'}
              </span>
            </div>
          )}

          {followup && (
            <div className="status warn" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span>{followup}</span>
              {followup.includes('29 Jan') && (
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '6px 14px', fontSize: 13.5 }}
                  onClick={() => {
                    setDate('2027-01-29');
                    setFollowup(null);
                    goToResults('2027-01-29');
                  }}
                >
                  Yes, switch to 29 Jan →
                </button>
              )}
            </div>
          )}

          {hasParsed && (
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
              <button
                type="button"
                className="btn"
                onClick={() => goToResults()}
                disabled={from === to}
                style={{ flex: 1, minWidth: 210 }}
              >
                Open Results with these details →
              </button>
              <button
                type="button"
                className="btn-outline"
                onClick={goToSearch}
                style={{ flex: 1, minWidth: 210 }}
              >
                Open Search form pre-filled →
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Editable chips */}
      <div className="card">
        <div className="section">
          <div>
            <h2 style={{ marginBottom: 2 }}>Recognized journey fields</h2>
            <p style={{ fontSize: 13.5 }}>
              {hasParsed ? 'Edit any chip below before viewing results.' : 'Adjust these chips directly or parse a sentence above.'}
            </p>
          </div>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="field-row">
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="chip-from">From</label>
              <select id="chip-from" value={from} onChange={(e) => setFrom(e.target.value)}>
                {ALL_STATION_CODES.map((code) => (
                  <option key={code} value={code} disabled={code === to}>
                    {translateStation(lang, code)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="chip-to">To</label>
              <select id="chip-to" value={to} onChange={(e) => setTo(e.target.value)}>
                {ALL_STATION_CODES.map((code) => (
                  <option key={code} value={code} disabled={code === from}>
                    {translateStation(lang, code)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field-row-3">
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="chip-date">Date</label>
              <select id="chip-date" value={date} onChange={(e) => setDate(e.target.value)}>
                <option value="2027-01-28">Thu, 28 Jan 2027</option>
                <option value="2027-01-29">Fri, 29 Jan 2027</option>
                <option value="2027-01-30">Sat, 30 Jan 2027</option>
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="chip-mode">Train type</label>
              <select id="chip-mode" value={mode} onChange={(e) => setMode(e.target.value as 'bullet' | 'regular' | 'both')}>
                <option value="bullet">Bullet only</option>
                <option value="regular">Regular only</option>
                <option value="both">Both</option>
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="chip-budget">Budget cap (₹)</label>
              <input
                id="chip-budget"
                type="number"
                min="0"
                step="10"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="No cap"
              />
            </div>
          </div>

          <div className="field-row" style={{ alignItems: 'end' }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="chip-sort">Sort by</label>
              <select id="chip-sort" value={sort} onChange={(e) => setSort(e.target.value as 'fastest' | 'cheapest' | 'effort')}>
                <option value="fastest">Fastest</option>
                <option value="cheapest">Cheapest</option>
                <option value="effort">Least effort</option>
              </select>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 600, cursor: 'pointer', minHeight: 42 }}>
              <input
                type="checkbox"
                checked={stepFree}
                onChange={(e) => setStepFree(e.target.checked)}
                style={{ width: 18, height: 18, accentColor: 'var(--teal)', minHeight: 'auto' }}
              />
              Step-free access required
            </label>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 4 }}>
            <button type="button" className="btn" onClick={() => goToResults()} disabled={from === to} style={{ flex: 1, minWidth: 200 }}>
              View matching journeys →
            </button>
            <button type="button" className="btn-outline" onClick={goToSearch}>
              Edit in full search
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
