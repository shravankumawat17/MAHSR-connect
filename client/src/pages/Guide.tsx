import { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import './travel.css';
import { api } from '../services/api';
import { ALL_STATION_CODES, translateStation } from '../i18n/translations';

export default function Guide({ navigate }: { navigate: (to: string) => void }) {
  const { activeTripId, speak, stopSpeaking, speaking, ttsSupported, lang, a11y } = useApp();
  const tripId = activeTripId || sessionStorage.getItem('mahsr_booking_id');
  const stationName = (code: string) => translateStation(lang, code);

  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState('');
  const [followup, setFollowup] = useState<string | null>(null);
  const [followups, setFollowups] = useState<string[]>([]);
  const [parsedFields, setParsedFields] = useState<Record<string, any> | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<{ q: string; a: string }[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [from, setFrom] = useState('BSR');
  const [to, setTo] = useState('ADI');
  const [date, setDate] = useState('2027-01-29');
  const [mode, setMode] = useState<'bullet' | 'regular' | 'both'>('bullet');

  const tripChips = ['Which platform?', 'How do I get there?', 'Repeat', 'Where is my seat?'];
  const planChips = ['Mumbai BKC to Ahmedabad on 29 Jan', 'Boisar to Vadodara via Surat', '28 Jan bullet under ₹1000'];

  const ask = async (q: string) => {
    if (!q.trim()) return;
    setBusy(true);
    setFollowup(null);
    setProvider(null);
    try {
      const chatHistory = history
        .slice(0, 3)
        .reverse()
        .flatMap((h) => [
          { role: 'user' as const, content: h.q },
          { role: 'assistant' as const, content: h.a },
        ]);
      const res: any = await api.guide({ tripId, lastLandmark: '', query: q, history: chatHistory });
      const text = res.spoken || (typeof res.answer === 'string' ? res.answer : '') || '';
      setAnswer(text);
      setFollowup(res.followup || null);
      setFollowups(res.followups || tripChips);
      setProvider(res.provider || null);
      const pf = res.parsedFields || null;
      setParsedFields(pf && Object.keys(pf).length > 0 ? pf : null);
      if (pf) {
        if (pf.from && (ALL_STATION_CODES as readonly string[]).includes(pf.from)) setFrom(pf.from);
        if (pf.to && (ALL_STATION_CODES as readonly string[]).includes(pf.to)) setTo(pf.to);
        if (pf.date) setDate(pf.date);
        if (pf.mode === 'bullet' || pf.mode === 'regular' || pf.mode === 'both') setMode(pf.mode);
      }
      setHistory((h) => [{ q, a: text }, ...h].slice(0, 8));
    } catch {
      setAnswer('Voice guide is unavailable right now. Try: ' + tripChips.join(', '));
      setFollowups(tripChips);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.focus();
    }
  };

  useEffect(() => {
    if (inputRef.current) inputRef.current.focus();
  }, []);

  const applyToResults = (overrideDate?: string) => {
    const sp = new URLSearchParams({
      from,
      to,
      date: overrideDate || date,
      mode,
      party: '1',
      firstMile: 'bus',
      lastMile: 'bus',
    });
    if (parsedFields?.budget != null) {
      sp.set('budget', String(parsedFields.budget));
      sp.set('budgetMode', 'strict');
    }
    if (parsedFields?.stepFree || a11y.stepFree) sp.set('stepFree', 'true');
    navigate('/results?' + sp.toString());
  };

  const askSuggestion = (suggestion: string) => {
    setQuery(suggestion);
    ask(suggestion);
  };

  return (
    <div className="travel-page">
      <header className="travel-sign travel-guide-sign">
        <div>
          <h1>Voice guide</h1>
          <p className="travel-sign-context">Ask about your trip or find a train.</p>
          <p className="travel-sign-route">
            {tripId ? `Active trip ${tripId.slice(0, 10)}` : 'No active trip yet'} · You can type a question.
          </p>
        </div>
      </header>

      <div className="travel-guide-layout">
        <div className="travel-stack">
          <section className="travel-panel" aria-labelledby="guide-question">
            <h2 id="guide-question">Ask the guide</h2>
            <form className="guide-form" onSubmit={(event) => {
              event.preventDefault();
              if (!busy) ask(query);
            }}>
              <label htmlFor="guide-query">Your question</label>
              <div className="guide-input-row">
                <input
                  id="guide-query"
                  ref={inputRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Which platform?"
                />
                <button type="submit" className="btn" disabled={busy || !query.trim()}>
                  {busy ? 'Checking…' : 'Ask'}
                </button>
              </div>
            </form>

            <div className="guide-response">
              <div className="guide-response-header">
                <div>
                  <h3>Guide response</h3>
                  {(provider === 'nemotron-3.5-super-vl' || provider === 'rules') && (
                    <p className="travel-subheading">
                      {provider === 'nemotron-3.5-super-vl' ? 'Nemotron 3.5 Super VL · Grounded' : 'Grounded rules'}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className="btn-outline"
                  disabled={!ttsSupported || (!answer && !speaking)}
                  onClick={() => (speaking ? stopSpeaking() : speak(answer))}
                >
                  {speaking ? 'Stop speaking' : 'Read aloud'}
                </button>
              </div>
              <p className="guide-answer" role="status" aria-atomic="true">
                {busy ? 'Checking your question…' : answer || 'Ask about your current trip or describe a journey to plan.'}
              </p>
              {!ttsSupported && <p className="travel-subheading">Speech playback is unavailable in this browser.</p>}
            </div>

            {followup && (
              <div className="status warn guide-followup">
                <span role="status">{followup}</span>
                {followup.includes('29 Jan') && (
                  <button type="button" className="btn" onClick={() => applyToResults('2027-01-29')}>
                    Switch to 29 Jan
                  </button>
                )}
              </div>
            )}

            {parsedFields && (
              <section className="guide-journey" aria-labelledby="guide-journey-title">
                <h3 id="guide-journey-title">Journey details</h3>
                <p>{stationName(from)} → {stationName(to)}</p>
                <div className="travel-cluster">
                  <select value={date} onChange={(e) => setDate(e.target.value)} aria-label="Travel date">
                    <option value="2027-01-28">28 Jan 2027</option>
                    <option value="2027-01-29">29 Jan 2027</option>
                    <option value="2027-01-30">30 Jan 2027</option>
                  </select>
                  <select value={mode} onChange={(e) => setMode(e.target.value as 'bullet' | 'regular' | 'both')} aria-label="Rail mode">
                    <option value="bullet">Bullet only</option>
                    <option value="regular">Regular only</option>
                    <option value="both">Both</option>
                  </select>
                  <button type="button" className="btn" onClick={() => applyToResults()}>
                    Apply &amp; view results
                  </button>
                </div>
              </section>
            )}
          </section>

          {history.length > 0 && (
            <section className="travel-panel guide-history" aria-labelledby="guide-history-title">
              <h2 id="guide-history-title">Recent questions</h2>
              <dl>
                {history.map(({ q, a }, index) => (
                  <div key={index}>
                    <dt>{q}</dt>
                    <dd>{a}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>

        <aside className="travel-panel guide-suggestions" aria-labelledby="guide-suggestions-title">
          <h2 id="guide-suggestions-title">Suggested questions</h2>
          <section aria-labelledby="guide-trip-suggestions">
            <h3 id="guide-trip-suggestions">{followups.length > 0 ? 'Follow-up questions' : 'For your trip'}</h3>
            <div className="guide-suggestion-list">
              {(followups.length > 0 ? followups : tripChips).map((suggestion) => (
                <button key={suggestion} type="button" className="btn-outline" disabled={busy} onClick={() => askSuggestion(suggestion)}>
                  {suggestion}
                </button>
              ))}
            </div>
          </section>
          <section aria-labelledby="guide-plan-suggestions">
            <h3 id="guide-plan-suggestions">For planning</h3>
            <div className="guide-suggestion-list">
              {planChips.map((suggestion) => (
                <button key={suggestion} type="button" className="btn-outline" disabled={busy} onClick={() => askSuggestion(suggestion)}>
                  {suggestion}
                </button>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
