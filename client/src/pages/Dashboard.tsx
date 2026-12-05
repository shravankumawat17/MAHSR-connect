import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useNotifications } from '../hooks/useNotifications';
import { getHistory } from '../utils/history';
import { ensureSampleJourney, isSampleUser } from '../utils/sampleJourney';
import { computeJourneyStats, earnedBadges } from '../utils/engagement';
import BadgeCollection from '../components/BadgeCollection';
import EmptyState from '../components/EmptyState';

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function currency(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value);
}

export default function Dashboard({ navigate }: { navigate: (to: string) => void }) {
  const { user, activeTripId, sessionId, scenario, setActiveTripId } = useApp();
  const [history, setHistory] = useState(() => getHistory(user));
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    setHistory(getHistory(user));
    if (!isSampleUser(user)) return;
    let cancelled = false;
    setSeeding(true);
    ensureSampleJourney(user, sessionId, scenario?.date || '2027-01-29')
      .then((tripId) => {
        if (cancelled) return;
        setHistory(getHistory(user));
        if (tripId) setActiveTripId(tripId);
      })
      .finally(() => {
        if (!cancelled) setSeeding(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, sessionId, scenario?.date, setActiveTripId]);

  const stats = computeJourneyStats(history);
  const badges = earnedBadges(stats);
  const latest = history[0];
  const sampleUser = isSampleUser(user);
  const { notifications, unreadCount } = useNotifications();
  const preview = notifications.slice(0, 4);

  return (
    <div className="account-page dashboard-page">
      <header className="account-page-head">
        <div>
          <span className="eyebrow">Your travel desk</span>
          <h1>
            {greeting()}
            {user ? `, ${user.name.split(' ')[0]}` : ', traveller'}.
          </h1>
          <p>
            {history.length > 0
              ? `${history.length} journey${history.length === 1 ? '' : 's'} tracked on this device.`
              : 'Your dashboard will fill up as soon as you book your first journey.'}
          </p>
        </div>
        <div className="account-page-actions">
          <button type="button" className="btn" onClick={() => navigate('/search')}>
            Book a journey
          </button>
          <button type="button" className="btn-outline" onClick={() => navigate('/history')}>
            Journey history
          </button>
        </div>
      </header>

      <section className="account-stats" aria-label="Journey statistics">
        <article className="stat-card">
          <span className="stat-icon" aria-hidden="true">🎫</span>
          <strong>{stats.bookings}</strong>
          <span>Journeys booked</span>
          <small>{stats.completed} completed</small>
        </article>
        <article className="stat-card">
          <span className="stat-icon" aria-hidden="true">🏅</span>
          <strong>{badges.length}</strong>
          <span>Badges earned</span>
          <small>of 5 available</small>
        </article>
        <article className="stat-card">
          <span className="stat-icon" aria-hidden="true">₹</span>
          <strong>{currency(stats.totalFare)}</strong>
          <span>Total rail spend</span>
          <small>Sample fares</small>
        </article>
        <article className="stat-card">
          <span className="stat-icon" aria-hidden="true">📍</span>
          <strong>{stats.uniqueStations}</strong>
          <span>Stations visited</span>
          <small>{stats.maxGroupSize} max group size</small>
        </article>
      </section>

      <div className="dashboard-layout">
        <div className="dashboard-main">
          <section className="panel next-trip-panel" aria-labelledby="next-trip-title">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Next up</span>
                <h2 id="next-trip-title">Your journey</h2>
              </div>
              {activeTripId && <span className="live-chip">Live</span>}
              {sampleUser && latest && <span className="chip">Prebooked sample</span>}
            </div>

            {latest ? (
              <div className="next-trip-card">
                <div className="next-trip-route">
                  <div>
                    <small>From</small>
                    <strong>{latest.fromName}</strong>
                    <span>{latest.dep || '—'}</span>
                  </div>
                  <span className="next-trip-line" aria-hidden="true">
                    <span />
                  </span>
                  <div>
                    <small>To</small>
                    <strong>{latest.toName}</strong>
                    <span>{latest.arr || '—'}</span>
                  </div>
                </div>
                <div className="next-trip-meta">
                  <span>
                    <small>Date</small>
                    <strong>{latest.date}</strong>
                  </span>
                  <span>
                    <small>Status</small>
                    <strong className={`status-pill is-${latest.status}`}>{latest.status}</strong>
                  </span>
                  <span>
                    <small>Seat</small>
                    <strong>{latest.coachSeat || '—'}</strong>
                  </span>
                  <span>
                    <small>Fare</small>
                    <strong>{currency(latest.fare)}</strong>
                  </span>
                </div>
                <div className="next-trip-actions">
                  <button type="button" className="btn" onClick={() => navigate(`/trip/${latest.tripId}`)}>
                    Open live trip
                  </button>
                  <button type="button" className="btn-outline" onClick={() => navigate('/ticket/' + latest.tripId)}>
                    View ticket
                  </button>
                </div>
              </div>
            ) : seeding ? (
              <EmptyState
                icon="🚄"
                title="Preparing your sample journey"
                message="Setting up the one prebooked demo trip for this sample account."
              />
            ) : (
              <EmptyState
                icon="🚄"
                title="No journeys yet"
                message="Search the corridor and book a sample journey. It will appear here with a live ticket and timeline."
                actionLabel="Find your first train"
                onAction={() => navigate('/search')}
              />
            )}
          </section>

          <section className="panel" aria-labelledby="dashboard-badges-title">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Milestones</span>
                <h2 id="dashboard-badges-title">Badge collection</h2>
              </div>
            </div>
            <BadgeCollection entries={history} compact />
          </section>
        </div>

        <aside className="dashboard-side">
          <section className="panel" aria-labelledby="dashboard-notifications-title">
            <div className="panel-head">
              <div>
                <span className="eyebrow">{unreadCount} unread</span>
                <h2 id="dashboard-notifications-title">Notifications</h2>
              </div>
              <button type="button" className="text-btn" onClick={() => navigate('/notifications')}>
                View all
              </button>
            </div>
            <ul className="mini-notifications">
              {preview.map((item) => (
                <li key={item.id} className={item.read ? 'is-read' : undefined}>
                  <span className="mini-notification-dot" aria-hidden="true" />
                  <span>
                    <strong>{item.title}</strong>
                    <small>{item.message}</small>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel" aria-labelledby="dashboard-actions-title">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Shortcuts</span>
                <h2 id="dashboard-actions-title">Quick actions</h2>
              </div>
            </div>
            <div className="quick-actions">
              <button type="button" onClick={() => navigate('/search')}>
                <span aria-hidden="true">🔎</span>
                Search trains
              </button>
              <button type="button" onClick={() => navigate('/plan')}>
                <span aria-hidden="true">🗣️</span>
                Plan in words
              </button>
              <button type="button" onClick={() => navigate('/settings')}>
                <span aria-hidden="true">⚙️</span>
                Preferences
              </button>
              <button type="button" onClick={() => navigate('/support')}>
                <span aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <circle cx="12" cy="12" r="3.5" />
                    <path d="m5.6 5.6 3.8 3.8M14.6 14.6l3.8 3.8M18.4 5.6l-3.8 3.8M9.4 14.6l-3.8 3.8" />
                  </svg>
                </span>
                Raise an issue
              </button>
              <button type="button" onClick={() => navigate('/guide')}>
                <span aria-hidden="true">♿</span>
                Accessibility guide
              </button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
