import type { IncomingMessage, ServerResponse } from 'node:http';
import { readJsonBody, sendError, sendJson } from '../_lib/http.js';
import { getSupabaseAdminClient, verifyActiveMemberRequest } from '../_lib/supabase.js';

interface CreateMemberBody {
  email?: string;
  password?: string;
  username?: string;
  displayName?: string;
  role?: 'admin' | 'member';
}

interface UpdateMemberBody {
  userId?: string;
  status?: 'active' | 'suspended';
  role?: 'admin' | 'member';
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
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

    const admin = getSupabaseAdminClient();

    if (req.method === 'GET') {
      const [profilesRes, authListRes] = await Promise.all([
        admin
          .from('profiles')
          .select('id, username, display_name, avatar_url, avatar_color, role, status, created_at')
          .order('created_at', { ascending: true }),
        admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      ]);

      if (profilesRes.error) throw new Error(profilesRes.error.message);
      if (authListRes.error) throw new Error(authListRes.error.message);

      const authMap = new Map(
        authListRes.data.users.map((u) => [
          u.id,
          { email: u.email ?? null, lastSignInAt: u.last_sign_in_at ?? null },
        ])
      );

      const members = (profilesRes.data || []).map((p) => {
        const authInfo = authMap.get(p.id);
        return {
          id: p.id,
          email: authInfo?.email ?? null,
          username: p.username,
          displayName: p.display_name,
          avatarUrl: p.avatar_url,
          avatarColor: p.avatar_color,
          role: p.role,
          status: p.status,
          createdAt: p.created_at,
          lastSignInAt: authInfo?.lastSignInAt ?? null,
        };
      });

      sendJson(res, 200, { members });
      return;
    }

    if (req.method === 'POST') {
      const body = await readJsonBody<CreateMemberBody>(req, 64 * 1024);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
      const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
      const role = body.role === 'admin' ? 'admin' : 'member';

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        sendError(res, 400, 'Please enter a valid email address.');
        return;
      }
      if (password.length < 8) {
        sendError(res, 400, 'Password must be at least 8 characters long.');
        return;
      }
      if (!/^[a-z0-9_.-]{2,28}$/.test(username)) {
        sendError(
          res,
          400,
          'Username must be 2–28 characters using letters, numbers, underscores, dots, or hyphens.'
        );
        return;
      }
      if (displayName.length < 2 || displayName.length > 50) {
        sendError(res, 400, 'Display name must be between 2 and 50 characters.');
        return;
      }

      const { data: existingUsername } = await admin
        .from('profiles')
        .select('id')
        .ilike('username', username)
        .maybeSingle();

      if (existingUsername) {
        sendError(res, 409, 'That username is already taken.');
        return;
      }

      const { data: createdAuth, error: createErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          username,
          display_name: displayName,
        },
      });

      if (createErr || !createdAuth.user) {
        sendError(res, 400, createErr?.message || 'Could not create member account.');
        return;
      }

      const { data: updatedProfile, error: profErr } = await admin
        .from('profiles')
        .update({
          username,
          display_name: displayName,
          role,
          status: 'active',
        })
        .eq('id', createdAuth.user.id)
        .select('id, username, display_name, avatar_url, avatar_color, role, status, created_at')
        .single();

      if (profErr || !updatedProfile) {
        await admin.auth.admin.deleteUser(createdAuth.user.id);
        sendError(res, 500, profErr?.message || 'Failed to finalize member profile.');
        return;
      }

      await admin.from('activity_logs').insert({
        actor_id: caller.id,
        action: 'member_created',
        target_type: 'profile',
        target_id: updatedProfile.id,
        metadata: { username, role },
      });

      sendJson(res, 201, {
        member: {
          id: updatedProfile.id,
          email: createdAuth.user.email ?? email,
          username: updatedProfile.username,
          displayName: updatedProfile.display_name,
          avatarUrl: updatedProfile.avatar_url,
          avatarColor: updatedProfile.avatar_color,
          role: updatedProfile.role,
          status: updatedProfile.status,
          createdAt: updatedProfile.created_at,
          lastSignInAt: null,
        },
      });
      return;
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody<UpdateMemberBody>(req, 64 * 1024);
      const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
      if (!userId) {
        sendError(res, 400, 'Missing userId.');
        return;
      }
      if (userId === caller.id) {
        sendError(res, 400, 'You cannot suspend or change your own administrator role.');
        return;
      }

      const patch: { status?: 'active' | 'suspended'; role?: 'admin' | 'member' } = {};
      if (body.status === 'active' || body.status === 'suspended') {
        patch.status = body.status;
      }
      if (body.role === 'admin' || body.role === 'member') {
        patch.role = body.role;
      }

      if (Object.keys(patch).length === 0) {
        sendError(res, 400, 'No valid status or role updates provided.');
        return;
      }

      const { data: updated, error: updErr } = await admin
        .from('profiles')
        .update(patch)
        .eq('id', userId)
        .select('id, username, display_name, avatar_url, avatar_color, role, status, created_at')
        .single();

      if (updErr || !updated) {
        sendError(res, 404, updErr?.message || 'Member not found.');
        return;
      }

      await admin.from('activity_logs').insert({
        actor_id: caller.id,
        action: 'member_updated',
        target_type: 'profile',
        target_id: updated.id,
        metadata: patch,
      });

      sendJson(res, 200, {
        member: {
          id: updated.id,
          email: null,
          username: updated.username,
          displayName: updated.display_name,
          avatarUrl: updated.avatar_url,
          avatarColor: updated.avatar_color,
          role: updated.role,
          status: updated.status,
          createdAt: updated.created_at,
          lastSignInAt: null,
        },
      });
      return;
    }

    sendError(res, 405, 'Method not allowed.');
  } catch (err) {
    sendError(res, 500, (err as Error).message || 'Member management error.');
  }
}
