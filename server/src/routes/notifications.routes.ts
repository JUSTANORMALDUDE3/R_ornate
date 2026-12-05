import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get('/', (req, res) => {
  const notifications = req.db
    .prepare(
      `SELECT
         n.id,
         n.type,
         n.reference_id AS referenceId,
         n.message,
         n.is_read AS isRead,
         n.created_at AS createdAt,
         a.username AS actorUsername,
         a.display_name AS actorDisplayName,
         a.avatar_color AS actorAvatarColor
       FROM notifications n
       LEFT JOIN profiles a ON a.id = n.actor_id
       WHERE n.recipient_id = ?
       ORDER BY n.created_at DESC
       LIMIT 25`
    )
    .all(req.user!.id) as Array<{
    id: string;
    type: string;
    referenceId: string | null;
    message: string;
    isRead: number;
    createdAt: string;
    actorUsername: string | null;
    actorDisplayName: string | null;
    actorAvatarColor: string | null;
  }>;

  const formatted = notifications.map((n) => ({
    ...n,
    isRead: Boolean(n.isRead),
  }));

  const unreadCount = formatted.filter((n) => !n.isRead).length;
  res.json({ notifications: formatted, unreadCount });
});

notificationsRouter.post('/read-all', (req, res) => {
  req.db
    .prepare('UPDATE notifications SET is_read = 1 WHERE recipient_id = ? AND is_read = 0')
    .run(req.user!.id);
  res.json({ ok: true });
});

notificationsRouter.post('/:id/read', (req, res) => {
  req.db
    .prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_id = ?')
    .run(req.params.id, req.user!.id);
  res.json({ ok: true });
});
