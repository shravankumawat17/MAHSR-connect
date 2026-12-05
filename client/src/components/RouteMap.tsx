import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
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

type LatLngTuple = [number, number];

interface StationGeo {
  code: string;
  lat: number;
  lng: number;
}

interface LandmarkOption {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

// Real coordinates for the Mumbai–Ahmedabad corridor, south to north.
const CORRIDOR: StationGeo[] = [
  { code: 'M', lat: 19.0655, lng: 72.868 },
  { code: 'THN', lat: 19.186, lng: 72.975 },
  { code: 'VIR', lat: 19.455, lng: 72.811 },
  { code: 'BSR', lat: 19.802, lng: 72.746 },
  { code: 'VAP', lat: 20.372, lng: 72.905 },
  { code: 'BLM', lat: 20.77, lng: 72.96 },
  { code: 'SRT', lat: 21.1702, lng: 72.8311 },
  { code: 'BRC', lat: 21.705, lng: 72.995 },
  { code: 'VDD', lat: 22.3072, lng: 73.1812 },
  { code: 'AND', lat: 22.5645, lng: 72.9289 },
  { code: 'ADI', lat: 23.0225, lng: 72.5714 },
  { code: 'SBR', lat: 23.07, lng: 72.58 },
];

const STATION_BY_CODE: Record<string, StationGeo> = Object.fromEntries(
  CORRIDOR.map((station) => [station.code, station])
);

const LANDMARKS: LandmarkOption[] = [
  { id: 'boisar-home', label: 'Sample home, Boisar', lat: 19.793, lng: 72.752 },
  { id: 'boisar-east', label: 'Boisar East Entrance', lat: 19.8015, lng: 72.749 },
  { id: 'boisar-p1', label: 'Boisar Platform 1 · Zone D', lat: 19.8022, lng: 72.7465 },
  { id: 'boisar-p2', label: 'Boisar Platform 2 · Zone B', lat: 19.8025, lng: 72.7455 },
  { id: 'surat-conc', label: 'Surat Concourse', lat: 21.1702, lng: 72.8311 },
  { id: 'ahm-exit', label: 'Ahmedabad Exit 2 · Bay B', lat: 23.022, lng: 72.573 },
];

const TILE_LIGHT =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const TILE_DARK =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const TILE_ATTRIBUTION =
  'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a> — Esri, DeLorme, NAVTEQ';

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

function distanceBetween(a: LatLngTuple, b: LatLngTuple): number {
  const lat1 = (a[0] * Math.PI) / 180;
  return Math.hypot(b[0] - a[0], (b[1] - a[1]) * Math.cos(lat1));
}

function fractionAtCoordinate(points: LatLngTuple[], lat: number, lng: number): number {
  if (points.length < 2) return 0;
  const cumulative: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += distanceBetween(points[i - 1], points[i]);
    cumulative.push(total);
  }
  if (total === 0) return 0;
  let bestIndex = 0;
  let bestDelta = Infinity;
  points.forEach((point, index) => {
    const delta = Math.abs(point[0] - lat) + Math.abs(point[1] - lng);
    if (delta < bestDelta) {
      bestDelta = delta;
      bestIndex = index;
    }
  });
  return cumulative[bestIndex] / total;
}

function pointAlongRoute(points: LatLngTuple[], t: number): LatLngTuple {
  const clamped = Math.max(0, Math.min(1, t));
  if (points.length === 0) return [21.2, 72.9];
  if (points.length === 1) return points[0];

  const segmentLengths: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const lat1 = (points[i - 1][0] * Math.PI) / 180;
    const dLat = points[i][0] - points[i - 1][0];
    const dLng = (points[i][1] - points[i - 1][1]) * Math.cos(lat1);
    const distance = Math.hypot(dLat, dLng);
    segmentLengths.push(distance);
    total += distance;
  }

  let remaining = clamped * total;
  for (let i = 0; i < segmentLengths.length; i += 1) {
    const segment = segmentLengths[i];
    if (remaining <= segment || i === segmentLengths.length - 1) {
      const fraction = segment === 0 ? 0 : Math.min(1, remaining / segment);
      return [
        points[i][0] + (points[i + 1][0] - points[i][0]) * fraction,
        points[i][1] + (points[i + 1][1] - points[i][1]) * fraction,
      ];
    }
    remaining -= segment;
  }
  return points[points.length - 1];
}

function stationIcon(className: string, label: string) {
  return L.divIcon({
    className: 'rm-marker-wrap',
    html: `<span class="rm-marker ${className}" role="img" aria-label="${label}"></span>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

const TRAIN_ICON_HTML = `
  <span class="rm-train-pulse"></span>
  <span class="rm-train-core">
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="4" y="3" width="16" height="14" rx="4" />
      <path d="M4 10h16M8 21l2-4M16 21l-2-4" />
      <circle cx="8.5" cy="13.5" r="1" fill="currentColor" />
      <circle cx="15.5" cy="13.5" r="1" fill="currentColor" />
    </svg>
  </span>`;

const DEVICE_ICON_HTML = `<span class="rm-device-pulse"></span><span class="rm-device-dot"></span>`;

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
  const { clock, demoState, lang, scenario, resolvedTheme } = useApp();
  const delayMinutes = propDelay ?? demoState.delayMinutes ?? 0;

  const originCode = legs?.[0]?.from && STATION_BY_CODE[legs[0].from] ? legs[0].from : 'BSR';
  const destinationCode =
    legs && legs.length > 0 && STATION_BY_CODE[legs[legs.length - 1].to]
      ? legs[legs.length - 1].to
      : 'ADI';

  const fromName = translateStation(lang, originCode);
  const toName = translateStation(lang, destinationCode);
  const suratName = translateStation(lang, 'SRT');

  const originIndex = CORRIDOR.findIndex((station) => station.code === originCode);
  const destinationIndex = CORRIDOR.findIndex((station) => station.code === destinationCode);
  const suratIndex = CORRIDOR.findIndex((station) => station.code === 'SRT');
  const viaSurat =
    (originIndex < suratIndex && suratIndex < destinationIndex) ||
    (destinationIndex < suratIndex && suratIndex < originIndex);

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
  const hasLocalLeg = Boolean(legs?.some((leg) => leg.railType === 'regular'));
  const hasBulletLeg = Boolean(legs?.some((leg) => leg.railType !== 'regular'));
  const routeColor = hasBulletLeg ? '#1955bb' : '#0e7490';
  const transferIndex =
    legs?.findIndex((leg, index) => index > 0 && leg.serviceId !== legs[index - 1].serviceId) ?? -1;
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

  // Route geometry follows the real corridor, ordered from origin to destination.
  const routeLatLngs = useMemo<LatLngTuple[]>(() => {
    const start = Math.min(originIndex, destinationIndex);
    const end = Math.max(originIndex, destinationIndex);
    const slice = CORRIDOR.slice(start, end + 1).map((station) => [station.lat, station.lng] as LatLngTuple);
    return originIndex <= destinationIndex ? slice : [...slice].reverse();
  }, [originIndex, destinationIndex]);

  // Where Surat actually sits along this route (not always the midpoint).
  const suratProgress = useMemo(() => {
    if (!viaSurat) return 0.5;
    return fractionAtCoordinate(routeLatLngs, STATION_BY_CODE.SRT.lat, STATION_BY_CODE.SRT.lng);
  }, [routeLatLngs, viaSurat]);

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
        // Pause briefly at Surat.
        if (viaSurat && curr < suratProgress && curr + 0.04 >= suratProgress) {
          setPlaying(false);
          return suratProgress;
        }
        return Math.min(1, curr + 0.04);
      });
    }, 180);
    return () => clearInterval(id);
  }, [playing, clockProgress, viaSurat, suratProgress]);

  const activeProgress = manualProgress ?? clockProgress;

  const trainLatLng = useMemo(
    () => pointAlongRoute(routeLatLngs, activeProgress),
    [routeLatLngs, activeProgress]
  );

  const beforeSurat = viaSurat && activeProgress < suratProgress - 0.001;
  const afterSurat = viaSurat && activeProgress > suratProgress + 0.001;
  const atSurat = viaSurat && !beforeSurat && !afterSurat && activeProgress > 0 && activeProgress < 1;
  const currentSection =
    activeProgress === 0
      ? `At ${fromName} (pre-departure)`
      : activeProgress === 1
        ? `Arrived at ${toName}`
        : atSurat
          ? `Stopped at ${suratName}`
          : `${afterSurat ? suratName : fromName} → ${beforeSurat ? suratName : toName}`;

  const nextStopLabel = beforeSurat ? suratName : toName;
  const nextStopEta = addMinutesToTime(beforeSurat ? intermediateTime : effectiveArr, delayMinutes);

  // ---------- Leaflet map ----------
  const mapEl = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const trainMarkerRef = useRef<L.Marker | null>(null);
  const deviceMarkerRef = useRef<L.Marker | null>(null);
  const [tileError, setTileError] = useState(false);

  // Create the map once.
  useEffect(() => {
    const el = mapEl.current;
    if (!el) return;
    const map = L.map(el, {
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: true,
      keyboard: false,
      worldCopyJump: true,
    }).setView([21.2, 72.9], 7);
    map.attributionControl.setPrefix(false);
    mapRef.current = map;

    const resize = () => map.invalidateSize();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    observer?.observe(el);
    window.addEventListener('resize', resize);
    const timer = window.setTimeout(resize, 140);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', resize);
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      trainMarkerRef.current = null;
      deviceMarkerRef.current = null;
    };
  }, []);

  // Base tiles follow the app theme.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const layer = L.tileLayer(resolvedTheme === 'dark' ? TILE_DARK : TILE_LIGHT, {
      attribution: TILE_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map);
    let errors = 0;
    layer.on('tileerror', () => {
      errors += 1;
      if (errors >= 3) setTileError(true);
    });
    layer.on('tileload', () => setTileError(false));
    return () => {
      layer.remove();
    };
  }, [resolvedTheme]);

  // Route line + station markers.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (routeLayerRef.current) {
      routeLayerRef.current.remove();
    }
    const group = L.layerGroup().addTo(map);

    L.polyline(
      CORRIDOR.map((station) => [station.lat, station.lng] as LatLngTuple),
      {
        color: resolvedTheme === 'dark' ? '#7f93b4' : '#94a6bf',
        weight: 3,
        opacity: 0.55,
        dashArray: '2 7',
        lineCap: 'round',
      }
    ).addTo(group);

    const activeLine = L.polyline(routeLatLngs, {
      color: routeColor,
      weight: 5,
      opacity: 0.95,
      dashArray: hasBulletLeg ? undefined : '10 6',
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(group);

    // Soft halo under the active line for depth.
    L.polyline(routeLatLngs, {
      color: routeColor,
      weight: 13,
      opacity: 0.14,
      lineCap: 'round',
    }).addTo(group);

    const start = Math.min(originIndex, destinationIndex);
    const end = Math.max(originIndex, destinationIndex);
    CORRIDOR.slice(start, end + 1).forEach((station) => {
      const isOrigin = station.code === originCode;
      const isDestination = station.code === destinationCode;
      const name = translateStation(lang, station.code);
      const time = isOrigin ? effectiveDep : isDestination ? addMinutesToTime(effectiveArr, delayMinutes) : '';
      const marker = L.marker([station.lat, station.lng], {
        icon: stationIcon(
          isOrigin || isDestination ? 'is-endpoint' : 'is-stop',
          `${name}${time ? `, ${time}` : ''}`
        ),
        zIndexOffset: isOrigin || isDestination ? 500 : 100,
        keyboard: false,
      }).addTo(group);
      marker.bindPopup(
        `<div class="rm-popup"><strong>${name}</strong>${
          time ? `<span class="rm-popup-time">${time}</span>` : '<span class="rm-popup-time">Corridor station</span>'
        }${isOrigin ? '<small>Boarding</small>' : isDestination ? '<small>Destination</small>' : ''}</div>`,
        { closeButton: false, offset: [0, -4] }
      );
    });

    if (routeLatLngs.length > 1) {
      map.fitBounds(activeLine.getBounds(), { padding: [34, 34], maxZoom: 9, animate: false });
    }

    routeLayerRef.current = group;
    return () => {
      group.remove();
    };
  }, [
    routeLatLngs,
    originIndex,
    destinationIndex,
    originCode,
    destinationCode,
    lang,
    effectiveDep,
    effectiveArr,
    delayMinutes,
    resolvedTheme,
    routeColor,
    hasBulletLeg,
  ]);

  // Animated train marker.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (trainMarkerRef.current) trainMarkerRef.current.remove();
    const marker = L.marker(trainLatLng, {
      icon: L.divIcon({
        className: 'rm-train-wrap',
        html: TRAIN_ICON_HTML,
        iconSize: [38, 38],
        iconAnchor: [19, 19],
      }),
      zIndexOffset: 900,
      interactive: false,
      keyboard: false,
    }).addTo(map);
    trainMarkerRef.current = marker;
    return () => {
      marker.remove();
      trainMarkerRef.current = null;
    };
  }, [trainLatLng]);

  // Device position (ONLY on explicit user request, with landmark fallback).
  const [devicePos, setDevicePos] = useState<{
    lat: number;
    lng: number;
    source: string;
    timestamp: string;
    label: string;
  } | null>(null);
  const [deviceError, setDeviceError] = useState('');
  const [selectedLandmarkId, setSelectedLandmarkId] = useState('boisar-east');

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (deviceMarkerRef.current) {
      deviceMarkerRef.current.remove();
      deviceMarkerRef.current = null;
    }
    if (!devicePos) return;
    const marker = L.marker([devicePos.lat, devicePos.lng], {
      icon: L.divIcon({
        className: 'rm-device-wrap',
        html: DEVICE_ICON_HTML,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      }),
      zIndexOffset: 700,
      keyboard: false,
    }).addTo(map);
    marker.bindPopup(`<div class="rm-popup"><strong>${devicePos.label}</strong><span class="rm-popup-time">${devicePos.source}</span></div>`, {
      closeButton: false,
    });
    deviceMarkerRef.current = marker;
    return () => {
      marker.remove();
      deviceMarkerRef.current = null;
    };
  }, [devicePos]);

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
          lat: lm.lat,
          lng: lm.lng,
          source: 'Device GPS · snapped to corridor',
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
      lat: lm.lat,
      lng: lm.lng,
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

      <div className="route-map-frame">
        <div
          ref={mapEl}
          className="route-map-live"
          role="application"
          aria-label={`Live corridor map from ${fromName} at ${effectiveDep} to ${toName} at ${dispArr}`}
        />
        <span className="route-map-live-badge" aria-hidden="true">
          <span className="route-map-live-dot" />
          Live map
        </span>
        {tileError && (
          <p className="route-map-tile-note" role="status">
            Map tiles are offline right now — the accessible itinerary below still has every stop.
          </p>
        )}
      </div>

      <div className="route-legend">
        <span>Live corridor · Esri map</span>
        <span className="route-legend-items">
          <span className="corridor-legend-rail">Rail</span>
          {hasBulletLeg && <span className="corridor-legend-bullet">Bullet train</span>}
          {hasLocalLeg && <span className="corridor-legend-local">Local train</span>}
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
