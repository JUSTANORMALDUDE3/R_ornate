import { motion, useReducedMotion } from 'motion/react';
import { Bell, CheckCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { getDropdownVariants } from '../../animations';
import { useForumMeta } from '../../hooks/useForumMeta';
import { formatRelativeTime } from '../../utils/time';
import { Avatar } from '../common/Avatar';

interface NotificationDropdownProps {
  onClose: () => void;
}

export function NotificationDropdown({ onClose }: NotificationDropdownProps) {
  const { notifications, unreadCount, markNotificationRead, markAllNotificationsRead } =
    useForumMeta();
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const dropdownVariants = getDropdownVariants(reducedMotion);

  return (
    <motion.div
      variants={dropdownVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
      className="absolute right-0 mt-2 w-80 sm:w-96 origin-top-right overflow-hidden rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface-elevated)] shadow-lg z-50"
    >
      <div className="flex items-center justify-between border-b border-[var(--th-border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-[var(--th-text-primary)]">Notifications</span>
          {unreadCount > 0 && (
            <span className="rounded-full bg-[var(--th-selected-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--th-selected-text)]">
              {unreadCount}
            </span>
          )}
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => void markAllNotificationsRead()}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark all read
          </button>
        )}
      </div>

      <div className="max-h-80 overflow-y-auto divide-y divide-[var(--th-border)]/70">
        {notifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
            <Bell className="h-6 w-6 text-[var(--th-text-muted)] mb-2" />
            <p className="text-sm text-[var(--th-text-secondary)]">You are all caught up.</p>
          </div>
        ) : (
          notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={async () => {
                if (!n.isRead) {
                  await markNotificationRead(n.id);
                }
                onClose();
                if (n.referenceId) {
                  navigate(`/post/${n.referenceId}`);
                }
              }}
              className={`w-full px-4 py-3 text-left transition hover:bg-[var(--th-surface-hover)] flex items-start gap-3 ${
                n.isRead ? 'opacity-75' : 'bg-[var(--th-surface-soft)]'
              }`}
            >
              {n.actorDisplayName ? (
                <div className="relative shrink-0">
                  <Avatar
                    name={n.actorDisplayName}
                    color={n.actorAvatarColor || undefined}
                    imageUrl={n.actorAvatarUrl}
                    size="sm"
                  />
                  {!n.isRead && (
                    <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#E6D8CF] ring-2 ring-[var(--th-surface-elevated)]" />
                  )}
                </div>
              ) : (
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    n.isRead ? 'bg-transparent' : 'bg-[var(--th-accent)]'
                  }`}
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-snug text-[var(--th-text-primary)]">{n.message}</p>
                <p className="mt-1 text-xs text-[var(--th-text-secondary)]">
                  {formatRelativeTime(n.createdAt)}
                </p>
              </div>
            </button>
          ))
        )}
      </div>
    </motion.div>
  );
}
