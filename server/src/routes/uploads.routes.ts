import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';

export const uploadsRouter = Router();

const UPLOADS_DIR = path.resolve(process.cwd(), 'server', 'uploads');
const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

uploadsRouter.post('/image', requireAuth, (req, res) => {
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);

  if (!match) {
    res.status(400).json({ error: 'Only PNG, JPEG, WEBP, and GIF images are supported.' });
    return;
  }

  const mime = match[1];
  const base64Data = match[2];
  const ext = MIME_TO_EXT[mime];
  const buffer = Buffer.from(base64Data, 'base64');

  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    res.status(400).json({ error: 'Image size must be under 3 MB.' });
    return;
  }

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const filename = `${crypto.randomUUID()}.${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);

  res.status(201).json({ url: `/uploads/${filename}` });
});
