import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { env } from './config/env.js';
import { getDb } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { attachContext } from './middleware/auth.js';
import { adminRouter } from './routes/admin.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { commentsRouter } from './routes/comments.routes.js';
import { forumRouter } from './routes/forum.routes.js';
import { notificationsRouter } from './routes/notifications.routes.js';
import { postsRouter } from './routes/posts.routes.js';
import { profilesRouter } from './routes/profiles.routes.js';
import { uploadsRouter } from './routes/uploads.routes.js';

export function createApp(db: DatabaseSync) {
  const app = express();

  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());
  app.use(attachContext(db));

  const uploadsDir = path.resolve(process.cwd(), 'server', 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  app.use('/uploads', express.static(uploadsDir));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'r-ornate-api' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/forum', forumRouter);
  app.use('/api/posts', postsRouter);
  app.use('/api', commentsRouter);
  app.use('/api/profiles', profilesRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/uploads', uploadsRouter);

  // Serve built frontend in production if dist/ exists
  const clientDist = path.resolve(process.cwd(), 'dist');
  if (env.nodeEnv === 'production' && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  return app;
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const db = getDb();
  seedDatabase(db);
  const app = createApp(db);

  app.listen(env.port, () => {
    console.log(`R/ornate API listening on http://localhost:${env.port}`);
  });
}
