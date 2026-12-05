import { useReveal } from '../hooks/useReveal';

export default function BrandStory() {
  const { ref, visible } = useReveal<HTMLElement>();

  return (
    <section
      ref={ref}
      className={`home-story${visible ? ' is-visible' : ''}`}
      aria-labelledby="home-story-title"
    >
      <div className="home-story-media">
        <img
          src="/art/sabarmati-station.jpg"
          alt="Sabarmati railway station in Ahmedabad"
          width="1400"
          height="1050"
          loading="lazy"
        />
        <div className="home-story-stamp">
          <span>2027</span>
          <small>First departures</small>
        </div>
      </div>

      <div className="home-story-copy">
        <span className="eyebrow">The story</span>
        <h2 id="home-story-title">One corridor. Two speeds. Every last mile.</h2>
        <p>
          MAHSR Connect is a passenger-first demo for the Mumbai–Ahmedabad high-speed rail corridor.
          It does not pretend every journey is a bullet train. It shows you the honest trade-off:
          speed, fare, effort, and the walk to the platform.
        </p>
        <p>
          Start in Boisar, end in Ahmedabad, or stop anywhere between. Add a local bus, a cab, or
          nothing at all. The plan you see is the plan you pay for.
        </p>

        <ol className="story-milestones" aria-label="Corridor milestones">
          <li>
            <span className="story-node" aria-hidden="true" />
            <strong>Boisar</strong>
            <small>Your home station</small>
          </li>
          <li>
            <span className="story-node" aria-hidden="true" />
            <strong>Surat</strong>
            <small>Fastest mid-corridor stop</small>
          </li>
          <li>
            <span className="story-node" aria-hidden="true" />
            <strong>Ahmedabad</strong>
            <small>Arrive, then onward</small>
          </li>
        </ol>

        <blockquote className="story-quote">
          “A good journey planner does not just find the fastest train. It finds the one you can
          actually take.”
        </blockquote>
      </div>
    </section>
  );
}
