import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AvatarValidationError,
  parseAvatarDataUrl,
  removeAvatarForUser,
  uploadAvatarForUser,
} from '../_lib/avatarStorage.js';
import { readJsonBody, sendError, sendJson } from '../_lib/http.js';
import { getSupabaseAdminClient, verifyActiveMemberRequest } from '../_lib/supabase.js';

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

interface CreateMemberBody {
  email?: string;
  password?: string;
  username?: string;
  displayName?: string;
  requirePasswordChange?: boolean;
  avatarDataUrl?: string;
}

interface UpdateMemberBody {
  userId?: string;
  action?: 'update_profile' | 'reset_password' | 'update_avatar' | 'remove_avatar';
  displayName?: string;
  status?: 'active' | 'suspended';
  role?: 'admin' | 'member';
  newPassword?: string;
  requirePasswordChange?: boolean;
  avatarDataUrl?: string;
}

function validateUsernameFormat(raw: string): { valid: boolean; normalized: string; message: string } {
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 3 || normalized.length > 28) {
    return {
      valid: false,
      normalized,
      message: 'Username must be 3–28 characters.',
    };
  }
  if (!USERNAME_PATTERN.test(normalized)) {
    return {
      valid: false,
      normalized,
      message: 'Use lowercase letters, numbers, dots, underscores, or hyphens.',
    };
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return {
      valid: false,
      normalized,
      message: 'That username is reserved.',
    };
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
    // Allow execution if audit/rate table has not been migrated yet.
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

  if (!first.error) {
    return first.data || [];
  }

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
    const reqUrl = new URL(req.url || '/', 'http://localhost');

    if (req.method === 'GET') {
      const checkUsername = reqUrl.searchParams.get('checkUsername');
      if (checkUsername !== null) {
        const format = validateUsernameFormat(checkUsername);
        if (!format.valid) {
          sendJson(res, 200, {
            available: false,
            normalized: format.normalized,
            message: format.message,
          });
          return;
        }

        const { data: existing, error } = await admin
          .from('profiles')
          .select('id')
          .ilike('username', format.normalized)
          .maybeSingle();

        if (error) {
          sendError(res, 500, 'Unable to verify username availability.');
          return;
        }

        sendJson(res, 200, {
          available: !existing,
          normalized: format.normalized,
          message: existing ? 'Username already taken.' : 'Username available.',
        });
        return;
      }

      const checkEmail = reqUrl.searchParams.get('checkEmail');
      if (checkEmail !== null) {
        const email = checkEmail.trim().toLowerCase();
        if (!EMAIL_PATTERN.test(email)) {
          sendJson(res, 200, {
            available: false,
            message: 'Enter a valid email address.',
          });
          return;
        }
        const authUsers = await fetchAllAuthUsers();
        const taken = authUsers.some((u) => (u.email || '').toLowerCase() === email);
        sendJson(res, 200, {
          available: !taken,
          message: taken ? 'Email is already registered.' : 'Email available.',
        });
        return;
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
      const pagedMembers = filtered.slice(start, start + pageSize);

      sendJson(res, 200, {
        members: pagedMembers,
        stats,
        pagination: {
          page: clampedPage,
          pageSize,
          totalFiltered,
          totalPages,
        },
      });
      return;
    }

    if (req.method === 'POST') {
      await enforceAdminRateLimit(caller.id, 'create_member', 25);

      const body = await readJsonBody<CreateMemberBody>(req, 3 * 1024 * 1024);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const rawUsername = typeof body.username === 'string' ? body.username : '';
      const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
      const requirePasswordChange = Boolean(body.requirePasswordChange);
      const avatarDataUrl =
        typeof body.avatarDataUrl === 'string' && body.avatarDataUrl.trim().length > 0
          ? body.avatarDataUrl.trim()
          : null;

      // Always assign standard member role on account creation (admin escalation is prohibited here).
      const enforcedRole = 'member' as const;

      const usernameCheck = validateUsernameFormat(rawUsername);
      if (!usernameCheck.valid) {
        sendError(res, 400, usernameCheck.message);
        return;
      }
      const username = usernameCheck.normalized;

      if (displayName.length < 2 || displayName.length > 50) {
        sendError(res, 400, 'Display name must be between 2 and 50 characters.');
        return;
      }
      if (!EMAIL_PATTERN.test(email)) {
        sendError(res, 400, 'Please enter a valid email address.');
        return;
      }
      if (!isStrongPassword(password)) {
        sendError(
          res,
          400,
          'Password must be at least 8 characters and include a letter and a number or symbol.'
        );
        return;
      }

      // Validate avatar before creating Auth user so invalid images never leave partial state
      const parsedAvatar = avatarDataUrl ? parseAvatarDataUrl(avatarDataUrl) : null;

      const [{ data: existingUsername }, authUsers] = await Promise.all([
        admin.from('profiles').select('id').ilike('username', username).maybeSingle(),
        fetchAllAuthUsers(),
      ]);

      if (existingUsername) {
        sendError(res, 409, 'That username is already taken.');
        return;
      }
      if (authUsers.some((u) => (u.email || '').toLowerCase() === email)) {
        sendError(res, 409, 'An account with this email is already registered.');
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

      const newUserId = createdAuth.user.id;

      // Update profile fields; fall back if must_change_password column isn't migrated yet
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
        sendError(res, 500, 'Could not initialize member profile. Account creation was rolled back.');
        return;
      }

      if (parsedAvatar) {
        try {
          await uploadAvatarForUser(newUserId, parsedAvatar);
        } catch (avatarErr) {
          // Roll back Auth + profile cleanly so failed creation leaves zero orphaned accounts
          await admin.auth.admin.deleteUser(newUserId).catch(() => undefined);
          sendError(
            res,
            400,
            avatarErr instanceof Error
              ? avatarErr.message
              : 'Could not upload profile picture. Account creation was rolled back.'
          );
          return;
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
        // Non-fatal audit log failure.
      }

      const member = await loadMemberSummaryById(newUserId);
      sendJson(res, 201, { member });
      return;
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody<UpdateMemberBody>(req, 3 * 1024 * 1024);
      const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
      if (!userId) {
        sendError(res, 400, 'Missing userId.');
        return;
      }

      const action = body.action || 'update_profile';

      if (action === 'reset_password') {
        await enforceAdminRateLimit(caller.id, 'reset_password', 25);

        if (userId === caller.id) {
          sendError(res, 400, 'Use Account Settings to change your own administrator password.');
          return;
        }
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
        if (!isStrongPassword(newPassword)) {
          sendError(
            res,
            400,
            'New password must be at least 8 characters and include a letter and a number or symbol.'
          );
          return;
        }

        const { error: resetErr } = await admin.auth.admin.updateUserById(userId, {
          password: newPassword,
        });
        if (resetErr) {
          sendError(res, 400, resetErr.message || 'Could not reset member password.');
          return;
        }

        const requirePasswordChange = body.requirePasswordChange !== false;
        try {
          await admin
            .from('profiles')
            .update({ must_change_password: requirePasswordChange })
            .eq('id', userId);
        } catch {
          // Ignore if column not present pre-migration.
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
          // Non-fatal.
        }

        const member = await loadMemberSummaryById(userId);
        sendJson(res, 200, { member });
        return;
      }

      if (action === 'update_avatar') {
        const parsed = parseAvatarDataUrl(typeof body.avatarDataUrl === 'string' ? body.avatarDataUrl : '');
        await uploadAvatarForUser(userId, parsed);
        const member = await loadMemberSummaryById(userId);
        sendJson(res, 200, { member });
        return;
      }

      if (action === 'remove_avatar') {
        await removeAvatarForUser(userId);
        const member = await loadMemberSummaryById(userId);
        sendJson(res, 200, { member });
        return;
      }

      // Default: profile access/display name update
      const patch: { display_name?: string; status?: 'active' | 'suspended'; role?: 'admin' | 'member' } =
        {};

      if (typeof body.displayName === 'string') {
        const trimmedName = body.displayName.trim();
        if (trimmedName.length < 2 || trimmedName.length > 50) {
          sendError(res, 400, 'Display name must be between 2 and 50 characters.');
          return;
        }
        patch.display_name = trimmedName;
      }

      if (body.status === 'active' || body.status === 'suspended') {
        if (userId === caller.id) {
          sendError(res, 400, 'You cannot suspend your own administrator account.');
          return;
        }
        patch.status = body.status;
      }

      if (body.role === 'admin' || body.role === 'member') {
        if (userId === caller.id) {
          sendError(res, 400, 'You cannot change your own administrator role.');
          return;
        }
        patch.role = body.role;
      }

      if (Object.keys(patch).length === 0) {
        sendError(res, 400, 'No valid member updates provided.');
        return;
      }

      const { data: updated, error: updErr } = await admin
        .from('profiles')
        .update(patch)
        .eq('id', userId)
        .select('id')
        .single();

      if (updErr || !updated) {
        sendError(res, 404, updErr?.message || 'Member not found.');
        return;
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
        // Non-fatal.
      }

      const member = await loadMemberSummaryById(updated.id);
      sendJson(res, 200, { member });
      return;
    }

    sendError(res, 405, 'Method not allowed.');
  } catch (err) {
    if (err instanceof AvatarValidationError) {
      sendError(res, err.statusCode, err.message);
      return;
    }
    sendError(res, 500, (err as Error).message || 'Member management error.');
  }
}
