import { useCallback, useEffect, useState } from 'react';
import type { OnboardingStep } from '../utils/engagement';

const ONBOARDING_KEY = 'mahsr_onboarding_done';

export function useOnboarding(steps: OnboardingStep[], autoStart = true) {
  const [isActive, setIsActive] = useState(false);
  const [index, setIndex] = useState(0);

  const step: OnboardingStep | null = isActive ? steps[index] ?? null : null;

  const finish = useCallback(() => {
    setIsActive(false);
    setIndex(0);
    try {
      localStorage.setItem(ONBOARDING_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  const startOnboarding = useCallback(() => {
    setIndex(0);
    setIsActive(true);
  }, []);

  const next = useCallback(() => {
    setIndex((current) => {
      if (current >= steps.length - 1) {
        finish();
        return 0;
      }
      return current + 1;
    });
  }, [steps.length, finish]);

  useEffect(() => {
    if (!autoStart) return;
    let done = false;
    try {
      done = localStorage.getItem(ONBOARDING_KEY) === '1';
    } catch {
      // ignore
    }
    if (done) return;
    const timer = window.setTimeout(() => setIsActive(true), 900);
    return () => window.clearTimeout(timer);
  }, [autoStart]);

  // Highlight the current target and keep it on screen.
  useEffect(() => {
    if (!step) return;
    const target = document.querySelector<HTMLElement>(step.target);
    if (!target) return;
    target.classList.add('onboarding-target');
    try {
      target.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
    } catch {
      // ignore
    }
    return () => {
      target.classList.remove('onboarding-target');
    };
  }, [step]);

  return {
    isActive,
    step,
    index,
    total: steps.length,
    next,
    finish,
    startOnboarding,
  };
}
