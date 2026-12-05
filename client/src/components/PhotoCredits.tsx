const CREDITS = [
  {
    title: 'Boisar railway station',
    author: 'Superfast1111',
    license: 'CC BY-SA 3.0',
    href: 'https://commons.wikimedia.org/wiki/File:Boisar_railway_station.jpg',
  },
  {
    title: 'Boisar station, southward view',
    author: 'Historical Trains',
    license: 'CC0',
    href: 'https://commons.wikimedia.org/wiki/File:Boisar_Railway_station-_Southward_view_from_FoB.jpg',
  },
  {
    title: 'Ahmedabad Inner Ring Road skyline',
    author: 'Kushagra140',
    license: 'CC BY-SA 4.0',
    href: 'https://commons.wikimedia.org/wiki/File:Ahmedabad_Inner_Ring_Road_Skyline.jpg',
  },
  {
    title: 'Kankaria Lake, Ahmedabad',
    author: 'Abhiman Singh',
    license: 'Public domain',
    href: 'https://commons.wikimedia.org/wiki/File:Kankaria_Lake,_Ahmedabad_2015.jpg',
  },
  {
    title: 'Sabarmati railway station',
    author: 'Vrajesh jani',
    license: 'CC BY-SA 3.0',
    href: 'https://commons.wikimedia.org/wiki/File:Sabarmati_Railway_Station.JPG',
  },
];

/**
 * Attribution strip for the real Boisar / Ahmedabad photographs.
 * Kept visible but quiet so the licenses are honoured without shouting.
 */
export default function PhotoCredits() {
  return (
    <section className="photo-credits" aria-labelledby="photo-credits-title">
      <div className="photo-credits-head">
        <span className="eyebrow">Photo credits</span>
        <h2 id="photo-credits-title">Real places, openly licensed.</h2>
        <p>
          Corridor photography comes from Wikimedia Commons. Each image keeps its author and
          license, linked below.
        </p>
      </div>
      <ul className="photo-credits-list">
        {CREDITS.map((credit) => (
          <li key={credit.title}>
            <a href={credit.href} target="_blank" rel="noreferrer">
              {credit.title}
            </a>
            <span>
              {credit.author} · {credit.license}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
