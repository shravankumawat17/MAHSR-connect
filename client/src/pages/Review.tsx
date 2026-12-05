import { useState, useEffect, useMemo, useRef } from 'react';
import QRCode from 'qrcode';
import { useApp } from '../context/AppContext';
import { api, ApiError } from '../services/api';

const STATION_NAMES: Record<string, string> = {
  M: 'Mumbai BKC',
  THN: 'Thane',
  VIR: 'Virar',
  BSR: 'Boisar',
  VAP: 'Vapi',
  BLM: 'Bilimora',
  SRT: 'Surat',
  BRC: 'Bharuch',
  VDD: 'Vadodara',
  AND: 'Anand',
  ADI: 'Ahmedabad',
  SBR: 'Sabarmati',
};

function stationName(code?: string): string {
  if (!code) return '';
  return STATION_NAMES[code] || code;
}

function fmtFare(n: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
  }).format(n);
}

interface StoredSeat {
  legIndex?: number;
  serviceId: string;
  from?: string;
  to?: string;
  dep?: string;
  arr?: string;
  coach: string;
  seat: string;
  classId?: string;
  segments?: number[];
  fare?: number;
}

export default function Review({ navigate }: { navigate: (to: string) => void }) {
  const { sessionId, scenario, setActiveTripId, user } = useApp();

  const rawJourney = sessionStorage.getItem('mahsr_selected_journey');
  const rawSeats = sessionStorage.getItem('mahsr_seats');
  const rawSeat = sessionStorage.getItem('mahsr_seat');
  const party = Math.max(1, parseInt(sessionStorage.getItem('mahsr_party') || '1', 10) || 1);

  const journey = useMemo(() => {
    try {
      return rawJourney ? JSON.parse(rawJourney) : null;
    } catch {
      return null;
    }
  }, [rawJourney]);

  const seats: StoredSeat[] = useMemo(() => {
    try {
      if (rawSeats) {
        const parsed = JSON.parse(rawSeats);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    if (rawSeat && rawSeat.includes('/')) {
      const [coach, seat] = rawSeat.split('/');
      return [{ serviceId: journey?.legs?.[0]?.serviceId || 'H1', coach, seat }];
    }
    return [];
  }, [rawSeats, rawSeat, journey]);

  const date =
    journey?.date ||
    sessionStorage.getItem('mahsr_date') ||
    scenario?.date ||
    '2027-01-29';

  const [name, setName] = useState(() => {
    try {
      return user?.name || sessionStorage.getItem('mahsr_passenger_name') || 'Aarav Mehta';
    } catch {
      return user?.name || 'Aarav Mehta';
    }
  });
  const [payMethod, setPayMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [payQr, setPayQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflictSeat, setConflictSeat] = useState<string | null>(null);
  const [booked, setBooked] = useState<{ bookingId: string } | null>(null);

  // Idempotency keys for retry-safe hold & book
  const holdKeyRef = useRef<string>('hold_' + crypto.randomUUID());
  const bookKeyRef = useRef<string>('bk_' + crypto.randomUUID());
  const activeHoldRef = useRef<{ holdId: string } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!dialogOpen) {
      if (previousFocusRef.current && document.contains(previousFocusRef.current)) {
        previousFocusRef.current.focus();
        previousFocusRef.current = null;
      }
      return;
    }

    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const upiUri = `upi://pay?pa=mahsr.demo@okicici&pn=MAHSR%20Connect%20Demo&am=${encodeURIComponent(String(railTotal))}&cu=INR&tn=Demo%20Booking%20No%20Real%20Payment`;
    QRCode.toDataURL(upiUri, {
      width: 170,
      margin: 2,
      color: { dark: '#132744', light: '#FFFFFF' },
    })
      .then(setPayQr)
      .catch(() => setPayQr(null));

    const focusTimer = window.setTimeout(() => {
      const container = dialogRef.current;
      if (!container) return;
      const focusable = container.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length > 0) {
        focusable[0].focus();
      } else {
        container.focus();
      }
    }, 0);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        setDialogOpen(false);
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [dialogOpen, busy]);

  const legs = useMemo(() => {
    if (journey?.legs && Array.isArray(journey.legs) && journey.legs.length > 0) {
      return journey.legs as any[];
    }
    if (seats.length > 0) {
      const s0 = seats[0];
      return [
        {
          serviceId: s0.serviceId,
          railType: 'bullet',
          from: s0.from || 'BSR',
          to: s0.to || 'ADI',
          dep: s0.dep || '08:30',
          arr: s0.arr || '11:00',
        },
      ];
    }
    return [];
  }, [journey, seats]);

  const getClassMultiplier = (clsId?: string) => {
    const id = clsId || 'CC';
    const found = scenario?.classes?.find((c) => c.id === id);
    if (found) return found.fareMultiplier;
    return id === 'EC' ? 2.0 : 1.0;
  };

  const segmentSeats = useMemo(() => {
    const out: Array<{
      serviceId: string;
      segmentIndex: number;
      coach: string;
      seat: string;
      classId: string;
      from: string;
      to: string;
      dep: string;
      arr: string;
      baseFare: number;
      multiplier: number;
      fare: number;
    }> = [];

    if (seats.length === 0) return out;

    for (const entry of seats) {
      const legIdx = entry.legIndex ?? 0;
      const leg = legs[legIdx] || legs.find((l) => l.serviceId === entry.serviceId);
      const svc = scenario?.services?.find((s) => s.id === entry.serviceId);
      const stops = svc?.stops;
      const entryClassId =
        entry.classId || (String(entry.coach || '').startsWith('E') ? 'EC' : 'CC');
      const multiplier = getClassMultiplier(entryClassId);

      let segIndices: number[] = [];
      if (Array.isArray(entry.segments) && entry.segments.length > 0) {
        segIndices = entry.segments;
      } else if (
        leg &&
        typeof leg.segmentStart === 'number' &&
        typeof leg.segmentEnd === 'number'
      ) {
        for (let seg = leg.segmentStart; seg <= leg.segmentEnd; seg++) {
          segIndices.push(seg);
        }
      } else if (stops && stops.length > 1) {
        const fromCode = entry.from || leg?.from || stops[0].station;
        const toCode = entry.to || leg?.to || stops[stops.length - 1].station;
        const fromIdx = stops.findIndex((st) => st.station === fromCode);
        const toIdx = stops.findIndex((st) => st.station === toCode);
        if (fromIdx >= 0 && toIdx > fromIdx) {
          for (let seg = fromIdx; seg < toIdx; seg++) segIndices.push(seg);
        } else {
          segIndices = [0];
        }
      } else {
        segIndices = [0];
      }

      for (const seg of segIndices) {
        const baseFare = stops ? (svc?.segmentFares?.[seg] ?? 0) : (entry.fare ?? 0);
        const segFare = Math.round(baseFare * multiplier);
        out.push({
          serviceId: entry.serviceId,
          segmentIndex: seg,
          coach: entry.coach,
          seat: entry.seat,
          classId: entryClassId,
          from: stops?.[seg]?.station || entry.from || leg?.from || 'BSR',
          to: stops?.[seg + 1]?.station || entry.to || leg?.to || 'ADI',
          dep: stops?.[seg]?.dep || entry.dep || leg?.dep || '',
          arr: stops?.[seg + 1]?.arr || entry.arr || leg?.arr || '',
          baseFare,
          multiplier,
          fare: segFare,
        });
      }
    }

    return out;
  }, [seats, legs, scenario]);

  const railTotal = useMemo(() => {
    const segSum = segmentSeats.reduce((sum, s) => sum + (s.fare || 0), 0);
    if (segSum > 0) return segSum;
    if (typeof journey?.railFare === 'number') return journey.railFare * party;
    if (typeof journey?.fare === 'number') return journey.fare * party;
    return 0;
  }, [segmentSeats, journey, party]);

  const firstMile = journey?.firstMileOption || journey?.firstMile;
  const lastMile = journey?.lastMileOption || journey?.lastMile;
  const externalEstimateTotal =
    (firstMile && firstMile.mode !== 'none' ? firstMile.fare || 0 : 0) +
    (lastMile && lastMile.mode !== 'none' ? lastMile.fare || 0 : 0);

  const firstLeg = legs[0];
  const lastLeg = legs[legs.length - 1];

  const openConfirmDialog = () => {
    if (!name.trim()) {
      setError('Please enter the passenger name.');
      return;
    }
    if (seats.length === 0 || segmentSeats.length === 0) {
      setError('No seat selected. Please pick a seat first.');
      return;
    }
    setError('');
    setConflictSeat(null);
    setDialogOpen(true);
  };

  const simulatePayment = async () => {
    if (!name.trim()) {
      setError('Please enter the passenger name.');
      return;
    }
    if (segmentSeats.length === 0) {
      setError('No seat selected.');
      return;
    }
    setBusy(true);
    setError('');
    setConflictSeat(null);

    try {
      let holdId = activeHoldRef.current?.holdId;
      if (!holdId) {
        const holdPayload = {
          journeyId: journey?.id || firstLeg?.serviceId || seats[0].serviceId,
          revision: 1,
          seats: segmentSeats,
          ownerSession: sessionId,
          ttlMinutes: 10,
          idempotencyKey: holdKeyRef.current,
          date,
        };
        const hold = await api.hold(holdPayload as any);
        holdId = hold.holdId;
        activeHoldRef.current = { holdId };
      }

      const uniqueSeats = Array.from(
        new Set(seats.map((s) => `${s.coach}/${s.seat}`))
      );
      const passengers = uniqueSeats.map((label) => ({
        name:
          name.trim() +
          (uniqueSeats.length > 1 ? ` (${label})` : ''),
      }));

      const b = await api.book({
        holdId,
        ownerSession: sessionId,
        passengers,
        idempotencyKey: bookKeyRef.current,
        firstMileMode: firstMile?.mode === 'cab' || firstMile?.mode === 'bus' ? firstMile.mode : undefined,
        lastMileMode: lastMile?.mode === 'cab' || lastMile?.mode === 'bus' ? lastMile.mode : undefined,
      });

      setActiveTripId(b.bookingId);
      setBooked(b);
      setDialogOpen(false);
      navigate('/ticket/' + b.bookingId);
    } catch (e: any) {
      const msg = e?.message || 'Booking failed.';
      const isConflict =
        (e instanceof ApiError && e.status === 409) ||
        /conflict|taken|expired|not found/i.test(msg);

      if (isConflict) {
        // Clear hold and rotate keys so retry doesn't reuse a conflicted hold
        activeHoldRef.current = null;
        holdKeyRef.current = 'hold_' + crypto.randomUUID();
        bookKeyRef.current = 'bk_' + crypto.randomUUID();
        const takenMatch = /([HR]\d+\s+[A-Z]\d+\/\d+[A-Z])/.exec(msg);
        setConflictSeat(takenMatch ? takenMatch[1] : msg);
        setError(
          takenMatch
            ? `Seat ${takenMatch[1]} was just taken by another session. No booking was created.`
            : msg
        );
      } else {
        // Keep activeHoldRef & bookKeyRef so user can safely retry with same idempotencyKey
        setError(msg + ' You can retry safely without duplicate booking.');
      }
    } finally {
      setBusy(false);
    }
  };

  if (booked) return null;

  if (seats.length === 0) {
    return (
      <div className="card card-body" style={{ textAlign: 'center', padding: 40 }}>
        <h2>No seats selected</h2>
        <p style={{ margin: '8px 0 18px' }}>
          Choose your train and seats before reviewing your booking.
        </p>
        <button className="btn" onClick={() => navigate('/seat')}>
          Go to seat selection
        </button>
      </div>
    );
  }

  return (
    <div className="wrap">
      <div style={{ marginBottom: 14 }}>
        <div className="eyebrow">Step 3 of 3 · Review &amp; pay</div>
        <h1>Review your journey</h1>
      </div>

      <div className="grid">
        <div>
          <div className="breakdown">
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--text-muted)',
                marginBottom: 10,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
              }}
            >
              Rail itinerary · {date}
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', marginBottom: 6 }}>
              <span style={{ fontSize: 22, fontWeight: 800 }} className="tabular">
                {firstLeg?.dep}
              </span>
              <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>→</span>
              <span style={{ fontSize: 22, fontWeight: 800 }} className="tabular">
                {lastLeg?.arr}
              </span>
            </div>
            <div style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 12 }}>
              {stationName(firstLeg?.from)} → {stationName(lastLeg?.to)} ·{' '}
              {legs.length === 1 ? 'Direct (stay on board)' : `${legs.length - 1} change`}
            </div>

            {legs.map((leg, idx) => {
              const legSeats = seats.filter(
                (s) => s.serviceId === leg.serviceId && (s.legIndex === undefined || s.legIndex === idx)
              );
              const seatLabels = legSeats.map((s) => `${s.coach}/${s.seat}`).join(', ');
              const legClass =
                legSeats[0]?.classId ||
                (String(legSeats[0]?.coach || '').startsWith('E') ? 'EC' : 'CC');
              return (
                <div className="breakdown-row" key={`${leg.serviceId}-${idx}`}>
                  <span>
                    <strong>{leg.serviceId}</strong>{' '}
                    <span
                      className="chip"
                      style={{
                        fontSize: 11,
                        padding: '1px 7px',
                        background: legClass === 'EC' ? 'var(--amber-soft)' : 'var(--teal-soft)',
                        borderColor: legClass === 'EC' ? '#d9a441' : '#b7dfdd',
                        color: legClass === 'EC' ? '#6b4c05' : 'var(--teal-dark)',
                      }}
                    >
                      {legClass}
                    </span>{' '}
                    · {stationName(leg.from)} → {stationName(leg.to)} ({leg.dep}–{leg.arr})
                  </span>
                  <strong style={{ color: 'var(--teal)' }}>{seatLabels || '—'}</strong>
                </div>
              );
            })}

            <div style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn-outline"
                style={{ padding: '6px 12px', fontSize: 13 }}
                onClick={() => navigate('/seat')}
              >
                Change seats
              </button>
            </div>
          </div>

          <div className="breakdown">
            <label
              htmlFor="passenger-name-input"
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--text-muted)',
                marginBottom: 8,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
              }}
            >
              Passenger name (editable)
            </label>
            <input
              id="passenger-name-input"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                try {
                  sessionStorage.setItem('mahsr_passenger_name', e.target.value);
                } catch {
                  // ignore
                }
              }}
              placeholder="Display name on ticket"
              style={{ width: '100%' }}
            />
          </div>

          {(firstMile || lastMile) && (
            <div className="breakdown" style={{ background: '#FAF8F3' }}>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  marginBottom: 8,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                External first &amp; last-mile estimates
              </div>
              {firstMile && firstMile.mode !== 'none' && (
                <div className="breakdown-row">
                  <span>
                    First mile ({firstMile.name || firstMile.mode})
                    {firstMile.from && firstMile.to ? ` · ${firstMile.from} → ${firstMile.to}` : ''}
                  </span>
                  <span className="tabular">{fmtFare(firstMile.fare || 0)} est.</span>
                </div>
              )}
              {lastMile && lastMile.mode !== 'none' && (
                <div className="breakdown-row">
                  <span>
                    Last mile ({lastMile.name || lastMile.mode})
                    {lastMile.from && lastMile.to ? ` · ${lastMile.from} → ${lastMile.to}` : ''}
                  </span>
                  <span className="tabular">{fmtFare(lastMile.fare || 0)} est.</span>
                </div>
              )}
              <p style={{ fontSize: 12.5, marginTop: 8 }}>
                Paid separately to local operators (not included in rail payment).
                {externalEstimateTotal > 0
                  ? ` Estimated external total: ${fmtFare(externalEstimateTotal)}.`
                  : ''}
              </p>
            </div>
          )}

          {error && !dialogOpen && (
            <div className="status error" role="alert">
              <div>{error}</div>
              {conflictSeat && (
                <button
                  type="button"
                  className="btn-outline"
                  style={{ marginTop: 10 }}
                  onClick={() => navigate('/seat')}
                >
                  Return to seat selection
                </button>
              )}
            </div>
          )}
        </div>

        <div>
          <div className="breakdown">
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--text-muted)',
                marginBottom: 10,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
              }}
            >
              Rail payable total
            </div>
            {legs.map((leg, idx) => {
              const legSeats = seats.filter(
                (s) => s.serviceId === leg.serviceId && (s.legIndex === undefined || s.legIndex === idx)
              );
              const legSegs = segmentSeats.filter((s) => s.serviceId === leg.serviceId);
              const legBaseTotal = legSegs.reduce((sum, s) => sum + (s.baseFare || 0), 0);
              const legMult = legSegs[0]?.multiplier ?? 1;
              const legClass = legSegs[0]?.classId || 'CC';
              const legTotal =
                legSegs.reduce((sum, s) => sum + (s.fare || 0), 0) ||
                (leg.fare || 0) * Math.max(1, legSeats.length);
              return (
                <div className="breakdown-row" key={`fare-${leg.serviceId}-${idx}`}>
                  <span>
                    {leg.serviceId} ({stationName(leg.from)} → {stationName(leg.to)}) · {legClass}
                    {legBaseTotal > 0 ? ` (${fmtFare(legBaseTotal)} × ${legMult})` : ''}
                  </span>
                  <span className="tabular">{fmtFare(legTotal)}</span>
                </div>
              );
            })}
            <div className="breakdown-row total">
              <span>Rail payable total</span>
              <span className="tabular">{fmtFare(railTotal)}</span>
            </div>
          </div>

          <div
            className="breakdown"
            style={{ background: 'var(--teal-soft)', borderColor: '#b7dfdd' }}
          >
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--teal-dark)',
                marginBottom: 6,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
              }}
            >
              Atomic multi-leg hold
            </div>
            <p style={{ fontSize: 13, color: 'var(--teal-dark)' }}>
              All seats across all legs are held together for 10 minutes. If any seat is
              taken, no partial booking is created.
            </p>
          </div>

          <button
            type="button"
            className="btn"
            disabled={!name.trim() || busy}
            style={{ width: '100%', fontSize: 16 }}
            onClick={openConfirmDialog}
          >
            Confirm &amp; Pay · {fmtFare(railTotal)}
          </button>
          <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 8 }}>
            Simulated demo payment — no real money or credentials.
          </p>
        </div>
      </div>

      {dialogOpen && (
        <div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-pay-title"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(19, 39, 68, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 500,
          }}
        >
          <div
            className="card card-body"
            style={{
              width: 'min(420px, 100%)',
              boxShadow: 'var(--shadow-lg)',
              position: 'relative',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                marginBottom: 12,
              }}
            >
              <h2 id="demo-pay-title" style={{ margin: 0 }}>
                Pay {fmtFare(railTotal)} · Demo
              </h2>
              <button
                type="button"
                className="btn-close"
                disabled={busy}
                onClick={() => setDialogOpen(false)}
                aria-label="Close payment dialog"
              >
                Close
              </button>
            </div>

            <p style={{ fontSize: 14, marginBottom: 14 }}>
              Confirm rail booking for <strong>{name.trim()}</strong> ({seats.map((s) => `${s.serviceId} ${s.coach}/${s.seat}`).join(', ')}).
            </p>

            <div
              role="tablist"
              aria-label="Demo payment method"
              style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginBottom: 12 }}
            >
              {[
                { id: 'upi' as const, label: 'UPI QR' },
                { id: 'card' as const, label: 'Card' },
                { id: 'netbanking' as const, label: 'NetBanking' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={payMethod === m.id}
                  className={payMethod === m.id ? 'seg-btn active' : 'seg-btn'}
                  style={{
                    minHeight: 44,
                    border: payMethod === m.id ? '2px solid var(--teal)' : '1px solid var(--border)',
                    borderRadius: 10,
                    background: payMethod === m.id ? 'var(--teal-soft)' : '#fff',
                    fontWeight: 700,
                    fontSize: 13,
                    color: payMethod === m.id ? 'var(--teal-dark)' : 'var(--navy)',
                  }}
                  onClick={() => setPayMethod(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {payMethod === 'upi' && (
              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 12,
                  background: '#FAF8F3',
                  textAlign: 'center',
                  marginBottom: 14,
                }}
              >
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--teal-dark)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  UPI QR · {fmtFare(railTotal)} (Demo)
                </div>
                {payQr && (
                  <img
                    src={payQr}
                    alt={`Demo UPI QR for ${fmtFare(railTotal)}`}
                    style={{
                      width: 150,
                      height: 150,
                      display: 'block',
                      margin: '0 auto 8px',
                      borderRadius: 8,
                      border: '1px solid var(--border)',
                      background: '#fff',
                      padding: 4,
                    }}
                  />
                )}
                <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--navy)' }}>
                  mahsr.demo@okicici · {fmtFare(railTotal)}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Demo UPI QR with exact rail fare. No real money debited.
                </div>
              </div>
            )}

            {payMethod === 'card' && (
              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 14,
                  background: '#FAF8F3',
                  marginBottom: 14,
                  fontSize: 13,
                }}
              >
                <div style={{ fontWeight: 700, color: 'var(--navy)', marginBottom: 4 }}>Demo Visa / RuPay Card</div>
                <div className="tabular" style={{ color: 'var(--text-muted)' }}>•••• •••• •••• 4242 · Exp 12/29</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>Simulated checkout — no card is charged.</div>
              </div>
            )}

            {payMethod === 'netbanking' && (
              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 14,
                  background: '#FAF8F3',
                  marginBottom: 14,
                  fontSize: 13,
                }}
              >
                <div style={{ fontWeight: 700, color: 'var(--navy)', marginBottom: 4 }}>Demo NetBanking</div>
                <div style={{ color: 'var(--text-muted)' }}>Instant corridor settlement · {fmtFare(railTotal)}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>Simulated checkout — no bank redirect occurs.</div>
              </div>
            )}

            {error && (
              <div className="status error" role="alert" style={{ marginBottom: 12 }}>
                <div>{error}</div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {conflictSeat ? (
                <button
                  type="button"
                  className="btn"
                  style={{ width: '100%' }}
                  onClick={() => {
                    setDialogOpen(false);
                    navigate('/seat');
                  }}
                >
                  Return to seat selection (refresh availability)
                </button>
              ) : (
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  style={{ width: '100%' }}
                  onClick={simulatePayment}
                >
                  {busy ? 'Simulating payment…' : 'Simulate payment'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
