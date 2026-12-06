import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { readJsonBody, sendError, sendJson } from '../_lib/http.js';
import { getSupabaseAdminClient, verifyActiveMemberRequest } from '../_lib/supabase.js';

interface ChangePasswordBody {
  currentPassword?: string;
  newPassword?: string;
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

    const body = await readJsonBody<ChangePasswordBody>(req, 16 * 1024);
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!currentPassword) {
      sendError(res, 400, 'Current password is required.');
      return;
    }
    if (
      newPassword.length < 8 ||
      !/[A-Za-z]/.test(newPassword) ||
      !/[\d\W_]/.test(newPassword)
    ) {
      sendError(
        res,
        400,
        'New password must be at least 8 characters and include a letter and a number or symbol.'
      );
      return;
    }
    if (newPassword === currentPassword) {
      sendError(res, 400, 'New password must be different from your current password.');
      return;
    }

    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const authApiKey =
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !authApiKey || !caller.email) {
      sendError(res, 500, 'Authentication service unavailable.');
      return;
    }

    const verifyClient = createClient(url, authApiKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: reauth, error: reauthErr } = await verifyClient.auth.signInWithPassword({
      email: caller.email,
      password: currentPassword,
    });

    if (reauthErr || !reauth.user || reauth.user.id !== caller.id) {
      sendError(res, 401, 'Current password is incorrect.');
      return;
    }

    const admin = getSupabaseAdminClient();
    const { error: updAuthErr } = await admin.auth.admin.updateUserById(caller.id, {
      password: newPassword,
    });

    if (updAuthErr) {
      sendError(res, 400, updAuthErr.message || 'Could not update password.');
      return;
    }

    await admin
      .from('profiles')
      .update({ must_change_password: false })
      .eq('id', caller.id);

    sendJson(res, 200, { ok: true, email: caller.email });
  } catch {
    sendError(res, 500, 'Could not update password.');
  }
}
