import { useReveal } from '../hooks/useReveal';

const GALLERY = [
  {
    src: '/art/boisar-platform.jpg',
    title: 'Boisar, southbound',
    caption: 'The platform view from the foot overbridge, looking down the line.',
    credit: 'Historical Trains · CC0',
    span: 'wide',
  },
  {
    src: '/art/boisar-station.jpg',
    title: 'Boisar station',
    caption: 'Where the demo journey starts, on the Western line.',
    credit: 'Superfast1111 · CC BY-SA 3.0',
  },
  {
    src: '/art/ahmedabad-skyline.jpg',
    title: 'Ahmedabad skyline',
    caption: 'The Inner Ring Road rises toward the corridor’s northern terminus.',
    credit: 'Kushagra140 · CC BY-SA 4.0',
  },
  {
    src: '/art/ahmedabad-kankaria.jpg',
    title: 'Kankaria Lake',
    caption: 'Ahmedabad’s waterfront, a short hop from the old city.',
    credit: 'Abhiman Singh · Public domain',
    span: 'wide',
  },
];

export default function JourneyGallery() {
  const { ref, visible } = useReveal<HTMLElement>();

  return (
    <section ref={ref} className={`home-gallery${visible ? ' is-visible' : ''}`} aria-labelledby="home-gallery-title">
      <header className="home-section-head">
        <span className="eyebrow">A look around</span>
        <h2 id="home-gallery-title">Boisar to Ahmedabad, for real.</h2>
        <p>Photographs of the two ends of the corridor this demo is modelling.</p>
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
              <small className="gallery-credit">{item.credit}</small>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
