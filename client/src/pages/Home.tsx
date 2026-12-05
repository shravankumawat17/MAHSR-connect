import Hero from '../components/Hero';
import BrandStory from '../components/BrandStory';
import FeatureHighlights from '../components/FeatureHighlights';
import JourneyGallery from '../components/JourneyGallery';
import PhotoCredits from '../components/PhotoCredits';
import { useApp } from '../context/AppContext';
import { getHistory } from '../utils/history';
import { computeJourneyStats } from '../utils/engagement';

export default function Home({ navigate }: { navigate: (to: string) => void }) {
  const { user } = useApp();
  const history = getHistory(user);
  const stats = computeJourneyStats(history);
  const latest = history[0];

  return (
    <div className="home-page">
      <Hero navigate={navigate} />
      <BrandStory />
      <FeatureHighlights />

      {latest && (
        <section className="home-recent" aria-labelledby="home-recent-title">
          <div className="home-recent-copy">
            <span className="eyebrow">Pick up where you left off</span>
            <h2 id="home-recent-title">
              {latest.fromName} → {latest.toName}
            </h2>
            <p>
              {latest.date} · {latest.dep || '—'} departure · {latest.status} ·{' '}
              {stats.bookings} journey{stats.bookings === 1 ? '' : 's'} tracked
            </p>
          </div>
          <div className="home-recent-actions">
            <button type="button" className="btn" onClick={() => navigate(`/trip/${latest.tripId}`)}>
              Open trip
            </button>
            <button type="button" className="btn-outline" onClick={() => navigate('/history')}>
              View history
            </button>
          </div>
        </section>
      )}

      <JourneyGallery />
      <PhotoCredits />

      <section className="home-final-cta" aria-labelledby="home-cta-title">
        <div className="home-final-cta-glow" aria-hidden="true" />
        <div>
          <span className="eyebrow">Ready when you are</span>
          <h2 id="home-cta-title">Your seat is already on the way.</h2>
          <p>
            Pick a date, compare the real cost, and carry a live ticket that updates when the
            platform does.
          </p>
        </div>
        <div className="home-final-cta-actions">
          <button type="button" className="btn home-cta-primary" onClick={() => navigate('/search')}>
            Search journeys
          </button>
          <button type="button" className="btn-outline home-cta-secondary" onClick={() => navigate('/dashboard')}>
            Open dashboard
          </button>
        </div>
      </section>
    </div>
  );
}
