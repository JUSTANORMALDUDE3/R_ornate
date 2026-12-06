import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  AccountDeletionHttpError,
  advanceDeletionJob,
  getDeletionJobStatus,
  startDeletionJob,
  verifyDeletionJobToken,
} from '../_shared/accountDeletion.ts';
import {
  AvatarValidationError,
  parseAvatarDataUrl,
  removeAvatarForUser,
  uploadAvatarForUser,
} from '../_shared/avatarStorage.ts';
import { errorResponse, handleCors, jsonResponse } from '../_shared/cors.ts';
import {
  getSupabaseAdminClient,
  getSupabaseUrl,
  verifyActiveMemberRequest,
} from '../_shared/supabase.ts';

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  const url = new URL(req.url);
  const action = url.searchParams.get('action') || '';

  try {
    // 1. Deletion status (supports Bearer JWT or HMAC X-Deletion-Job-Token post-deletion)
    if (req.method === 'GET' && action === 'delete-status') {
      const jobId = (url.searchParams.get('jobId') || '').trim();
      const jobToken = req.headers.get('x-deletion-job-token') || undefined;
      const verifiedToken = await verifyDeletionJobToken(jobToken);
      const caller = await verifyActiveMemberRequest(req);

      const expectedUserId = caller?.id || verifiedToken?.userId;
      if (!expectedUserId || !jobId) {
        return errorResponse(401, 'Authentication required.');
      }
      if (verifiedToken && (verifiedToken.jobId !== jobId || verifiedToken.userId !== expectedUserId)) {
        return errorResponse(403, 'Access denied.');
      }

      const job = await getDeletionJobStatus(jobId, expectedUserId);
      return jsonResponse({ job });
    }

    // All other account actions require an active signed-in member
    const member = await verifyActiveMemberRequest(req);
    if (!member) {
      return errorResponse(401, 'Authentication required.');
    }

    // 2. Avatar management
    if (action === 'avatar') {
      if (req.method === 'DELETE') {
        await removeAvatarForUser(member.id);
        return jsonResponse({ avatarUrl: null, avatarPath: null });
      }
      if (req.method === 'POST') {
        const body = (await req.json().catch(() => ({}))) as { dataUrl?: string };
        const parsed = parseAvatarDataUrl(typeof body.dataUrl === 'string' ? body.dataUrl : '');
        const result = await uploadAvatarForUser(member.id, parsed);
        return jsonResponse(result);
      }
      return errorResponse(405, 'Method not allowed.');
    }

    // 3. Password change / first-login onboarding completion
    if (req.method === 'POST' && action === 'password-changed') {
      const body = (await req.json().catch(() => ({}))) as {
        currentPassword?: string;
        newPassword?: string;
      };
      const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

      if (!currentPassword) {
        return errorResponse(400, 'Current password is required.');
      }
      if (
        newPassword.length < 8 ||
        !/[A-Za-z]/.test(newPassword) ||
        !/[\d\W_]/.test(newPassword)
      ) {
        return errorResponse(
          400,
          'New password must be at least 8 characters and include a letter and a number or symbol.'
        );
      }
      if (newPassword === currentPassword) {
        return errorResponse(400, 'New password must be different from your current password.');
      }

      const authKey =
        Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
      if (!authKey || !member.email) {
        return errorResponse(500, 'Authentication service unavailable.');
      }

      const verifyClient = createClient(getSupabaseUrl(), authKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: reauth, error: reauthErr } = await verifyClient.auth.signInWithPassword({
        email: member.email,
        password: currentPassword,
      });
      if (reauthErr || !reauth.user || reauth.user.id !== member.id) {
        return errorResponse(401, 'Current password is incorrect.');
      }

      const admin = getSupabaseAdminClient();
      const { error: updAuthErr } = await admin.auth.admin.updateUserById(member.id, {
        password: newPassword,
      });
      if (updAuthErr) {
        return errorResponse(400, updAuthErr.message || 'Could not update password.');
      }

      await admin
        .from('profiles')
        .update({ must_change_password: false })
        .eq('id', member.id);

      return jsonResponse({ ok: true, email: member.email });
    }

    // 4. Self-service 9-stage permanent account deletion
    if (req.method === 'POST' && action === 'delete-start') {
      const body = (await req.json().catch(() => ({}))) as {
        password?: string;
        confirmUsername?: string;
      };
      const result = await startDeletionJob({
        caller: member,
        password: typeof body.password === 'string' ? body.password : '',
        confirmUsername: typeof body.confirmUsername === 'string' ? body.confirmUsername : '',
      });
      return jsonResponse(result);
    }

    if (req.method === 'POST' && action === 'delete-advance') {
      const body = (await req.json().catch(() => ({}))) as {
        jobId?: string;
        jobToken?: string;
      };
      const jobId = typeof body.jobId === 'string' ? body.jobId.trim() : '';
      const jobToken = typeof body.jobToken === 'string' ? body.jobToken.trim() : '';
      const verified = await verifyDeletionJobToken(jobToken);

      if (!verified || !jobId || verified.jobId !== jobId || verified.userId !== member.id) {
        return errorResponse(403, 'Invalid or unauthorized deletion job session.');
      }

      const job = await advanceDeletionJob(jobId, member.id);
      return jsonResponse({ job });
    }

    return errorResponse(404, 'Unknown account action.');
  } catch (err) {
    if (err instanceof AccountDeletionHttpError) {
      return errorResponse(err.statusCode, err.message, err.code);
    }
    if (err instanceof AvatarValidationError) {
      return errorResponse(err.statusCode, err.message);
    }
    return errorResponse(400, err instanceof Error ? err.message : 'Account action failed.');
  }
});
