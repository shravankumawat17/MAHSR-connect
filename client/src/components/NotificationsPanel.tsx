import { useEffect, useRef } from 'react';
import { useNotifications, type NotificationKind } from '../hooks/useNotifications';

const KIND_ICON: Record<NotificationKind, string> = {
  platform_change: '🔄',
  delay: '⏱️',
  boarding: '🚉',
  arrival: '📍',
  step_free: '♿',
  connection: '🧭',
  info: '💡',
};

export interface NotificationsPanelProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (to: string) => void;
}

export default function NotificationsPanel({ open, onClose, onNavigate }: NotificationsPanelProps) {
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      if ((target as HTMLElement).closest?.('.notifications-bell')) return;
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      id="notifications-panel"
      className="notifications-panel animate-slide-down"
      role="region"
      aria-label="Notifications"
    >
      <div className="notifications-panel-head">
        <div>
          <strong>Notifications</strong>
          <span className="notifications-count">{unreadCount} unread</span>
        </div>
        <div className="notifications-head-actions">
          {unreadCount > 0 && (
            <button type="button" className="text-btn" onClick={markAllRead}>
              Mark all read
            </button>
          )}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close notifications">
            ✕
          </button>
        </div>
      </div>

      <ul className="notifications-list">
        {notifications.length === 0 && (
          <li className="notification-empty">You are all caught up.</li>
        )}
        {notifications.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className={`notification-item${item.read ? ' is-read' : ''} kind-${item.kind}`}
              onClick={() => markRead(item.id)}
            >
              <span className="notification-icon" aria-hidden="true">
                {KIND_ICON[item.kind]}
              </span>
              <span className="notification-copy">
                <strong>{item.title}</strong>
                <span>{item.message}</span>
                <small>{item.time || 'Now'}</small>
              </span>
              {!item.read && <span className="notification-dot" aria-label="Unread" />}
            </button>
          </li>
        ))}
      </ul>

      <div className="notifications-panel-foot">
        <button
          type="button"
          className="text-btn"
          onClick={() => {
            onClose();
            onNavigate('/notifications');
          }}
        >
          View all notifications →
        </button>
      </div>
    </div>
  );
}
