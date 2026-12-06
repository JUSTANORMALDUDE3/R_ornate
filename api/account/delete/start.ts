import type { IncomingMessage, ServerResponse } from 'node:http';
import { AccountDeletionHttpError, startDeletionJob } from '../../_lib/accountDeletion.js';
import { readJsonBody, sendError, sendJson } from '../../_lib/http.js';
import { verifyActiveMemberRequest } from '../../_lib/supabase.js';

interface StartDeletionBody {
  password?: string;
  confirmUsername?: string;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendError(res, 405, 'Method not allowed.');
    return;
  }

  try {
    const caller = await verifyActiveMemberRequest(req);
    if (!caller) {
      sendError(res, 401, 'Authentication required.');
      return;
    }

    const body = await readJsonBody<StartDeletionBody>(req, 16 * 1024);
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmUsername = typeof body.confirmUsername === 'string' ? body.confirmUsername : '';

    const result = await startDeletionJob({ caller, password, confirmUsername });
    sendJson(res, 200, result);
  } catch (err) {
    if (err instanceof AccountDeletionHttpError) {
      sendJson(res, err.statusCode, { error: err.message, code: err.code });
      return;
    }
    sendError(res, 500, 'Could not initiate account deletion.');
  }
}
