import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { forumRepository } from '../services/localApiRepository';
import { useAuth } from './useAuth';
import type { Category, ForumStats, NotificationItem, SidebarPostItem } from '../types/forum';

interface ForumMetaContextValue {
  categories: Category[];
  stats: ForumStats | null;
  popularPosts: SidebarPostItem[];
  recentPosts: SidebarPostItem[];
  notifications: NotificationItem[];
  unreadCount: number;
  metaLoading: boolean;
  refreshMeta: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const ForumMetaContext = createContext<ForumMetaContextValue | null>(null);

export function ForumMetaProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [categories, setCategories] = useState<Category[]>([]);
  const [stats, setStats] = useState<ForumStats | null>(null);
  const [popularPosts, setPopularPosts] = useState<SidebarPostItem[]>([]);
  const [recentPosts, setRecentPosts] = useState<SidebarPostItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [metaLoading, setMetaLoading] = useState(false);

  const refreshMeta = useCallback(async () => {
    if (!user) return;
    setMetaLoading(true);
    try {
      const meta = await forumRepository.getForumMeta();
      setCategories(meta.categories);
      setStats(meta.stats);
      setPopularPosts(meta.popularPosts);
      setRecentPosts(meta.recentPosts);
    } catch {
      // Keep previous meta if transient error occurs
    } finally {
      setMetaLoading(false);
    }
  }, [user]);

  const refreshNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const data = await forumRepository.getNotifications();
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch {
      // ignore transient error
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      void refreshMeta();
      void refreshNotifications();
    } else {
      setCategories([]);
      setStats(null);
      setPopularPosts([]);
      setRecentPosts([]);
      setNotifications([]);
      setUnreadCount(0);
    }
  }, [user, refreshMeta, refreshNotifications]);

  const markNotificationRead = useCallback(async (id: string) => {
    await forumRepository.markNotificationRead(id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    await forumRepository.markAllNotificationsRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  }, []);

  return (
    <ForumMetaContext.Provider
      value={{
        categories,
        stats,
        popularPosts,
        recentPosts,
        notifications,
        unreadCount,
        metaLoading,
        refreshMeta,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
      }}
    >
      {children}
    </ForumMetaContext.Provider>
  );
}

export function useForumMeta(): ForumMetaContextValue {
  const ctx = useContext(ForumMetaContext);
  if (!ctx) {
    throw new Error('useForumMeta must be used inside ForumMetaProvider');
  }
  return ctx;
}
