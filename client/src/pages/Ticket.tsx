import { useState, useEffect, useMemo } from 'react';
import QRCode from 'qrcode';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import Alerts from '../components/Alerts';
import type { BookingLeg, TripSnapshot } from '../types/api';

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

interface GroupedLeg {
  serviceId: string;
  from: string;
  to: string;
  dep: string;
  arr: string;
  seats: string[];
  classId: string;
  fare: number;
}

function groupBoardingLegs(legs: BookingLeg[]): GroupedLeg[] {
  const groups: GroupedLeg[] = [];
  for (const leg of legs) {
    const from = leg.fromStation || leg.from || '';
    const to = leg.toStation || leg.to || '';
    const seatLabel = `${leg.coach}/${leg.seat}`;
    const legClass =
      leg.classId || (String(leg.coach || '').startsWith('E') ? 'EC' : 'CC');
    const last = groups[groups.length - 1];
    if (last && last.serviceId === leg.serviceId) {
      if (to) last.to = to;
      if (leg.arr) last.arr = leg.arr;
      if (!last.seats.includes(seatLabel)) last.seats.push(seatLabel);
      last.fare += leg.fare || 0;
    } else {
      groups.push({
        serviceId: leg.serviceId,
        from,
        to,
        dep: leg.dep || '',
        arr: leg.arr || '',
        seats: [seatLabel],
        classId: legClass,
        fare: leg.fare || 0,
      });
    }
  }
  return groups;
}

export default function Ticket({ id, navigate }: { id: string; navigate: (to: string) => void }) {
  const { setActiveTripId } = useApp();
  const [trip, setTrip] = useState<TripSnapshot | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError('');
    api
      .trip(id)
      .then(async (t) => {
        if (cancelled) return;
        setTrip(t);
        setActiveTripId(t.tripId || t.bookingId || id);
        const ref = t.bookingId || id;
        try {
          const dataUrl = await QRCode.toDataURL(ref, {
            width: 300,
            margin: 2,
            color: { dark: '#132744', light: '#FFFFFF' },
          });
          if (!cancelled) setQr(dataUrl);
        } catch {
          if (!cancelled) setQr(null);
        }
      })
      .catch((e: any) => {
        if (!cancelled) setError(e?.message || 'Ticket not found');
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, setActiveTripId]);

  const legs = trip?.legs || [];
  const groupedLegs = useMemo(() => groupBoardingLegs(legs), [legs]);

  if (busy) {
    return (
      <div className="card" style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
        Loading ticket…
      </div>
    );
  }

  if (error || !trip) {
    return (
      <div className="card" style={{ padding: 48, textAlign: 'center' }}>
        <p style={{ color: '#8a1f1f', marginBottom: 16 }}>{error || 'Ticket not found'}</p>
        <button className="btn-outline" onClick={() => navigate('/search')}>
          Find a train
        </button>
      </div>
    );
  }

  const first = groupedLegs[0];
  const last = groupedLegs[groupedLegs.length - 1];
  const total = legs.reduce((sum, l) => sum + (l.fare || 0), 0);
  const passengerNames = (trip.passengers || []).map((p) => p.name).filter(Boolean).join(', ') || 'Passenger';
  const tripTargetId = trip.tripId || trip.bookingId || id;

  return (
    <div className="wrap">
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="section">
          <div>
            <div className="eyebrow">Rail pass · Demo booking</div>
            <h1 style={{ fontSize: 'clamp(22px, 3vw, 32px)', marginBottom: 2 }}>Your ticket</h1>
            <p style={{ fontSize: 13.5 }}>
              Keep this pass handy · scannable reference below
            </p>
          </div>
          <span
            className="chip"
            style={{
              background: 'var(--teal-soft)',
              borderColor: '#b7dfdd',
              color: 'var(--teal-dark)',
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}
          >
            {trip.status}
          </span>
        </div>
      </div>

      <div className="grid">
        <div>
          <div className="breakdown">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                gap: 10,
                flexWrap: 'wrap',
                marginBottom: 8,
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 18 }}>
                {stationName(first?.from)} → {stationName(last?.to)}
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{trip.date}</div>
            </div>

            <div className="breakdown-row">
              <span>Passenger</span>
              <strong>{passengerNames}</strong>
            </div>
            <div className="breakdown-row">
              <span>Journey time</span>
              <span className="tabular">
                {first?.dep} → {last?.arr}
              </span>
            </div>

            {groupedLegs.map((gl, i) => (
              <div className="breakdown-row" key={`${gl.serviceId}-${i}`}>
                <span>
                  <strong>{gl.serviceId}</strong>{' '}
                  <span
                    className="chip"
                    style={{
                      fontSize: 11,
                      padding: '1px 7px',
                      background: gl.classId === 'EC' ? 'var(--amber-soft)' : 'var(--teal-soft)',
                      borderColor: gl.classId === 'EC' ? '#d9a441' : '#b7dfdd',
                      color: gl.classId === 'EC' ? '#6b4c05' : 'var(--teal-dark)',
                    }}
                  >
                    {gl.classId}
                  </span>{' '}
                  · {stationName(gl.from)} → {stationName(gl.to)} ({gl.dep}–{gl.arr})
                </span>
                <strong style={{ color: 'var(--teal)' }}>{gl.seats.join(', ')}</strong>
              </div>
            ))}

            <div className="breakdown-row total">
              <span>Rail total</span>
              <span className="tabular">{fmtFare(total)}</span>
            </div>
          </div>

          <Alerts tripId={tripTargetId} />

          <div style={{ marginTop: 16 }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setActiveTripId(tripTargetId);
                navigate('/trip/' + tripTargetId);
              }}
              style={{ width: '100%', fontSize: 16 }}
            >
              Start my trip →
            </button>
          </div>
        </div>

        <div>
          <div className="qr-box">
            <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 12 }}>
              Ticket QR pass — scan to board
            </p>
            {qr ? (
              <img
                src={qr}
                alt={`Ticket QR code for booking ${trip.bookingId}`}
                className="qr-code"
                style={{
                  width: 'min(220px, 100%)',
                  aspectRatio: '1 / 1',
                  height: 'auto',
                  display: 'block',
                  margin: '0 auto 12px',
                  objectFit: 'contain',
                }}
              />
            ) : (
              <div
                style={{
                  width: 'min(200px, 100%)',
                  aspectRatio: '1 / 1',
                  border: '2px dashed var(--border)',
                  borderRadius: 10,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 12px',
                  color: 'var(--text-muted)',
                }}
              >
                QR unavailable
              </div>
            )}
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Booking reference
            </div>
            <div className="qr-ref">{trip.bookingId}</div>
          </div>

          <div className="status warn" style={{ marginTop: 14, fontSize: 12.5 }}>
            <strong>Demo mode:</strong> Simulated rail pass for demonstration only.
          </div>
        </div>
      </div>
    </div>
  );
}
