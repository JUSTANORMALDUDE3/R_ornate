import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AvatarValidationError,
  parseAvatarDataUrl,
  removeAvatarForUser,
  uploadAvatarForUser,
} from '../_lib/avatarStorage.js';
import { readJsonBody, sendError, sendJson } from '../_lib/http.js';
import { verifyActiveMemberRequest } from '../_lib/supabase.js';

interface UploadAvatarBody {
  dataUrl?: string;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const member = await verifyActiveMemberRequest(req);
    if (!member) {
      sendError(res, 401, 'Authentication required.');
      return;
    }

    if (req.method === 'DELETE') {
      await removeAvatarForUser(member.id);
      sendJson(res, 200, { avatarUrl: null, avatarPath: null });
      return;
    }

    if (req.method !== 'POST') {
      sendError(res, 405, 'Method not allowed.');
      return;
    }

    const body = await readJsonBody<UploadAvatarBody>(req, 3 * 1024 * 1024);
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
    const parsed = parseAvatarDataUrl(dataUrl);
    const result = await uploadAvatarForUser(member.id, parsed);

    sendJson(res, 200, result);
  } catch (err) {
    if (err instanceof AvatarValidationError) {
      sendError(res, err.statusCode, err.message);
      return;
    }
    sendError(res, 400, (err as Error).message || 'Could not process profile picture.');
  }
}
