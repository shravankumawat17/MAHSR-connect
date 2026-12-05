import { useEffect, useRef } from 'react';
import type { OnboardingStep } from '../utils/engagement';

export interface OnboardingCoachProps {
  step: OnboardingStep | null;
  index: number;
  total: number;
  onNext: () => void;
  onFinish: () => void;
}

export default function OnboardingCoach({
  step,
  index,
  total,
  onNext,
  onFinish,
}: OnboardingCoachProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (step) cardRef.current?.focus({ preventScroll: true });
  }, [step]);

  if (!step) return null;
  const last = index >= total - 1;

  return (
    <div
      ref={cardRef}
      className="onboarding-coach"
      role="dialog"
      aria-labelledby="onboarding-title"
      tabIndex={-1}
    >
      <div className="onboarding-progress" aria-hidden="true">
        {Array.from({ length: total }).map((_, dot) => (
          <span key={dot} className={dot <= index ? 'is-done' : undefined} />
        ))}
      </div>
      <span className="eyebrow">
        Quick tour · {index + 1} of {total}
      </span>
      <h2 id="onboarding-title">{step.title}</h2>
      <p>{step.content}</p>
      <div className="onboarding-actions">
        <button type="button" className="text-btn" onClick={onFinish}>
          Skip tour
        </button>
        <button type="button" className="btn" onClick={onNext}>
          {last ? 'Got it' : 'Next →'}
        </button>
      </div>
    </div>
  );
}
