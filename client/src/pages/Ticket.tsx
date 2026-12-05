import { useState, useEffect, useMemo } from 'react';
import QRCode from 'qrcode';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import Alerts from '../components/Alerts';
import type { BookingLeg, TripSnapshot } from '../types/api';
import { recordTripHistory } from '../utils/history';
import { bookingBelongsTo, setBookingOwner } from '../utils/account';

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
  const { setActiveTripId, user } = useApp();
  const [trip, setTrip] = useState<TripSnapshot | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [qrPayload, setQrPayload] = useState<string>('');
  const [verifyState, setVerifyState] = useState<{ valid: boolean; verifiedAt?: number; error?: string } | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };
  const [verifying, setVerifying] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError('');
    setVerifyState(null);
    api
      .trip(id)
      .then(async (t) => {
        if (cancelled) return;
        setTrip(t);
        if (bookingBelongsTo(t.bookingId || id, user)) {
          recordTripHistory(t, user);
          setBookingOwner(t.bookingId || id, user);
        }
        setActiveTripId(t.tripId || t.bookingId || id);
        const ref = t.bookingId || id;
        const payload =
          t.qrData ||
          JSON.stringify({
            bookingId: ref,
            hmac: t.hmacSignature || '',
            iat: t.createdAt || Date.now(),
          });
        setQrPayload(payload);
        try {
          const dataUrl = await QRCode.toDataURL(payload, {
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
  }, [id, setActiveTripId, user]);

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

            <button
              type="button"
              className="btn-outline"
              disabled={downloading}
              onClick={async () => {
                setDownloading(true);
                try {
                  const { downloadTicketPdf } = await import('../utils/ticketPdf');
                  downloadTicketPdf({
                    trip,
                    qrDataUrl: qr,
                    legs: groupedLegs,
                    totalFare: total,
                  });
                  showToast('Ticket downloaded as PDF', 'success');
                } catch {
                  showToast('Could not create the PDF. Please try again.', 'error');
                } finally {
                  setDownloading(false);
                }
              }}
              style={{ width: '100%', marginTop: 8, fontSize: 15 }}
            >
              {downloading ? 'Preparing PDF…' : 'Download ticket as PDF'}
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

            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
              <button
                type="button"
                className="btn-outline"
                disabled={verifying}
                onClick={async () => {
                  setVerifying(true);
                  try {
                    let parsedHmac = trip.hmacSignature;
                    try {
                      const p = JSON.parse(qrPayload);
                      if (p && p.hmac) parsedHmac = p.hmac;
                    } catch {}
                    const res = await api.verifyTicket(trip.bookingId, parsedHmac);
                    setVerifyState(res);
                  } catch (e: any) {
                    setVerifyState({ valid: false, error: e?.message || 'Verification failed' });
                  } finally {
                    setVerifying(false);
                  }
                }}
                style={{ width: '100%' }}
              >
                {verifying ? 'Verifying…' : 'Verify QR (HMAC-SHA256)'}
              </button>

              {verifyState && (
                <div
                  role="status"
                  className={verifyState.valid ? 'status' : 'status error'}
                  style={{
                    width: '100%',
                    marginTop: 0,
                    background: verifyState.valid ? 'var(--teal-soft)' : undefined,
                    color: verifyState.valid ? 'var(--teal-dark)' : undefined,
                    fontWeight: 700,
                  }}
                >
                  {verifyState.valid
                    ? `✅ Valid signature · Verified at ${new Date(verifyState.verifiedAt || Date.now()).toLocaleTimeString()}`
                    : `❌ Invalid signature${verifyState.error ? ` (${verifyState.error})` : ''}`}
                </div>
              )}
            </div>

            {qrPayload && (
              <details style={{ marginTop: 12, textAlign: 'left' }}>
                <summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  QR payload (HMAC-SHA256)
                </summary>
                <pre
                  style={{
                    marginTop: 6,
                    padding: 8,
                    borderRadius: 8,
                    background: 'var(--bg)',
                    border: '1px solid var(--border)',
                    fontSize: 11,
                    overflowX: 'auto',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all',
                  }}
                >
                  {qrPayload}
                </pre>
              </details>
            )}
          </div>

          <div className="status warn" style={{ marginTop: 14, fontSize: 12.5 }}>
            <strong>Demo mode:</strong> Simulated rail pass for demonstration only.
          </div>
        </div>
      </div>
    </div>
  );
}
