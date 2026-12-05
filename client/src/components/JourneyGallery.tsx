import { useReveal } from '../hooks/useReveal';

const GALLERY = [
  {
    src: '/art/interior.png',
    title: 'Inside the quiet coach',
    caption: '2×2 seating, luggage that fits, and a window built for the Western Ghats.',
    span: 'wide',
  },
  {
    src: '/art/concourse.png',
    title: 'The concourse',
    caption: 'Clear sightlines from ticket gate to platform.',
  },
  {
    src: '/art/corridor.png',
    title: 'The corridor',
    caption: 'A single spine linking twelve stations.',
  },
  {
    src: '/art/train.png',
    title: 'The train',
    caption: 'Bullet service, ready at the platform.',
    span: 'wide',
  },
];

export default function JourneyGallery() {
  const { ref, visible } = useReveal<HTMLElement>();

  return (
    <section ref={ref} className={`home-gallery${visible ? ' is-visible' : ''}`} aria-labelledby="home-gallery-title">
      <header className="home-section-head">
        <span className="eyebrow">A look around</span>
        <h2 id="home-gallery-title">From the concourse to your seat.</h2>
        <p>Editorial views of the journey this demo is modelling.</p>
      </header>

      <div className="gallery-grid">
        {GALLERY.map((item, index) => (
          <figure
            key={item.title}
            className={`gallery-card${item.span === 'wide' ? ' is-wide' : ''} reveal${
              visible ? ' is-visible' : ''
            }`}
            style={{ transitionDelay: `${index * 80}ms` }}
          >
            <div className="gallery-media">
              <img src={item.src} alt={item.title} loading="lazy" />
            </div>
            <figcaption>
              <strong>{item.title}</strong>
              <span>{item.caption}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
