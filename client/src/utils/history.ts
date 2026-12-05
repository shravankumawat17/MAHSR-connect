import type { TripSnapshot } from '../types/api';

export const HISTORY_STORAGE_KEY = 'mahsr_journey_history';

export const STATION_NAMES: Record<string, string> = {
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

export type HistoryStatus = 'upcoming' | 'completed' | 'cancelled' | 'active';

export interface JourneyHistoryEntry {
  bookingId: string;
  tripId: string;
  date: string;
  from: string;
  fromName: string;
  to: string;
  toName: string;
  dep: string;
  arr: string;
  fare: number;
  status: HistoryStatus;
  passengers: number;
  coachSeat: string;
  recordedAt: number;
}

export function stationName(code?: string): string {
  if (!code) return '';
  return STATION_NAMES[code] || code;
}

export function normaliseStatus(status?: string): HistoryStatus {
  if (status === 'arrived') return 'completed';
  if (status === 'cancelled') return 'cancelled';
  if (status === 'boarded') return 'active';
  return 'upcoming';
}

export function getHistory(): JourneyHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry) => entry && typeof entry.bookingId === 'string')
      .sort((a, b) => (b.recordedAt || 0) - (a.recordedAt || 0));
  } catch {
    return [];
  }
}

function writeHistory(entries: JourneyHistoryEntry[]): void {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(entries.slice(0, 60)));
  } catch {
    // ignore storage errors
  }
}

export function recordTripHistory(trip: TripSnapshot): JourneyHistoryEntry | null {
  const legs = trip.legs || [];
  if (legs.length === 0) return null;

  const first = legs[0];
  const last = legs[legs.length - 1];
  const from = first.fromStation || first.from || '';
  const to = last.toStation || last.to || '';
  const fare = legs.reduce((sum, leg) => sum + (leg.fare || 0), 0);
  const seats = Array.from(new Set(legs.map((leg) => `${leg.coach}/${leg.seat}`)));

  const entry: JourneyHistoryEntry = {
    bookingId: trip.bookingId,
    tripId: trip.tripId,
    date: trip.date,
    from,
    fromName: stationName(from),
    to,
    toName: stationName(to),
    dep: first.dep || '',
    arr: last.arr || '',
    fare,
    status: normaliseStatus(trip.status),
    passengers: (trip.passengers || []).length || 1,
    coachSeat: seats.join(', '),
    recordedAt: Date.now(),
  };

  const existing = getHistory().filter((item) => item.bookingId !== entry.bookingId);
  writeHistory([entry, ...existing]);
  return entry;
}

export function updateHistoryStatus(bookingId: string, status: string): void {
  const next = getHistory().map((entry) =>
    entry.bookingId === bookingId ? { ...entry, status: normaliseStatus(status) } : entry
  );
  writeHistory(next);
}

export function clearHistory(): void {
  try {
    localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
