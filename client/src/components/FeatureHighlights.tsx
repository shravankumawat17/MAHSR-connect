import { useReveal } from '../hooks/useReveal';

const FEATURES = [
  {
    icon: '⚡',
    title: 'Bullet vs regular, side by side',
    body: 'See the time saved and the rupees spent. Filter to bullet, regular, or both.',
    accent: 'blue',
  },
  {
    icon: '🧾',
    title: 'Door-to-door totals',
    body: 'Rail fare plus first- and last-mile estimates, so the cheapest option is genuinely cheapest.',
    accent: 'amber',
  },
  {
    icon: '♿',
    title: 'Step-free by design',
    body: 'Lifts, ramps and accessible routes are first-class filters — not an afterthought.',
    accent: 'teal',
  },
  {
    icon: '📡',
    title: 'Live platform changes',
    body: 'When the platform moves, your ticket, map and boarding zone move with it.',
    accent: 'blue',
  },
  {
    icon: '🗣️',
    title: 'Voice and four languages',
    body: 'Read the page aloud, or plan in English, Hindi, Marathi and Gujarati.',
    accent: 'amber',
  },
  {
    icon: '🔌',
    title: 'Offline-first demo',
    body: 'Maps, fares and guidance run locally. No cloud, no ads, no API keys.',
    accent: 'teal',
  },
];

export default function FeatureHighlights() {
  const { ref, visible } = useReveal<HTMLElement>();

  return (
    <section ref={ref} className={`home-features${visible ? ' is-visible' : ''}`} aria-labelledby="home-features-title">
      <header className="home-section-head">
        <span className="eyebrow">Why it feels different</span>
        <h2 id="home-features-title">Built like a travel companion, not a timetable.</h2>
        <p>Six details that turn a station-to-station search into a journey you can trust.</p>
      </header>

      <div className="feature-grid">
        {FEATURES.map((feature, index) => (
          <article
            key={feature.title}
            className={`feature-card feature-${feature.accent} reveal${visible ? ' is-visible' : ''}`}
            style={{ transitionDelay: `${index * 70}ms` }}
          >
            <span className="feature-icon" aria-hidden="true">
              {feature.icon}
            </span>
            <h3>{feature.title}</h3>
            <p>{feature.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
