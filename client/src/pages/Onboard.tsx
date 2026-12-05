import { useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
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

  const isConnecting = uniqueLegs.length > 1;
  const activeLeg = uniqueLegs[Math.min(legIndex, Math.max(0, uniqueLegs.length - 1))] || legs[0];
  const lastLeg = uniqueLegs[uniqueLegs.length - 1] || legs[legs.length - 1];

  const delayMinutes = trip?.delayMinutes ?? demoState.delayMinutes ?? 0;
  const approaching = tripEvents.some((e) => e.type === 'destination_approaching');

  // Auto-advance connecting leg if clock has passed leg 1 arrival / leg 2 departure
  useEffect(() => {
    if (isConnecting && legIndex === 0 && uniqueLegs[1]?.dep) {
      if (toMinutes(clock) >= toMinutes(uniqueLegs[1].dep)) {
        setLegIndex(1);
      }
    }
  }, [clock, isConnecting, legIndex, uniqueLegs]);

  const nowMin = toMinutes(clock);
  const firstDep = uniqueLegs[0]?.dep || '08:30';
  const finalBaseArr = lastLeg?.arr || '11:00';
  const finalEta = addMinutes(finalBaseArr, delayMinutes);

  // Determine next stop & ETA
  const suratTime =
    uniqueLegs.length === 1 && activeLeg?.serviceId === 'H1'
      ? '09:40'
      : uniqueLegs[0]?.arr || '09:40';
  const beforeSurat =
    (isConnecting && legIndex === 0) ||
    (!isConnecting && activeLeg?.serviceId === 'H1' && nowMin < toMinutes(addMinutes(suratTime, delayMinutes)));

  const nextStopCode = beforeSurat ? 'SRT' : lastLeg?.toStation || 'ADI';
  const nextStopName = STOPS[nextStopCode] || nextStopCode;
  const nextStopScheduled = beforeSurat ? suratTime : finalBaseArr;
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

  const advanceSuratLeg = () => {
    if (!isConnecting || legIndex >= uniqueLegs.length - 1) return;
    setLegIndex(1);
    if (uniqueLegs[1]?.dep) {
      setClock(uniqueLegs[1].dep);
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section className="card" aria-label="Onboard journey status">
        <div className="section">
          <div>
            <div className="eyebrow">
              Journey mode · {activeLeg?.serviceId || 'H1'} · Simulated time {clock}
            </div>
            <h1 style={{ marginBottom: 4 }}>
              {approaching
                ? 'Approaching Ahmedabad'
                : `${t('onboard.nextStop', { station: nextStopName })}: ${nextStopName}`}
            </h1>
            <p className="route tabular">
              Coach {activeLeg?.coach || 'C2'} · Seat {activeLeg?.seat || '12A'} · Destination{' '}
              {STOPS[lastLeg?.toStation || 'ADI'] || 'Ahmedabad'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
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

        <div className="card-body">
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
                    Connecting trip · Leg {legIndex + 1} of {uniqueLegs.length}:
                  </strong>{' '}
                  {activeLeg?.serviceId} ({STOPS[activeLeg?.fromStation || 'BSR']} →{' '}
                  {STOPS[activeLeg?.toStation || 'SRT']}) · Coach {activeLeg?.coach} / Seat{' '}
                  {activeLeg?.seat}
                </div>
                {legIndex === 0 && (
                  <button type="button" className="btn" onClick={advanceSuratLeg}>
                    Transfer at Surat → Board {uniqueLegs[1]?.serviceId}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="grid" style={{ margin: 0 }}>
            {/* Left column: Speed, Distance, Next stop, ETA, Onward connection, Controls */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
              {/* Speed & Distance Telemetry */}
              <div className="breakdown telemetry-card" style={{ marginBottom: 0 }}>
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
              </div>

              <div className="breakdown" style={{ marginBottom: 0 }}>
                <div className="eyebrow">Expected at {nextStopName}</div>
                <div
                  className="big tabular"
                  style={{ color: delayMinutes > 0 ? '#8a1f1f' : 'var(--text)' }}
                >
                  {nextStopEta}
                </div>
                <p style={{ fontWeight: 600, color: delayMinutes > 0 ? '#8a1f1f' : 'var(--teal-dark)' }}>
                  {delayMinutes > 0
                    ? lang === 'en'
                      ? `Running ${delayMinutes} minutes late (scheduled ${nextStopScheduled})`
                      : `${t('onboard.runningLate', { min: delayMinutes, scheduled: nextStopScheduled })} (+${delayMinutes} min · ${nextStopScheduled})`
                    : t('onboard.onSchedule')}
                </p>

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
              </div>

              {/* Onward connection impact */}
              <div className="breakdown" style={{ marginBottom: 0 }}>
                <div className="eyebrow">Onward connection · {busName}</div>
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
              <div className="breakdown" style={{ marginBottom: 0 }}>
                <div className="eyebrow">Journey controls</div>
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

            {/* Right column: Animated RouteMap + 12-Station Vertical Timeline */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
              <div className="breakdown" style={{ marginBottom: 0 }}>
                <div className="eyebrow">Live corridor position</div>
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
                <div className="breakdown" style={{ marginBottom: 0 }}>
                  <div className="eyebrow">12-station corridor timeline</div>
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
