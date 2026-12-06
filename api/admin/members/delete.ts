import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AccountDeletionHttpError,
  advanceDeletionJob,
  startAdminDeletionJob,
} from '../../_lib/accountDeletion.js';
import { readJsonBody, sendError, sendJson } from '../../_lib/http.js';
import { getSupabaseAdminClient, verifyActiveMemberRequest } from '../../_lib/supabase.js';

interface AdminDeleteBody {
  action?: 'start' | 'advance';
  targetUserId?: string;
  confirmUsername?: string;
  jobId?: string;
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
    if (caller.role !== 'admin') {
      sendError(res, 403, 'Administrator access required.');
      return;
    }

    const body = await readJsonBody<AdminDeleteBody>(req, 16 * 1024);

    if (body.action === 'advance') {
      const jobId = typeof body.jobId === 'string' ? body.jobId.trim() : '';
      const targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
      if (!jobId || !targetUserId || targetUserId === caller.id) {
        sendError(res, 400, 'Missing deletion job details.');
        return;
      }

      const job = await advanceDeletionJob(jobId, targetUserId);

      if (job.status === 'completed') {
        const admin = getSupabaseAdminClient();
        try {
          await admin.from('activity_logs').insert({
            actor_id: caller.id,
            action: 'member_deleted_by_admin',
            target_type: 'profile',
            target_id: targetUserId,
            metadata: {},
          });
        } catch {
          // Non-fatal audit log failure.
        }
      }

      sendJson(res, 200, { job });
      return;
    }

    const targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
    const confirmUsername = typeof body.confirmUsername === 'string' ? body.confirmUsername : '';
    const started = await startAdminDeletionJob({ caller, targetUserId, confirmUsername });

    sendJson(res, 200, { job: started.job, targetUsername: started.targetUsername });
  } catch (err) {
    if (err instanceof AccountDeletionHttpError) {
      sendJson(res, err.statusCode, { error: err.message, code: err.code });
      return;
    }
    sendError(res, 500, 'Could not process member deletion.');
  }
}
