import type { JourneyHistoryEntry } from './history';

export interface JourneyStats {
  bookings: number;
  completed: number;
  maxGroupSize: number;
  nightBookings: number;
  uniqueStations: number;
  totalFare: number;
}

export interface BadgeDefinition {
  id: string;
  name: string;
  icon: string;
  description: string;
  condition: (stats: JourneyStats) => boolean;
}

export const BADGES: BadgeDefinition[] = [
  {
    id: 'first_booking',
    name: 'First Journey',
    icon: '🎫',
    description: 'Book your first MAHSR Connect journey.',
    condition: (stats) => stats.bookings >= 1,
  },
  {
    id: 'group_traveler',
    name: 'Group Traveler',
    icon: '👥',
    description: 'Book three or more seats in a single trip.',
    condition: (stats) => stats.maxGroupSize >= 3,
  },
  {
    id: 'night_owl',
    name: 'Night Owl',
    icon: '🌙',
    description: 'Take three departures after 20:00.',
    condition: (stats) => stats.nightBookings >= 3,
  },
  {
    id: 'explorer',
    name: 'Explorer',
    icon: '🗺️',
    description: 'Visit five different stations across the corridor.',
    condition: (stats) => stats.uniqueStations >= 5,
  },
  {
    id: 'corridor_finisher',
    name: 'Corridor Finisher',
    icon: '🏁',
    description: 'Complete a journey from Mumbai to Ahmedabad.',
    condition: (stats) => stats.completed >= 1,
  },
];

export function computeJourneyStats(entries: JourneyHistoryEntry[]): JourneyStats {
  const stations = new Set<string>();
  let maxGroupSize = 0;
  let nightBookings = 0;
  let completed = 0;
  let totalFare = 0;

  for (const entry of entries) {
    stations.add(entry.from);
    stations.add(entry.to);
    maxGroupSize = Math.max(maxGroupSize, entry.passengers || 1);
    totalFare += entry.fare || 0;
    if (entry.status === 'completed') completed += 1;
    const hour = parseInt((entry.dep || '').split(':')[0] || '0', 10);
    if (hour >= 20 || hour <= 5) nightBookings += 1;
  }

  return {
    bookings: entries.length,
    completed,
    maxGroupSize,
    nightBookings,
    uniqueStations: stations.size,
    totalFare,
  };
}

export function earnedBadges(stats: JourneyStats): BadgeDefinition[] {
  return BADGES.filter((badge) => badge.condition(stats));
}

export function lockedBadges(stats: JourneyStats): BadgeDefinition[] {
  return BADGES.filter((badge) => !badge.condition(stats));
}

export interface OnboardingStep {
  target: string;
  title: string;
  content: string;
  placement?: 'top' | 'bottom' | 'left' | 'right';
}

export const onboardingSteps: OnboardingStep[] = [
  {
    target: '.search-form',
    title: 'Start with two stations',
    content: 'Pick any two corridor stations — routes, fares, and connections update instantly.',
    placement: 'bottom',
  },
  {
    target: '.search-date-track',
    title: 'Browse the date track',
    content: 'The date rail shows 61 operating days. Tap a stop or slide the train to move dates.',
    placement: 'right',
  },
  {
    target: '.search-form button[type="submit"]',
    title: 'Find your train',
    content: 'Tap here to compare bullet and regular rail options by money, time, or effort.',
    placement: 'top',
  },
];

export const emptyStateIllustration = {
  search: '🔎',
  history: '🧳',
  notifications: '🔔',
  dashboard: '🚄',
};
