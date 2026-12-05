import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import Alerts from '../components/Alerts';

const STOPS: Record<string, string> = {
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

function toMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return 0;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function addMinutes(hhmm: string, mins: number): string {
  if (!mins) return hhmm;
  let t = toMinutes(hhmm) + mins;
  while (t < 0) t += 1440;
  t = t % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export default function Arrival({ id, navigate }: { id: string; navigate: (to: string) => void }) {
  const {
    scenario,
    trip,
    refreshTrip,
    demoState,
    speak,
    stopSpeaking,
    speaking,
    ttsSupported,
    lastSpoken,
    lang,
    t,
  } = useApp();

  const [busy, setBusy] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setBusy(true);
    refreshTrip(id)
      .catch(() => {})
      .finally(() => setBusy(false));
  }, [id, refreshTrip]);

  const legs = trip?.legs || [];
  const last = legs[legs.length - 1];
  const destinationName = STOPS[last?.toStation || 'ADI'] || 'Ahmedabad';

  const arrInfo = scenario?.arrival || { exit: 'Exit 2', pickup: 'Bay B', minutes: 4 };
  const lastMile = scenario?.lastMile;
  const exitLabel = arrInfo.exit || 'Exit 2';
  const pickupBay = arrInfo.pickup || 'Bay B';
  const exitWalk = lastMile?.exitWalkMinutes ?? arrInfo.minutes ?? 4;
  const pickupPoint = `${destinationName} ${exitLabel}, ${pickupBay}`;

  const delayMinutes = trip?.delayMinutes ?? demoState.delayMinutes ?? 0;
  const baseArr = last?.arr || '11:00';
  const actualArr = addMinutes(baseArr, delayMinutes);

  const busName = lastMile?.bus?.name || 'Local A2';
  const busFare = lastMile?.bus?.fare ?? 30;
  const busRide = lastMile?.bus?.rideMinutes ?? 20;
  const busWalkHome = lastMile?.bus?.walkHomeMinutes ?? 5;
  const busDepartures = lastMile?.bus?.departures || ['11:06', '11:26', '11:46', '12:06'];

  const normalReachMin = toMinutes(baseArr) + exitWalk;
  const actualReachMin = toMinutes(actualArr) + exitWalk;
  const normalBusDep = busDepartures.find((d) => toMinutes(d) >= normalReachMin) || busDepartures[0];
  const actualBusDep =
    busDepartures.find((d) => toMinutes(d) >= actualReachMin) ||
    busDepartures[busDepartures.length - 1];
  const missedBus = delayMinutes > 0 && actualBusDep !== normalBusDep;
  const homeEta = addMinutes(actualBusDep, busRide + busWalkHome);

  const cabUrl = lastMile?.cab?.externalUrl || 'https://www.rapido.bike/';
  const cabFare = lastMile?.cab?.estimatedFare ?? 180;
  const cabPickupMin = lastMile?.cab?.pickupMinutes ?? 5;
  const cabDriveMin = lastMile?.cab?.driveMinutes ?? 18;

  const spokenText = useMemo(() => {
    const busSentence = missedBus
      ? `${delayMinutes} minute rail delay means you missed the ${normalBusDep} ${busName} bus. Next bus departs at ${actualBusDep}, home ETA ${homeEta}.`
      : `Next ${busName} bus departs at ${actualBusDep} from ${pickupBay}, fare ${busFare} rupees, home ETA ${homeEta}.`;
    return `You have arrived at ${destinationName}. Follow signs to ${exitLabel}, ${pickupBay}, about a ${exitWalk} minute walk. ${busSentence} Or copy pickup point ${pickupPoint} for a cab.`;
  }, [
    missedBus,
    delayMinutes,
    normalBusDep,
    busName,
    actualBusDep,
    homeEta,
    pickupBay,
    busFare,
    destinationName,
    exitLabel,
    exitWalk,
    pickupPoint,
  ]);

  const copyPickup = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(pickupPoint);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(true);
    }
  };

  const finishTrip = () => {
    try {
      sessionStorage.removeItem('mahsr_stage');
    } catch {
      // ignore
    }
    navigate('/');
  };

  if (busy) {
    return (
      <div className="card">
        <div className="card-body empty">Loading arrival details…</div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section className="card" aria-label="Arrival and onward travel">
        <div className="section">
          <div>
            <div className="eyebrow">
              {t('arrival.title', { exit: exitLabel, bay: pickupBay })} · {destinationName} · {actualArr}
              {delayMinutes > 0 ? ` (+${delayMinutes} min)` : ''}
            </div>
            <h1 style={{ marginBottom: 4 }}>
              {exitLabel} · {pickupBay}
            </h1>
            <p className="route">
              {lang === 'en'
                ? `${exitWalk}-minute exit walk to pickup bay · Final destination: ${lastMile?.to || 'Sample home, Ahmedabad'}`
                : `${t('arrival.exitWalk', { min: exitWalk })} (${exitWalk} min) · ${lastMile?.to || 'Sample home, Ahmedabad'}`}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={speaking ? 'btn' : 'btn-ghost'}
              onClick={() => (speaking ? stopSpeaking() : speak(spokenText))}
            >
              {speaking ? t('trip.stopReading') : t('trip.speak')}
            </button>
            <button
              type="button"
              className="btn-outline"
              onClick={() => navigate(`/ticket/${id}`)}
            >
              Reopen ticket / QR
            </button>
          </div>
        </div>

        <div className="card-body">
          {missedBus && (
            <div className="status warn" role="status" style={{ marginTop: 0, marginBottom: 16 }}>
              <strong>
                {delayMinutes} min rail delay → missed {normalBusDep} {busName} → next bus{' '}
                {actualBusDep}, home ETA {homeEta}.
              </strong>
            </div>
          )}

          <div className="grid" style={{ margin: 0 }}>
            {/* Onward public bus */}
            <div className="breakdown" style={{ marginBottom: 0 }}>
              <div className="eyebrow">Onward public bus</div>
              <h2 style={{ marginBottom: 6 }}>
                {busName} · Departs <span className="tabular">{actualBusDep}</span>
              </h2>
              <div className="breakdown-row">
                <span>Pickup bay</span>
                <strong>
                  {exitLabel}, {pickupBay} ({exitWalk} min walk)
                </strong>
              </div>
              <div className="breakdown-row">
                <span>Bus fare (paid separately)</span>
                <strong className="tabular">₹{busFare}</strong>
              </div>
              <div className="breakdown-row">
                <span>Ride + walk home</span>
                <span className="tabular">
                  {busRide} min ride + {busWalkHome} min walk
                </span>
              </div>
              <div className="breakdown-row total">
                <span>Estimated home arrival</span>
                <span className="tabular">{homeEta}</span>
              </div>
            </div>

            {/* Cab handoff */}
            <div className="breakdown" style={{ marginBottom: 0 }}>
              <div className="eyebrow">Cab handoff (external)</div>
              <h2 style={{ marginBottom: 6 }}>{t('arrival.openRapido')}</h2>
              <p style={{ marginBottom: 12 }}>
                Estimated fare <strong className="tabular">~₹{cabFare}</strong> ·{' '}
                {cabPickupMin} min pickup + {cabDriveMin} min drive. External fare is not added to
                your rail payment.
              </p>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  background: 'var(--bg)',
                  marginBottom: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>
                    Copyable pickup point
                  </div>
                  <div style={{ fontWeight: 700 }}>{pickupPoint}</div>
                </div>
                <button type="button" className="btn-outline" onClick={copyPickup}>
                  {copied ? 'Copied' : t('arrival.copyPickup')}
                </button>
              </div>

              <a
                href={cabUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-outline"
                style={{ width: '100%' }}
              >
                {t('arrival.openRapido')} ↗
              </a>
              <p style={{ fontSize: 12.5, marginTop: 8 }}>
                External link only — no cab availability or ride confirmation is claimed.
              </p>
            </div>
          </div>

          {/* Voice text fallback */}
          <div className="status" style={{ marginTop: 16 }} aria-live="polite">
            <strong>Voice / text guide:</strong> {lastSpoken || spokenText}
            {!ttsSupported && ' (Speech synthesis unavailable — text fallback active.)'}
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              marginTop: 20,
            }}
          >
            <button type="button" className="btn" onClick={finishTrip}>
              {t('arrival.imHome')}
            </button>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              All operations simulated. No real messages or bookings are sent.
            </span>
          </div>
        </div>
      </section>

      <Alerts tripId={id} />
    </div>
  );
}
