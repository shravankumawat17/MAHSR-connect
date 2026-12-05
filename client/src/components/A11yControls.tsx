import { useApp } from '../context/AppContext';

export default function A11yControls() {
  const { a11y, toggleHighContrast, cycleFontScale, toggleStepFree } = useApp();
  const fontLabel = a11y.fontScale === 'normal' ? 'A' : a11y.fontScale === 'large' ? 'A+' : 'A++';

  return (
    <div className="a11y-toggle" role="group" aria-label="Accessibility controls">
      <button
        type="button"
        className="a11y-btn"
        aria-pressed={a11y.highContrast}
        onClick={toggleHighContrast}
        title="Toggle high contrast mode"
        aria-label={`High contrast ${a11y.highContrast ? 'on' : 'off'}`}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
        </svg>
        <span className="a11y-btn-label">Contrast</span>
      </button>
      <button
        type="button"
        className="a11y-btn"
        aria-pressed={a11y.fontScale !== 'normal'}
        onClick={cycleFontScale}
        title={`Font size: ${a11y.fontScale} (click to cycle)`}
        aria-label={`Font size ${a11y.fontScale}, cycle`}
      >
        <span>{fontLabel}</span>
      </button>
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
