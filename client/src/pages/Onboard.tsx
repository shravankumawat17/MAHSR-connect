import { useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import './travel.css';
import Alerts from '../components/Alerts';
import RouteMap from '../components/RouteMap';
import type { BookingLeg } from '../types/api';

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

export default function Onboard({ id, navigate }: { id: string; navigate: (to: string) => void }) {
  const {
    scenario,
    trip,
    tripEvents,
    refreshTrip,
    clock,
    setClock,
    demoState,
    demoActions,
    speak,
    stopSpeaking,
    speaking,
    ttsSupported,
    lastSpoken,
    lang,
    t,
  } = useApp();

  const [busy, setBusy] = useState(true);
  const [legIndex, setLegIndex] = useState(0);
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    setBusy(true);
    refreshTrip(id)
      .catch(() => {})
      .finally(() => setBusy(false));
  }, [id, refreshTrip]);

  const legs: BookingLeg[] = trip?.legs || [];
  const uniqueLegs = useMemo(() => {
    return legs.filter(
      (l, i, arr) =>
        arr.findIndex(
          (x) => x.serviceId === l.serviceId && x.dep === l.dep && x.arr === l.arr
        ) === i
    );
  }, [legs]);

  const firstLeg = uniqueLegs[0];
  const lastLeg = uniqueLegs[uniqueLegs.length - 1] || legs[legs.length - 1];
  const transferIndex = uniqueLegs.findIndex((leg) => leg.serviceId !== firstLeg?.serviceId);
  const connectingLeg = uniqueLegs[transferIndex];
  const delayMinutes = trip?.delayMinutes ?? demoState.delayMinutes ?? 0;
  const isConnecting = Boolean(connectingLeg);
  const nowMin = toMinutes(clock);
  const currentTrainLegs = isConnecting
    ? legIndex === 0 ? uniqueLegs.slice(0, transferIndex) : uniqueLegs.slice(transferIndex)
    : uniqueLegs;
  const activeLeg = currentTrainLegs.reduce<BookingLeg | undefined>((active, leg) => (
    leg.dep && nowMin >= toMinutes(addMinutes(leg.dep, delayMinutes)) ? leg : active
  ), currentTrainLegs[0]);
  const approaching = tripEvents.some((e) => e.type === 'destination_approaching');

  // Advance the train only when the connection departs.
  useEffect(() => {
    if (connectingLeg?.dep && legIndex === 0 && nowMin >= toMinutes(connectingLeg.dep)) {
      setLegIndex(1);
    }
  }, [connectingLeg, legIndex, nowMin]);

  const firstDep = firstLeg?.dep || '08:30';
  const finalBaseArr = lastLeg?.arr || '11:00';
  const finalEta = addMinutes(finalBaseArr, delayMinutes);

  const serviceSuratStop = scenario?.services
    .find((service) => service.id === firstLeg?.serviceId)?.stops
    .find((stop) => stop.station === 'SRT');
  const suratSegment = uniqueLegs.find((leg) => (leg.toStation || leg.to) === 'SRT');
  const origin = firstLeg?.fromStation || firstLeg?.from;
  const finalStop = lastLeg?.toStation || lastLeg?.to || 'ADI';
  const directViaSurat = !isConnecting && [origin, finalStop].includes('BSR')
    && [origin, finalStop].includes('ADI') && Boolean(suratSegment || serviceSuratStop);
  const suratTime = suratSegment?.arr || serviceSuratStop?.arr || serviceSuratStop?.dep || '09:40';
  const transferStop = connectingLeg?.fromStation || connectingLeg?.from || 'SRT';
  const beforeTransfer = isConnecting && legIndex === 0;
  const beforeSurat = directViaSurat && nowMin < toMinutes(addMinutes(suratTime, delayMinutes));

  const nextStopCode = beforeTransfer ? transferStop : beforeSurat ? 'SRT' : finalStop;
  const nextStopName = STOPS[nextStopCode] || nextStopCode;
  const nextStopScheduled = beforeTransfer
    ? uniqueLegs[transferIndex - 1]?.arr || suratTime
    : beforeSurat ? suratTime : finalBaseArr;
  const nextStopEta = addMinutes(nextStopScheduled, delayMinutes);

  // Onward connection / missed bus calculation
  const lastMile = scenario?.lastMile;
  const exitWalk = lastMile?.exitWalkMinutes ?? scenario?.arrival?.minutes ?? 4;
  const busRide = lastMile?.bus?.rideMinutes ?? 20;
  const busWalkHome = lastMile?.bus?.walkHomeMinutes ?? 5;
  const busDepartures = lastMile?.bus?.departures || ['11:06', '11:26', '11:46', '12:06'];
  const busName = lastMile?.bus?.name || 'Local A2';
  const busFare = lastMile?.bus?.fare ?? 30;

  const normalReachMin = toMinutes(finalBaseArr) + exitWalk;
  const delayedReachMin = toMinutes(finalEta) + exitWalk;
  const normalBusDep = busDepartures.find((d) => toMinutes(d) >= normalReachMin) || busDepartures[0];
  const actualBusDep =
    busDepartures.find((d) => toMinutes(d) >= delayedReachMin) ||
    busDepartures[busDepartures.length - 1];
  const missedBus = delayMinutes > 0 && actualBusDep !== normalBusDep;
  const homeEta = addMinutes(actualBusDep, busRide + busWalkHome);

  const simulateDelay = async () => {
    setActionBusy(true);
    try {
      await demoActions.addDelay(id, 5);
    } finally {
      setActionBusy(false);
    }
  };

  const simulateApproaching = async () => {
    setActionBusy(true);
    try {
      await api.demoEvent({
        tripId: id,
        type: 'destination_approaching',
        current: 'approaching',
        serviceTime: '10:55',
      });
      setClock('10:55');
      await refreshTrip(id);
    } finally {
      setActionBusy(false);
    }
  };

  const simulateArrival = async () => {
    setActionBusy(true);
    try {
      await demoActions.arriveAtDestination(id);
    } catch {
      // allow navigation
    } finally {
      setActionBusy(false);
    }
    navigate(`/arrival/${id}`);
  };

  const advanceConnection = () => {
    if (!connectingLeg || legIndex !== 0) return;
    setLegIndex(1);
    if (connectingLeg.dep) {
      setClock(connectingLeg.dep);
    }
  };

  const spokenSummary = useMemo(() => {
    const delayPart =
      delayMinutes > 0
        ? `Running ${delayMinutes} minutes late. Expected arrival at ${
            STOPS[lastLeg?.toStation || 'ADI'] || 'Ahmedabad'
          } is ${finalEta}.`
        : `On schedule. Expected arrival at ${
            STOPS[lastLeg?.toStation || 'ADI'] || 'Ahmedabad'
          } is ${finalEta}.`;
    const busPart = missedBus
      ? ` ${delayMinutes} minute rail delay means you will miss the ${normalBusDep} ${busName} bus. Next bus departs at ${actualBusDep}, home ETA ${homeEta}.`
      : ` Onward ${busName} bus departs at ${actualBusDep}, home ETA ${homeEta}.`;
    const approachPart = approaching ? ' Approaching Ahmedabad. Prepare for Exit 2, Bay B.' : '';
    return `On board ${activeLeg?.serviceId || 'H1'}, Coach ${activeLeg?.coach || 'C2'}, Seat ${
      activeLeg?.seat || '12A'
    }. Next stop ${nextStopName} at ${nextStopEta}. ${delayPart}${busPart}${approachPart}`;
  }, [
    delayMinutes,
    lastLeg,
    finalEta,
    missedBus,
    normalBusDep,
    busName,
    actualBusDep,
    homeEta,
    approaching,
    activeLeg,
    nextStopName,
    nextStopEta,
  ]);

  if (busy || !trip) {
    return (
      <div className="card">
        <div className="card-body empty">Loading onboard journey…</div>
      </div>
    );
  }

  const routeLegsForMap = uniqueLegs.map((l) => ({
    serviceId: l.serviceId,
    railType: l.serviceId.startsWith('R') ? ('regular' as const) : ('bullet' as const),
    from: l.fromStation || l.from || 'BSR',
    to: l.toStation || l.to || 'ADI',
    dep: l.dep || firstDep,
    arr: l.arr || finalBaseArr,
    fare: l.fare || 0,
  }));

  const mapProgress =
    nowMin <= toMinutes(firstDep)
      ? 0.28
      : undefined;

  const ob = trip?.onboardProgress;
  const speedKmh = ob?.speedKmh ?? (trip?.status === 'arrived' ? 0 : 300);
  const maxSpeedKmh = ob?.maxSpeedKmh ?? 320;
  const corridorLengthKm = ob?.corridorLengthKm ?? 508;
  const distanceTravelledKm = ob?.distanceTravelledKm ?? 0;
  const distanceRemainingKm = ob?.distanceRemainingKm ?? Math.max(0, corridorLengthKm - distanceTravelledKm);
  const stationTimeline = ob?.stationTimeline || [];

  return (
    <div className="travel-page">
      <section className="travel-section" aria-label="Onboard journey status">
        <div className="travel-sign">
          <div>
            <h1>
              {approaching
                ? 'Approaching Ahmedabad'
                : `${t('onboard.nextStop', { station: nextStopName })}: ${nextStopName}`}
            </h1>
            <p className="travel-sign-context">Train {activeLeg?.serviceId || 'H1'} · Simulated time {clock} IST</p>
            <p className="travel-sign-route tabular">
              Coach {activeLeg?.coach || 'C2'} · Seat {activeLeg?.seat || '12A'} · Destination{' '}
              {STOPS[lastLeg?.toStation || 'ADI'] || 'Ahmedabad'}
            </p>
          </div>
          <div className="travel-sign-readout tabular">
            <span>Expected at {nextStopName}</span>
            <strong>{nextStopEta} <small>IST</small></strong>
            <span className={delayMinutes > 0 ? 'travel-sign-delay' : undefined}>
              {delayMinutes > 0
                ? lang === 'en'
                  ? `Running ${delayMinutes} minutes late (scheduled ${nextStopScheduled})`
                  : `${t('onboard.runningLate', { min: delayMinutes, scheduled: nextStopScheduled })} (+${delayMinutes} min · ${nextStopScheduled})`
                : t('onboard.onSchedule')}
            </span>
          </div>
          <div className="travel-sign-actions">
            <button
              type="button"
              className={speaking ? 'btn' : 'btn-ghost'}
              onClick={() => (speaking ? stopSpeaking() : speak(spokenSummary))}
            >
              {speaking ? t('trip.stopReading') : t('trip.speak')}
            </button>
            <button
              type="button"
              className="btn-outline"
              onClick={() => navigate(`/ticket/${id}`)}
            >
              Ticket / QR
            </button>
          </div>
        </div>

        <div className="travel-body">
          {approaching && (
            <div className="call" role="status" style={{ marginTop: 0 }}>
              <strong>Destination approaching:</strong> Prepare to disembark at Ahmedabad and
              follow signs to <strong>{scenario?.arrival?.exit || 'Exit 2'}</strong>,{' '}
              <strong>{scenario?.arrival?.pickup || 'Bay B'}</strong>.
            </div>
          )}

          {isConnecting && (
            <div className="status" style={{ marginTop: 0, marginBottom: 16 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <strong>
                    Connecting trip · Train {legIndex + 1} of 2:
                  </strong>{' '}
                  {activeLeg?.serviceId} ({STOPS[activeLeg?.fromStation || 'BSR']} →{' '}
                  {STOPS[activeLeg?.toStation || 'SRT']}) · Coach {activeLeg?.coach} / Seat{' '}
                  {activeLeg?.seat}
                </div>
                {legIndex === 0 && (
                  <button type="button" className="btn" onClick={advanceConnection}>
                    Transfer at {STOPS[transferStop] || transferStop} → Board {connectingLeg?.serviceId}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="travel-columns travel-columns--onboard">
            <div className="travel-stack">
              {/* Speed & Distance Telemetry */}
              <section className="travel-panel travel-telemetry" aria-labelledby="travel-speed">
                <h2 id="travel-speed">Train progress</h2>
                <div className="speed-display">
                  <span className="value tabular">{Math.round(speedKmh)}</span>
                  <span className="unit">km/h</span>
                  <span className="max tabular">MAX {maxSpeedKmh}</span>
                </div>
                <div className="distance-display">
                  <div className="distance-meta tabular">
                    <strong>{distanceRemainingKm} km remaining</strong>
                    <span>of {corridorLengthKm} km corridor</span>
                  </div>
                  <progress
                    className="progress-bar"
                    value={distanceTravelledKm}
                    max={corridorLengthKm}
                    aria-label={`${distanceTravelledKm} of ${corridorLengthKm} km travelled`}
                  />
                </div>
              </section>

              <section className="travel-panel" aria-labelledby="travel-arrival-forecast">
                <h2 id="travel-arrival-forecast">Arrival forecast</h2>
                <div style={{ marginTop: 12 }}>
                  <div className="breakdown-row">
                    <span>Destination</span>
                    <strong>{STOPS[lastLeg?.toStation || 'ADI'] || 'Ahmedabad'}</strong>
                  </div>
                  <div className="breakdown-row">
                    <span>Scheduled arrival</span>
                    <span className="tabular">{finalBaseArr}</span>
                  </div>
                  <div className="breakdown-row">
                    <span>Estimated arrival</span>
                    <strong
                      className="tabular"
                      style={{ color: delayMinutes > 0 ? '#8a1f1f' : 'var(--text)' }}
                    >
                      {finalEta}
                    </strong>
                  </div>
                  <div className="breakdown-row" style={{ borderBottom: 'none' }}>
                    <span>Coach · Seat · Exit</span>
                    <strong className="tabular">
                      {activeLeg?.coach} · {activeLeg?.seat} · {scenario?.arrival?.exit || 'Exit 2'},{' '}
                      {scenario?.arrival?.pickup || 'Bay B'}
                    </strong>
                  </div>
                </div>
              </section>

              {/* Onward connection impact */}
              <div className="travel-panel">
                <h2>Onward connection</h2>
                {missedBus ? (
                  <div className="status warn" role="status" style={{ marginTop: 0 }}>
                    <strong>
                      {delayMinutes} min rail delay → missed {normalBusDep} {busName} → next bus{' '}
                      {actualBusDep}, home ETA {homeEta}.
                    </strong>
                  </div>
                ) : (
                  <p style={{ marginBottom: 6 }}>
                    Next reachable <strong>{busName}</strong> after {exitWalk} min exit walk:{' '}
                    <strong className="tabular">{actualBusDep}</strong> (₹{busFare}) · Home ETA{' '}
                    <strong className="tabular">{homeEta}</strong>.
                  </p>
                )}
              </div>

              {/* Simulation & progression controls */}
              <div className="travel-panel">
                <h2>Journey simulation</h2>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={simulateDelay}
                    disabled={actionBusy || delayMinutes > 0}
                  >
                    {delayMinutes > 0 ? '+5 min delay applied' : 'Simulate +5 min delay'}
                  </button>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={simulateApproaching}
                    disabled={actionBusy || approaching}
                  >
                    {approaching ? 'Approaching shown' : 'Destination approaching'}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={simulateArrival}
                    disabled={actionBusy}
                  >
                    {t('onboard.arriveBtn')}
                  </button>
                </div>
              </div>

              {/* Voice text fallback */}
              <div className="status" style={{ marginTop: 0 }} aria-live="polite">
                <strong>Voice / text guide:</strong> {lastSpoken || spokenSummary}
                {!ttsSupported && ' (Speech synthesis unavailable — text fallback active.)'}
              </div>
            </div>

            <div className="travel-stack">
              <div className="travel-panel">
                <h2>Live corridor position</h2>
                <RouteMap
                  legs={routeLegsForMap}
                  suratTime={suratTime}
                  delayMinutes={delayMinutes}
                  progress={mapProgress}
                  interactive={true}
                  showDeviceOption={true}
                />
              </div>

              {stationTimeline.length > 0 && (
                <div className="travel-panel">
                  <h2>Corridor stops</h2>
                  <div className="timeline" role="list" aria-label="Corridor station timeline">
                    {stationTimeline.map((stop) => (
                      <div key={stop.code} className={`timeline-stop ${stop.status}`} role="listitem">
                        <div className="dot" aria-hidden="true" />
                        <div className="info">
                          <strong>
                            {stop.name} <span className="timeline-code">({stop.code})</span>
                          </strong>
                          {(stop.arr || stop.dep) && (
                            <span className="tabular timeline-times">
                              {stop.arr || '—'} {stop.arr && stop.dep ? '–' : ''} {stop.dep || ''}
                            </span>
                          )}
                          {stop.status === 'current' && <span className="pulse">▶ NEXT</span>}
                        </div>
                        <div className="distance tabular">{stop.distanceFromStart} km</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <Alerts tripId={id} />
    </div>
  );
}
