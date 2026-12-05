import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import './travel.css';
import Alerts from '../components/Alerts';
import RouteMap from '../components/RouteMap';
import { getBookingStops } from '../utils/pickup';
import type { BookingLeg, Scenario } from '../types/api';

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

function dijkstraStation(
  scenario: Scenario | null,
  start: string,
  goal: string,
  stepFree: boolean,
  liftClosed: boolean
): { dist: number; path: string[] } {
  if (!scenario?.stationMap?.nodes || !scenario?.stationMap?.edges) {
    return { dist: 10, path: ['east', 'security', 'lift', 'concourse', 'g2', goal] };
  }
  const nodes = scenario.stationMap.nodes as Record<string, [number, number]>;
  const edges = scenario.stationMap.edges as [string, string, number, boolean][];
  const adj: Record<string, Array<{ to: string; min: number }>> = {};
  for (const n of Object.keys(nodes)) adj[n] = [];
  for (const [f, t, min, sf] of edges) {
    if (stepFree && !sf) continue;
    if (liftClosed && (f === 'lift' || t === 'lift')) continue;
    if (adj[f] && adj[t]) {
      adj[f].push({ to: t, min });
      adj[t].push({ to: f, min });
    }
  }
  const dist: Record<string, number> = {};
  const prev: Record<string, string> = {};
  for (const n of Object.keys(adj)) dist[n] = Infinity;
  if (!(start in dist) || !(goal in dist)) return { dist: Infinity, path: [] };
  dist[start] = 0;
  const pq: Array<{ n: string; d: number }> = [{ n: start, d: 0 }];
  while (pq.length > 0) {
    pq.sort((a, b) => a.d - b.d);
    const cur = pq.shift()!;
    if (cur.d > dist[cur.n]) continue;
    if (cur.n === goal) break;
    for (const nb of adj[cur.n]) {
      const nd = cur.d + nb.min;
      if (nd < dist[nb.to]) {
        dist[nb.to] = nd;
        prev[nb.to] = cur.n;
        pq.push({ n: nb.to, d: nd });
      }
    }
  }
  if (dist[goal] === Infinity) return { dist: Infinity, path: [] };
  const path: string[] = [];
  let cur = goal;
  while (cur !== start) {
    path.push(cur);
    cur = prev[cur];
    if (!cur) return { dist: Infinity, path: [] };
  }
  path.push(start);
  path.reverse();
  return { dist: dist[goal], path };
}

export default function MyTrip({ id, navigate }: { id?: string; navigate: (to: string) => void }) {
  const {
    scenario,
    activeTripId,
    trip,
    tripEvents,
    refreshTrip,
    clock,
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
  const [error, setError] = useState('');
  const [reverseOrder, setReverseOrder] = useState(false);
  const [acceptedAlt, setAcceptedAlt] = useState<string | null>(null);

  const resolvedTripId = useMemo(() => {
    if (id && id !== 'new') return id;
    if (activeTripId) return activeTripId;
    return null;
  }, [id, activeTripId]);

  const pickupPlan = useMemo(() => getBookingStops(resolvedTripId), [resolvedTripId]);

  useEffect(() => {
    if (!resolvedTripId) {
      setBusy(false);
      return;
    }
    setBusy(true);
    setError('');
    refreshTrip(resolvedTripId)
      .then(() => setBusy(false))
      .catch((e: any) => {
        setError(e?.message || 'Trip not found');
        setBusy(false);
      });
  }, [resolvedTripId, refreshTrip]);

  const legs: BookingLeg[] = trip?.legs || [];
  const uniqueLegs = useMemo(() => {
    return legs.filter(
      (l, i, arr) =>
        arr.findIndex(
          (x) => x.serviceId === l.serviceId && x.dep === l.dep && x.arr === l.arr
        ) === i
    );
  }, [legs]);

  const first = uniqueLegs[0] || legs[0];
  const last = uniqueLegs[uniqueLegs.length - 1] || legs[legs.length - 1];

  const platform = trip?.platform ?? demoState.platform ?? scenario?.initialPlatform ?? 1;
  const previousPlatform =
    trip?.previousPlatform !== undefined ? trip.previousPlatform : demoState.previousPlatform;
  const delayMinutes = trip?.delayMinutes ?? demoState.delayMinutes ?? 0;
  const liftClosed = Boolean(trip?.liftClosed ?? demoState.liftClosed);
  const connectionUnavailable = Boolean(
    trip?.connectionUnavailable ?? demoState.connectionUnavailable
  );

  const formation = scenario?.formation || ['C1', 'C2', 'C3', 'C4'];
  const cars = reverseOrder ? [...formation].reverse() : formation;
  const zoneOrder = scenario?.platformZoneOrder?.[String(platform)] ||
    (platform === 2 ? ['A', 'B', 'C', 'D'] : ['C', 'D', 'E', 'F']);
  const bookedCoach = first?.coach || 'C2';
  const bookedSeat = first?.seat || '12A';
  const coachIdx = cars.indexOf(bookedCoach);
  const zone = coachIdx >= 0 ? zoneOrder[coachIdx] : trip?.zone || 'D';

  // Determine trip phase
  const hasBoardingEvent = tripEvents.some(
    (e) => e.type === 'boarding' || e.type === 'platform_change'
  );
  const hasBoardedEvent = tripEvents.some((e) => e.type === 'board');
  const hasArrivedEvent = tripEvents.some((e) => e.type === 'arrive' || e.type === 'arrival');
  const nowMin = toMinutes(clock);

  const phase: 'home' | 'station' | 'onboard' | 'arrival' =
    trip?.status === 'arrived' || hasArrivedEvent
      ? 'arrival'
      : trip?.status === 'boarded' || hasBoardedEvent
      ? 'onboard'
      : hasBoardingEvent || nowMin >= toMinutes('08:05') || trip?.status === 'at station'
      ? 'station'
      : 'home';

  // Station walk time & margin
  const boardingCloses = scenario?.boardingCloses || '08:25';
  const stationWalk = useMemo(
    () => dijkstraStation(scenario, 'east', `p${platform}${zone}`, true, liftClosed),
    [scenario, platform, zone, liftClosed]
  );
  const walkMins = Number.isFinite(stationWalk.dist) ? Math.round(stationWalk.dist) : 10;
  const marginMins = Math.max(0, toMinutes(boardingCloses) - (nowMin + walkMins));

  // First-mile feeder calculation
  const firstMile = scenario?.firstMile;
  const busWalk = firstMile?.bus?.walkMinutes ?? 6;
  const busBuffer = firstMile?.bus?.bufferMinutes ?? 2;
  const busDepartArrive = firstMile?.bus?.departArrive || [
    ['07:43', '07:58'],
    ['07:57', '08:12'],
    ['08:07', '08:22'],
  ];
  const recommendedBus =
    busDepartArrive.find(
      ([dep, arr]) =>
        toMinutes(dep) - busWalk >= nowMin && toMinutes(arr) <= toMinutes(boardingCloses)
    ) ||
    busDepartArrive.find(([, arr]) => toMinutes(arr) <= toMinutes(boardingCloses)) ||
    busDepartArrive[1];
  const earlierBus = busDepartArrive[0];
  const leaveByTime = recommendedBus ? addMinutes(recommendedBus[0], -busWalk) : '07:51';

  // Last-mile bus replacement calculation
  const lastMile = scenario?.lastMile;
  const baseArr = last?.arr || '11:00';
  const delayedArr = addMinutes(baseArr, delayMinutes);
  const exitWalk = lastMile?.exitWalkMinutes ?? scenario?.arrival?.minutes ?? 4;
  const busRide = lastMile?.bus?.rideMinutes ?? 20;
  const busWalkHome = lastMile?.bus?.walkHomeMinutes ?? 5;
  const busDepartures = lastMile?.bus?.departures || ['11:06', '11:26', '11:46'];

  const normalReachTime = toMinutes(baseArr) + exitWalk;
  const actualReachTime = toMinutes(delayedArr) + exitWalk;
  const normalBusDep =
    busDepartures.find((d) => toMinutes(d) >= normalReachTime) || busDepartures[0];
  const actualBusDep =
    busDepartures.find((d) => toMinutes(d) >= actualReachTime) ||
    busDepartures[busDepartures.length - 1];
  const missedBus = delayMinutes > 0 && actualBusDep !== normalBusDep;
  const homeEta = addMinutes(actualBusDep, busRide + busWalkHome);

  // Spoken instruction text
  const currentInstruction = useMemo(() => {
    if (phase === 'home') {
      return `Leave home by ${leaveByTime} for ${firstMile?.bus?.name || 'Local B1'} at ${
        recommendedBus?.[0] || '07:57'
      }, arriving Boisar East entrance at ${
        recommendedBus?.[1] || '08:12'
      }. Walk ${busWalk} minutes to the bus stop. Boarding closes at ${boardingCloses}.`;
    }
    if (phase === 'station') {
      const platChange =
        previousPlatform && previousPlatform !== platform
          ? `Platform changed from ${previousPlatform} to ${platform}. `
          : '';
      if (liftClosed) {
        return `${platChange}Platform ${platform}, Zone ${zone} for Coach ${bookedCoach}, Seat ${bookedSeat}. Station lift is closed; use stairs or ask at the Help Desk for assistance.`;
      }
      return `${platChange}Platform ${platform}, Zone ${zone}. Take the lift to Gate ${platform} for Coach ${bookedCoach}, Seat ${bookedSeat}. ${walkMins} minute walk, ${marginMins} minutes spare before ${boardingCloses}.`;
    }
    if (phase === 'onboard') {
      const nextStop =
        nowMin < toMinutes(first?.arr || '09:40') && uniqueLegs.length === 1 && first?.serviceId === 'H1'
          ? 'Surat'
          : STOPS[last?.toStation || 'ADI'] || 'Ahmedabad';
      const delayPart =
        delayMinutes > 0
          ? ` Running ${delayMinutes} minutes late. Expected arrival ${delayedArr}.`
          : ` On schedule, arriving ${delayedArr}.`;
      const busPart = missedBus
        ? ` ${delayMinutes} minute rail delay means you will miss the ${normalBusDep} ${
            lastMile?.bus?.name || 'Local A2'
          } bus; next bus is ${actualBusDep}, home ETA ${homeEta}.`
        : '';
      return `You are on board Coach ${bookedCoach}, Seat ${bookedSeat}. Next stop ${nextStop}.${delayPart}${busPart}`;
    }
    return `Arrived at ${STOPS[last?.toStation || 'ADI'] || 'Ahmedabad'}. Follow signs to ${
      scenario?.arrival?.exit || 'Exit 2'
    }, ${scenario?.arrival?.pickup || 'Bay B'} (${exitWalk} minute walk). Next ${
      lastMile?.bus?.name || 'Local A2'
    } bus departs at ${actualBusDep}, home ETA ${homeEta}.`;
  }, [
    phase,
    leaveByTime,
    firstMile,
    recommendedBus,
    busWalk,
    boardingCloses,
    previousPlatform,
    platform,
    zone,
    bookedCoach,
    bookedSeat,
    liftClosed,
    walkMins,
    marginMins,
    nowMin,
    first,
    uniqueLegs.length,
    last,
    delayMinutes,
    delayedArr,
    missedBus,
    normalBusDep,
    lastMile,
    actualBusDep,
    homeEta,
    scenario,
    exitWalk,
  ]);

  if (busy) {
    return (
      <div className="card">
        <div className="card-body empty">Loading your trip…</div>
      </div>
    );
  }

  if (!resolvedTripId) {
    return (
      <section className="travel-panel travel-empty" aria-labelledby="no-trip">
        <h1 id="no-trip">No active trip yet</h1>
        <div>
          <p style={{ marginBottom: 18 }}>
            Find a train and book a seat to see live platform, coach, and onward guidance here.
          </p>
          <div className="travel-cluster">
            <button className="btn" onClick={() => navigate('/search')}>
              Find a train
            </button>
            <button className="btn-outline" onClick={() => navigate('/plan')}>
              Help me plan
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (error || !trip) {
    return (
      <div className="card">
        <div className="card-body empty">
          <h3>Could not load trip</h3>
          <p style={{ color: '#8a1f1f', marginBottom: 16 }}>{error || 'Trip not found'}</p>
          <button className="btn" onClick={() => navigate('/search')}>
            Find a train
          </button>
        </div>
      </div>
    );
  }

  const routeLegsForMap = uniqueLegs.map((l) => ({
    serviceId: l.serviceId,
    railType: /^[RL]/.test(l.serviceId) ? ('regular' as const) : ('bullet' as const),
    from: l.fromStation || l.from || 'BSR',
    to: l.toStation || l.to || 'ADI',
    dep: l.dep || '08:30',
    arr: l.arr || '11:00',
    fare: l.fare || 0,
  }));

  const stageLabel =
    phase === 'home'
      ? 'At home · Pre-departure'
      : phase === 'station'
      ? 'At Boisar station · Boarding'
      : phase === 'onboard'
      ? 'On board'
      : 'Arrived at Ahmedabad';

  return (
    <div className="travel-page">
      <ol className="travel-stages" aria-label="Journey stages">
        {([
          ['home', 'To the station'],
          ['station', 'Boarding'],
          ['onboard', 'On board'],
          ['arrival', 'Arrival'],
        ] as const).map(([key, label]) => (
          <li key={key} aria-current={key === phase ? 'step' : undefined}>{label}</li>
        ))}
      </ol>
      <section className="travel-section" aria-label="Current journey instruction">
        <div className="travel-sign">
          <div>
            <h1>
              {phase === 'home' && `Leave by ${leaveByTime}`}
              {phase === 'station' &&
                (lang === 'en'
                  ? `Platform ${platform} · Zone ${zone}`
                  : `${t('trip.platformZone', { platform, zone })} (${platform} · ${zone})`)}
              {phase === 'onboard' &&
                `Next stop: ${
                  uniqueLegs.length === 1 &&
                  first?.serviceId === 'H1' &&
                  nowMin < toMinutes('09:40')
                    ? 'Surat'
                    : STOPS[last?.toStation || 'ADI'] || 'Ahmedabad'
                }`}
              {phase === 'arrival' &&
                `${scenario?.arrival?.exit || 'Exit 2'} · ${
                  scenario?.arrival?.pickup || 'Bay B'
                }`}
            </h1>
            <p className="travel-sign-context">{stageLabel} · {trip.date} · Sample journey</p>
            <p className="travel-sign-route tabular">
              {uniqueLegs.map((l) => `${l.serviceId} (${STOPS[l.fromStation || 'BSR'] || l.fromStation} ${l.dep} → ${STOPS[l.toStation || 'ADI'] || l.toStation} ${l.arr})`).join(' · ')}
            </p>
          </div>
          <div className="travel-sign-actions">
            {phase === 'onboard' && (
              <button type="button" className="btn" onClick={() => navigate(`/onboard/${resolvedTripId}`)}>
                Open Onboard view
              </button>
            )}
            {phase === 'arrival' && (
              <button type="button" className="btn" onClick={() => navigate(`/arrival/${resolvedTripId}`)}>
                Open Arrival &amp; onward
              </button>
            )}
            <button
              type="button"
              className={phase === 'home' || phase === 'station' ? 'btn' : 'btn-outline'}
              onClick={() => navigate(`/station/${resolvedTripId}`)}
            >
              {t('trip.stationMapBtn')}
            </button>
            <button type="button" className="btn-outline" onClick={() => navigate(`/ticket/${resolvedTripId}`)}>
              {t('trip.openTicketBtn')}
            </button>
            <button
              type="button"
              className={speaking ? 'btn' : 'btn-ghost'}
              onClick={() => (speaking ? stopSpeaking() : speak(currentInstruction))}
            >
              {speaking ? t('trip.stopReading') : t('trip.speak')}
            </button>
          </div>
        </div>

        <div className="travel-body">
          {/* Superseded Platform Banner */}
          {previousPlatform != null && previousPlatform !== platform && (
            <div className="status warn" role="status" style={{ marginTop: 0, marginBottom: 16 }}>
              <strong>Platform changed:</strong>{' '}
              <span style={{ textDecoration: 'line-through', opacity: 0.75 }}>
                {lang === 'en'
                  ? `Platform ${previousPlatform} (superseded)`
                  : `${t('trip.superseded', { prev: previousPlatform })} (${previousPlatform})`}
              </span>{' '}
              →{' '}
              <strong>
                {lang === 'en'
                  ? `Platform ${platform} · Zone ${zone}`
                  : `${t('trip.platformZone', { platform, zone })} (${platform} · ${zone})`}
              </strong>
              . Old directions are no longer current.
            </div>
          )}

          {/* Pickup and drop-off plan chosen at booking */}
          {pickupPlan && (
            <div className="travel-panel" style={{ marginBottom: 16 }} aria-labelledby="trip-stops-title">
              <h2 id="trip-stops-title">Pickup and drop-off</h2>
              <div className="breakdown" style={{ marginTop: 8 }}>
                <div className="breakdown-row">
                  <span>Pickup · to {STOPS[first?.fromStation || 'BSR'] || first?.fromStation}</span>
                  <strong>{pickupPlan.pickup || 'Not set'}</strong>
                </div>
                <div className="breakdown-row">
                  <span>Drop-off · from {STOPS[last?.toStation || 'ADI'] || last?.toStation}</span>
                  <strong>{pickupPlan.dropoff || 'Not set'}</strong>
                </div>
                {pickupPlan.scheduleEnabled && pickupPlan.pickupTime && (
                  <div className="breakdown-row" style={{ borderBottom: 'none' }}>
                    <span>Scheduled pickup (demo)</span>
                    <strong className="tabular">{pickupPlan.pickupTime}</strong>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Phase-specific primary guidance */}
          {phase === 'home' && (
            <div className="travel-columns travel-columns--trip">
              <div className="breakdown" style={{ marginBottom: 0 }}>
                <h2>
                  {firstMile?.bus?.name || 'Local B1'} at {recommendedBus?.[0] || '07:57'}
                </h2>
                <p className="travel-subheading">Feeder to Boisar station</p>
                <p style={{ marginBottom: 12 }}>
                  Walk {busWalk} min to stop ({busBuffer} min buffer) · Arrives East entrance{' '}
                  <strong className="tabular">{recommendedBus?.[1] || '08:12'}</strong> · Fare{' '}
                  <strong className="tabular">₹{firstMile?.bus?.fare ?? 20}</strong>
                </p>
                <div className="call" style={{ margin: 0 }}>
                  Boarding closes at <span className="tabular">{boardingCloses}</span>. Leave home by{' '}
                  <span className="tabular">{leaveByTime}</span>.
                </div>
              </div>

              <div className="breakdown" style={{ marginBottom: 0 }}>
                <h2>Other ways to the station</h2>
                <div className="breakdown-row">
                  <span>Earlier feeder ({firstMile?.bus?.name || 'Local B1'})</span>
                  <span className="tabular">
                    {earlierBus?.[0] || '07:43'} → {earlierBus?.[1] || '07:58'} (leave{' '}
                    {addMinutes(earlierBus?.[0] || '07:43', -busWalk)})
                  </span>
                </div>
                <div className="breakdown-row" style={{ borderBottom: 'none' }}>
                  <span>
                    Cab estimate (~₹{firstMile?.cab?.estimatedFare ?? 130} ·{' '}
                    {firstMile?.cab?.pickupMinutes ?? 5} min pickup +{' '}
                    {firstMile?.cab?.driveMinutes ?? 15} min drive)
                  </span>
                  <a
                    href={lastMile?.cab?.externalUrl || 'https://www.rapido.bike/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-outline"
                    style={{ padding: '4px 12px', fontSize: 13 }}
                  >
                    Open Rapido (external)
                  </a>
                </div>
                <p style={{ fontSize: 12.5, marginTop: 8 }}>
                  External link only — no cab availability or booking confirmation claimed.
                </p>
              </div>
            </div>
          )}

          {phase === 'station' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="travel-columns travel-columns--trip">
                <div className="breakdown" style={{ marginBottom: 0 }}>
                  <div className="eyebrow">Step-free station route</div>
                  {liftClosed ? (
                    <div className="status error" role="alert" style={{ marginTop: 0 }}>
                      <strong>Assistance required:</strong> Station lift is closed. No step-free
                      route remains — use stairs or ask at the Help Desk near Security.
                    </div>
                  ) : (
                    <>
                      <h2 style={{ marginBottom: 6 }}>
                        {lang === 'en'
                          ? `Take the lift to Gate ${platform}`
                          : `${t('trip.takeLift', { gate: platform })} · ${platform}`}
                      </h2>
                      <p className="tabular" style={{ fontWeight: 700, color: 'var(--teal-dark)' }}>
                        {lang === 'en'
                          ? `${walkMins} min walk · ${marginMins} min spare before ${boardingCloses}`
                          : `${t('trip.walkSpare', { walk: walkMins, spare: marginMins })} (${walkMins} / ${marginMins} min · ${boardingCloses})`}
                      </p>
                    </>
                  )}
                  <div style={{ marginTop: 12, fontSize: 14 }}>
                    <strong>Ticket:</strong> Coach {bookedCoach} · Seat {bookedSeat} ·{' '}
                    {first?.serviceId}
                  </div>
                </div>

                <div className="breakdown" style={{ marginBottom: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div className="eyebrow" style={{ marginBottom: 0 }}>
                      Coach formation · Platform {platform}
                    </div>
                    <button
                      type="button"
                      className="btn-outline"
                      style={{ padding: '4px 10px', fontSize: 12.5 }}
                      onClick={() => setReverseOrder((r) => !r)}
                    >
                      {reverseOrder ? 'Standard coach order' : 'Reverse coach order'}
                    </button>
                  </div>
                  <div className="strip" aria-label="Coach positions by platform zone">
                    {cars.map((c, idx) => {
                      const z = zoneOrder[idx] || '?';
                      const active = c === bookedCoach;
                      return (
                        <div
                          key={c}
                          className={`zone ${active ? 'active' : ''}`}
                          aria-current={active ? 'true' : undefined}
                        >
                          <div>{c}</div>
                          <b className="tabular">{z}</b>
                        </div>
                      );
                    })}
                  </div>
                  <p style={{ fontSize: 13 }}>
                    Your booked coach <strong>{bookedCoach}</strong> boards at{' '}
                    <strong>Zone {zone}</strong>.
                  </p>
                </div>
              </div>
            </div>
          )}

          {(phase === 'onboard' || phase === 'arrival') && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="breakdown" style={{ marginBottom: 0 }}>
                <div className="breakdown-row">
                  <span>Coach &amp; seat</span>
                  <strong className="tabular">
                    {bookedCoach} · Seat {bookedSeat}
                  </strong>
                </div>
                <div className="breakdown-row">
                  <span>Scheduled vs live ETA ({STOPS[last?.toStation || 'ADI'] || 'Ahmedabad'})</span>
                  <span className="tabular">
                    {baseArr} →{' '}
                    <strong style={{ color: delayMinutes > 0 ? '#8a1f1f' : 'var(--teal-dark)' }}>
                      {delayedArr}
                    </strong>{' '}
                    {delayMinutes > 0 ? `(+${delayMinutes} min)` : '(On time)'}
                  </span>
                </div>
                <div className="breakdown-row" style={{ borderBottom: 'none' }}>
                  <span>Arrival exit &amp; pickup bay</span>
                  <strong>
                    {scenario?.arrival?.exit || 'Exit 2'} · {scenario?.arrival?.pickup || 'Bay B'} (
                    {exitWalk} min walk)
                  </strong>
                </div>
              </div>

              {missedBus ? (
                <div className="status warn" role="status" style={{ marginTop: 0 }}>
                  <strong>Onward bus impact:</strong> {delayMinutes} min rail delay → missed{' '}
                  {normalBusDep} {lastMile?.bus?.name || 'Local A2'} → next bus {actualBusDep}, home
                  ETA {homeEta}.
                </div>
              ) : (
                <div className="call" style={{ margin: 0 }}>
                  Onward {lastMile?.bus?.name || 'Local A2'} departs at{' '}
                  <span className="tabular">{actualBusDep}</span> from{' '}
                  {scenario?.arrival?.pickup || 'Bay B'} · Home ETA{' '}
                  <span className="tabular">{homeEta}</span>.
                </div>
              )}
            </div>
          )}

          {/* Text fallback for spoken instruction */}
          <div
            className="status"
            style={{ marginTop: 14 }}
            aria-live="polite"
            aria-label="Spoken guidance text fallback"
          >
            <strong>Voice / text guide:</strong> {lastSpoken || currentInstruction}
            {!ttsSupported && ' (Browser speech synthesis unavailable — showing text fallback.)'}
          </div>

          {/* Disruption alternatives when connectionUnavailable */}
          {connectionUnavailable && (
            <div className="breakdown" style={{ marginTop: 16, borderColor: '#d9b870' }}>
              <div className="eyebrow" style={{ color: '#8a1f1f' }}>
                Connection unavailable · Planning-only alternatives
              </div>
              <p style={{ fontSize: 14, marginBottom: 10 }}>
                Your onward connection is unavailable. Select an accessible planning-only option
                below (no automatic ticket switch or refund is performed):
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {[
                  {
                    id: 'alt-bus-later',
                    title: `${lastMile?.bus?.name || 'Local A2'} next accessible bus (${addMinutes(
                      actualBusDep,
                      20
                    )})`,
                    detail: `Step-free low-floor bus from ${
                      scenario?.arrival?.pickup || 'Bay B'
                    } · ₹${lastMile?.bus?.fare ?? 30} · Home ETA ${addMinutes(homeEta, 20)}`,
                  },
                  {
                    id: 'alt-cab',
                    title: `Step-free cab pickup at ${scenario?.arrival?.exit || 'Exit 2'}, ${
                      scenario?.arrival?.pickup || 'Bay B'
                    }`,
                    detail: `Estimated ~₹${lastMile?.cab?.estimatedFare ?? 180} · ${
                      lastMile?.cab?.driveMinutes ?? 18
                    } min drive · External Rapido handoff`,
                  },
                ].map((alt) => (
                  <div
                    key={alt.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                      flexWrap: 'wrap',
                      padding: 12,
                      borderRadius: 10,
                      border:
                        acceptedAlt === alt.id
                          ? '2px solid var(--teal)'
                          : '1px solid var(--border)',
                      background: acceptedAlt === alt.id ? 'var(--teal-soft)' : 'var(--bg)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700 }}>{alt.title}</div>
                      <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{alt.detail}</div>
                    </div>
                    <button
                      type="button"
                      className={acceptedAlt === alt.id ? 'btn' : 'btn-outline'}
                      onClick={() => setAcceptedAlt(alt.id)}
                    >
                      {acceptedAlt === alt.id ? 'Accepted (planning-only)' : 'Accept alternative'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Alerts & Live Corridor Map */}
      <Alerts tripId={resolvedTripId} />

      <section className="travel-panel travel-corridor" aria-labelledby="trip-corridor">
        <h2 id="trip-corridor">Rail corridor</h2>
        <RouteMap
          legs={routeLegsForMap}
          delayMinutes={delayMinutes}
          interactive={true}
          showDeviceOption={true}
        />
      </section>
    </div>
  );
}
