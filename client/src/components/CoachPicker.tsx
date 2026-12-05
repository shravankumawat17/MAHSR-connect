import { useRef } from 'react';
import type { CoachAvailability } from '../types/api';

interface CoachPickerProps {
  coaches: CoachAvailability[];
  activeCoach: string;
  selectedSeats: string[];
  onSelect: (coach: string) => void;
  disabled: boolean;
}

function freeCount(coach: CoachAvailability): number {
  return coach.seats.filter((seat) => seat.free).length;
}

export default function CoachPicker({
  coaches,
  activeCoach,
  selectedSeats,
  onSelect,
  disabled,
}: CoachPickerProps) {
  const stripRef = useRef<HTMLDivElement>(null);
  const foundIndex = coaches.findIndex((coach) => coach.coach === activeCoach);
  const activeIndex = foundIndex >= 0 ? foundIndex : 0;
  const current = coaches[activeIndex];
  const currentFree = current ? freeCount(current) : 0;
  const pickedInCoach = current
    ? selectedSeats.filter((seat) => seat.startsWith(`${current.coach}/`)).length
    : 0;
  const previous = coaches[activeIndex - 1];
  const next = coaches[activeIndex + 1];

  const move = (delta: number) => {
    if (disabled) return;
    const target = coaches[activeIndex + delta];
    if (!target) return;
    onSelect(target.coach);
    const buttons = stripRef.current?.querySelectorAll<HTMLButtonElement>('[data-coach]');
    buttons?.[activeIndex + delta]?.focus();
  };

  return (
    <div className="coach-picker">
      <figure className="coach-picker-art">
        <img
          src="/art/mahsr-hero-train.webp"
          alt="High-speed bullet train at a platform, seen from the front three-quarter angle"
          width="1374"
          height="1145"
        />
        <figcaption className="coach-picker-chip">
          <span className="coach-picker-chip-label">Selected coach</span>
          <strong>{activeCoach || '—'}</strong>
          <span>
            {coaches.length ? `${activeIndex + 1} of ${coaches.length} · ${currentFree} free` : 'No coaches'}
            {pickedInCoach > 0 ? ` · ${pickedInCoach} selected` : ''}
          </span>
        </figcaption>
      </figure>

      <div className="coach-navigation">
        <button
          type="button"
          className="booking-choice booking-coach-arrow"
          aria-label={previous ? `Previous coach, ${previous.coach}` : 'Previous coach'}
          disabled={disabled || !previous}
          onClick={() => move(-1)}
        >
          <span aria-hidden="true">←</span>
        </button>
        <p role="status" aria-live="polite">
          Coach <strong>{activeCoach || '—'}</strong>
          <small>
            {coaches.length
              ? `${activeIndex + 1} of ${coaches.length} · ${currentFree} free${
                  pickedInCoach ? ` · ${pickedInCoach} selected` : ''
                }`
              : 'No coaches in this class'}
          </small>
        </p>
        <button
          type="button"
          className="booking-choice booking-coach-arrow"
          aria-label={next ? `Next coach, ${next.coach}` : 'Next coach'}
          disabled={disabled || !next}
          onClick={() => move(1)}
        >
          <span aria-hidden="true">→</span>
        </button>
      </div>

      <div
        ref={stripRef}
        className="coach-formation"
        role="group"
        aria-label="Train formation, front of train first. Use arrow keys to step through coaches."
      >
        <span className="coach-formation-end" aria-hidden="true">
          Front
        </span>
        <div className="coach-formation-track">
          {coaches.map(({ coach, seats }, index) => {
            const free = seats.filter((seat) => seat.free).length;
            const picked = selectedSeats.filter((seat) => seat.startsWith(`${coach}/`)).length;
            const isActive = index === activeIndex;
            const isFull = free === 0;
            return (
              <button
                key={coach}
                type="button"
                data-coach={coach}
                className={`coach-car${isActive ? ' is-active' : ''}${isFull ? ' is-full' : ''}`}
                aria-pressed={isActive}
                aria-label={`Coach ${coach}, ${isFull ? 'no seats available' : `${free} of ${seats.length} seats available`}${
                  picked ? `, ${picked} selected` : ''
                }`}
                disabled={disabled || (isFull && !isActive)}
                onClick={() => onSelect(coach)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowRight') {
                    event.preventDefault();
                    move(1);
                  } else if (event.key === 'ArrowLeft') {
                    event.preventDefault();
                    move(-1);
                  }
                }}
              >
                <span className="coach-car-label">{coach}</span>
                <span className="coach-car-count">{isFull ? 'Full' : `${free} free`}</span>
                {picked > 0 && (
                  <span className="coach-car-picked">
                    <span aria-hidden="true">✓</span> {picked}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <span className="coach-formation-end" aria-hidden="true">
          Rear
        </span>
      </div>
      <p className="coach-picker-hint">
        Tap a coach to view its seats, or use the arrows to step through the formation.
      </p>
    </div>
  );
}
