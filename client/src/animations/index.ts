/**
 * Lightweight, dependency-free animation tokens.
 *
 * The app deliberately avoids a runtime animation library: the hackathon demo
 * must run offline from a clean `npm ci`. These helpers expose the same intent
 * as a variants API while the actual motion lives in `styles/animations.css`.
 */
export const fadeUp = 'animate-fade-up';
export const fadeIn = 'animate-fade-in';
export const slideInRight = 'animate-slide-in-right';
export const slideDown = 'animate-slide-down';
export const scaleIn = 'animate-scale-in';

export const staggerContainer = 'stagger-container';

export function stagger(className: string, index: number): string {
  const delay = index % 5;
  return delay === 0 ? className : `${className} delay-${delay * 100}`;
}

export function withDelay(className: string, milliseconds: number): string {
  return `${className} delay-${Math.round(milliseconds / 100) * 100}`;
}
