import type { CoachAvailability } from '../types/api';

interface CoachPickerProps {
  coaches: CoachAvailability[];
  activeCoach: string;
  selectedSeats: string[];
  onSelect: (coach: string) => void;
  disabled: boolean;
}

export default function CoachPicker({
  coaches,
  activeCoach,
  selectedSeats,
  onSelect,
  disabled,
}: CoachPickerProps) {
  const activeIndex = coaches.findIndex((coach) => coach.coach === activeCoach);
  const previous = coaches[activeIndex - 1];
  const next = coaches[activeIndex + 1];

  return (
    <>
      <img
        className="booking-train-art"
        src="/art/mahsr-hero-train.webp"
        alt=""
        width="1374"
        height="1145"
      />
      <div className="booking-coach-navigation">
        <button
          type="button"
          className="booking-choice booking-coach-arrow"
          aria-label="Previous coach"
          disabled={disabled || !previous}
          onClick={() => previous && onSelect(previous.coach)}
        >
          <span aria-hidden="true">←</span>
        </button>
        <p role="status">
          Coach <strong>{activeCoach}</strong>
          <small>{activeIndex + 1} of {coaches.length}</small>
        </p>
        <button
          type="button"
          className="booking-choice booking-coach-arrow"
          aria-label="Next coach"
          disabled={disabled || !next}
          onClick={() => next && onSelect(next.coach)}
        >
          <span aria-hidden="true">→</span>
        </button>
      </div>
      <div className="booking-coaches" role="group" aria-label="Coaches">
        {coaches.map(({ coach, seats }) => {
          const free = seats.filter((seat) => seat.free).length;
          const picked = selectedSeats.filter((seat) => seat.startsWith(`${coach}/`)).length;
          return (
            <button
              key={coach}
              type="button"
              className="booking-choice booking-coach"
              aria-pressed={coach === activeCoach}
              aria-label={`Coach ${coach}, ${free} available${picked ? `, ${picked} selected` : ''}`}
              disabled={disabled}
              onClick={() => onSelect(coach)}
            >
              <strong>{coach}</strong>
              <small>{free} free</small>
              {picked > 0 && <small>{picked} selected</small>}
            </button>
          );
        })}
      </div>
    </>
  );
}
