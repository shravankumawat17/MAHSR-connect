import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import Alerts from '../components/Alerts';
import type { Scenario } from '../types/api';

const NODE_LABELS: Record<string, string> = {
  east: 'East entrance',
  parking: 'Parking',
  taxi: 'Taxi & cab stand',
  security: 'Security check',
  help: 'Help desk',
  stairs: 'Stairs to concourse',
  lift: 'Lift to concourse',
  concourse: 'Upper concourse',
  water: 'Drinking water',
  wc: 'Toilets (WC)',
  g1: 'Gate 1',
  g2: 'Gate 2',
};

function toMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return 0;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function dijkstra(
  nodes: Record<string, [number, number]>,
  edges: [string, string, number, boolean][],
  start: string,
  goal: string,
  stepFree: boolean,
  liftClosed: boolean
) {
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
  if (!(start in dist) || !(goal in dist)) return { dist: Infinity, path: [] as string[] };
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
  if (dist[goal] === Infinity) return { dist: Infinity, path: [] as string[] };
  const path: string[] = [];
  let cur = goal;
  while (cur !== start) {
    path.push(cur);
    cur = prev[cur];
    if (!cur) return { dist: Infinity, path: [] as string[] };
  }
  path.push(start);
  path.reverse();
  return { dist: dist[goal], path };
}

export default function StationBoarding({
  id,
  navigate,
}: {
  id: string;
  navigate: (to: string) => void;
}) {
  const {
    scenario,
    trip,
    refreshTrip,
    clock,
    demoState,
    demoActions,
    speak,
    stopSpeaking,
    speaking,
    ttsSupported,
    lastSpoken,
    lang,
    t,
    a11y,
    setStepFreeGlobal,
  } = useApp();

  const [busy, setBusy] = useState(true);
  const [stepFree, setStepFreeState] = useState(() => a11y.stepFree ?? true);
  useEffect(() => {
    setStepFreeState(a11y.stepFree);
  }, [a11y.stepFree]);
  const setStepFree = (next: boolean) => {
    setStepFreeState(next);
    setStepFreeGlobal(next);
  };
  const [reverseOrder, setReverseOrder] = useState(false);
  const [boardingBusy, setBoardingBusy] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [selectedLegIdx, setSelectedLegIdx] = useState(0);

  useEffect(() => {
    setBusy(true);
    refreshTrip(id)
      .catch(() => {})
      .finally(() => setBusy(false));
  }, [id, refreshTrip]);

  const rawLegs = trip?.legs || [];
  const uniqueLegs = useMemo(
    () =>
      rawLegs.filter(
        (l, i, arr) =>
          arr.findIndex(
            (x) => x.serviceId === l.serviceId && x.dep === l.dep && x.arr === l.arr
          ) === i
      ),
    [rawLegs]
  );
  const leg = uniqueLegs[selectedLegIdx] || uniqueLegs[0];
  const bookedCoach = leg?.coach || 'C2';
  const bookedSeat = leg?.seat || '12A';
  const platform = trip?.platform ?? demoState.platform ?? scenario?.initialPlatform ?? 1;
  const previousPlatform =
    trip?.previousPlatform !== undefined ? trip.previousPlatform : demoState.previousPlatform;
  const liftClosed = Boolean(trip?.liftClosed ?? demoState.liftClosed);

  const formation = scenario?.formation || ['C1', 'C2', 'C3', 'C4'];
  const cars = reverseOrder ? [...formation].reverse() : formation;
  const zoneOrder =
    scenario?.platformZoneOrder?.[String(platform)] ||
    (platform === 2 ? ['A', 'B', 'C', 'D'] : ['C', 'D', 'E', 'F']);
  const coachIdx = cars.indexOf(bookedCoach);
  const zone = coachIdx >= 0 ? zoneOrder[coachIdx] : trip?.zone || 'D';

  const nodes: Record<string, [number, number]> = scenario?.stationMap?.nodes || {};
  const edges: [string, string, number, boolean][] = scenario?.stationMap?.edges || [];
  const amenities = (scenario as Scenario | null)?.stationMap?.amenities || {
    help: { node: 'help', label: 'Help Desk' },
    water: { node: 'water', label: 'Drinking Water' },
    toilet: { node: 'wc', label: 'Toilets (WC)' },
    parking: { node: 'parking', label: 'Parking' },
    taxi: { node: 'taxi', label: 'Taxi & Cab Stand' },
  };

  const target = `p${platform}${zone}`;
  const { dist, path } = useMemo(
    () => dijkstra(nodes, edges, 'east', target, stepFree, liftClosed),
    [nodes, edges, target, stepFree, liftClosed]
  );
  const accessible = dist !== Infinity;
  const walkMinutes = accessible ? Math.round(dist) : 0;
  const boardingCloses = scenario?.boardingCloses || '08:25';
  const marginMinutes = Math.max(0, toMinutes(boardingCloses) - (toMinutes(clock) + walkMinutes));

  const orderedSteps = useMemo(() => {
    if (!accessible) return [];
    const steps = path.map((nodeId) => {
      if (nodeId.startsWith('p')) {
        return `Platform ${platform} · Zone ${zone} (board Coach ${bookedCoach}, Seat ${bookedSeat})`;
      }
      return NODE_LABELS[nodeId] || nodeId;
    });
    steps.push(`Board Coach ${bookedCoach} and take Seat ${bookedSeat}`);
    return steps;
  }, [accessible, path, platform, zone, bookedCoach, bookedSeat]);

  const spokenText = useMemo(() => {
    const platNote =
      previousPlatform != null && previousPlatform !== platform
        ? `Platform changed from ${previousPlatform} to ${platform}. `
        : '';
    if (!accessible) {
      return `${platNote}Step-free route is unavailable because the station lift is closed. Please ask at the Help Desk near Security for station assistance.`;
    }
    const via = path.includes('lift') ? 'Take the lift' : 'Take the stairs';
    return `${platNote}Stand in Zone ${zone} on Platform ${platform}. Enter at East entrance, pass security, ${via.toLowerCase()} to Gate ${platform}, and walk to Zone ${zone} for Coach ${bookedCoach}, Seat ${bookedSeat}. ${walkMinutes} minute walk, ${marginMinutes} minutes spare before ${boardingCloses}.`;
  }, [
    previousPlatform,
    platform,
    accessible,
    path,
    zone,
    bookedCoach,
    bookedSeat,
    walkMinutes,
    marginMinutes,
    boardingCloses,
  ]);

  const onBoard = async () => {
    setBoardingBusy(true);
    try {
      await demoActions.boardTrain(id);
    } catch {
      // allow navigation even if demo event already applied
    } finally {
      setBoardingBusy(false);
    }
    navigate(`/onboard/${id}`);
  };

  if (busy || !trip || !scenario) {
    return (
      <div className="card">
        <div className="card-body empty">Loading station directions…</div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section className="card" aria-label="Station and boarding directions">
        <div className="section">
          <div>
            <div className="eyebrow">
              {lang === 'en'
                ? `Boisar station · ${leg?.serviceId || 'H1'} · Boarding closes ${boardingCloses}`
                : `${t('station.title', { platform })} · ${leg?.serviceId || 'H1'} · ${boardingCloses}`}
            </div>
            <h1 style={{ marginBottom: 4 }}>
              {lang === 'en'
                ? `Platform ${platform} · Zone ${zone}`
                : `${t('trip.platformZone', { platform, zone })} (${platform} · ${zone})`}
            </h1>
            <p className="route tabular">
              Coach {bookedCoach} · Seat {bookedSeat} ·{' '}
              {accessible
                ? lang === 'en'
                  ? `${walkMinutes} min walk · ${marginMinutes} min spare`
                  : `${t('trip.walkSpare', { walk: walkMinutes, spare: marginMinutes })} (${walkMinutes} / ${marginMinutes} min)`
                : 'Assistance required'}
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
              onClick={() => navigate(`/trip/${id}`)}
            >
              Back to My Trip
            </button>
          </div>
        </div>

        <div className="card-body">
          {uniqueLegs.length > 1 && (
            <div
              role="group"
              aria-label="Select trip leg"
              style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}
            >
              {uniqueLegs.map((l, idx) => (
                <button
                  key={`${l.serviceId}-${idx}`}
                  type="button"
                  className={idx === selectedLegIdx ? 'btn' : 'btn-outline'}
                  aria-pressed={idx === selectedLegIdx}
                  onClick={() => setSelectedLegIdx(idx)}
                >
                  Leg {idx + 1}: {l.serviceId} ({l.fromStation || ''} → {l.toStation || ''})
                </button>
              ))}
            </div>
          )}
          {/* Superseded platform warning */}
          {previousPlatform != null && previousPlatform !== platform && (
            <div className="status warn" role="status" style={{ marginTop: 0, marginBottom: 16 }}>
              <strong>Platform updated:</strong>{' '}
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
              </strong>. Gate, map, coach strip, and
              voice directions have all updated.
            </div>
          )}

          {/* Assistance required notice if step-free blocked */}
          {!accessible && (
            <div className="status error" role="alert" style={{ marginTop: 0, marginBottom: 16 }}>
              <strong>Assistance required:</strong> The station lift is closed and step-free mode
              excludes stairs, so no step-free route remains. Please contact the{' '}
              <strong>Help Desk</strong> near Security for staff assistance, or uncheck step-free
              mode if stairs are usable.
            </div>
          )}

          <div className="grid" style={{ margin: 0 }}>
            {/* Left column: Indoor SVG diagram + amenities */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
              <div className="map-wrap">
                <svg
                  className="station-svg"
                  viewBox="0 0 720 310"
                  role="img"
                  aria-label={`Boisar station indoor map showing route from East entrance to Platform ${platform} Zone ${zone}`}
                >
                  <rect width="720" height="310" fill="#F3F5ED" />

                  {/* Platform bars */}
                  <rect
                    x="480"
                    y="38"
                    width="210"
                    height="46"
                    rx="10"
                    fill={platform === 1 ? '#e2f2ed' : '#e9ecea'}
                    stroke={platform === 1 ? '#00665F' : '#cad4d8'}
                    strokeWidth="2"
                  />
                  <text x="585" y="28" textAnchor="middle" fontSize="12" fontWeight="700" fill="#132744">
                    Platform 1 (Gate 1)
                  </text>

                  <rect
                    x="480"
                    y="238"
                    width="210"
                    height="46"
                    rx="10"
                    fill={platform === 2 ? '#e2f2ed' : '#e9ecea'}
                    stroke={platform === 2 ? '#00665F' : '#cad4d8'}
                    strokeWidth="2"
                  />
                  <text x="585" y="302" textAnchor="middle" fontSize="12" fontWeight="700" fill="#132744">
                    Platform 2 (Gate 2)
                  </text>

                  {/* Edges */}
                  {edges.map(([f, t, , sf], i) => {
                    const p1 = nodes[f];
                    const p2 = nodes[t];
                    if (!p1 || !p2) return null;
                    const isStairEdge = !sf;
                    const isLiftEdge = f === 'lift' || t === 'lift';
                    const blocked = (stepFree && isStairEdge) || (liftClosed && isLiftEdge);
                    const onPath =
                      accessible &&
                      path.includes(f) &&
                      path.includes(t) &&
                      Math.abs(path.indexOf(f) - path.indexOf(t)) === 1;
                    return (
                      <line
                        key={i}
                        x1={p1[0]}
                        y1={p1[1]}
                        x2={p2[0]}
                        y2={p2[1]}
                        stroke={
                          blocked
                            ? '#d8c5c5'
                            : onPath
                            ? '#00665F'
                            : '#cfd8d4'
                        }
                        strokeWidth={onPath ? 5 : 2.5}
                        strokeDasharray={blocked ? '4 4' : undefined}
                        strokeLinecap="round"
                      />
                    );
                  })}

                  {/* Nodes */}
                  {Object.entries(nodes).map(([n, [x, y]]) => {
                    const isTarget = n === target;
                    const isPath = accessible && path.includes(n);
                    const isPlat = n.startsWith('p');
                    const isLift = n === 'lift';
                    const isStairs = n === 'stairs';
                    const isAmenity = ['help', 'water', 'wc', 'parking', 'taxi'].includes(n);

                    let fill = '#ffffff';
                    let stroke = '#556C73';
                    let r = 8;

                    if (isTarget) {
                      fill = '#F7B53B';
                      stroke = '#8E631D';
                      r = 12;
                    } else if (isPlat) {
                      fill = '#334D53';
                      stroke = '#132744';
                      r = 9;
                    } else if (n === 'east') {
                      fill = '#2065bd';
                      stroke = '#ffffff';
                      r = 10;
                    } else if (isLift && liftClosed) {
                      fill = '#F7E3E3';
                      stroke = '#8a1f1f';
                      r = 10;
                    } else if (isPath) {
                      fill = '#00665F';
                      stroke = '#ffffff';
                      r = 9;
                    } else if (isAmenity) {
                      fill = '#FAF8F3';
                      stroke = '#00665F';
                      r = 8;
                    } else if (isStairs && stepFree) {
                      fill = '#eceff1';
                      stroke = '#9aa5ad';
                    }

                    const labelText = isPlat
                      ? n.slice(2)
                      : n === 'east'
                      ? 'East'
                      : n === 'g1'
                      ? 'Gate 1'
                      : n === 'g2'
                      ? 'Gate 2'
                      : n === 'wc'
                      ? 'WC'
                      : isLift && liftClosed
                      ? 'Lift (closed)'
                      : n.charAt(0).toUpperCase() + n.slice(1);

                    return (
                      <g key={n}>
                        <circle cx={x} cy={y} r={r} fill={fill} stroke={stroke} strokeWidth={2.5} />
                        <text
                          x={x}
                          y={isPlat ? y + 4 : y + 20}
                          textAnchor="middle"
                          fontSize={isPlat ? 11 : 11.5}
                          fill={isTarget ? '#132744' : isPlat ? '#ffffff' : '#132744'}
                          fontWeight={isTarget || isPath || n === 'east' ? 700 : 500}
                        >
                          {labelText}
                        </text>
                      </g>
                    );
                  })}

                  {/* Target callout */}
                  {nodes[target] && (
                    <text
                      x={nodes[target][0]}
                      y={nodes[target][1] - 18}
                      textAnchor="middle"
                      fontSize="12"
                      fill="#8E631D"
                      fontWeight="800"
                    >
                      {bookedCoach} · {bookedSeat}
                    </text>
                  )}
                </svg>
              </div>

              {/* Amenities strip */}
              <div className="breakdown" style={{ marginBottom: 0 }}>
                <div className="eyebrow">Station amenities</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {Object.entries(amenities).map(([key, item]: [string, any]) => (
                    <span key={key} className="chip">
                      {item.label || key}
                    </span>
                  ))}
                </div>
              </div>

              {/* Context-only concourse artwork */}
              {!imgError && (
                <figure
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: 10,
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    background: 'var(--bg)',
                  }}
                >
                  <img
                    src="/art/concourse.png"
                    alt="Illustrative station concourse with lift and stairs"
                    onError={() => setImgError(true)}
                    style={{
                      width: 112,
                      height: 72,
                      objectFit: 'cover',
                      borderRadius: 8,
                      flexShrink: 0,
                    }}
                  />
                  <figcaption style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                    <strong>Illustrative concourse</strong> — visual context only. Follow the
                    live indoor diagram and ordered steps for your gate and zone.
                  </figcaption>
                </figure>
              )}
            </div>

            {/* Right column: Controls, Coach Strip, Ordered Steps, Board Action */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
              {/* Accessibility & Simulation Controls */}
              <div className="breakdown" style={{ marginBottom: 0 }}>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    cursor: 'pointer',
                    fontWeight: 600,
                    minHeight: 44,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={stepFree}
                    onChange={(e) => setStepFree(e.target.checked)}
                    style={{ width: 18, height: 18, accentColor: 'var(--teal)' }}
                  />
                  Step-free route (lift, exclude stairs)
                </label>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn-outline"
                    style={{ fontSize: 13 }}
                    onClick={() => demoActions.changePlatform(id)}
                  >
                    {platform === 1 ? 'Simulate Platform 2 change' : 'Restore Platform 1'}
                  </button>
                  <button
                    type="button"
                    className="btn-outline"
                    style={{ fontSize: 13 }}
                    onClick={() => demoActions.toggleLift(id)}
                  >
                    {liftClosed ? 'Reopen lift' : 'Simulate lift closed'}
                  </button>
                </div>
              </div>

              {/* Coach formation strip */}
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
                    {reverseOrder ? 'Standard order' : 'Reverse coach order'}
                  </button>
                </div>
                <div className="strip" aria-label="Coach to zone mapping">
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
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  Coach <strong>{bookedCoach}</strong> → <strong>Zone {zone}</strong> · Seat{' '}
                  <strong>{bookedSeat}</strong>
                  {previousPlatform != null && previousPlatform !== platform && (
                    <span style={{ marginLeft: 8, textDecoration: 'line-through' }}>
                      (was P{previousPlatform})
                    </span>
                  )}
                </div>
              </div>

              {/* Equivalent ordered step list */}
              <div className="breakdown" style={{ marginBottom: 0 }}>
                <div className="eyebrow">Ordered boarding steps</div>
                {accessible ? (
                  <ol className="steps" style={{ fontSize: 14.5 }}>
                    {orderedSteps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                ) : (
                  <p style={{ color: '#8a1f1f', fontWeight: 600 }}>
                    Step-free route blocked (lift closed). Request assistance at the Help Desk.
                  </p>
                )}
              </div>

              {/* Voice text fallback */}
              <div className="status" style={{ marginTop: 0 }} aria-live="polite">
                <strong>Instruction text:</strong> {lastSpoken || spokenText}
                {!ttsSupported && ' (Speech synthesis unavailable — text fallback active.)'}
              </div>

              {/* Board action */}
              <button
                type="button"
                className="btn"
                disabled={boardingBusy}
                onClick={onBoard}
                style={{ width: '100%' }}
              >
                {boardingBusy ? 'Boarding…' : t('station.imOnBoard')}
              </button>
            </div>
          </div>
        </div>
      </section>

      <Alerts tripId={id} />
    </div>
  );
}
