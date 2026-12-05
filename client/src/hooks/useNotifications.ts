import { useCallback, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { useLocalStorage } from './useLocalStorage';
import type { TripEvent } from '../types/api';

const READ_KEY = 'mahsr_read_notifications';
const SYNC_EVENT = 'mahsr:notifications-changed';

export type NotificationKind =
  | 'platform_change'
  | 'delay'
  | 'boarding'
  | 'arrival'
  | 'step_free'
  | 'connection'
  | 'info';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  message: string;
  time: string;
  read: boolean;
}

function eventToNotification(event: TripEvent): AppNotification | null {
  const time = event.serviceTime || '';
  const base = { id: `event-${event.id}`, time, read: false };
  switch (event.type) {
    case 'platform_change':
      return {
        ...base,
        kind: 'platform_change',
        title: 'Platform changed',
        message: `Platform ${event.previous ?? '1'} → ${event.current ?? '2'}. Ticket, map and boarding zone now point to the new platform.`,
      };
    case 'delay_minutes':
      return {
        ...base,
        kind: 'delay',
        title: 'Delay update',
        message: `Train running ${event.current ?? '5'} minutes late. Arrival and onward connection estimates updated.`,
      };
    case 'boarding_open':
    case 'boarding':
    case 'departure_in_30':
    case 'reminder':
      return {
        ...base,
        kind: 'boarding',
        title: 'Boarding update',
        message: event.current || 'Proceed to your platform. Boarding is open.',
      };
    case 'close_lift':
    case 'lift_closed':
      return {
        ...base,
        kind: 'step_free',
        title: 'Step-free route changed',
        message: 'Station lift is closed. Ask at the Help Desk for assistance.',
      };
    case 'open_lift':
    case 'lift_opened':
      return {
        ...base,
        kind: 'step_free',
        title: 'Lift reopened',
        message: 'Step-free routing is available again at the station.',
      };
    case 'make_connection_unavailable':
    case 'connection_unavailable':
      return {
        ...base,
        kind: 'connection',
        title: 'Onward connection unavailable',
        message: 'Review the planning-only alternatives for your last mile.',
      };
    case 'destination_approaching':
      return {
        ...base,
        kind: 'arrival',
        title: 'Destination approaching',
        message: 'Ahmedabad is next. Prepare for Exit 2, Bay B.',
      };
    case 'arrive':
    case 'arrival':
      return {
        ...base,
        kind: 'arrival',
        title: 'You have arrived',
        message: 'Welcome to Ahmedabad. Follow signs to Exit 2, Bay B.',
      };
    case 'board':
      return {
        ...base,
        kind: 'info',
        title: 'On board',
        message: 'Journey mode is active. Next stop and live ETA are available.',
      };
    default:
      return {
        ...base,
        kind: 'info',
        title: 'Journey update',
        message: `${event.type}${event.current ? `: ${event.current}` : ''}`,
      };
  }
}

const WELCOME_NOTIFICATIONS: Omit<AppNotification, 'read'>[] = [
  {
    id: 'tip-no-account',
    kind: 'info',
    title: 'Search without an account',
    message: 'Explore routes, fares and dates before signing in. No account is needed to search.',
    time: 'Now',
  },
  {
    id: 'tip-offline',
    kind: 'info',
    title: 'Offline-first by design',
    message: 'Maps, fares and guidance run locally — no cloud, no ads, no API keys.',
    time: 'Now',
  },
  {
    id: 'tip-help-plan',
    kind: 'info',
    title: 'Plan in plain words',
    message: 'Try “Boisar to Ahmedabad on 29 Jan under ₹1000” in Help me plan.',
    time: 'Now',
  },
];

export function useNotifications() {
  const { tripEvents } = useApp();
  const [readIds, setReadIds] = useLocalStorage<string[]>(READ_KEY, []);

  useEffect(() => {
    const sync = () => {
      try {
        const raw = localStorage.getItem(READ_KEY);
        setReadIds(raw ? (JSON.parse(raw) as string[]) : []);
      } catch {
        // ignore
      }
    };
    window.addEventListener(SYNC_EVENT, sync);
    return () => window.removeEventListener(SYNC_EVENT, sync);
  }, [setReadIds]);

  const notifications = useMemo<AppNotification[]>(() => {
    const eventNotifications = [...(tripEvents || [])]
      .sort((a, b) => b.id - a.id)
      .map(eventToNotification)
      .filter((item): item is AppNotification => Boolean(item));

    const staticNotifications = WELCOME_NOTIFICATIONS.map((item) => ({
      ...item,
      read: readIds.includes(item.id),
    }));

    const list = eventNotifications.map((item) => ({
      ...item,
      read: readIds.includes(item.id),
    }));

    // Always keep the useful first-run tips at the bottom of the list.
    return [...list, ...staticNotifications];
  }, [tripEvents, readIds]);

  const unreadCount = notifications.filter((item) => !item.read).length;

  // Persist synchronously before notifying other hook instances. The storage
  // effect in useLocalStorage runs after render, so dispatching first made
  // listeners read the stale value and undo "mark all read" / "reset".
  const persistReadIds = useCallback(
    (next: string[]) => {
      try {
        localStorage.setItem(READ_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      setReadIds(next);
      window.dispatchEvent(new Event(SYNC_EVENT));
    },
    [setReadIds]
  );

  const markRead = useCallback(
    (id: string) => {
      if (readIds.includes(id)) return;
      persistReadIds([...readIds, id]);
    },
    [persistReadIds, readIds]
  );

  const markAllRead = useCallback(() => {
    persistReadIds(notifications.map((item) => item.id));
  }, [notifications, persistReadIds]);

  const clearReadState = useCallback(() => {
    persistReadIds([]);
  }, [persistReadIds]);

  return { notifications, unreadCount, markRead, markAllRead, clearReadState };
}
