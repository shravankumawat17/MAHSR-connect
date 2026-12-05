import { useState, useEffect, useMemo } from 'react';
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
    if (!leg) return;
    const updatedMap = { ...classByLeg, [activeLegIdx]: nextClassId };
    setClassByLeg(updatedMap);
    try {
      sessionStorage.setItem('mahsr_class_by_leg', JSON.stringify(updatedMap));
    } catch {}
    setConflictNotice('');
    try {
      const res = await api.seats(leg.serviceId, leg.from, leg.to, date, nextClassId);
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
      setError(e?.message || 'Could not load class seats');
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

  const toggleSeat = (coach: string, label: string, free: boolean) => {
    if (!free) return;
    const full = `${coach}/${label}`;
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

  if (busy) {
    return (
      <div className="card" style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
        Loading seat map…
      </div>
    );
  }

  if (error) {
    return (
      <div className="card" style={{ padding: 48, textAlign: 'center' }}>
        <p style={{ color: '#8a1f1f', marginBottom: 16 }}>{error}</p>
        <button className="btn-outline" onClick={() => navigate('/search')}>
          Back to search
        </button>
      </div>
    );
  }

  if (!currentSeatsData) return null;

  const rows = currentSeatsData.seatLayout?.rows || [11, 12, 13, 14];
  const layoutLetters = currentSeatsData.seatLayout?.letters || ['A', 'B', 'C', 'D'];
  const aisleAfter = currentSeatsData.seatLayout?.aisleBetween?.[0] || layoutLetters[1];
  const columns: string[] = [];
  for (const l of layoutLetters) {
    columns.push(l);
    if (l === aisleAfter) columns.push('');
  }
  const windowLetters = currentSeatsData.seatLayout?.windows || ['A', 'D'];
  const freeSeatsInCoach = (coachObj?.seats || []).filter((s) => s.free);
  const baseRailFare =
    typeof journey?.railFare === 'number'
      ? journey.railFare
      : typeof journey?.fare === 'number'
        ? journey.fare
        : legs.reduce((sum, l) => sum + (l.fare || 0), 0);
  const railFare = Math.round(
    legs.reduce((sum, l, idx) => {
      const legClsId = seatsByLeg[idx]?.classId || classByLeg[idx] || defaultClassId;
      const mult = classesList.find((c) => c.id === legClsId)?.fareMultiplier ?? 1;
      return sum + (l.fare || 0) * mult;
    }, 0) || baseRailFare * currentMultiplier
  );

  return (
    <div className="wrap">
      <style>{`
        @media (min-width: 901px) {
          .seat-picker-card { order: 2; }
          .seat-summary-card { order: 1; }
        }
      `}</style>

      <div style={{ marginBottom: 12 }}>
        <div className="eyebrow">
          {legs.length > 1
            ? `Train ${activeLegIdx + 1} of ${legs.length} · ${currentLeg.serviceId}`
            : `${currentLeg.serviceId} · Direct`}
          {' / '}
          {stationName(currentLeg.from)} to {stationName(currentLeg.to)}
          {currentLeg.dep ? ` / ${currentLeg.dep}` : ''}
        </div>
        <h1>Choose your seat{party > 1 ? 's' : ''}</h1>
      </div>

      {legs.length > 1 && (
        <div
          className="card"
          style={{ padding: '12px 16px', marginBottom: 16 }}
          role="region"
          aria-label="Connecting train legs"
        >
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            {legs.map((leg, idx) => {
              const chosen = selectedByLeg[idx] || [];
              const isCurrent = idx === activeLegIdx;
              return (
                <button
                  key={`${leg.serviceId}-${idx}`}
                  type="button"
                  onClick={() => setActiveLegIdx(idx)}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={isCurrent ? 'btn' : 'btn-outline'}
                  style={{ flex: '1 1 220px', justifyContent: 'space-between', padding: '10px 14px' }}
                >
                  <span>
                    Train {idx + 1} of {legs.length}: {leg.serviceId} ({stationName(leg.from)} →{' '}
                    {stationName(leg.to)})
                  </span>
                  <span style={{ fontWeight: 800 }}>
                    {chosen.length === party ? chosen.join(', ') : `Pick ${party}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {conflictNotice && (
        <div className="status warn" role="alert" style={{ marginBottom: 16 }}>
          {conflictNotice}
        </div>
      )}

      <div className="grid">
        {/* Seat picker FIRST in DOM so mobile places it at the top with no clipped right column */}
        <section className="card card-body seat-picker-card" aria-label="Coach and seat picker">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 10,
            }}
          >
            <h2>Choose a coach</h2>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {currentClassId} · {availability.length} coaches · open {activeCoach}
            </span>
          </div>

          <div className="field" style={{ marginBottom: 12 }}>
            <label htmlFor="class-select">Travel class</label>
            <select
              id="class-select"
              value={currentClassId}
              onChange={(e) => handleClassChange(e.target.value)}
            >
              {classesList.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.id} — {cls.name} ({cls.fareMultiplier}× fare)
                </option>
              ))}
            </select>
          </div>

          <img
            src="/art/train.png"
            alt="Illustrative four-car bullet train"
            style={{
              width: '100%',
              height: 'auto',
              display: 'block',
              objectFit: 'contain',
              marginBottom: 4,
            }}
          />

          <div className="strip" role="group" aria-label="Select coach">
            {availability.map((coach) => {
              const isSelectedCoach = coach.coach === activeCoach;
              const selectedCount = currentSelected.filter((s) =>
                s.startsWith(`${coach.coach}/`)
              ).length;
              const freeCount = coach.seats.filter((s) => s.free).length;
              return (
                <button
                  key={coach.coach}
                  type="button"
                  aria-pressed={isSelectedCoach}
                  className={isSelectedCoach ? 'selected' : ''}
                  onClick={() => setCoachForLeg(coach.coach)}
                  aria-label={`Coach ${coach.coach}, ${freeCount} free${
                    selectedCount > 0 ? `, ${selectedCount} selected` : ''
                  }`}
                  style={{
                    border: '1px solid var(--border-strong)',
                    padding: '8px 4px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 2,
                  }}
                >
                  <span style={{ fontWeight: 800, fontSize: 15 }}>{coach.coach}</span>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '1px 5px',
                      borderRadius: 999,
                      background: isSelectedCoach ? 'rgba(255,255,255,0.22)' : 'var(--teal-soft)',
                      color: isSelectedCoach ? '#fff' : 'var(--teal-dark)',
                    }}
                  >
                    {currentClassId}
                  </span>
                  <span style={{ fontSize: 11, opacity: 0.85 }}>
                    {selectedCount > 0 ? `${selectedCount} picked` : `${freeCount} free`}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 0.45fr 1fr 1fr',
              gap: 8,
              maxWidth: 400,
              margin: '12px auto 0',
              textAlign: 'center',
              fontSize: 12,
              color: 'var(--text-muted)',
              fontWeight: 600,
            }}
            aria-hidden="true"
          >
            <span>Window</span>
            <span />
            <span>Aisle</span>
            <span />
            <span>Window</span>
          </div>

          <div
            className="seatgrid"
            role="group"
            aria-label={`Seats in Coach ${activeCoach}`}
          >
            {rows.map((row) =>
              columns.map((letter) => {
                if (!letter) {
                  return (
                    <small
                      key={`aisle-${row}`}
                      aria-hidden="true"
                      style={{ color: 'var(--text-muted)', fontWeight: 700, fontSize: 13 }}
                    >
                      {row}
                    </small>
                  );
                }
                const label = `${row}${letter}`;
                const seatInfo = coachObj?.seats.find((s) => s.label === label);
                const free = seatInfo ? seatInfo.free : false;
                const full = `${activeCoach}/${label}`;
                const chosen = currentSelected.includes(full);
                const isWindow = windowLetters.includes(letter);
                return (
                  <button
                    key={full}
                    type="button"
                    disabled={!free}
                    aria-pressed={chosen}
                    aria-label={`Coach ${activeCoach}, Seat ${label}, ${
                      isWindow ? 'Window' : 'Aisle'
                    }, ${chosen ? 'Selected' : free ? 'Available' : 'Taken'}`}
                    onClick={() => toggleSeat(activeCoach, label, free)}
                    style={
                      !free
                        ? {
                            background: '#e3e8e4',
                            color: '#7b8480',
                            textDecoration: 'line-through',
                            cursor: 'not-allowed',
                          }
                        : undefined
                    }
                  >
                    {label}
                  </button>
                );
              })
            )}
          </div>

          <div className="seat-legend" style={{ justifyContent: 'center', marginTop: 12 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span
                className="dot"
                style={{ background: 'var(--amber)', border: '1px solid #b37910' }}
              />
              Gold = selected
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span
                className="dot"
                style={{ background: '#e3e8e4', border: '1px solid var(--border-strong)' }}
              />
              <span style={{ textDecoration: 'line-through' }}>Crossed-out</span> = taken
            </span>
          </div>

          {party > 1 && currentSelected.length === 0 && (
            <div className="status warn" style={{ textAlign: 'center', marginTop: 12 }}>
              Pick {party} seats, or{' '}
              <button
                type="button"
                className="btn-outline"
                style={{ padding: '4px 10px', fontSize: 13, marginLeft: 6 }}
                onClick={selectSuggested}
                disabled={!suggestBlock(availability, party)}
              >
                Select suggested adjacent block
              </button>
            </div>
          )}

          {/* Accessible keyboard seat picker list */}
          <div
            style={{
              marginTop: 16,
              paddingTop: 14,
              borderTop: '1px solid var(--border-soft)',
              display: 'flex',
              gap: 10,
              alignItems: 'center',
              flexWrap: 'wrap',
            }}
          >
            <label
              htmlFor="keyboard-seat-select"
              style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-muted)' }}
            >
              Keyboard seat list ({activeCoach}):
            </label>
            <select
              id="keyboard-seat-select"
              value={
                currentSelected.find((s) => s.startsWith(`${activeCoach}/`)) || ''
              }
              onChange={(e) => {
                const val = e.target.value;
                if (!val) return;
                const sp = seatParts(val);
                if (sp) toggleSeat(sp.coach, `${sp.row}${sp.letter}`, true);
              }}
              style={{ flex: '1 1 180px', minHeight: 44 }}
            >
              <option value="">Choose available seat in {activeCoach}…</option>
              {freeSeatsInCoach.map((s) => {
                const full = `${activeCoach}/${s.label}`;
                return (
                  <option key={full} value={full}>
                    {s.label} ({s.window ? 'Window' : 'Aisle'})
                  </option>
                );
              })}
            </select>
          </div>
        </section>

        {/* Summary card with /art/interior.png beside the seat picker on desktop */}
        <section className="card card-body seat-summary-card" aria-label="Selected seat summary">
          <img
            src="/art/interior.png"
            alt="Illustrative two-by-two carriage interior"
            style={{
              width: '100%',
              height: 'auto',
              borderRadius: 12,
              marginBottom: 14,
              display: 'block',
            }}
          />
          <div className="eyebrow">Carriage summary</div>
          <h2>
            Coach {activeCoach} ·{' '}
            {currentSelected.length > 0 ? currentSelected.join(', ') : 'No seat selected'}
          </h2>
          <p style={{ fontSize: 14, marginBottom: 12 }}>
            {currentSelected.length > 0
              ? `${
                  windowLetters.includes(currentSelected[0].slice(-1)) ? 'Window' : 'Aisle'
                } seat · `
              : ''}
            {currentClassId} ({currentClassObj?.name}) · {party} adult{party > 1 ? 's' : ''} · Rail fare {fmtFare(railFare)}
            {currentMultiplier !== 1 ? ` (${currentMultiplier}×)` : ''}
          </p>

          <div className="breakdown" style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
              Passenger &amp; legs
            </div>
            {legs.map((leg, idx) => {
              const picks = selectedByLeg[idx] || [];
              return (
                <div className="breakdown-row" key={`${leg.serviceId}-${idx}`}>
                  <span>
                    {leg.serviceId} ({stationName(leg.from)} → {stationName(leg.to)})
                  </span>
                  <strong style={{ color: picks.length === party ? 'var(--teal)' : 'var(--text-muted)' }}>
                    {picks.length > 0 ? picks.join(', ') : 'Pending'}
                  </strong>
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {legs.length > 1 && activeLegIdx > 0 && (
              <button
                type="button"
                className="btn-outline"
                onClick={() => setActiveLegIdx((i) => Math.max(0, i - 1))}
                style={{ flex: '1 1 130px' }}
              >
                ← Train {activeLegIdx} of {legs.length}
              </button>
            )}
            <button
              type="button"
              className="btn"
              disabled={!isLastLeg ? !currentLegComplete : !allLegsComplete}
              onClick={handleContinue}
              style={{ flex: '2 1 180px' }}
            >
              {!isLastLeg
                ? `Next: Train ${activeLegIdx + 2} of ${legs.length} →`
                : 'Continue to review →'}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
