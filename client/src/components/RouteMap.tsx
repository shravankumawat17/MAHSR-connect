import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { translateStation } from '../i18n/translations';
import type { JourneyLeg } from '../types/api';

export interface RouteMapProps {
  legs?: JourneyLeg[];
  serviceName?: string;
  dep?: string;
  suratTime?: string;
  arr?: string;
  transferLabel?: string;
  firstMileLabel?: string;
  lastMileLabel?: string;
  delayMinutes?: number;
  progress?: number;
  interactive?: boolean;
  showDeviceOption?: boolean;
}

interface LandmarkOption {
  id: string;
  label: string;
  x: number;
  y: number;
}

const CORRIDOR_STOPS = [
  { code: 'BSR', position: 0, textX: 200, textY: 253, align: 'start' },
  { code: 'SRT', position: 0.5, textX: 267, textY: 153, align: 'start' },
  { code: 'ADI', position: 1, textX: 283, textY: 46, align: 'end' },
] as const;

const RAIL_PATHS = [
  'M182 248 Q198 179 248 147',
  'M248 147 Q298 115 301 48',
];

const LANDMARKS: LandmarkOption[] = [
  { id: 'boisar-home', label: 'Sample home, Boisar', x: 118, y: 268 },
  { id: 'boisar-east', label: 'Boisar East Entrance', x: 170, y: 248 },
  { id: 'boisar-p1', label: 'Boisar Platform 1 · Zone D', x: 186, y: 242 },
  { id: 'boisar-p2', label: 'Boisar Platform 2 · Zone B', x: 188, y: 236 },
  { id: 'surat-conc', label: 'Surat Concourse', x: 248, y: 147 },
  { id: 'ahm-exit', label: 'Ahmedabad Exit 2 · Bay B', x: 306, y: 52 },
];

function toMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return 0;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function addMinutesToTime(hhmm: string, mins: number): string {
  if (!mins) return hhmm;
  const total = toMinutes(hhmm) + mins;
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// Quadratic/piecewise curve points matching Boisar (182,248) -> Surat (248,147) -> Ahmedabad (301,48)
function pointAlongCorridor(t: number): { x: number; y: number } {
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped <= 0.5) {
    const u = clamped * 2;
    // Boisar (182,248) -> control (198,179) -> Surat (248,147)
    const x = (1 - u) * (1 - u) * 182 + 2 * (1 - u) * u * 198 + u * u * 248;
    const y = (1 - u) * (1 - u) * 248 + 2 * (1 - u) * u * 179 + u * u * 147;
    return { x, y };
  }
  const u = (clamped - 0.5) * 2;
  // Surat (248,147) -> control (298,115) -> Ahmedabad (301,48)
  const x = (1 - u) * (1 - u) * 248 + 2 * (1 - u) * u * 298 + u * u * 301;
  const y = (1 - u) * (1 - u) * 147 + 2 * (1 - u) * u * 115 + u * u * 48;
  return { x, y };
}

export default function RouteMap({
  legs,
  serviceName,
  dep = '08:30',
  suratTime,
  arr = '11:00',
  transferLabel,
  firstMileLabel = 'Local B1 / Cab · Sample home → Boisar East entrance',
  lastMileLabel = 'Local A2 / Cab · Exit 2, Bay B → Sample home',
  delayMinutes: propDelay,
  progress: propProgress,
  interactive = true,
  showDeviceOption = true,
}: RouteMapProps) {
  const { clock, demoState, lang, scenario } = useApp();
  const delayMinutes = propDelay ?? demoState.delayMinutes ?? 0;

  const origin = CORRIDOR_STOPS.find((stop) => stop.code === legs?.[0]?.from) ?? CORRIDOR_STOPS[0];
  const destination = CORRIDOR_STOPS.find((stop) => stop.code === legs?.[legs.length - 1]?.to) ?? CORRIDOR_STOPS[2];
  const fromName = translateStation(lang, origin.code);
  const toName = translateStation(lang, destination.code);
  const suratName = translateStation(lang, 'SRT');
  const routeStart = Math.min(origin.position, destination.position);
  const routeEnd = Math.max(origin.position, destination.position);
  const viaSurat = routeStart === 0 && routeEnd === 1;
  const scheduledSurat = scenario?.services
    .find((service) => service.id === legs?.[0]?.serviceId)?.stops
    .find((stop) => stop.station === 'SRT');
  const suratArrival = legs?.find((leg) => leg.to === 'SRT');
  const suratDeparture = legs?.find((leg) => leg.from === 'SRT');
  const intermediateTime = suratArrival?.arr || suratTime || scheduledSurat?.arr || scheduledSurat?.dep || '09:40';

  const effectiveDep = legs?.[0]?.dep || dep;
  const effectiveArr = legs?.[legs.length - 1]?.arr || arr;
  const effectiveService =
    serviceName ||
    (legs && legs.length > 0
      ? Array.from(new Set(legs.map((l) => l.serviceId))).join(' + ')
      : 'H1');
  const transferIndex = legs?.findIndex((leg, index) => index > 0 && leg.serviceId !== legs[index - 1].serviceId) ?? -1;
  const transferLeg = legs?.[transferIndex];
  const computedTransfer =
    transferLabel ||
    (transferLeg
      ? `Change at ${translateStation(lang, transferLeg.from)} (${legs?.[transferIndex - 1]?.arr} → ${transferLeg.dep})`
      : suratDeparture && suratArrival
        ? `Stay on board at ${suratName} (${suratArrival.arr} → ${suratDeparture.dep})`
        : `Stay on board at ${suratName}`);

  const clockProgress = useMemo(() => {
    if (typeof propProgress === 'number') return Math.max(0, Math.min(1, propProgress));
    const nowM = toMinutes(clock);
    const depM = toMinutes(effectiveDep);
    const arrM = toMinutes(effectiveArr) + delayMinutes;
    if (nowM <= depM) return 0;
    if (nowM >= arrM) return 1;
    return (nowM - depM) / Math.max(1, arrM - depM);
  }, [propProgress, clock, effectiveDep, effectiveArr, delayMinutes]);

  const [manualProgress, setManualProgress] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setManualProgress(null);
  }, [clockProgress]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setManualProgress((prev) => {
        const curr = prev ?? clockProgress;
        if (curr >= 1) {
          setPlaying(false);
          return 1;
        }
        // Pause briefly at Surat (0.5)
        if (viaSurat && curr < 0.5 && curr + 0.04 >= 0.5) {
          setPlaying(false);
          return 0.5;
        }
        return Math.min(1, curr + 0.04);
      });
    }, 180);
    return () => clearInterval(id);
  }, [playing, clockProgress, viaSurat]);

  const activeProgress = manualProgress ?? clockProgress;
  const trainPos = pointAlongCorridor(origin.position + activeProgress * (destination.position - origin.position));
  const beforeSurat = viaSurat && activeProgress < 0.5;
  const afterSurat = viaSurat && activeProgress > 0.5;
  const currentSection =
    activeProgress === 0 ? `At ${fromName} (pre-departure)`
      : activeProgress === 1 ? `Arrived at ${toName}`
      : viaSurat && activeProgress === 0.5 ? `Stopped at ${suratName}`
      : `${afterSurat ? suratName : fromName} → ${beforeSurat ? suratName : toName}`;

  const nextStopLabel = beforeSurat ? suratName : toName;
  const nextStopEta = addMinutesToTime(beforeSurat ? intermediateTime : effectiveArr, delayMinutes);

  // Device position (ONLY on explicit user request, with landmark fallback)
  const [devicePos, setDevicePos] = useState<{
    x: number;
    y: number;
    source: string;
    timestamp: string;
    label: string;
  } | null>(null);
  const [deviceError, setDeviceError] = useState('');
  const [selectedLandmarkId, setSelectedLandmarkId] = useState('boisar-east');

  const requestDeviceLocation = () => {
    setDeviceError('');
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setDeviceError('Browser geolocation unavailable. Select a station landmark below.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => {
        const lm = LANDMARKS.find((l) => l.id === selectedLandmarkId) || LANDMARKS[1];
        setDevicePos({
          x: lm.x,
          y: lm.y,
          source: 'Device GPS (mapped to corridor)',
          timestamp: nowTime,
          label: lm.label,
        });
      },
      () => {
        setDeviceError('Location permission declined. Use the landmark selector below.');
      },
      { timeout: 5000 }
    );
  };

  const applyLandmarkFallback = (id: string) => {
    setSelectedLandmarkId(id);
    const lm = LANDMARKS.find((l) => l.id === id);
    if (!lm) return;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setDevicePos({
      x: lm.x,
      y: lm.y,
      source: 'Selected landmark',
      timestamp: nowTime,
      label: lm.label,
    });
    setDeviceError('');
  };

  const dispSurat = addMinutesToTime(intermediateTime, delayMinutes);
  const dispArr = addMinutesToTime(effectiveArr, delayMinutes);

  return (
    <div className="route-map-card">
      <div className="route-map-status" role="status" aria-live="polite">
        <div className="route-status-pill">
          <span className="route-sim-dot" aria-hidden="true" />
          <strong>Simulated sample train · {effectiveService}</strong>
        </div>
        <div className="route-status-meta tabular">
          <span>Section: {currentSection}</span>
          {activeProgress < 1 && <span>Next stop: {nextStopLabel} ({nextStopEta})</span>}
          {delayMinutes > 0 && <span className="route-delay-badge">+{delayMinutes} min delay</span>}
        </div>
      </div>

      <svg
        className="map"
        role="img"
        aria-label={`Schematic corridor map from ${fromName} at ${effectiveDep} to ${toName} at ${dispArr}`}
        viewBox="0 0 470 306"
      >
        {/* Schematic land/sea background */}
        <path className="corridor-water" d="M0 40Q130 60 140 140T199 306H0Z" />
        <path
          className="corridor-land"
          d="M280 0L470 0V180Q400 115 395 67Z M235 306Q330 211 470 221V306Z"
        />
        <g className="corridor-outline" strokeWidth="4">
          <path d="M61 0L246 180L465 95M248 306L410 0M460 269L188 38L100 0M152 118L375 96L470 18" />
        </g>

        {origin.code === 'BSR' && (
          <g className="corridor-feeder">
            <path d="M118 268 Q150 260 182 248" />
            <circle cx="118" cy="268" r="5" />
            <text x="118" y="290" textAnchor="middle">Sample home</text>
          </g>
        )}
        {destination.code === 'ADI' && (
          <g className="corridor-feeder">
            <path d="M301 48 Q340 44 378 36" />
            <circle cx="378" cy="36" r="5" />
            <text x="388" y="40">Exit 2 · Bay B</text>
          </g>
        )}

        {RAIL_PATHS.map((path, index) => (
          <path
            key={path}
            d={path}
            className={routeStart <= index / 2 && routeEnd >= (index + 1) / 2 ? 'corridor-rail-active' : 'corridor-rail-context'}
          />
        ))}

        {CORRIDOR_STOPS.map((stop) => {
          const { x, y } = pointAlongCorridor(stop.position);
          const time = stop === origin ? effectiveDep : stop === destination ? dispArr : viaSurat ? dispSurat : '';
          return (
            <g key={stop.code}>
              <circle
                cx={x}
                cy={y}
                r="7"
                className={time ? 'corridor-stop-active' : 'corridor-stop-context'}
              />
              <text className="corridor-station-label" x={stop.textX} y={stop.textY} textAnchor={stop.align}>
                {translateStation(lang, stop.code)}{time && ` · ${time}`}
              </text>
            </g>
          );
        })}

        {/* Simulated sample train marker */}
        <g className="route-train-marker">
          <circle cx={trainPos.x} cy={trainPos.y} r="16" className="route-train-halo" opacity="0.22" />
          <circle
            cx={trainPos.x}
            cy={trainPos.y}
            r="8"
            fill="var(--warning)"
            stroke="var(--ink)"
            strokeWidth="3"
          />
        </g>

        {/* Optional device position blue dot (only when explicitly requested) */}
        {devicePos && (
          <g>
            <circle cx={devicePos.x} cy={devicePos.y} r="14" fill="var(--secondary)" opacity="0.22" />
            <circle
              cx={devicePos.x}
              cy={devicePos.y}
              r="7"
              fill="var(--secondary)"
              stroke="var(--panel)"
              strokeWidth="2.5"
            />
          </g>
        )}

        <text x="16" y="236" fill="var(--text-muted)" fontSize="14">
          Arabian Sea
        </text>
      </svg>

      <div className="route-legend">
        <span>Illustrative corridor · Not to scale</span>
        <span className="route-legend-items">
          <span className="corridor-legend-rail">Rail</span>
          <span className="corridor-legend-feeder">First/last mile</span>
          <span className="corridor-legend-train">Sample train</span>
          {devicePos && <span className="corridor-legend-device">{devicePos.source}</span>}
        </span>
      </div>

      {interactive && (
        <div className="route-controls" aria-label="Sample train quick jumps">
          {[
            { name: fromName, time: effectiveDep, progress: 0 },
            ...(viaSurat ? [{ name: suratName, time: dispSurat, progress: 0.5 }] : []),
            { name: toName, time: dispArr, progress: 1 },
          ].map((jump) => (
            <button
              key={jump.progress}
              type="button"
              className="btn-outline route-jump-btn"
              onClick={() => {
                setPlaying(false);
                setManualProgress(jump.progress);
              }}
            >
              {jump.name} · {jump.time}
            </button>
          ))}
          <button
            type="button"
            className="btn-ghost route-jump-btn"
            onClick={() => {
              if (activeProgress >= 1) setManualProgress(0);
              setPlaying((p) => !p);
            }}
          >
            {playing ? 'Pause' : 'Play sample'}
          </button>
        </div>
      )}

      {showDeviceOption && (
        <div className="route-device-bar">
          <div className="route-device-actions">
            <button type="button" className="btn-outline" onClick={requestDeviceLocation}>
              Show my location
            </button>
            <label className="route-landmark-label">
              <span className="sr-only">Station landmark fallback</span>
              <select
                value={selectedLandmarkId}
                onChange={(e) => applyLandmarkFallback(e.target.value)}
                aria-label="Select station landmark"
              >
                {LANDMARKS.map((lm) => (
                  <option key={lm.id} value={lm.id}>
                    Landmark: {lm.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {devicePos && (
            <div className="route-device-meta" role="status">
              <span className="route-blue-dot" aria-hidden="true" />
              <span>
                {devicePos.source}: <strong>{devicePos.label}</strong> (updated {devicePos.timestamp})
              </span>
            </div>
          )}
          {deviceError && <div className="route-device-err">{deviceError}</div>}
        </div>
      )}

      <details className="route-itinerary-details">
        <summary>Accessible text itinerary</summary>
        <ol className="route-itinerary tabular">
          <li>
            <strong>First mile:</strong> {firstMileLabel}
          </li>
          <li>
            <strong>Depart {fromName}:</strong> {effectiveDep} on {effectiveService}
          </li>
          {viaSurat && <li><strong>Intermediate stop {suratName}:</strong> {dispSurat}</li>}
          {(viaSurat || transferLeg || transferLabel) && <li>{computedTransfer}</li>}
          <li>
            <strong>Arrive {toName}:</strong> {dispArr}
            {delayMinutes > 0 ? ` (includes +${delayMinutes} min delay)` : ''}
          </li>
          <li>
            <strong>Last mile:</strong> {lastMileLabel}
          </li>
        </ol>
      </details>
    </div>
  );
}
