import { useState, useCallback, useEffect, useRef } from 'react';
import { DEMO_SEQUENCE, useApp } from '../context/AppContext';

export interface DemoControlsProps {
  tripId?: string;
  navigate: (to: string) => void;
}

export default function DemoControls({ tripId: propTripId, navigate }: DemoControlsProps) {
  const { activeTripId, trip, clock, demoState, demoActions } = useApp();
  const tripId = propTripId || activeTripId || '';

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [message, setMessage] = useState('');
  const toggleBtnRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open) {
      drawerRef.current?.focus();
    } else if (wasOpenRef.current) {
      toggleBtnRef.current?.focus();
    }
    wasOpenRef.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const status = trip?.status || 'confirmed';
  const isBoarded = status === 'boarded';
  const isArrived = status === 'arrived';

  const nextStep = DEMO_SEQUENCE[demoState.stageIndex] || null;

  const platformDisabledReason = !tripId
    ? 'Book or open a trip first'
    : isBoarded || isArrived
    ? 'Already on board — platform change unavailable'
    : '';

  const delayDisabledReason = !tripId
    ? 'Book or open a trip first'
    : isArrived
    ? 'Trip already arrived'
    : '';

  const liftDisabledReason = !tripId
    ? 'Book or open a trip first'
    : isBoarded || isArrived
    ? 'Station lift only applies before boarding'
    : '';

  const connectionDisabledReason = !tripId
    ? 'Book or open a trip first'
    : isArrived
    ? 'Trip already arrived'
    : demoState.connectionUnavailable
    ? 'Connection already marked unavailable'
    : '';

  const nextDisabledReason = !nextStep
    ? 'All demo events completed — reset to replay'
    : !tripId && demoState.stageIndex >= 2
    ? 'Book a trip to continue past 08:05'
    : '';

  const handleNextEvent = useCallback(async () => {
    if (busy || nextDisabledReason) return;
    setBusy(true);
    setMessage('');
    try {
      const step = await demoActions.nextEvent(tripId || undefined);
      if (step) {
        setMessage(`Applied: ${step.label}`);
        if (step.type === 'board' && tripId) {
          navigate('/onboard/' + tripId);
        } else if (step.type === 'arrive' && tripId) {
          navigate('/arrival/' + tripId);
        }
      }
    } catch (e: unknown) {
      setMessage('Demo control failed: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }, [busy, nextDisabledReason, demoActions, tripId, navigate]);

  const handleChangePlatform = useCallback(async () => {
    if (busy || platformDisabledReason || !tripId) return;
    setBusy(true);
    setMessage('');
    const nextPlatform = demoState.platform === 1 ? 2 : 1;
    try {
      await demoActions.changePlatform(tripId, nextPlatform);
      setMessage(`Platform changed to ${nextPlatform}.`);
    } catch (e: unknown) {
      setMessage('Platform change failed: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }, [busy, platformDisabledReason, tripId, demoState.platform, demoActions]);

  const handleDelay = useCallback(async () => {
    if (busy || delayDisabledReason || !tripId) return;
    setBusy(true);
    setMessage('');
    try {
      await demoActions.addDelay(tripId, 5);
      setMessage('Added +5 min delay.');
    } catch (e: unknown) {
      setMessage('Delay failed: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }, [busy, delayDisabledReason, tripId, demoActions]);

  const handleToggleLift = useCallback(async () => {
    if (busy || liftDisabledReason || !tripId) return;
    setBusy(true);
    setMessage('');
    const closing = !demoState.liftClosed;
    try {
      await demoActions.toggleLift(tripId);
      setMessage(closing ? 'Station lift closed — assistance required.' : 'Station lift reopened.');
    } catch (e: unknown) {
      setMessage('Lift update failed: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }, [busy, liftDisabledReason, tripId, demoState.liftClosed, demoActions]);

  const handleConnectionUnavailable = useCallback(async () => {
    if (busy || connectionDisabledReason || !tripId) return;
    setBusy(true);
    setMessage('');
    try {
      await demoActions.makeConnectionUnavailable(tripId);
      setMessage('Onward connection marked unavailable.');
    } catch (e: unknown) {
      setMessage('Connection update failed: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }, [busy, connectionDisabledReason, tripId, demoActions]);

  const disabledReasons = [
    platformDisabledReason,
    liftDisabledReason,
    delayDisabledReason,
    connectionDisabledReason,
  ].filter(Boolean);
  const uniqueReasons = Array.from(new Set(disabledReasons));

  return (
    <div className="demo-controls-wrap">
      <button
        ref={toggleBtnRef}
        type="button"
        className={`btn-outline demo-toggle${tripId ? ' is-live' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="demo-controls-drawer"
        aria-label={
          open
            ? 'Hide demo controls'
            : tripId
            ? `Demo is live at ${clock}. Open demo controls`
            : 'Open demo controls'
        }
        title={open ? 'Hide demo controls' : tripId ? `Demo is live · clock ${clock}` : 'Open demo controls'}
      >
        {tripId && <span className="demo-live-dot" aria-hidden="true" />}
        <span className="demo-clock-pill" aria-label={`Sample time ${clock}`}>
          {clock}
        </span>
        <span>{open ? 'Hide demo' : tripId ? 'Demo live' : 'Demo'}</span>
      </button>

      {open && (
        <section
          ref={drawerRef}
          tabIndex={-1}
          id="demo-controls-drawer"
          className="demo-drawer"
          aria-label="Simulated journey demo controls"
        >
          <div className="demo-drawer-head">
            <div>
              <h3 className="demo-drawer-title">Demo controls</h3>
              <span className="demo-label">
                Sample journey · Time <strong className="tabular">{clock}</strong>
              </span>
            </div>
            <button
              type="button"
              className="btn-close"
              onClick={() => setOpen(false)}
              aria-label="Close demo controls"
            >
              Close
            </button>
          </div>

          <div className="demo-drawer-body">
            <button
              type="button"
              className="btn demo-next-btn"
              disabled={busy || Boolean(nextDisabledReason)}
              title={nextDisabledReason || undefined}
              onClick={handleNextEvent}
            >
              <span>Next event →</span>
              <small className="demo-next-sub">
                {nextStep ? nextStep.label : 'Sequence complete'}
              </small>
            </button>
            {nextDisabledReason && <div className="demo-reason">{nextDisabledReason}</div>}

            <div className="demo-grid">
              <button
                type="button"
                className="btn-outline"
                disabled={busy || Boolean(platformDisabledReason)}
                title={platformDisabledReason || undefined}
                onClick={handleChangePlatform}
              >
                {demoState.platform === 1 ? 'Change platform (1 → 2)' : 'Restore platform (2 → 1)'}
              </button>

              <button
                type="button"
                className="btn-outline"
                disabled={busy || Boolean(delayDisabledReason)}
                title={delayDisabledReason || undefined}
                onClick={handleDelay}
              >
                Delay +5 min
              </button>

              <button
                type="button"
                className="btn-outline"
                disabled={busy || Boolean(liftDisabledReason)}
                title={liftDisabledReason || undefined}
                onClick={handleToggleLift}
              >
                {demoState.liftClosed ? 'Open lift' : 'Close lift'}
              </button>

              <button
                type="button"
                className="btn-outline"
                disabled={busy || Boolean(connectionDisabledReason)}
                title={connectionDisabledReason || undefined}
                onClick={handleConnectionUnavailable}
              >
                Make connection unavailable
              </button>
            </div>

            {uniqueReasons.length > 0 && (
              <div className="demo-reason" role="note">
                Unavailable: {uniqueReasons[0]}
              </div>
            )}

            <div className="demo-reset-row">
              {!confirmReset ? (
                <button
                  type="button"
                  className="btn-outline demo-reset-btn"
                  disabled={busy}
                  onClick={() => setConfirmReset(true)}
                >
                  Reset demo
                </button>
              ) : (
                <div className="demo-confirm-box" role="alert">
                  <span>Reset sample journey &amp; clock?</span>
                  <div className="demo-row">
                    <button
                      type="button"
                      className="btn demo-confirm-yes"
                      disabled={busy}
                      onClick={() => {
                        setConfirmReset(false);
                        demoActions.resetDemo();
                      }}
                    >
                      Confirm reset
                    </button>
                    <button
                      type="button"
                      className="btn-outline"
                      disabled={busy}
                      onClick={() => setConfirmReset(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            {message && (
              <div className="demo-msg" role="status" aria-live="polite">
                {message}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
