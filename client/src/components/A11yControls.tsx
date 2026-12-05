import { useApp } from '../context/AppContext';

/**
 * Compact navbar accessibility controls. Text size was removed from the
 * navbar and now lives in Settings → Appearance so the header stays quiet.
 */
export default function A11yControls() {
  const { a11y, toggleStepFree } = useApp();

  return (
    <div className="a11y-toggle" role="group" aria-label="Accessibility controls">
      <button
        type="button"
        className="a11y-btn"
        aria-pressed={a11y.stepFree}
        onClick={toggleStepFree}
        title="Toggle step-free routing preference"
        aria-label={`Step-free routing ${a11y.stepFree ? 'on' : 'off'}`}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M16 18a6 6 0 1 1-9-7m3-3 1 6h6l3 6 2-1M11 11h5" />
          <circle cx="10" cy="4" r="1" fill="currentColor" />
        </svg>
        <span className="a11y-btn-label">Step-Free</span>
      </button>
    </div>
  );
}
