import "./booking.css";
import { useState, useEffect, useMemo, useRef } from 'react';
import CoachTrain3D from '../components/CoachTrain3D';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { CoachAvailability, SeatInfo, SeatsResponse } from '../types/api';

interface StoredSeatSelection {
  legIndex: number;
  serviceId: string;
  from: string;
  to: string;
  dep?: string;
  arr?: string;
  coach: string;
  seat: string;
  classId?: string;
  segments: number[];
  fare?: number;
}

interface NormalizedLeg {
  legIndex: number;
  serviceId: string;
  railType?: string;
  from: string;
  to: string;
  dep: string;
  arr: string;
  fare?: number;
}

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

function stationName(code: string): string {
  return STATION_NAMES[code] || code;
}

function fmtFare(n: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
  }).format(n);
}

function seatParts(label: string): { coach: string; row: string; letter: string } | null {
  const m = /^([A-Z]\d+)\/(\d+)([A-Z])$/.exec(String(label));
  return m ? { coach: m[1], row: m[2], letter: m[3] } : null;
}

function suggestBlock(availability: CoachAvailability[], count: number): string[] | null {
  if (count <= 1 || !Array.isArray(availability)) return null;
  for (const coach of availability) {
    const coachSeats = Array.isArray(coach?.seats) ? coach.seats : [];
    const byRow: Record<number, SeatInfo[]> = {};
    for (const s of coachSeats) {
      (byRow[s.row] = byRow[s.row] || []).push(s);
    }
    for (const row of Object.keys(byRow)
      .map(Number)
      .sort((a, b) => a - b)) {
      const seats = byRow[row];
      let run = 0;
      for (let i = 0; i < seats.length; i++) {
        if (seats[i].free) {
          run++;
          if (run === count) {
            return seats.slice(i - count + 1, i + 1).map((s) => `${coach.coach}/${s.label}`);
          }
        } else {
          run = 0;
        }
      }
    }
  }
  return null;
}

export default function SeatSelection({ navigate }: { navigate: (to: string) => void }) {
  const { scenario } = useApp();

  const rawJourney = sessionStorage.getItem('mahsr_selected_journey');
  const party = Math.max(1, parseInt(sessionStorage.getItem('mahsr_party') || '1', 10) || 1);
  const journey = useMemo(() => {
    try {
      return rawJourney ? JSON.parse(rawJourney) : null;
    } catch {
      return null;
    }
  }, [rawJourney]);

  const date =
    journey?.date ||
    sessionStorage.getItem('mahsr_date') ||
    sessionStorage.getItem('mahsr_search_date') ||
    scenario?.date ||
    '2027-01-29';

  const legs: NormalizedLeg[] = useMemo(() => {
    if (journey?.legs && Array.isArray(journey.legs) && journey.legs.length > 0) {
      return journey.legs.map((l: any, idx: number) => ({
        legIndex: idx,
        serviceId: l.serviceId,
        railType: l.railType,
        from: l.fromStation || l.from || 'BSR',
        to: l.toStation || l.to || 'ADI',
        dep: l.dep || '',
        arr: l.arr || '',
        fare: l.fare,
      }));
    }
    const defaultSvc = scenario?.services?.find(
      (s) => s.id === (scenario?.defaultService || 'H1')
    );
    const firstStop = defaultSvc?.stops?.[0];
    const lastStop = defaultSvc?.stops?.[defaultSvc.stops.length - 1];
    return [
      {
        legIndex: 0,
        serviceId: defaultSvc?.id || scenario?.defaultService || 'H1',
        railType: defaultSvc?.railType || 'bullet',
        from: firstStop?.station || 'BSR',
        to: lastStop?.station || 'ADI',
        dep: firstStop?.dep || '08:30',
        arr: lastStop?.arr || '11:00',
        fare:
          defaultSvc?.segmentFares?.reduce((a, b) => a + b, 0) ??
          defaultSvc?.fare ??
          1200,
      },
    ];
  }, [journey, scenario]);

  const classesList = useMemo(() => {
    if (Array.isArray(scenario?.classes) && scenario.classes.length > 0) {
      return scenario.classes;
    }
    return [
      {
        id: 'EC' as const,
        name: 'Executive Chair Car',
        formation: ['E1', 'E2'],
        seatLayout: { rows: [1, 2, 3, 4, 5], letters: ['A', 'C', 'D', 'F'], aisleBetween: ['C', 'D'], windows: ['A', 'F'] },
        fareMultiplier: 2.0,
      },
      {
        id: 'CC' as const,
        name: 'Chair Car',
        formation: ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8'],
        seatLayout: { rows: [11, 12, 13, 14, 15, 16, 17, 18], letters: ['A', 'B', 'C', 'D'], aisleBetween: ['B', 'C'], windows: ['A', 'D'] },
        fareMultiplier: 1.0,
      },
    ];
  }, [scenario]);

  const defaultClassId = scenario?.defaultClass || 'CC';

  const [classByLeg, setClassByLeg] = useState<Record<number, string>>(() => {
    try {
      const raw = sessionStorage.getItem('mahsr_class_by_leg');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {}
    return {};
  });

  const [activeLegIdx, setActiveLegIdx] = useState(0);
  const [seatsByLeg, setSeatsByLeg] = useState<Record<number, SeatsResponse>>({});
  const [selectedByLeg, setSelectedByLeg] = useState<Record<number, string[]>>({});
  const [activeCoachByLeg, setActiveCoachByLeg] = useState<Record<number, string>>({});
  const [conflictNotice, setConflictNotice] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [changingClass, setChangingClass] = useState(false);
  const [classError, setClassError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError('');

    Promise.all(
      legs.map((leg, idx) =>
        api.seats(leg.serviceId, leg.from, leg.to, date, classByLeg[idx] || defaultClassId)
      )
    )
      .then((responses) => {
        if (cancelled) return;
        const nextSeatsByLeg: Record<number, SeatsResponse> = {};
        const nextSelected: Record<number, string[]> = {};
        const nextCoach: Record<number, string> = {};
        const droppedSeats: string[] = [];

        let savedSeats: StoredSeatSelection[] = [];
        try {
          const rawSaved = sessionStorage.getItem('mahsr_seats');
          if (rawSaved) savedSeats = JSON.parse(rawSaved);
        } catch {
          savedSeats = [];
        }

        const defaultSeat = scenario?.defaultSeat || 'C2/12A';

        responses.forEach((res, idx) => {
          nextSeatsByLeg[idx] = res;
          const leg = legs[idx];
          const legClass = res.classId || classByLeg[idx] || defaultClassId;
          const freeSet = new Set<string>();
          for (const coach of res.availability || []) {
            for (const s of coach.seats || []) {
              if (s.free) freeSet.add(`${coach.coach}/${s.label}`);
            }
          }

          const matchingSaved = Array.isArray(savedSeats)
            ? savedSeats.filter(
                (s) =>
                  s.serviceId === leg.serviceId &&
                  (s.legIndex === undefined || s.legIndex === idx) &&
                  (!s.classId || s.classId === legClass)
              )
            : [];

          const restored: string[] = [];
          for (const s of matchingSaved) {
            const full = `${s.coach}/${s.seat}`;
            if (freeSet.has(full)) {
              if (!restored.includes(full)) restored.push(full);
            } else {
              droppedSeats.push(`${leg.serviceId} ${full}`);
            }
          }

          if (restored.length > 0) {
            nextSelected[idx] = restored.slice(0, party);
          } else if (party === 1 && droppedSeats.length === 0 && legClass === 'CC' && freeSet.has(defaultSeat)) {
            nextSelected[idx] = [defaultSeat];
          } else {
            nextSelected[idx] = [];
          }

          const chosenFirst = nextSelected[idx][0];
          const chosenCoach = chosenFirst ? seatParts(chosenFirst)?.coach : null;
          const fallbackCoach =
            (legClass === 'CC' && res.availability?.find((c) => c.coach === 'C2')?.coach) ||
            res.availability?.[0]?.coach ||
            'C1';
          nextCoach[idx] = chosenCoach || fallbackCoach;
        });

        setSeatsByLeg(nextSeatsByLeg);
        setSelectedByLeg(nextSelected);
        setActiveCoachByLeg(nextCoach);
        if (droppedSeats.length > 0) {
          setConflictNotice(
            `Previously selected seat (${droppedSeats.join(', ')}) is no longer available. Please choose another seat.`
          );
        } else {
          setConflictNotice('');
        }
      })
      .catch((e: any) => {
        if (!cancelled) setError(e?.message || 'Seats unavailable');
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });

    return () => {
      cancelled = true;
    };
  }, [legs, date, party, scenario?.defaultSeat, defaultClassId]);

  const handleClassChange = async (nextClassId: string) => {
    const leg = legs[activeLegIdx];
    if (!leg || changingClass) return;
    setChangingClass(true);
    setClassError('');
    setConflictNotice('');
    try {
      const res = await api.seats(leg.serviceId, leg.from, leg.to, date, nextClassId);
      const updatedMap = { ...classByLeg, [activeLegIdx]: nextClassId };
      setClassByLeg(updatedMap);
      try {
        sessionStorage.setItem('mahsr_class_by_leg', JSON.stringify(updatedMap));
      } catch {}
      setSeatsByLeg((prev) => ({ ...prev, [activeLegIdx]: res }));
      const freeSet = new Set<string>();
      for (const coach of res.availability || []) {
        for (const s of coach.seats || []) {
          if (s.free) freeSet.add(`${coach.coach}/${s.label}`);
        }
      }
      const defaultSeat = scenario?.defaultSeat || 'C2/12A';
      const nextPick =
        party === 1 && nextClassId === 'CC' && freeSet.has(defaultSeat)
          ? [defaultSeat]
          : [];
      setSelectedByLeg((prev) => ({ ...prev, [activeLegIdx]: nextPick }));
      const fallbackCoach =
        (nextClassId === 'CC' && res.availability?.find((c) => c.coach === 'C2')?.coach) ||
        res.availability?.[0]?.coach ||
        'E1';
      setActiveCoachByLeg((prev) => ({ ...prev, [activeLegIdx]: fallbackCoach }));
    } catch (e: any) {
      setClassError(e?.message || 'Could not load class seats. Try selecting the class again.');
    } finally {
      setChangingClass(false);
    }
  };

  const currentLeg = legs[activeLegIdx] || legs[0];
  const currentSeatsData = seatsByLeg[activeLegIdx];
  const currentClassId =
    currentSeatsData?.classId || classByLeg[activeLegIdx] || defaultClassId;
  const currentClassObj =
    classesList.find((c) => c.id === currentClassId) || classesList[classesList.length - 1];
  const currentMultiplier =
    currentSeatsData?.fareMultiplier ?? currentClassObj?.fareMultiplier ?? 1;
  const currentSelected = selectedByLeg[activeLegIdx] || [];
  const availability = currentSeatsData?.availability || [];
  const activeCoach =
    activeCoachByLeg[activeLegIdx] || availability[0]?.coach || 'C2';
  const coachObj =
    availability.find((c) => c.coach === activeCoach) || availability[0];

  const setCoachForLeg = (coach: string) => {
    setActiveCoachByLeg((prev) => ({ ...prev, [activeLegIdx]: coach }));
  };

  const [seatToast, setSeatToast] = useState<{ label: string; kind: 'add' | 'remove' } | null>(null);
  const seatToastTimer = useRef<number | null>(null);
  const announceSeat = (label: string, kind: 'add' | 'remove') => {
    setSeatToast({ label, kind });
    if (seatToastTimer.current) window.clearTimeout(seatToastTimer.current);
    seatToastTimer.current = window.setTimeout(() => setSeatToast(null), 2200);
  };
  useEffect(
    () => () => {
      if (seatToastTimer.current) window.clearTimeout(seatToastTimer.current);
    },
    []
  );

  const toggleSeat = (coach: string, label: string, free: boolean) => {
    if (!free) return;
    const full = `${coach}/${label}`;
    const removing = party > 1 && (selectedByLeg[activeLegIdx] || []).includes(full);
    announceSeat(label, removing ? 'remove' : 'add');
    setSelectedByLeg((prev) => {
      const existing = prev[activeLegIdx] || [];
      if (party === 1) {
        return { ...prev, [activeLegIdx]: [full] };
      }
      if (existing.includes(full)) {
        return { ...prev, [activeLegIdx]: existing.filter((s) => s !== full) };
      }
      if (existing.length >= party) {
        return { ...prev, [activeLegIdx]: [...existing.slice(1), full] };
      }
      return { ...prev, [activeLegIdx]: [...existing, full] };
    });
  };

  const selectSuggested = () => {
    if (party <= 1 || !currentSeatsData) return;
    const block = suggestBlock(currentSeatsData.availability, party);
    if (block) {
      setSelectedByLeg((prev) => ({ ...prev, [activeLegIdx]: block }));
      const sp = seatParts(block[0]);
      if (sp) setCoachForLeg(sp.coach);
    }
  };

  const allLegsComplete = legs.every(
    (_, idx) => (selectedByLeg[idx] || []).length === party
  );
  const currentLegComplete = currentSelected.length === party;
  const isLastLeg = activeLegIdx >= legs.length - 1;

  const handleContinue = () => {
    if (!isLastLeg) {
      if (currentLegComplete) setActiveLegIdx((i) => Math.min(legs.length - 1, i + 1));
      return;
    }
    if (!allLegsComplete) return;

    const payload: StoredSeatSelection[] = [];
    legs.forEach((leg, idx) => {
      const chosen = selectedByLeg[idx] || [];
      const segments = seatsByLeg[idx]?.segments || [0];
      const legClassId = seatsByLeg[idx]?.classId || classByLeg[idx] || defaultClassId;
      for (const full of chosen) {
        const sp = seatParts(full);
        if (!sp) continue;
        payload.push({
          legIndex: idx,
          serviceId: leg.serviceId,
          from: leg.from,
          to: leg.to,
          dep: leg.dep,
          arr: leg.arr,
          coach: sp.coach,
          seat: `${sp.row}${sp.letter}`,
          classId: legClassId,
          segments,
          fare: leg.fare,
        });
      }
    });

    sessionStorage.setItem('mahsr_seats', JSON.stringify(payload));
    if (payload[0]) {
      sessionStorage.setItem('mahsr_seat', `${payload[0].coach}/${payload[0].seat}`);
    }
    navigate('/review');
  };

  if (busy || error || !currentSeatsData) {
    return (
      <div className="wrap booking-page">
        <header className="booking-heading">
          <h1>Choose your seat{party > 1 ? 's' : ''}</h1>
        </header>
        <section className="booking-panel booking-empty" aria-busy={busy}>
          {busy ? (
            <>
              <p role="status">Loading seat availability…</p>
              <div className="booking-skeleton" aria-hidden="true" />
            </>
          ) : (
            <>
              <h2>Seats are unavailable</h2>
              <p role="alert">{error || 'The seat map could not be loaded.'}</p>
              <button type="button" className="btn-outline" onClick={() => navigate('/search')}>
                Back to search
              </button>
            </>
          )}
        </section>
      </div>
    );
  }

  const rows = currentSeatsData.seatLayout?.rows || [11, 12, 13, 14];
  const layoutLetters = currentSeatsData.seatLayout?.letters || ['A', 'B', 'C', 'D'];
  const aisleAfter = currentSeatsData.seatLayout?.aisleBetween?.[0] || layoutLetters[1];
  const columns = layoutLetters.flatMap((letter) => letter === aisleAfter ? [letter, ''] : [letter]);
  const windowLetters = currentSeatsData.seatLayout?.windows || ['A', 'D'];
  const freeSeatsInCoach = (coachObj?.seats || []).filter((seat) => seat.free);
  const selectedInCoach = currentSelected.filter((seat) => seat.startsWith(`${activeCoach}/`)).length;
  const suggested = suggestBlock(availability, party);
  const baseRailFare =
    typeof journey?.railFare === 'number'
      ? journey.railFare
      : typeof journey?.fare === 'number'
        ? journey.fare
        : legs.reduce((sum, leg) => sum + (leg.fare || 0), 0);
  const railFare = Math.round(
    legs.reduce((sum, leg, idx) => {
      const classId = seatsByLeg[idx]?.classId || classByLeg[idx] || defaultClassId;
      const multiplier = classesList.find((travelClass) => travelClass.id === classId)?.fareMultiplier ?? 1;
      return sum + (leg.fare || 0) * multiplier;
    }, 0) || baseRailFare * currentMultiplier
  );

  return (
    <div className="wrap booking-page">
      <header className="booking-heading">
        <h1>Choose your seat{party > 1 ? 's' : ''}</h1>
        <p>
          {stationName(currentLeg.from)} to {stationName(currentLeg.to)}
          {' · '}{currentLeg.serviceId}
          {currentLeg.dep ? ` · Departs ${currentLeg.dep} IST` : ''}
          {legs.length === 1 ? ' · Direct' : ''}
        </p>
      </header>

      {legs.length > 1 && (
        <div className="booking-leg-picker" role="group" aria-label="Connecting trains">
          {legs.map((leg, idx) => {
            const count = (selectedByLeg[idx] || []).length;
            return (
              <button
                key={`${leg.serviceId}-${idx}`}
                type="button"
                className="booking-choice"
                onClick={() => setActiveLegIdx(idx)}
                disabled={changingClass}
                aria-current={idx === activeLegIdx ? 'step' : undefined}
              >
                <strong>Train {idx + 1} of {legs.length} · {leg.serviceId}</strong>
                <span>{stationName(leg.from)} to {stationName(leg.to)}</span>
                <small>{count} of {party} seats selected</small>
              </button>
            );
          })}
        </div>
      )}

      {conflictNotice && <p className="status warn booking-notice" role="alert">{conflictNotice}</p>}

      <div className="booking-grid">
        <section className="booking-panel booking-panel-stack" aria-label="Class, coach and seat selection">
          <div className="booking-section">
            <div className="booking-section-heading">
              <h2>Travel class</h2>
              {changingClass && <span role="status">Loading class seats…</span>}
            </div>
            {classError && <p className="status error booking-notice" role="alert">{classError}</p>}
            <div className="booking-class-options" role="group" aria-label="Travel class">
              {classesList.map((travelClass) => (
                <button
                  key={travelClass.id}
                  type="button"
                  className="booking-choice"
                  aria-pressed={travelClass.id === currentClassId}
                  disabled={changingClass}
                  onClick={() => {
                    if (travelClass.id !== currentClassId) void handleClassChange(travelClass.id);
                  }}
                >
                  <strong>{travelClass.name}</strong>
                  <span>{travelClass.id} · {travelClass.fareMultiplier}× fare</span>
                </button>
              ))}
            </div>
          </div>

          <div className="booking-section" aria-busy={changingClass}>
            <div className="booking-section-heading">
              <h2>Choose a coach</h2>
              <span>{availability.length} coaches · {currentClassId}</span>
            </div>
            {availability.length > 0 ? (
              <CoachTrain3D
                coaches={availability}
                activeCoach={activeCoach}
                selectedSeats={currentSelected}
                onSelect={setCoachForLeg}
                disabled={changingClass}
              />
            ) : (
              <p className="status warn">This class has no available coaches. Try another class.</p>
            )}
          </div>

          {coachObj && (
            <div className="booking-section" aria-busy={changingClass}>
              <div className="booking-section-heading">
                <h2>Coach {activeCoach} seats</h2>
                <span>{selectedInCoach} selected in this coach</span>
              </div>
              {seatToast && (
                <div
                  key={`${seatToast.label}-${seatToast.kind}`}
                  className={`seat-toast is-${seatToast.kind}`}
                  role="status"
                >
                  <span className="seat-toast-icon" aria-hidden="true">
                    {seatToast.kind === 'add' ? '✓' : '↺'}
                  </span>
                  <span>
                    Seat <strong>{seatToast.label}</strong>{' '}
                    {seatToast.kind === 'add' ? 'selected' : 'released'}
                  </span>
                </div>
              )}
              {party > 1 && currentSelected.length === 0 && (
                <div className="booking-group-option">
                  <p>{suggested ? 'A group of seats is available in the same row.' : 'Choose seats individually. No adjacent block is available.'}</p>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={selectSuggested}
                    disabled={!suggested || changingClass}
                  >
                    Select suggested adjacent block
                  </button>
                </div>
              )}

              <div className="booking-seat-map">
                <div className="booking-seat-legend" aria-label="Seat legend">
                  <span><i className="booking-seat-key" aria-hidden="true" /> Available</span>
                  <span><i className="booking-seat-key is-selected" aria-hidden="true" /> Selected</span>
                  <span><i className="booking-seat-key is-taken" aria-hidden="true" /> Taken</span>
                </div>
                <div className="booking-seat-grid" style={{ gridTemplateColumns: columns.map((letter) => letter ? "minmax(0, 1fr)" : "minmax(2rem, .65fr)").join(" ") }} role="group" aria-label={`Seats in Coach ${activeCoach}`}>
                  {columns.map((letter) => (
                    <small key={letter || 'aisle'} className="booking-seat-column" aria-hidden="true">
                      {!letter ? 'Aisle' : windowLetters.includes(letter) ? 'Window' : ''}
                    </small>
                  ))}
                  {rows.flatMap((row) =>
                    columns.map((letter) => {
                      if (!letter) return <small key={`aisle-${row}`} className="booking-aisle" aria-hidden="true">{row}</small>;
                      const label = `${row}${letter}`;
                      const full = `${activeCoach}/${label}`;
                      const free = coachObj.seats.some((seat) => seat.label === label && seat.free);
                      const chosen = currentSelected.includes(full);
                      const position = windowLetters.includes(letter) ? 'Window' : 'Aisle';
                      return (
                        <button
                          key={full}
                          type="button"
                          className={`booking-seat${free ? '' : ' is-taken'}`}
                          disabled={!free || changingClass}
                          aria-pressed={chosen}
                          aria-label={`Coach ${activeCoach}, Seat ${label}, ${position}, ${chosen ? 'Selected' : free ? 'Available' : 'Taken'}`}
                          onClick={() => toggleSeat(activeCoach, label, free)}
                        >
                          {label}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="field booking-seat-list">
                <label htmlFor="keyboard-seat-select">Keyboard seat list</label>
                <select
                  id="keyboard-seat-select"
                  value={party === 1 ? currentSelected.find((seat) => seat.startsWith(`${activeCoach}/`)) || '' : ''}
                  disabled={freeSeatsInCoach.length === 0 || changingClass}
                  onChange={(event) => {
                    const seat = seatParts(event.target.value);
                    if (seat) toggleSeat(seat.coach, `${seat.row}${seat.letter}`, true);
                  }}
                >
                  <option value="">{freeSeatsInCoach.length ? `Choose available seat in ${activeCoach}…` : `No available seats in ${activeCoach}`}</option>
                  {freeSeatsInCoach.map((seat) => {
                    const full = `${activeCoach}/${seat.label}`;
                    return (
                      <option key={full} value={full}>
                        {seat.label} ({seat.window ? 'Window' : 'Aisle'}){currentSelected.includes(full) ? ' · selected' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>
          )}
        </section>

        <aside className="booking-panel booking-summary" aria-labelledby="seat-summary-title">
          <div className="booking-summary-banner">
            <h2 id="seat-summary-title">Seat summary</h2>
            <p>{party} adult{party > 1 ? 's' : ''} · {currentClassObj?.name || currentClassId}</p>
          </div>
          <div className="booking-summary-body">
            <div className="booking-selection" aria-live="polite">
              <strong>{currentSelected.length ? currentSelected.join(', ') : 'No seats selected'}</strong>
              <span>
                {currentSelected.length === 1
                  ? `${windowLetters.includes(currentSelected[0].slice(-1)) ? 'Window' : 'Aisle'} seat`
                  : `${currentSelected.length} of ${party} selected for this train`}
              </span>
            </div>
            <dl className="booking-facts">
              {legs.map((leg, idx) => {
                const picks = selectedByLeg[idx] || [];
                return (
                  <div key={`${leg.serviceId}-${idx}`}>
                    <dt><strong>{leg.serviceId}</strong> · {stationName(leg.from)} to {stationName(leg.to)}</dt>
                    <dd>{picks.length > 0 ? picks.join(', ') : 'Pending'}</dd>
                  </div>
                );
              })}
            </dl>
            <div className="booking-total">
              <span>Rail fare per adult{currentMultiplier !== 1 ? ` · ${currentMultiplier}× class fare` : ''}</span>
              <strong className="tabular">{fmtFare(railFare)}</strong>
            </div>
            <div className="booking-actions">
              <button
                type="button"
                className="btn"
                disabled={changingClass || (isLastLeg ? !allLegsComplete : !currentLegComplete)}
                onClick={handleContinue}
              >
                {isLastLeg ? 'Continue to review' : `Next train (${activeLegIdx + 2} of ${legs.length})`}
              </button>
              {legs.length > 1 && activeLegIdx > 0 && (
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setActiveLegIdx((idx) => Math.max(0, idx - 1))}
                  disabled={changingClass}
                >
                  Back to train {activeLegIdx}
                </button>
              )}
              <p>
                {currentSelected.length < party
                  ? `Select ${party - currentSelected.length} more ${party - currentSelected.length === 1 ? 'seat' : 'seats'} to continue.`
                  : isLastLeg && !allLegsComplete ? 'Finish selecting seats for your other train.' : null}
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
