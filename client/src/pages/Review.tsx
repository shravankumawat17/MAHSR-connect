import "./booking.css";
import { useState, useEffect, useMemo, useRef } from 'react';
import QRCode from 'qrcode';
import { useApp } from '../context/AppContext';
import { api, ApiError } from '../services/api';
import {
  hhmmToMinutes,
  loadStopPlaces,
  saveBookingStops,
  saveStopPlaces,
  subtractMinutes,
} from '../utils/pickup';
import { setBookingOwner } from '../utils/account';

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
  const initialStops = loadStopPlaces(user);
  const [pickupPlace, setPickupPlace] = useState(
    () => sessionStorage.getItem('mahsr_pickup_place') || initialStops.pickup
  );
  const [dropoffPlace, setDropoffPlace] = useState(
    () => sessionStorage.getItem('mahsr_dropoff_place') || initialStops.dropoff
  );
  const [schedulePickup, setSchedulePickup] = useState(false);
  const [leadMinutes, setLeadMinutes] = useState(30);
  const [geoStatus, setGeoStatus] = useState('');
  const [geoBusy, setGeoBusy] = useState(false);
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

  useEffect(() => {
    if (!dialogOpen) return;

    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [dialogOpen]);

  useEffect(() => {
    if (!dialogOpen) return;
    let cancelled = false;
    const upiUri = `upi://pay?pa=mahsr.demo@okicici&pn=MAHSR%20Connect%20Demo&am=${encodeURIComponent(String(railTotal))}&cu=INR&tn=Demo%20Booking%20No%20Real%20Payment`;
    QRCode.toDataURL(upiUri, {
      width: 170,
      margin: 2,
      color: { dark: '#10233f', light: '#FFFFFF' },
    })
      .then((qr) => { if (!cancelled) setPayQr(qr); })
      .catch(() => { if (!cancelled) setPayQr(null); });

    return () => { cancelled = true; };
  }, [dialogOpen, railTotal]);

  useEffect(() => {
    if (!dialogOpen) return;

    const dialog = dialogRef.current;
    if (!dialog) return;
    if (busy) dialog.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        setDialogOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;

      const controls = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:checked:not(:disabled)'
      ));
      const first = controls[0];
      const last = controls[controls.length - 1];
      const focused = document.activeElement;
      if (!first) {
        event.preventDefault();
        dialog.focus();
      } else if (event.shiftKey && (focused === first || focused === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && focused === last) {
        event.preventDefault();
        first.focus();
      }
    };

    dialog.addEventListener('keydown', onKey);
    return () => dialog.removeEventListener('keydown', onKey);
  }, [busy, dialogOpen]);

  const firstMile = journey?.firstMileOption || journey?.firstMile;
  const lastMile = journey?.lastMileOption || journey?.lastMile;
  const externalEstimateTotal =
    (firstMile && firstMile.mode !== 'none' ? firstMile.fare || 0 : 0) +
    (lastMile && lastMile.mode !== 'none' ? lastMile.fare || 0 : 0);

  const firstLeg = legs[0];
  const lastLeg = legs[legs.length - 1];

  const scheduleBase = firstMile?.leaveBy || firstLeg?.dep;
  const scheduleTime =
    schedulePickup && scheduleBase ? subtractMinutes(scheduleBase, leadMinutes) : null;

  const firstMileMinutes =
    firstMile && firstMile.mode !== 'none'
      ? firstMile.mode === 'cab'
        ? (firstMile.pickupMinutes || 0) + (firstMile.driveMinutes || 0)
        : firstMile.leaveBy && firstMile.arriveEntrance
          ? Math.max(0, hhmmToMinutes(firstMile.arriveEntrance) - hhmmToMinutes(firstMile.leaveBy))
          : firstMile.walkMinutes != null
            ? firstMile.walkMinutes + (firstMile.bufferMinutes || 0)
            : null
      : null;

  const lastMileMinutes =
    lastMile && lastMile.mode !== 'none'
      ? lastMile.mode === 'cab'
        ? (lastMile.pickupMinutes || 0) + (lastMile.driveMinutes || 0)
        : (lastMile.rideMinutes || 0) + (lastMile.walkHomeMinutes || 0)
      : null;

  const persistStops = () => {
    const places = { pickup: pickupPlace, dropoff: dropoffPlace };
    saveStopPlaces(user, places);
    try {
      sessionStorage.setItem('mahsr_pickup_place', pickupPlace);
      sessionStorage.setItem('mahsr_dropoff_place', dropoffPlace);
    } catch {
      // ignore session storage limits
    }
  };

  const useCurrentLocation = () => {
    if (!('geolocation' in navigator)) {
      setGeoStatus('Location is not available in this browser. Enter the pickup address manually.');
      return;
    }
    setGeoBusy(true);
    setGeoStatus('Requesting your location…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const label = `Current location · ${position.coords.latitude.toFixed(4)}, ${position.coords.longitude.toFixed(4)}`;
        setPickupPlace(label);
        setGeoBusy(false);
        setGeoStatus('Pickup set to your current location. You can edit it before booking.');
        try {
          sessionStorage.setItem('mahsr_pickup_place', label);
        } catch {
          // ignore
        }
      },
      (geoError) => {
        setGeoBusy(false);
        setGeoStatus(
          geoError.code === geoError.PERMISSION_DENIED
            ? 'Location permission was denied. Enter the pickup address manually.'
            : 'Could not read your location. Enter the pickup address manually.'
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };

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
    setPayQr(null);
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
      setBookingOwner(b.bookingId, user);
      setBooked(b);
      const plan = {
        pickup: pickupPlace.trim(),
        dropoff: dropoffPlace.trim(),
        scheduleEnabled: schedulePickup,
        leadMinutes,
        pickupTime: scheduleTime,
        savedAt: new Date().toISOString(),
      };
      saveStopPlaces(user, plan);
      saveBookingStops(b.bookingId, plan);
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
      <div className="wrap booking-page">
        <section className="booking-panel booking-empty">
          <h1>No seats selected</h1>
          <p>Choose your train and seats before reviewing your booking.</p>
          <button type="button" className="btn" onClick={() => navigate('/seat')}>
            Go to seat selection
          </button>
        </section>
      </div>
    );
  }

  const from = stationName(firstLeg?.fromStation || firstLeg?.from);
  const to = stationName(lastLeg?.toStation || lastLeg?.to);

  return (
    <div className="wrap booking-page">
      <header className="booking-heading">
        <h1>Review your journey</h1>
        <p>Check your train and passenger details before you pay.</p>
      </header>

      <div className="booking-grid">
        <div className="booking-panel-stack">
          <section className="booking-panel" aria-labelledby="review-journey-title">
            <div className="booking-section">
              <div className="booking-section-heading">
                <h2 id="review-journey-title">Rail itinerary</h2>
                <time dateTime={date}>{date}</time>
              </div>
              <div className="booking-route">
                <div><strong className="tabular">{firstLeg?.dep}</strong><span>{from}</span></div>
                <div className="booking-route-line" aria-hidden="true" />
                <div><strong className="tabular">{lastLeg?.arr}</strong><span>{to}</span></div>
              </div>
              <p className="booking-meta">
                {legs.length === 1 ? 'Direct · Stay on board' : `${legs.length - 1} train ${legs.length === 2 ? 'change' : 'changes'}`}
                {' · Times in IST'}
              </p>
            </div>
            <div className="booking-section">
              <dl className="booking-facts">
                {legs.map((leg, idx) => {
                  const legSeats = seats.filter(
                    (seat) => seat.serviceId === leg.serviceId && (seat.legIndex === undefined || seat.legIndex === idx)
                  );
                  const legClass = legSeats[0]?.classId || (String(legSeats[0]?.coach || '').startsWith('E') ? 'EC' : 'CC');
                  return (
                    <div key={`${leg.serviceId}-${idx}`}>
                      <dt>
                        <strong>{leg.serviceId}</strong> <span className="booking-tag">{legClass}</span>
                        <span>{stationName(leg.fromStation || leg.from)} to {stationName(leg.toStation || leg.to)} · {leg.dep}–{leg.arr}</span>
                      </dt>
                      <dd>{legSeats.map((seat) => `${seat.coach}/${seat.seat}`).join(', ') || 'No seats'}</dd>
                    </div>
                  );
                })}
              </dl>
              <button type="button" className="btn-outline booking-inline-action" onClick={() => navigate('/seat')}>
                Change seats
              </button>
            </div>
          </section>

          <section className="booking-panel booking-section" aria-labelledby="passenger-details-title">
            <div className="booking-section-heading">
              <h2 id="passenger-details-title">Passenger details</h2>
              <span>{party} adult{party > 1 ? 's' : ''}</span>
            </div>
            <div className="field">
              <label htmlFor="passenger-name-input">Passenger name</label>
              <input
                id="passenger-name-input"
                autoComplete="name"
                required
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  try {
                    sessionStorage.setItem('mahsr_passenger_name', event.target.value);
                  } catch {
                    // Keep edits usable even if session storage is unavailable.
                  }
                }}
                placeholder="Display name on ticket"
              />
            </div>
          </section>

          <section className="booking-panel booking-section" aria-labelledby="pickup-dropoff-title">
            <div className="booking-section-heading">
              <h2 id="pickup-dropoff-title">Pickup and drop-off</h2>
              <span>{stationName(firstLeg?.fromStation || firstLeg?.from)} to {stationName(lastLeg?.toStation || lastLeg?.to)}</span>
            </div>
            <div className="booking-field-row">
              <div className="field">
                <label htmlFor="pickup-place">Pickup · to {stationName(firstLeg?.fromStation || firstLeg?.from)} station</label>
                <input
                  id="pickup-place"
                  value={pickupPlace}
                  onChange={(event) => setPickupPlace(event.target.value)}
                  onBlur={persistStops}
                  placeholder="Home, hotel or landmark"
                />
                <button
                  type="button"
                  className="btn-ghost booking-inline-action"
                  onClick={useCurrentLocation}
                  disabled={geoBusy}
                >
                  {geoBusy ? 'Finding location…' : 'Use my current location'}
                </button>
                {geoStatus && (
                  <p className="booking-meta" role="status">
                    {geoStatus}
                  </p>
                )}
              </div>
              <div className="field">
                <label htmlFor="dropoff-place">Drop-off · from {stationName(lastLeg?.toStation || lastLeg?.to)} station</label>
                <input
                  id="dropoff-place"
                  value={dropoffPlace}
                  onChange={(event) => setDropoffPlace(event.target.value)}
                  onBlur={persistStops}
                  placeholder="Home, hotel or landmark"
                />
              </div>
            </div>

            <dl className="booking-facts">
              {firstMile && firstMile.mode !== 'none' && (
                <div>
                  <dt>
                    <strong>To {stationName(firstLeg?.fromStation || firstLeg?.from)} · {firstMile.name || firstMile.mode}</strong>
                    <span>
                      {firstMile.mode === 'station'
                        ? 'Already at the station entrance'
                        : `Leave by ${firstMile.leaveBy || 'the scheduled time'}${firstMile.arriveEntrance ? `, reach the entrance by ${firstMile.arriveEntrance}` : ''}`}
                    </span>
                  </dt>
                  <dd className="tabular">
                    {firstMileMinutes != null ? `~${firstMileMinutes} min` : 'Est. time at search'}
                    {firstMile.fare ? ` · ${fmtFare(firstMile.fare)}` : ''}
                  </dd>
                </div>
              )}
              {lastMile && lastMile.mode !== 'none' && (
                <div>
                  <dt>
                    <strong>From {stationName(lastLeg?.toStation || lastLeg?.to)} · {lastMile.name || lastMile.mode}</strong>
                    <span>
                      {lastMile.from && lastMile.to && `${lastMile.from} to ${lastMile.to}`}
                      {lastMile.homeArrival && ` · home arrival ${lastMile.homeArrival}`}
                    </span>
                  </dt>
                  <dd className="tabular">
                    {lastMileMinutes != null ? `~${lastMileMinutes} min` : 'Est. time at search'}
                    {lastMile.fare ? ` · ${fmtFare(lastMile.fare)}` : ''}
                  </dd>
                </div>
              )}
            </dl>

            <div className="booking-group-option">
              <label className="booking-checkbox">
                <input
                  type="checkbox"
                  checked={schedulePickup}
                  onChange={(event) => setSchedulePickup(event.target.checked)}
                />
                <span>Schedule the first-mile pickup in advance</span>
              </label>
              {schedulePickup && (
                <label className="booking-checkbox booking-checkbox-select">
                  <span>Pickup</span>
                  <select
                    value={leadMinutes}
                    onChange={(event) => setLeadMinutes(parseInt(event.target.value, 10))}
                  >
                    <option value={15}>15 minutes before leave-by</option>
                    <option value={30}>30 minutes before leave-by</option>
                    <option value={45}>45 minutes before leave-by</option>
                    <option value={60}>60 minutes before leave-by</option>
                  </select>
                </label>
              )}
              {schedulePickup && (
                <p className="booking-meta" role="status">
                  Demo confirmation: pickup scheduled for {scheduleTime || 'the selected time'} at{' '}
                  {pickupPlace || 'the pickup address'}. No real vehicle is dispatched.
                </p>
              )}
            </div>

            <p className="booking-meta">
              Pay local operators separately. Times are estimates and re-check against the live clock.
              {externalEstimateTotal > 0 && ` Estimated external total ${fmtFare(externalEstimateTotal)}.`}
            </p>
          </section>

          {error && !dialogOpen && (
            <div className="status error" role="alert">
              <p>{error}</p>
              {conflictSeat && (
                <button type="button" className="btn-outline booking-inline-action" onClick={() => navigate('/seat')}>
                  Return to seat selection
                </button>
              )}
            </div>
          )}
        </div>

        <aside className="booking-panel booking-summary" aria-labelledby="payment-summary-title">
          <div className="booking-summary-banner">
            <h2 id="payment-summary-title">Payment summary</h2>
            <p>Rail fares · {party} adult{party > 1 ? 's' : ''}</p>
          </div>
          <div className="booking-summary-body">
            <dl className="booking-facts">
              {legs.map((leg, idx) => {
                const legSeats = seats.filter(
                  (seat) => seat.serviceId === leg.serviceId && (seat.legIndex === undefined || seat.legIndex === idx)
                );
                const legSegs = segmentSeats.filter((seat) => seat.serviceId === leg.serviceId);
                const legBaseTotal = legSegs.reduce((sum, seat) => sum + (seat.baseFare || 0), 0);
                const legMult = legSegs[0]?.multiplier ?? 1;
                const legClass = legSegs[0]?.classId || 'CC';
                const legTotal = legSegs.reduce((sum, seat) => sum + (seat.fare || 0), 0) ||
                  (leg.fare || 0) * Math.max(1, legSeats.length);
                return (
                  <div key={`fare-${leg.serviceId}-${idx}`}>
                    <dt>
                      <strong>{leg.serviceId} · {legClass}</strong>
                      <span>{stationName(leg.fromStation || leg.from)} to {stationName(leg.toStation || leg.to)}</span>
                      {legBaseTotal > 0 && <span>{fmtFare(legBaseTotal)} × {legMult}</span>}
                    </dt>
                    <dd className="tabular">{fmtFare(legTotal)}</dd>
                  </div>
                );
              })}
            </dl>
            <div className="booking-total">
              <span>Rail payable total</span>
              <strong className="tabular">{fmtFare(railTotal)}</strong>
            </div>
            <div className="booking-actions">
              <button type="button" className="btn" disabled={!name.trim() || busy} onClick={openConfirmDialog}>
                Confirm &amp; pay · {fmtFare(railTotal)}
              </button>
              <p>Demo payment. No money or credentials required.</p>
            </div>
            <p className="booking-hold-note">Your seats are held together for 10 minutes during payment. If a seat becomes unavailable, you’ll need to choose seats again.</p>
          </div>
        </aside>
      </div>

      {dialogOpen && (
        <div className="booking-dialog-overlay">
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="demo-pay-title"
            className="booking-panel booking-dialog"
          >
            <div className="booking-section-heading">
              <h2 id="demo-pay-title">Demo payment</h2>
              <button type="button" className="btn-outline" disabled={busy} onClick={() => setDialogOpen(false)} aria-label="Close payment dialog">
                Close
              </button>
            </div>
            <div className="booking-total booking-dialog-total">
              <span>Rail payable total</span>
              <strong className="tabular">{fmtFare(railTotal)}</strong>
            </div>
            <p className="booking-meta">
              <strong>{name.trim()}</strong> · {seats.map((seat) => `${seat.serviceId} ${seat.coach}/${seat.seat}`).join(', ')}
            </p>
            <fieldset className="booking-payment-options" disabled={busy}>
              <legend>Payment method</legend>
              <div>
                {[
                  { id: 'upi' as const, label: 'UPI QR' },
                  { id: 'card' as const, label: 'Card' },
                  { id: 'netbanking' as const, label: 'NetBanking' },
                ].map((method) => (
                  <label className="booking-choice booking-payment-option" key={method.id}>
                    <input
                      type="radio"
                      name="payment-method"
                      value={method.id}
                      checked={payMethod === method.id}
                      onChange={() => setPayMethod(method.id)}
                    />
                    <span>{method.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className={`booking-payment-detail${payMethod === 'upi' ? ' booking-payment-upi' : ''}`}>
              {payMethod === 'upi' && (
                <>
                  {payQr && <img src={payQr} width="150" height="150" alt={`Demo UPI QR for ${fmtFare(railTotal)}`} />}
                  <strong>mahsr.demo@okicici · {fmtFare(railTotal)}</strong>
                  <p>Use “Simulate payment” below to complete the demo. No money is debited.</p>
                </>
              )}
              {payMethod === 'card' && (
                <>
                  <strong>Demo Visa / RuPay Card</strong>
                  <span className="tabular">•••• •••• •••• 4242 · Exp 12/29</span>
                  <p>No card is charged.</p>
                </>
              )}
              {payMethod === 'netbanking' && (
                <>
                  <strong>Demo NetBanking</strong>
                  <span>Instant corridor settlement · {fmtFare(railTotal)}</span>
                  <p>The demo stays on this page.</p>
                </>
              )}
            </div>
            {error && <div className="status error" role="alert">{error}</div>}
            <div className="booking-actions">
              {conflictSeat ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setDialogOpen(false);
                    navigate('/seat');
                  }}
                >
                  Return to seat selection
                </button>
              ) : (
                <button type="button" className="btn" disabled={busy} onClick={simulatePayment}>
                  {busy ? 'Simulating payment…' : 'Simulate payment'}
                </button>
              )}
              {busy && <p role="status">Confirming your rail booking…</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
