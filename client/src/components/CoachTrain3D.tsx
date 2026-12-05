import { useCallback, useRef, useState } from 'react';
import type { CoachAvailability } from '../types/api';

export interface CoachTrain3DProps {
  coaches: CoachAvailability[];
  activeCoach: string;
  selectedSeats: string[];
  onSelect: (coach: string) => void;
  disabled?: boolean;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/**
 * A CSS-3D consist used in "Choose the coach".
 * Each car is a real button: drag the stage to rotate, click a car to select it.
 */
export default function CoachTrain3D({
  coaches,
  activeCoach,
  selectedSeats,
  onSelect,
  disabled = false,
}: CoachTrain3DProps) {
  const [rotation, setRotation] = useState({ x: -14, y: -18 });
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ x: number; y: number; rx: number; ry: number } | null>(null);
  const movedRef = useRef(false);

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      rx: rotation.x,
      ry: rotation.y,
    };
    movedRef.current = false;
    setDragging(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }, [rotation.x, rotation.y]);

  const onPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 5) movedRef.current = true;
    setRotation({
      x: clamp(drag.rx + dy * 0.24, -34, 4),
      y: clamp(drag.ry - dx * 0.34, -72, 14),
    });
  }, []);

  const endDrag = useCallback(() => {
    dragRef.current = null;
    setDragging(false);
  }, []);

  const handleSelect = (coach: string) => {
    if (movedRef.current) return;
    onSelect(coach);
  };

  return (
    <div className="coach3d">
      <div className="coach3d-head">
        <span className="coach3d-badge">
          <span className="coach3d-badge-dot" aria-hidden="true" />
          3D coach view
        </span>
        <span className="coach3d-hint">Drag to rotate · tap a coach</span>
        <button
          type="button"
          className="coach3d-reset"
          onClick={() => setRotation({ x: -14, y: -18 })}
        >
          Reset view
        </button>
      </div>

      <div
        className={`coach3d-stage${dragging ? ' is-dragging' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={endDrag}
      >
        <div className="coach3d-shadow" aria-hidden="true" />
        <div className="coach3d-track" aria-hidden="true">
          <span />
          <span />
        </div>
        <div
          className="coach3d-scene"
          style={{ transform: `rotateX(${rotation.x}deg) rotateY(${rotation.y}deg)` }}
        >
          <div className="coach3d-consist">
            <div className="coach3d-loco" aria-hidden="true">
              <span className="coach3d-face coach3d-loco-front">
                <span className="coach3d-loco-window" />
                <span className="coach3d-loco-light" />
              </span>
              <span className="coach3d-face coach3d-loco-top" />
            </div>

            {coaches.map((coach) => {
              const selected = coach.coach === activeCoach;
              const free = coach.seats.filter((seat) => seat.free).length;
              const picked = selectedSeats.filter((seat) => seat.startsWith(`${coach.coach}/`)).length;
              return (
                <div
                  key={coach.coach}
                  className={`coach3d-car${selected ? ' is-selected' : ''}${
                    disabled ? ' is-disabled' : ''
                  }`}
                >
                  <button
                    type="button"
                    className="coach3d-front"
                    aria-pressed={selected}
                    aria-label={`Coach ${coach.coach}, ${free} seats free${picked ? `, ${picked} selected` : ''}`}
                    title={`Coach ${coach.coach} · ${free} free`}
                    onClick={() => handleSelect(coach.coach)}
                    disabled={disabled}
                  >
                    <span className="coach3d-windows" aria-hidden="true" />
                    <span className="coach3d-stripe" aria-hidden="true" />
                    <span className="coach3d-label">{coach.coach}</span>
                    <span className="coach3d-free">
                      {picked > 0 ? `${picked} picked` : `${free} free`}
                    </span>
                  </button>
                  <span className="coach3d-top" aria-hidden="true" />
                  <span className="coach3d-bogie" aria-hidden="true" />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <p className="coach3d-status" role="status">
        Coach <strong>{activeCoach}</strong> selected ·{' '}
        {coaches.find((coach) => coach.coach === activeCoach)?.seats.filter((seat) => seat.free).length ?? 0}{' '}
        seats free
      </p>
    </div>
  );
}
