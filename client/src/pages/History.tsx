import { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { getHistory, clearHistory, type JourneyHistoryEntry, type HistoryStatus } from '../utils/history';
import EmptyState from '../components/EmptyState';

type Filter = 'all' | HistoryStatus;
type Sort = 'recent' | 'date' | 'fare';

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'active', label: 'On board' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

function currency(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value);
}

function matches(entry: JourneyHistoryEntry, query: string): boolean {
  if (!query.trim()) return true;
  const haystack = [
    entry.bookingId,
    entry.fromName,
    entry.toName,
    entry.date,
    entry.coachSeat,
    entry.status,
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(query.trim().toLowerCase());
}

export default function History({ navigate }: { navigate: (to: string) => void }) {
  const { user } = useApp();
  const [entries, setEntries] = useState<JourneyHistoryEntry[]>(() => getHistory(user));
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [confirmClear, setConfirmClear] = useState(false);

  const visible = useMemo(() => {
    const list = entries.filter(
      (entry) => (filter === 'all' || entry.status === filter) && matches(entry, query)
    );
    if (sort === 'fare') return [...list].sort((a, b) => b.fare - a.fare);
    if (sort === 'date') return [...list].sort((a, b) => a.date.localeCompare(b.date));
    return [...list].sort((a, b) => b.recordedAt - a.recordedAt);
  }, [entries, filter, query, sort]);

  const counts = useMemo(() => {
    return entries.reduce<Record<string, number>>(
      (acc, entry) => {
        acc[entry.status] = (acc[entry.status] || 0) + 1;
        return acc;
      },
      { all: entries.length }
    );
  }, [entries]);

  const handleClear = () => {
    clearHistory(user);
    setEntries([]);
    setConfirmClear(false);
  };

  return (
    <div className="account-page history-page">
      <header className="account-page-head">
        <div>
          <span className="eyebrow">Every trip, kept locally</span>
          <h1>Journey history</h1>
          <p>Bookings are saved in this browser only. Nothing is uploaded.</p>
        </div>
        <div className="account-page-actions">
          <button type="button" className="btn" onClick={() => navigate('/search')}>
            Book another journey
          </button>
          {entries.length > 0 && (
            <button
              type="button"
              className="btn-outline history-clear-btn"
              onClick={() => setConfirmClear((value) => !value)}
            >
              Clear history
            </button>
          )}
        </div>
      </header>

      {confirmClear && (
        <div className="history-confirm" role="alert">
          <span>Remove all {entries.length} saved journeys from this browser?</span>
          <div>
            <button type="button" className="btn-outline" onClick={() => setConfirmClear(false)}>
              Keep them
            </button>
            <button type="button" className="btn history-danger" onClick={handleClear}>
              Clear everything
            </button>
          </div>
        </div>
      )}

      {entries.length === 0 ? (
        <EmptyState
          icon="🧳"
          title="No journeys in your history"
          message="Once you book a sample journey, its ticket, times and live status will be saved here automatically."
          actionLabel="Search the corridor"
          onAction={() => navigate('/search')}
        />
      ) : (
        <>
          <div className="history-toolbar">
            <div className="history-filters" role="group" aria-label="Filter journeys">
              {FILTERS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className="history-filter"
                  aria-pressed={filter === item.value}
                  onClick={() => setFilter(item.value)}
                >
                  {item.label}
                  <span>{counts[item.value] ?? 0}</span>
                </button>
              ))}
            </div>
            <div className="history-tools">
              <label className="history-search">
                <span className="sr-only">Search journeys</span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7.5" />
                  <path d="m21 21-4.4-4.4" />
                </svg>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Station, date, booking ID"
                />
              </label>
              <select
                className="history-sort"
                value={sort}
                onChange={(event) => setSort(event.target.value as Sort)}
                aria-label="Sort journeys"
              >
                <option value="recent">Most recent</option>
                <option value="date">Travel date</option>
                <option value="fare">Highest fare</option>
              </select>
            </div>
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon="🔎"
              title="No journeys match those filters"
              message="Try a different status or clear the search text."
              actionLabel="Reset filters"
              onAction={() => {
                setFilter('all');
                setQuery('');
              }}
            />
          ) : (
            <ul className="history-list">
              {visible.map((entry) => (
                <li key={entry.bookingId} className="history-card">
                  <div className="history-date">
                    <span>{entry.date}</span>
                    <strong>{entry.status}</strong>
                  </div>
                  <div className="history-route">
                    <div>
                      <strong>{entry.fromName}</strong>
                      <span>{entry.dep || '—'}</span>
                    </div>
                    <span className="history-route-line" aria-hidden="true" />
                    <div>
                      <strong>{entry.toName}</strong>
                      <span>{entry.arr || '—'}</span>
                    </div>
                  </div>
                  <div className="history-meta">
                    <span>
                      <small>Seat</small>
                      <strong>{entry.coachSeat || '—'}</strong>
                    </span>
                    <span>
                      <small>Passengers</small>
                      <strong>{entry.passengers}</strong>
                    </span>
                    <span>
                      <small>Fare</small>
                      <strong>{currency(entry.fare)}</strong>
                    </span>
                  </div>
                  <div className="history-actions">
                    <button type="button" className="btn-outline" onClick={() => navigate(`/trip/${entry.tripId}`)}>
                      Open trip
                    </button>
                    <button type="button" className="btn" onClick={() => navigate(`/ticket/${entry.tripId}`)}>
                      Ticket
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <p className="history-footnote">
            Showing {visible.length} of {entries.length} saved journey{entries.length === 1 ? '' : 's'}.
            Status updates when you open a live trip.
          </p>
        </>
      )}
    </div>
  );
}
