import { useApp } from '../context/AppContext';

export interface HeroProps {
  navigate: (to: string) => void;
}

const STATS = [
  { value: '508 km', label: 'Corridor length' },
  { value: '12', label: 'Stations' },
  { value: '61', label: 'Bookable days' },
  { value: '~2h', label: 'Boisar → Ahmedabad' },
];

export default function Hero({ navigate }: HeroProps) {
  const { user } = useApp();

  return (
    <section className="home-hero" aria-labelledby="home-hero-title">
      <div className="home-hero-glow" aria-hidden="true" />
      <div className="home-hero-copy">
        <span className="home-kicker animate-fade-up">
          <span className="kicker-dot" aria-hidden="true" />
          Built for the Mumbai–Ahmedabad corridor
        </span>
        <h1 id="home-hero-title" className="home-hero-title animate-fade-up delay-100">
          The corridor,
          <span className="title-accent"> connected.</span>
        </h1>
        <p className="home-hero-lede animate-fade-up delay-200">
          Compare a 2-hour bullet train with everyday rail, add your first and last mile, and see
          the real door-to-door price before you book. {user ? `Welcome back, ${user.name.split(' ')[0]}.` : 'No account needed.'}
        </p>

        <div className="home-hero-actions animate-fade-up delay-300">
          <button type="button" className="btn home-cta-primary" onClick={() => navigate('/search')}>
            Find a train
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </button>
          <button type="button" className="btn-outline home-cta-secondary" onClick={() => navigate('/plan')}>
            Plan in plain words
          </button>
        </div>

        <dl className="home-stats animate-fade-in delay-400">
          {STATS.map((stat) => (
            <div key={stat.label}>
              <dt>{stat.label}</dt>
              <dd>{stat.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="home-hero-visual animate-scale-in delay-200" aria-hidden="true">
        <div className="hero-photo-frame">
          <img src="/art/mahsr-hero-train.webp" alt="" width="1374" height="1145" />
          <span className="hero-photo-shine" />
        </div>
        <div className="hero-float-card hero-float-live">
          <span className="pulse-dot" />
          <span>
            <strong>Live journey</strong>
            <small>Boisar → Ahmedabad</small>
          </span>
        </div>
        <div className="hero-float-card hero-float-platform">
          <span className="hero-float-icon">🚉</span>
          <span>
            <strong>Platform 2</strong>
            <small>Boarding 08:05</small>
          </span>
        </div>
        <div className="hero-float-card hero-float-price">
          <span>
            <small>Door-to-door</small>
            <strong>₹1,284</strong>
          </span>
          <span className="hero-float-trend">Best value</span>
        </div>
        <div className="hero-track" />
      </div>
    </section>
  );
}
