import type { DemoUser } from '../context/AppContext';

export interface StopPlaces {
  pickup: string;
  dropoff: string;
}

export interface PickupPlan extends StopPlaces {
  scheduleEnabled: boolean;
  leadMinutes: number;
  pickupTime: string | null;
  savedAt?: string;
}

const GUEST_PLACES: StopPlaces = {
  pickup: 'Sample home, Boisar (near the East entrance)',
  dropoff: 'Sample home, Ahmedabad (near Vastrapur Lake)',
};

const PROFILE_PLACES: Record<string, StopPlaces> = {
  'aarav.mehta@gmail.com': {
    pickup: 'Sai Baba Nagar, Boisar West (near the church)',
    dropoff: 'Vastrapur Lake, Ahmedabad (west gate)',
  },
  'priya.sharma@gmail.com': {
    pickup: 'Gokhale Road, Naupada, Thane West',
    dropoff: 'Navrangpura Circle, Ahmedabad',
  },
  'rohan.desai@gmail.com': {
    pickup: 'Virar East, near the railway colony',
    dropoff: 'Maninagar, Ahmedabad (near the station)',
  },
};

const STORE_KEY = 'mahsr_stop_places';
const BOOKING_STORE_KEY = 'mahsr_booking_stops';

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be full or blocked; the in-memory form still works.
  }
}

export function defaultStopPlaces(user: DemoUser | null): StopPlaces {
  if (user?.email && PROFILE_PLACES[user.email]) {
    return { ...PROFILE_PLACES[user.email] };
  }
  return { ...GUEST_PLACES };
}

export function loadStopPlaces(user: DemoUser | null): StopPlaces {
  const stored = readJson<Record<string, StopPlaces>>(STORE_KEY);
  const scope = user?.email || 'guest';
  const saved = stored?.[scope];
  if (saved && typeof saved.pickup === 'string' && typeof saved.dropoff === 'string') {
    return { pickup: saved.pickup, dropoff: saved.dropoff };
  }
  return defaultStopPlaces(user);
}

export function saveStopPlaces(user: DemoUser | null, places: StopPlaces) {
  const stored = readJson<Record<string, StopPlaces>>(STORE_KEY) || {};
  stored[user?.email || 'guest'] = {
    pickup: places.pickup.trim(),
    dropoff: places.dropoff.trim(),
  };
  writeJson(STORE_KEY, stored);
}

export function saveBookingStops(bookingId: string, plan: PickupPlan) {
  if (!bookingId) return;
  const stored = readJson<Record<string, PickupPlan>>(BOOKING_STORE_KEY) || {};
  stored[bookingId] = plan;
  writeJson(BOOKING_STORE_KEY, stored);
}

export function getBookingStops(bookingId?: string | null): PickupPlan | null {
  if (!bookingId) return null;
  const stored = readJson<Record<string, PickupPlan>>(BOOKING_STORE_KEY);
  return stored?.[bookingId] || null;
}

export function minutesToHhmm(total: number): string {
  let t = total % 1440;
  if (t < 0) t += 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export function hhmmToMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!match) return 0;
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
}

export function subtractMinutes(hhmm: string | undefined, minutes: number): string | null {
  if (!hhmm) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  return minutesToHhmm(hhmmToMinutes(hhmm) - minutes);
}
