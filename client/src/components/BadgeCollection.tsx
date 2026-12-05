import {
  BADGES,
  computeJourneyStats,
  earnedBadges,
  lockedBadges,
} from '../utils/engagement';
import type { JourneyHistoryEntry } from '../utils/history';

export default function BadgeCollection({
  entries,
  compact = false,
}: {
  entries: JourneyHistoryEntry[];
  compact?: boolean;
}) {
  const stats = computeJourneyStats(entries);
  const earned = earnedBadges(stats);
  const locked = lockedBadges(stats);

  return (
    <div className={`badge-collection${compact ? ' is-compact' : ''}`}>
      <div className="badge-summary">
        <span className="badge-summary-ring" aria-hidden="true">
          <strong>{earned.length}</strong>
          <small>of {BADGES.length}</small>
        </span>
        <span>
          <strong>Traveller badges</strong>
          <small>Earned from real bookings on this device.</small>
        </span>
      </div>

      <ul className="badge-grid">
        {[...earned, ...locked].map((badge) => {
          const isEarned = earned.some((item) => item.id === badge.id);
          return (
            <li key={badge.id} className={`badge-card${isEarned ? ' is-earned' : ' is-locked'}`}>
              <span className="badge-icon" aria-hidden="true">
                {isEarned ? badge.icon : '🔒'}
              </span>
              <span className="badge-copy">
                <strong>{badge.name}</strong>
                <small>{badge.description}</small>
              </span>
              {isEarned ? (
                <span className="badge-earned-tag">Earned</span>
              ) : (
                <span className="badge-earned-tag is-locked">Locked</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
