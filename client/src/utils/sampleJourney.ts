import { api, ApiError } from '../services/api';
import { getHistory, recordTripHistory, removeHistoryEntry, SAMPLE_USER_EMAIL } from './history';
import { setBookingOwner } from './account';

export const SAMPLE_USER_NAME = 'Aarav Mehta';

export function isSampleUser(user?: { email?: string | null } | null): boolean {
  return (user?.email || '').trim().toLowerCase() === SAMPLE_USER_EMAIL;
}

let inFlight: Promise<string | null> | null = null;

export function ensureSampleJourney(
  user: { name?: string; email?: string | null } | null | undefined,
  sessionId: string,
  date: string
): Promise<string | null> {
  if (!user || !isSampleUser(user)) return Promise.resolve(null);
  if (inFlight) return inFlight;
  inFlight = seedSampleJourney(user, sessionId, date).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function seedSampleJourney(
  user: { name?: string; email?: string | null },
  sessionId: string,
  date: string
): Promise<string | null> {
  const existing = getHistory(user);
  if (existing.length > 0) {
    const entry = existing[0];
    try {
      const trip = await api.trip(entry.tripId || entry.bookingId);
      recordTripHistory(trip, user);
      return trip.tripId || trip.bookingId || entry.bookingId;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) return entry.bookingId;
      removeHistoryEntry(entry.bookingId, user);
      if (getHistory(user).length > 0) return null;
    }
  }

  for (const mode of ['bullet', 'both'] as const) {
    try {
      const search = await api.search({
        from: 'BSR',
        to: 'ADI',
        date,
        mode,
        party: 1,
        sort: 'time',
      });
      const options = search.journeys || [];
      const journey = options.find((option) => option.changes === 0) || options[0];
      if (!journey) continue;
      const leg = journey.legs[0];
      const seatsRes = await api.seats(leg.serviceId, leg.from, leg.to, date, 'CC');
      const freeSeats = seatsRes.availability.flatMap((coach) =>
        coach.seats
          .filter((seat) => seat.free)
          .map((seat) => ({ coach: coach.coach, seat: seat.label }))
      );
      const chosen =
        freeSeats.find((seat) => seat.coach === 'C2' && seat.seat === '12A') || freeSeats[0];
      if (!chosen) continue;

      const segmentIndices = seatsRes.segments.length ? seatsRes.segments : [0];
      const hold = await api.hold({
        journeyId: journey.journeyId || leg.serviceId,
        revision: 1,
        seats: segmentIndices.map((segmentIndex) => ({
          serviceId: leg.serviceId,
          segmentIndex,
          coach: chosen.coach,
          seat: chosen.seat,
          classId: 'CC',
          from: leg.from,
          to: leg.to,
          dep: leg.dep,
          arr: leg.arr,
        })),
        ownerSession: sessionId,
        ttlMinutes: 10,
        idempotencyKey: 'seed_hold_' + crypto.randomUUID(),
        date,
      });
      const booking = await api.book({
        holdId: hold.holdId,
        ownerSession: sessionId,
        passengers: [{ name: user.name || SAMPLE_USER_NAME }],
        idempotencyKey: 'seed_book_' + crypto.randomUUID(),
      });
      setBookingOwner(booking.bookingId, user);
      const trip = await api.trip(booking.bookingId);
      recordTripHistory(trip, user);
      return trip.tripId || trip.bookingId || booking.bookingId;
    } catch {
      // Try the next mode, or return without a sample journey.
    }
  }
  return null;
}
