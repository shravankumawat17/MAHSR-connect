import { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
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

  return (
    <div className="wrap" style={{ maxWidth: 820 }}>
      <div className="eyebrow">Voice &amp; text guide</div>
      <h1>Voice guide</h1>
      <p style={{ marginBottom: 20 }}>
        {tripId ? `Active trip ${tripId.slice(0, 10)}` : 'No active trip yet'} · Typed input works without a microphone.
      </p>

      <div className="card">
        <div className="card-body">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') ask(query);
              }}
              placeholder="Ask: Which platform? · How do I get there? · Boisar to Ahmedabad on 29 Jan"
              style={{ flex: 1, minWidth: 220 }}
            />
            <button type="button" className="btn" disabled={busy || !query.trim()} onClick={() => ask(query)}>
              {busy ? 'Checking…' : 'Ask'}
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            {(followups.length > 0 ? followups : tripChips).map((c) => (
              <button
                key={c}
                type="button"
                className="btn-outline"
                onClick={() => {
                  setQuery(c);
                  ask(c);
                }}
                style={{ padding: '6px 12px', fontSize: 13 }}
              >
                {c}
              </button>
            ))}
            {planChips.map((c) => (
              <button
                key={c}
                type="button"
                className="btn-outline"
                onClick={() => {
                  setQuery(c);
                  ask(c);
                }}
                style={{ padding: '6px 12px', fontSize: 13 }}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="breakdown" style={{ marginTop: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Guide response
                </span>
                {(provider === 'nemotron-3.5-super-vl' || provider === 'rules') && (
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
                )}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={!ttsSupported || (!answer && !speaking)}
                  onClick={() => (speaking ? stopSpeaking() : speak(answer))}
                  style={{ padding: '4px 12px', fontSize: 13 }}
                >
                  {speaking ? 'Stop speaking' : 'Speak'}
                </button>
              </div>
            </div>
            <div style={{ fontSize: 15, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
              {answer || 'Ask a question about your current trip or describe a journey to plan.'}
            </div>
          </div>

          {followup && (
            <div className="status warn" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span>{followup}</span>
              {followup.includes('29 Jan') && (
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '6px 12px', fontSize: 13 }}
                  onClick={() => applyToResults('2027-01-29')}
                >
                  Switch to 29 Jan →
                </button>
              )}
            </div>
          )}

          {parsedFields && (
            <div style={{ marginTop: 12, padding: 12, background: 'var(--bg)', borderRadius: 10, border: '1px solid var(--border)' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8 }}>
                Editable journey chips
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="chip">{stationName(from)} → {stationName(to)}</span>
                <select value={date} onChange={(e) => setDate(e.target.value)} aria-label="Travel date" style={{ minHeight: 38 }}>
                  <option value="2027-01-28">28 Jan 2027</option>
                  <option value="2027-01-29">29 Jan 2027</option>
                  <option value="2027-01-30">30 Jan 2027</option>
                </select>
                <select value={mode} onChange={(e) => setMode(e.target.value as 'bullet' | 'regular' | 'both')} aria-label="Rail mode" style={{ minHeight: 38 }}>
                  <option value="bullet">Bullet only</option>
                  <option value="regular">Regular only</option>
                  <option value="both">Both</option>
                </select>
                <button type="button" className="btn" style={{ padding: '6px 14px', fontSize: 13.5 }} onClick={() => applyToResults()}>
                  Apply &amp; view results →
                </button>
              </div>
            </div>
          )}

          {history.length > 0 && (
            <div style={{ marginTop: 16, borderTop: '1px solid var(--border-soft)', paddingTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Recent
              </div>
              {history.map((h, i) => (
                <div key={i} style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 6 }}>
                  <strong style={{ color: 'var(--teal)' }}>Q:</strong> {h.q}
                  <br />
                  <strong style={{ color: 'var(--text)', marginLeft: 12 }}>A:</strong> {h.a}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
