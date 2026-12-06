import {
  AccountDeletionHttpError,
  advanceDeletionJob,
  startAdminDeletionJob,
} from '../_shared/accountDeletion.ts';
import {
  AvatarValidationError,
  parseAvatarDataUrl,
  removeAvatarForUser,
  uploadAvatarForUser,
} from '../_shared/avatarStorage.ts';
import { errorResponse, handleCors, jsonResponse } from '../_shared/cors.ts';
import { getSupabaseAdminClient, verifyActiveMemberRequest } from '../_shared/supabase.ts';

const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'deleted',
  'mod',
  'moderator',
  'ornate',
  'r-ornate',
  'root',
  'support',
  'system',
]);

const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9_.-]*[a-z0-9])?$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateUsernameFormat(raw: string): { valid: boolean; normalized: string; message: string } {
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 3 || normalized.length > 28) {
    return { valid: false, normalized, message: 'Username must be 3–28 characters.' };
  }
  if (!USERNAME_PATTERN.test(normalized)) {
    return {
      valid: false,
      normalized,
      message: 'Use lowercase letters, numbers, dots, underscores, or hyphens.',
    };
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return { valid: false, normalized, message: 'That username is reserved.' };
  }
  return { valid: true, normalized, message: 'Username available.' };
}

function isStrongPassword(pw: string): boolean {
  return pw.length >= 8 && /[A-Za-z]/.test(pw) && /[\d\W_]/.test(pw);
}

async function enforceAdminRateLimit(adminId: string, action: string, maxPer15m = 30): Promise<void> {
  const admin = getSupabaseAdminClient();
  const cutoffIso = new Date(Date.now() - 15 * 60 * 1000).toISOString();

  const { count, error } = await admin
    .from('admin_action_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('admin_id', adminId)
    .eq('action', action)
    .gte('attempted_at', cutoffIso);

  if (!error && (count ?? 0) >= maxPer15m) {
    throw new AvatarValidationError(
      429,
      'Too many administrative account actions in a short window. Please wait a few minutes.'
    );
  }

  try {
    await admin.from('admin_action_attempts').insert({ admin_id: adminId, action });
  } catch {
    // Allow execution if audit table is unavailable
  }
}

async function fetchAllAuthUsers(): Promise<
  Array<{ id: string; email: string | null; lastSignInAt: string | null }>
> {
  const admin = getSupabaseAdminClient();
  const users: Array<{ id: string; email: string | null; lastSignInAt: string | null }> = [];
  let page = 1;
  const perPage = 1000;

  while (page <= 10) {
    const res = await admin.auth.admin.listUsers({ page, perPage });
    if (res.error) throw new Error(res.error.message);
    for (const u of res.data.users) {
      users.push({
        id: u.id,
        email: u.email ?? null,
        lastSignInAt: u.last_sign_in_at ?? null,
      });
    }
    if (res.data.users.length < perPage) break;
    page += 1;
  }

  return users;
}

async function fetchProfilesWithOptionalFlags() {
  const admin = getSupabaseAdminClient();
  const first = await admin
    .from('profiles')
    .select(
      'id, username, display_name, avatar_url, avatar_color, role, status, must_change_password, created_at'
    )
    .order('created_at', { ascending: false });

  if (!first.error) return first.data || [];

  const fallback = await admin
    .from('profiles')
    .select('id, username, display_name, avatar_url, avatar_color, role, status, created_at')
    .order('created_at', { ascending: false });

  if (fallback.error) throw new Error(fallback.error.message);
  return (fallback.data || []).map((row) => ({ ...row, must_change_password: false }));
}

async function loadMemberSummaryById(userId: string) {
  const admin = getSupabaseAdminClient();
  const [profRes, authRes] = await Promise.all([
    admin
      .from('profiles')
      .select(
        'id, username, display_name, avatar_url, avatar_color, role, status, must_change_password, created_at'
      )
      .eq('id', userId)
      .maybeSingle(),
    admin.auth.admin.getUserById(userId),
  ]);

  let profileRow: Record<string, unknown> | null = profRes.data as Record<string, unknown> | null;
  if (profRes.error) {
    const fallback = await admin
      .from('profiles')
      .select('id, username, display_name, avatar_url, avatar_color, role, status, created_at')
      .eq('id', userId)
      .maybeSingle();
    if (fallback.error || !fallback.data) return null;
    profileRow = { ...(fallback.data as Record<string, unknown>), must_change_password: false };
  }

  if (!profileRow) return null;
  const authUser = authRes.data?.user;

  return {
    id: profileRow.id as string,
    email: authUser?.email ?? null,
    username: profileRow.username as string,
    displayName: profileRow.display_name as string,
    avatarUrl: (profileRow.avatar_url as string | null) ?? null,
    avatarColor: profileRow.avatar_color as string,
    role: profileRow.role as 'admin' | 'member',
    status: profileRow.status as 'active' | 'pending' | 'suspended',
    mustChangePassword: Boolean(profileRow.must_change_password),
    createdAt: profileRow.created_at as string,
    lastSignInAt: authUser?.last_sign_in_at ?? null,
  };
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  try {
    const caller = await verifyActiveMemberRequest(req);
    if (!caller) return errorResponse(401, 'Authentication required.');
    if (caller.role !== 'admin') return errorResponse(403, 'Administrator access required.');

    const admin = getSupabaseAdminClient();
    const reqUrl = new URL(req.url);

    if (req.method === 'GET') {
      const checkUsername = reqUrl.searchParams.get('checkUsername');
      if (checkUsername !== null) {
        const format = validateUsernameFormat(checkUsername);
        if (!format.valid) {
          return jsonResponse({
            available: false,
            normalized: format.normalized,
            message: format.message,
          });
        }

        const { data: existing, error } = await admin
          .from('profiles')
          .select('id')
          .ilike('username', format.normalized)
          .maybeSingle();

        if (error) return errorResponse(500, 'Unable to verify username availability.');
        return jsonResponse({
          available: !existing,
          normalized: format.normalized,
          message: existing ? 'Username already taken.' : 'Username available.',
        });
      }

      const checkEmail = reqUrl.searchParams.get('checkEmail');
      if (checkEmail !== null) {
        const email = checkEmail.trim().toLowerCase();
        if (!EMAIL_PATTERN.test(email)) {
          return jsonResponse({ available: false, message: 'Enter a valid email address.' });
        }
        const authUsers = await fetchAllAuthUsers();
        const taken = authUsers.some((u) => (u.email || '').toLowerCase() === email);
        return jsonResponse({
          available: !taken,
          message: taken ? 'Email is already registered.' : 'Email available.',
        });
      }

      const [profileRows, authUsers] = await Promise.all([
        fetchProfilesWithOptionalFlags(),
        fetchAllAuthUsers(),
      ]);

      const authMap = new Map(authUsers.map((u) => [u.id, u]));
      const allMembers = profileRows.map((p) => {
        const authInfo = authMap.get(p.id);
        return {
          id: p.id,
          email: authInfo?.email ?? null,
          username: p.username,
          displayName: p.display_name,
          avatarUrl: p.avatar_url,
          avatarColor: p.avatar_color,
          role: p.role as 'admin' | 'member',
          status: p.status as 'active' | 'pending' | 'suspended',
          mustChangePassword: Boolean((p as Record<string, unknown>).must_change_password),
          createdAt: p.created_at,
          lastSignInAt: authInfo?.lastSignInAt ?? null,
        };
      });

      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const stats = {
        total: allMembers.length,
        active: allMembers.filter((m) => m.status === 'active').length,
        suspended: allMembers.filter((m) => m.status === 'suspended').length,
        recent7d: allMembers.filter((m) => new Date(m.createdAt).getTime() >= sevenDaysAgo).length,
      };

      const search = (reqUrl.searchParams.get('search') || '').trim().toLowerCase();
      const statusFilter = reqUrl.searchParams.get('status') || 'all';
      const sort = reqUrl.searchParams.get('sort') || 'newest';
      const page = Math.max(1, Number.parseInt(reqUrl.searchParams.get('page') || '1', 10) || 1);
      const pageSize = Math.min(
        50,
        Math.max(1, Number.parseInt(reqUrl.searchParams.get('pageSize') || '12', 10) || 12)
      );

      let filtered = allMembers;
      if (statusFilter === 'active' || statusFilter === 'suspended') {
        filtered = filtered.filter((m) => m.status === statusFilter);
      }
      if (search) {
        filtered = filtered.filter(
          (m) =>
            m.username.toLowerCase().includes(search) ||
            m.displayName.toLowerCase().includes(search) ||
            (m.email || '').toLowerCase().includes(search)
        );
      }

      filtered = [...filtered].sort((a, b) => {
        if (sort === 'oldest') {
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        }
        if (sort === 'alpha') {
          return a.displayName.localeCompare(b.displayName);
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

      const totalFiltered = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
      const clampedPage = Math.min(page, totalPages);
      const start = (clampedPage - 1) * pageSize;

      return jsonResponse({
        members: filtered.slice(start, start + pageSize),
        stats,
        pagination: {
          page: clampedPage,
          pageSize,
          totalFiltered,
          totalPages,
        },
      });
    }

    if (req.method === 'POST') {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

      // Handle admin-initiated 9-stage deletion actions
      if (body.action === 'delete_start') {
        const targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
        const confirmUsername = typeof body.confirmUsername === 'string' ? body.confirmUsername : '';
        const started = await startAdminDeletionJob({ caller, targetUserId, confirmUsername });
        return jsonResponse({ job: started.job, targetUsername: started.targetUsername });
      }

      if (body.action === 'delete_advance') {
        const jobId = typeof body.jobId === 'string' ? body.jobId.trim() : '';
        const targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
        if (!jobId || !targetUserId || targetUserId === caller.id) {
          return errorResponse(400, 'Missing deletion job details.');
        }

        const job = await advanceDeletionJob(jobId, targetUserId);
        if (job.status === 'completed') {
          try {
            await admin.from('activity_logs').insert({
              actor_id: caller.id,
              action: 'member_deleted_by_admin',
              target_type: 'profile',
              target_id: targetUserId,
              metadata: {},
            });
          } catch {
            // Non-fatal
          }
        }
        return jsonResponse({ job });
      }

      // Create New Member (strictly member role)
      await enforceAdminRateLimit(caller.id, 'create_member', 25);

      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const rawUsername = typeof body.username === 'string' ? body.username : '';
      const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
      const requirePasswordChange = Boolean(body.requirePasswordChange);
      const avatarDataUrl =
        typeof body.avatarDataUrl === 'string' && body.avatarDataUrl.trim().length > 0
          ? body.avatarDataUrl.trim()
          : null;

      const enforcedRole = 'member' as const;

      const usernameCheck = validateUsernameFormat(rawUsername);
      if (!usernameCheck.valid) return errorResponse(400, usernameCheck.message);
      const username = usernameCheck.normalized;

      if (displayName.length < 2 || displayName.length > 50) {
        return errorResponse(400, 'Display name must be between 2 and 50 characters.');
      }
      if (!EMAIL_PATTERN.test(email)) {
        return errorResponse(400, 'Please enter a valid email address.');
      }
      if (!isStrongPassword(password)) {
        return errorResponse(
          400,
          'Password must be at least 8 characters and include a letter and a number or symbol.'
        );
      }

      const parsedAvatar = avatarDataUrl ? parseAvatarDataUrl(avatarDataUrl) : null;

      const [{ data: existingUsername }, authUsers] = await Promise.all([
        admin.from('profiles').select('id').ilike('username', username).maybeSingle(),
        fetchAllAuthUsers(),
      ]);

      if (existingUsername) return errorResponse(409, 'That username is already taken.');
      if (authUsers.some((u) => (u.email || '').toLowerCase() === email)) {
        return errorResponse(409, 'An account with this email is already registered.');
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
        return errorResponse(400, createErr?.message || 'Could not create member account.');
      }

      const newUserId = createdAuth.user.id;

      let profErrMessage: string | null = null;
      const updateWithFlag = await admin
        .from('profiles')
        .update({
          username,
          display_name: displayName,
          role: enforcedRole,
          status: 'active',
          must_change_password: requirePasswordChange,
        })
        .eq('id', newUserId)
        .select('id')
        .single();

      if (updateWithFlag.error) {
        const updateBasic = await admin
          .from('profiles')
          .update({
            username,
            display_name: displayName,
            role: enforcedRole,
            status: 'active',
          })
          .eq('id', newUserId)
          .select('id')
          .single();
        if (updateBasic.error) {
          profErrMessage = updateBasic.error.message;
        }
      }

      if (profErrMessage) {
        await admin.auth.admin.deleteUser(newUserId).catch(() => undefined);
        return errorResponse(
          500,
          'Could not initialize member profile. Account creation was rolled back.'
        );
      }

      if (parsedAvatar) {
        try {
          await uploadAvatarForUser(newUserId, parsedAvatar);
        } catch (avatarErr) {
          await admin.auth.admin.deleteUser(newUserId).catch(() => undefined);
          return errorResponse(
            400,
            avatarErr instanceof Error
              ? avatarErr.message
              : 'Could not upload profile picture. Account creation was rolled back.'
          );
        }
      }

      try {
        await admin.from('activity_logs').insert({
          actor_id: caller.id,
          action: 'member_created',
          target_type: 'profile',
          target_id: newUserId,
          metadata: { username, role: enforcedRole },
        });
      } catch {
        // Non-fatal
      }

      const member = await loadMemberSummaryById(newUserId);
      return jsonResponse({ member }, 201);
    }

    if (req.method === 'PATCH') {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
      if (!userId) return errorResponse(400, 'Missing userId.');

      const action = typeof body.action === 'string' ? body.action : 'update_profile';

      if (action === 'reset_password') {
        await enforceAdminRateLimit(caller.id, 'reset_password', 25);

        if (userId === caller.id) {
          return errorResponse(400, 'Use Account Settings to change your own administrator password.');
        }
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
        if (!isStrongPassword(newPassword)) {
          return errorResponse(
            400,
            'New password must be at least 8 characters and include a letter and a number or symbol.'
          );
        }

        const { error: resetErr } = await admin.auth.admin.updateUserById(userId, {
          password: newPassword,
        });
        if (resetErr) return errorResponse(400, resetErr.message || 'Could not reset member password.');

        const requirePasswordChange = body.requirePasswordChange !== false;
        try {
          await admin
            .from('profiles')
            .update({ must_change_password: requirePasswordChange })
            .eq('id', userId);
        } catch {
          // Ignore pre-migration
        }

        try {
          await admin.from('activity_logs').insert({
            actor_id: caller.id,
            action: 'member_password_reset',
            target_type: 'profile',
            target_id: userId,
            metadata: { requirePasswordChange },
          });
        } catch {
          // Non-fatal
        }

        const member = await loadMemberSummaryById(userId);
        return jsonResponse({ member });
      }

      if (action === 'update_avatar') {
        const parsed = parseAvatarDataUrl(
          typeof body.avatarDataUrl === 'string' ? body.avatarDataUrl : ''
        );
        await uploadAvatarForUser(userId, parsed);
        const member = await loadMemberSummaryById(userId);
        return jsonResponse({ member });
      }

      if (action === 'remove_avatar') {
        await removeAvatarForUser(userId);
        const member = await loadMemberSummaryById(userId);
        return jsonResponse({ member });
      }

      const patch: { display_name?: string; status?: 'active' | 'suspended'; role?: 'admin' | 'member' } =
        {};

      if (typeof body.displayName === 'string') {
        const trimmedName = body.displayName.trim();
        if (trimmedName.length < 2 || trimmedName.length > 50) {
          return errorResponse(400, 'Display name must be between 2 and 50 characters.');
        }
        patch.display_name = trimmedName;
      }

      if (body.status === 'active' || body.status === 'suspended') {
        if (userId === caller.id) {
          return errorResponse(400, 'You cannot suspend your own administrator account.');
        }
        patch.status = body.status;
      }

      if (body.role === 'admin' || body.role === 'member') {
        if (userId === caller.id) {
          return errorResponse(400, 'You cannot change your own administrator role.');
        }
        patch.role = body.role;
      }

      if (Object.keys(patch).length === 0) {
        return errorResponse(400, 'No valid member updates provided.');
      }

      const { data: updated, error: updErr } = await admin
        .from('profiles')
        .update(patch)
        .eq('id', userId)
        .select('id')
        .single();

      if (updErr || !updated) {
        return errorResponse(404, updErr?.message || 'Member not found.');
      }

      try {
        await admin.from('activity_logs').insert({
          actor_id: caller.id,
          action: 'member_updated',
          target_type: 'profile',
          target_id: updated.id,
          metadata: patch,
        });
      } catch {
        // Non-fatal
      }

      const member = await loadMemberSummaryById(updated.id);
      return jsonResponse({ member });
    }

    return errorResponse(405, 'Method not allowed.');
  } catch (err) {
    if (err instanceof AccountDeletionHttpError) {
      return errorResponse(err.statusCode, err.message, err.code);
    }
    if (err instanceof AvatarValidationError) {
      return errorResponse(err.statusCode, err.message);
    }
    return errorResponse(500, err instanceof Error ? err.message : 'Member management error.');
  }
});
