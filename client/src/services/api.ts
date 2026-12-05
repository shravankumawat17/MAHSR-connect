import type {
  BookingRequest,
  BookingResponse,
  DemoEventRequest,
  DemoEventResponse,
  GuideRequest,
  GuideResponse,
  HealthResponse,
  HoldRequest,
  HoldResponse,
  Scenario,
  SearchResponse,
  SeatsResponse,
  StationInfo,
  TripEventsResponse,
  TripSnapshot,
  VerifyTicketResponse,
} from '../types/api';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  const body = await res.text();
  if (!res.ok) {
    let msg = body || `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(body);
      if (parsed && typeof parsed.error === 'string') msg = parsed.error;
    } catch {
      // keep raw body
    }
    throw new ApiError(res.status, msg);
  }
  return (body ? JSON.parse(body) : null) as T;
}

function toSearchParams(
  params: URLSearchParams | Record<string, string | number | boolean | undefined | null>
): URLSearchParams {
  if (params instanceof URLSearchParams) return params;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      sp.set(k, String(v));
    }
  }
  return sp;
}

export const api = {
  health: () => requestJson<HealthResponse>('/api/health'),
  scenario: () => requestJson<Scenario>('/api/scenario'),
  stations: () => requestJson<StationInfo[]>('/api/stations'),
  search: (
    params: URLSearchParams | Record<string, string | number | boolean | undefined | null>
  ) => requestJson<SearchResponse>('/api/search?' + toSearchParams(params).toString()),
  seats: (runId: string, from: string, to: string, date?: string, classId?: string) =>
    requestJson<SeatsResponse>(
      `/api/runs/${encodeURIComponent(runId)}/seats?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${date ? `&date=${encodeURIComponent(date)}` : ''}${classId ? `&class=${encodeURIComponent(classId)}` : ''}`
    ),
  hold: (body: HoldRequest) =>
    requestJson<HoldResponse>('/api/holds', { method: 'POST', body: JSON.stringify(body) }),
  book: (body: BookingRequest) =>
    requestJson<BookingResponse>('/api/bookings', { method: 'POST', body: JSON.stringify(body) }),
  trip: (id: string) => requestJson<TripSnapshot>(`/api/trips/${encodeURIComponent(id)}`),
  verifyTicket: (id: string, hmac?: string) =>
    requestJson<VerifyTicketResponse>(
      `/api/tickets/${encodeURIComponent(id)}/verify${hmac ? `?hmac=${encodeURIComponent(hmac)}` : ''}`
    ),
  events: (id: string, after?: string) =>
    requestJson<TripEventsResponse>(
      `/api/trips/${encodeURIComponent(id)}/events${after ? '?after=' + encodeURIComponent(after) : ''}`
    ),
  demoEvent: (body: DemoEventRequest) =>
    requestJson<DemoEventResponse>('/api/demo/events', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  resetDemo: () =>
    requestJson<{ ok: boolean; date: string; clock: string }>('/api/demo/reset', {
      method: 'POST',
    }),
  guide: (body: GuideRequest) =>
    requestJson<GuideResponse>('/api/guide', { method: 'POST', body: JSON.stringify(body) }),
  releaseExpiredHolds: () =>
    requestJson<{ released: number }>('/api/admin/release-expired-holds', { method: 'POST' }),
};

export * from '../types/api';
