import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import {
  deleteDriveFile,
  ensureDriveFolders,
  getDriveFileMetadata,
} from './googleDrive.js';
import { getSupabaseAdminClient, type VerifiedMember } from './supabase.js';

export type StageState = 'pending' | 'active' | 'completed' | 'failed';

export interface DeletionStageInfo {
  step: number;
  label: string;
  state: StageState;
}

export interface DeletionJobPublic {
  id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  currentStage: number;
  completedStages: number;
  totalStages: number;
  progressPercent: number;
  stageLabel: string;
  stages: DeletionStageInfo[];
  errorCode: string | null;
  errorMessage: string | null;
  completedAt: string | null;
}

export interface DeletionJobRow {
  id: string;
  user_id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  current_stage: number;
  completed_stages: number;
  total_stages: number;
  progress_percent: number;
  stage_label: string;
  stage_results: unknown;
  snapshot: {
    postIds?: string[];
    media?: Array<{
      id: string;
      drive_file_id: string;
      public_url: string;
      mime_type: string;
    }>;
  };
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export const DELETION_STAGES: Array<{ step: number; label: string; targetPercent: number }> = [
  { step: 1, label: 'Verifying account ownership', targetPercent: 11 },
  { step: 2, label: 'Preparing account deletion', targetPercent: 22 },
  { step: 3, label: 'Removing discussions and drafts', targetPercent: 34 },
  { step: 4, label: 'Removing comments and replies', targetPercent: 46 },
  { step: 5, label: 'Clearing votes and bookmarks', targetPercent: 58 },
  { step: 6, label: 'Removing notifications and profile data', targetPercent: 70 },
  { step: 7, label: 'Cleaning up Google Drive attachments', targetPercent: 84 },
  { step: 8, label: 'Removing the authentication account', targetPercent: 95 },
  { step: 9, label: 'Verifying deletion completion', targetPercent: 100 },
];

const MAX_FAILED_ATTEMPTS_PER_15M = 5;

function getJobTokenSecret(): string {
  const secret = process.env.MEDIA_COOKIE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY.');
  return `${secret}:deletion_job`;
}

export function createDeletionJobToken(jobId: string, userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ jobId, userId, exp: Date.now() + 60 * 60 * 1000 }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getJobTokenSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyDeletionJobToken(
  token: string | undefined
): { jobId: string; userId: string } | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expected = crypto
    .createHmac('sha256', getJobTokenSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      jobId?: string;
      userId?: string;
      exp?: number;
    };
    if (!parsed.jobId || !parsed.userId || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return { jobId: parsed.jobId, userId: parsed.userId };
  } catch {
    return null;
  }
}

export function toPublicDeletionJob(row: DeletionJobRow): DeletionJobPublic {
  const stages: DeletionStageInfo[] = DELETION_STAGES.map((s) => {
    let state: StageState = 'pending';
    if (row.status === 'completed' || s.step <= row.completed_stages) {
      state = 'completed';
    } else if (row.status === 'failed' && s.step === row.current_stage) {
      state = 'failed';
    } else if (s.step === row.current_stage) {
      state = 'active';
    }
    return { step: s.step, label: s.label, state };
  });

  return {
    id: row.id,
    status: row.status,
    currentStage: row.current_stage,
    completedStages: row.completed_stages,
    totalStages: row.total_stages,
    progressPercent: row.progress_percent,
    stageLabel: row.stage_label,
    stages,
    errorCode: row.error_code,
    errorMessage: row.error_message,
    completedAt: row.completed_at,
  };
}

export class AccountDeletionHttpError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

async function recordFailedAttempt(userId: string): Promise<void> {
  const admin = getSupabaseAdminClient();
  await admin.from('account_deletion_attempts').insert({ user_id: userId });
}

/**
 * Verifies ownership, rate limits, username, current password, admin safeguards,
 * and initializes Stages 1 & 2 inside a persisted deletion job.
 */
export async function startDeletionJob(params: {
  caller: VerifiedMember;
  password: string;
  confirmUsername: string;
}): Promise<{ job: DeletionJobPublic; jobToken: string }> {
  const { caller, password, confirmUsername } = params;
  const admin = getSupabaseAdminClient();

  // Check for existing active job first (duplicate-request protection)
  const { data: existingActive } = await admin
    .from('account_deletion_jobs')
    .select('*')
    .eq('user_id', caller.id)
    .in('status', ['pending', 'processing'])
    .maybeSingle();

  if (existingActive) {
    const typed = existingActive as unknown as DeletionJobRow;
    return {
      job: toPublicDeletionJob(typed),
      jobToken: createDeletionJobToken(typed.id, caller.id),
    };
  }

  // Sliding 15-minute rate limit for failed verification attempts
  const cutoffIso = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { count: recentFailures } = await admin
    .from('account_deletion_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', caller.id)
    .gte('attempted_at', cutoffIso);

  if ((recentFailures ?? 0) >= MAX_FAILED_ATTEMPTS_PER_15M) {
    throw new AccountDeletionHttpError(
      429,
      'RATE_LIMITED',
      'Too many failed verification attempts. Please wait 15 minutes and try again.'
    );
  }

  // Verify exact username match
  if (confirmUsername.trim() !== caller.username) {
    await recordFailedAttempt(caller.id);
    throw new AccountDeletionHttpError(
      400,
      'USERNAME_MISMATCH',
      `Please enter your exact username "${caller.username}" to confirm.`
    );
  }

  // Reauthenticate current password via non-persisted Supabase Auth client
  if (!caller.email || !password) {
    await recordFailedAttempt(caller.id);
    throw new AccountDeletionHttpError(
      400,
      'PASSWORD_REQUIRED',
      'Current password is required to verify your identity.'
    );
  }

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const authApiKey =
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !authApiKey) {
    throw new AccountDeletionHttpError(500, 'SERVER_CONFIG_ERROR', 'Authentication service unavailable.');
  }

  const verifyClient = createClient(url, authApiKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: reauthData, error: reauthErr } = await verifyClient.auth.signInWithPassword({
    email: caller.email,
    password,
  });

  if (reauthErr || !reauthData.user || reauthData.user.id !== caller.id) {
    await recordFailedAttempt(caller.id);
    throw new AccountDeletionHttpError(
      401,
      'REAUTH_FAILED',
      'Incorrect password. Reauthentication failed.'
    );
  }

  // Safeguard: never delete the last active administrator
  if (caller.role === 'admin') {
    const { count: otherAdmins, error: admErr } = await admin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'admin')
      .eq('status', 'active')
      .neq('id', caller.id);

    if (admErr) {
      throw new AccountDeletionHttpError(500, 'ADMIN_CHECK_FAILED', 'Unable to verify administrator safeguards.');
    }
    if ((otherAdmins ?? 0) === 0) {
      throw new AccountDeletionHttpError(
        409,
        'LAST_ADMIN_PROTECTED',
        'You cannot delete the only active administrator account. Promote another member to Admin first in the Admin Dashboard.'
      );
    }
  }

  // Clear old failed attempt entries after valid reauthentication
  await admin.from('account_deletion_attempts').delete().eq('user_id', caller.id);

  // Stage 2: Snapshot user-owned posts and uploaded media before destructive steps begin
  return await createInitializedDeletionJob(caller.id);
}

/**
 * Initiates the exact same 9-stage permanent deletion pipeline on behalf of an administrator
 * deleting a community member from User Management.
 */
export async function startAdminDeletionJob(params: {
  caller: VerifiedMember;
  targetUserId: string;
  confirmUsername: string;
}): Promise<{ job: DeletionJobPublic; targetUsername: string }> {
  const { caller, targetUserId, confirmUsername } = params;
  if (caller.role !== 'admin') {
    throw new AccountDeletionHttpError(403, 'ADMIN_REQUIRED', 'Administrator access required.');
  }
  if (!targetUserId || targetUserId === caller.id) {
    throw new AccountDeletionHttpError(
      400,
      'INVALID_TARGET',
      'Use Account Settings to delete your own administrator account.'
    );
  }

  const admin = getSupabaseAdminClient();
  const { data: targetProfile, error: profErr } = await admin
    .from('profiles')
    .select('id, username, role, status')
    .eq('id', targetUserId)
    .maybeSingle();

  if (profErr || !targetProfile) {
    throw new AccountDeletionHttpError(404, 'MEMBER_NOT_FOUND', 'Member account not found.');
  }

  if (confirmUsername.trim().toLowerCase() !== String(targetProfile.username).toLowerCase()) {
    throw new AccountDeletionHttpError(
      400,
      'USERNAME_MISMATCH',
      `Please enter the exact username "${targetProfile.username}" to confirm deletion.`
    );
  }

  const { data: existingActive } = await admin
    .from('account_deletion_jobs')
    .select('*')
    .eq('user_id', targetUserId)
    .in('status', ['pending', 'processing'])
    .maybeSingle();

  if (existingActive) {
    return {
      job: toPublicDeletionJob(existingActive as unknown as DeletionJobRow),
      targetUsername: String(targetProfile.username),
    };
  }

  const { job } = await createInitializedDeletionJob(targetUserId);
  return { job, targetUsername: String(targetProfile.username) };
}

async function createInitializedDeletionJob(
  targetUserId: string
): Promise<{ job: DeletionJobPublic; jobToken: string }> {
  const admin = getSupabaseAdminClient();

  const [postsRes, mediaRes] = await Promise.all([
    admin.from('posts').select('id').eq('author_id', targetUserId),
    admin
      .from('media_attachments')
      .select('id, drive_file_id, public_url, mime_type')
      .eq('uploader_id', targetUserId),
  ]);

  if (postsRes.error) {
    throw new AccountDeletionHttpError(500, 'PREPARE_FAILED', 'Could not prepare account discussions.');
  }
  if (mediaRes.error) {
    throw new AccountDeletionHttpError(500, 'PREPARE_FAILED', 'Could not prepare account media metadata.');
  }

  const snapshot = {
    postIds: (postsRes.data || []).map((p) => p.id as string),
    media: (mediaRes.data || []).map((m) => ({
      id: m.id as string,
      drive_file_id: m.drive_file_id as string,
      public_url: m.public_url as string,
      mime_type: m.mime_type as string,
    })),
  };

  const { data: insertedJob, error: insErr } = await admin
    .from('account_deletion_jobs')
    .insert({
      user_id: targetUserId,
      status: 'processing',
      current_stage: 3,
      completed_stages: 2,
      total_stages: 9,
      progress_percent: 22,
      stage_label: DELETION_STAGES[2].label,
      stage_results: [
        { step: 1, status: 'completed' },
        { step: 2, status: 'completed' },
      ],
      snapshot,
    })
    .select('*')
    .single();

  if (insErr || !insertedJob) {
    throw new AccountDeletionHttpError(
      409,
      'JOB_CONFLICT',
      'An account deletion request is already in progress.'
    );
  }

  const jobRow = insertedJob as unknown as DeletionJobRow;
  return {
    job: toPublicDeletionJob(jobRow),
    jobToken: createDeletionJobToken(jobRow.id, targetUserId),
  };
}

async function runStage3Discussions(userId: string, postIds: string[]): Promise<void> {
  const admin = getSupabaseAdminClient();

  if (postIds.length > 0) {
    await admin.from('notifications').delete().in('reference_id', postIds);
    await admin.from('reports').delete().in('post_id', postIds);
    await admin.from('bookmarks').delete().in('post_id', postIds);
    await admin.from('votes').delete().in('post_id', postIds);
  }

  // Reassign any media_attachments uploaded by userId that were somehow attached to ANOTHER user's post
  // or embedded by another user is handled in Stage 7; here remove all posts authored by userId.
  const { error } = await admin.from('posts').delete().eq('author_id', userId);
  if (error) throw new Error('Failed to remove user discussions.');
}

async function runStage4Comments(userId: string): Promise<void> {
  const admin = getSupabaseAdminClient();

  const { data: userComments, error: listErr } = await admin
    .from('comments')
    .select('id, post_id')
    .eq('author_id', userId);
  if (listErr) throw new Error('Failed to query user comments.');
  if (!userComments || userComments.length === 0) return;

  const postIds = Array.from(new Set(userComments.map((c) => c.post_id as string)));

  for (const postId of postIds) {
    const { data: postComments, error: treeErr } = await admin
      .from('comments')
      .select('id, parent_comment_id, author_id, deleted_at')
      .eq('post_id', postId);
    if (treeErr) throw new Error('Failed to load comment thread structure.');

    const rows = (postComments || []) as Array<{
      id: string;
      parent_comment_id: string | null;
      author_id: string | null;
      deleted_at: string | null;
    }>;

    const childrenByParent = new Map<string, string[]>();
    const rowById = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      rowById.set(r.id, r);
      if (r.parent_comment_id) {
        const list = childrenByParent.get(r.parent_comment_id) || [];
        list.push(r.id);
        childrenByParent.set(r.parent_comment_id, list);
      }
    }

    const hasOtherUserDescendant = new Map<string, boolean>();
    function checkOtherDescendant(commentId: string): boolean {
      const cached = hasOtherUserDescendant.get(commentId);
      if (cached !== undefined) return cached;

      const children = childrenByParent.get(commentId) || [];
      let hasOther = false;
      for (const childId of children) {
        const child = rowById.get(childId);
        if (!child) continue;
        const childIsOtherActive =
          child.author_id !== null && child.author_id !== userId && !child.deleted_at;
        if (childIsOtherActive || checkOtherDescendant(childId)) {
          hasOther = true;
          break;
        }
      }
      hasOtherUserDescendant.set(commentId, hasOther);
      return hasOther;
    }

    const ownComments = rows.filter((r) => r.author_id === userId);
    const toAnonymize: string[] = [];
    const toHardDelete: string[] = [];

    for (const own of ownComments) {
      if (checkOtherDescendant(own.id)) {
        toAnonymize.push(own.id);
      } else {
        toHardDelete.push(own.id);
      }
    }

    if (toAnonymize.length > 0) {
      const now = new Date().toISOString();
      const { error: anonErr } = await admin
        .from('comments')
        .update({
          author_id: null,
          content: '[Comment removed by deleted user]',
          deleted_at: now,
        })
        .in('id', toAnonymize);
      if (anonErr) throw new Error('Failed to anonymize comment placeholders.');

      await admin.from('votes').delete().in('comment_id', toAnonymize);
      await admin
        .from('reports')
        .delete()
        .in('comment_id', toAnonymize)
        .in('status', ['resolved', 'dismissed']);
    }

    if (toHardDelete.length > 0) {
      await admin.from('votes').delete().in('comment_id', toHardDelete);
      await admin.from('reports').delete().in('comment_id', toHardDelete);

      // Delete leaves first so parent_comment_id cascades stay deterministic
      const { error: delErr } = await admin.from('comments').delete().in('id', toHardDelete);
      if (delErr) throw new Error('Failed to remove standalone user comments.');
    }
  }
}

async function runStage5VotesAndBookmarks(userId: string): Promise<void> {
  const admin = getSupabaseAdminClient();
  const [votesRes, bookmarksRes] = await Promise.all([
    admin.from('votes').delete().eq('user_id', userId),
    admin.from('bookmarks').delete().eq('user_id', userId),
  ]);
  if (votesRes.error) throw new Error('Failed to delete user votes.');
  if (bookmarksRes.error) throw new Error('Failed to delete user bookmarks.');
}

async function runStage6NotificationsReportsProfile(userId: string): Promise<void> {
  const admin = getSupabaseAdminClient();

  const [recRes, actRes, logRes, attRes] = await Promise.all([
    admin.from('notifications').delete().eq('recipient_id', userId),
    admin.from('notifications').delete().eq('actor_id', userId),
    admin.from('activity_logs').delete().eq('actor_id', userId),
    admin.from('account_deletion_attempts').delete().eq('user_id', userId),
  ]);
  if (recRes.error || actRes.error) throw new Error('Failed to clean notifications.');
  if (logRes.error || attRes.error) throw new Error('Failed to clean personal activity records.');

  // Reports policy: delete closed reports filed by user; anonymize open reports so moderation stays intact
  await admin
    .from('reports')
    .delete()
    .eq('reporter_id', userId)
    .in('status', ['resolved', 'dismissed']);

  const { error: openRepErr } = await admin
    .from('reports')
    .update({ reporter_id: null })
    .eq('reporter_id', userId);
  if (openRepErr) throw new Error('Failed to anonymize active moderation reports.');

  await admin.from('reports').update({ reviewed_by: null }).eq('reviewed_by', userId);

  // Clean up any profile pictures owned by this user in Supabase Storage 'avatars' bucket
  const { data: avatarFiles } = await admin.storage.from('avatars').list(userId, { limit: 100 });
  if (avatarFiles && avatarFiles.length > 0) {
    const paths = avatarFiles
      .map((f) => `${userId}/${f.name}`)
      .filter((p) => p.startsWith(`${userId}/`));
    if (paths.length > 0) {
      await admin.storage.from('avatars').remove(paths).catch(() => undefined);
    }
  }

  // Strip mutable profile details before final removal (keep status untouched until Stage 8 deletes profile/Auth)
  await admin
    .from('profiles')
    .update({
      avatar_url: null,
      avatar_path: null,
      bio: '',
      display_name: 'Deleted User',
    })
    .eq('id', userId);
}

async function deleteDriveFileWithRetry(driveFileId: string): Promise<void> {
  const delays = [0, 350, 900];
  let lastError: unknown = null;

  for (let i = 0; i < delays.length; i++) {
    if (delays[i] > 0) {
      await new Promise((r) => setTimeout(r, delays[i]));
    }
    try {
      await deleteDriveFile(driveFileId);
      return;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Google Drive deletion failed.');
}

async function runStage7GoogleDriveMedia(
  userId: string,
  snapshotMedia: DeletionJobRow['snapshot']['media']
): Promise<void> {
  const admin = getSupabaseAdminClient();

  const { data: liveMedia } = await admin
    .from('media_attachments')
    .select('id, drive_file_id, public_url, mime_type')
    .eq('uploader_id', userId);

  const combinedMap = new Map<
    string,
    { id: string; drive_file_id: string; public_url: string; mime_type: string }
  >();
  for (const item of snapshotMedia || []) {
    combinedMap.set(item.drive_file_id, item);
  }
  for (const item of liveMedia || []) {
    combinedMap.set(item.drive_file_id as string, {
      id: item.id as string,
      drive_file_id: item.drive_file_id as string,
      public_url: item.public_url as string,
      mime_type: item.mime_type as string,
    });
  }

  const candidates = Array.from(combinedMap.values());
  if (candidates.length === 0) return;

  const folders = await ensureDriveFolders();
  const allowedParentFolders = new Set([folders.imagesId, folders.videosId, folders.textId]);
  const protectedFolderIds = new Set([
    folders.rootId,
    folders.imagesId,
    folders.videosId,
    folders.textId,
  ]);

  const failures: Array<{ driveFileId: string; error: string }> = [];

  for (const media of candidates) {
    if (!media.drive_file_id || protectedFolderIds.has(media.drive_file_id)) {
      continue;
    }

    // 1. Check if another user has a media_attachments record for this same Drive file ID
    const { count: otherAttachmentRefs } = await admin
      .from('media_attachments')
      .select('id', { count: 'exact', head: true })
      .eq('drive_file_id', media.drive_file_id)
      .neq('uploader_id', userId);

    if ((otherAttachmentRefs ?? 0) > 0) {
      continue;
    }

    // 2. Check if another user's post references this attachment URL or Drive ID in image_url / content
    const { data: refPosts } = await admin
      .from('posts')
      .select('author_id')
      .neq('author_id', userId)
      .or(`image_url.ilike.%${media.id}%,content.ilike.%${media.id}%`)
      .limit(1);

    if (refPosts && refPosts.length > 0) {
      // Preserve shared attachment by reassigning metadata ownership to the referencing author
      await admin
        .from('media_attachments')
        .update({ uploader_id: refPosts[0].author_id })
        .eq('id', media.id);
      continue;
    }

    // 3. Verify file belongs to R/ornate's Drive folders and is not a folder
    let existsInAppFolder = false;
    try {
      const meta = await getDriveFileMetadata(media.drive_file_id);
      if (meta.mimeType === 'application/vnd.google-apps.folder') {
        continue;
      }
      existsInAppFolder = Boolean(meta.parents?.some((p) => allowedParentFolders.has(p)));
    } catch (err) {
      const msg = (err as Error).message || '';
      if (msg.toLowerCase().includes('not found') || msg.includes('404')) {
        // File already removed from Drive; clean DB metadata safely
        await admin.from('media_attachments').delete().eq('drive_file_id', media.drive_file_id);
        continue;
      }
      failures.push({ driveFileId: media.drive_file_id, error: msg });
      await admin.from('pending_media_cleanups').upsert(
        {
          drive_file_id: media.drive_file_id,
          mime_type: media.mime_type,
          status: 'pending',
          last_error: msg,
        },
        { onConflict: 'drive_file_id' }
      );
      continue;
    }

    if (!existsInAppFolder) {
      continue;
    }

    // 4. Delete owned unreferenced file from Google Drive
    try {
      await deleteDriveFileWithRetry(media.drive_file_id);
      await admin.from('media_attachments').delete().eq('drive_file_id', media.drive_file_id);
      await admin
        .from('pending_media_cleanups')
        .update({ status: 'completed', last_error: null })
        .eq('drive_file_id', media.drive_file_id);
    } catch (err) {
      const msg = (err as Error).message || 'Google Drive deletion error';
      failures.push({ driveFileId: media.drive_file_id, error: msg });
      await admin.from('pending_media_cleanups').upsert(
        {
          drive_file_id: media.drive_file_id,
          mime_type: media.mime_type,
          status: 'pending',
          last_error: msg,
        },
        { onConflict: 'drive_file_id' }
      );
    }
  }

  if (failures.length > 0) {
    throw new AccountDeletionHttpError(
      502,
      'DRIVE_CLEANUP_INCOMPLETE',
      `Could not confirm deletion of ${failures.length} Google Drive file(s). Cleanup is queued safely; click Retry to complete removal.`
    );
  }
}

async function runStage8And9AuthDeleteAndVerify(userId: string): Promise<void> {
  const admin = getSupabaseAdminClient();

  // Stage 8: Delete profile and Supabase Auth user
  await admin.from('profiles').delete().eq('id', userId);
  const { error: delAuthErr } = await admin.auth.admin.deleteUser(userId);
  if (delAuthErr && !delAuthErr.message.toLowerCase().includes('not found')) {
    throw new Error('Failed to remove authentication account.');
  }

  // Stage 9: Verify complete removal across Auth and core tables
  const { data: verifyAuth } = await admin.auth.admin.getUserById(userId);
  if (verifyAuth?.user) {
    throw new Error('Authentication user record still present during verification.');
  }

  const [profCheck, postsCheck, votesCheck, bmCheck, notifCheck] = await Promise.all([
    admin.from('profiles').select('id', { count: 'exact', head: true }).eq('id', userId),
    admin.from('posts').select('id', { count: 'exact', head: true }).eq('author_id', userId),
    admin.from('votes').select('id', { count: 'exact', head: true }).eq('user_id', userId),
    admin.from('bookmarks').select('id', { count: 'exact', head: true }).eq('user_id', userId),
    admin.from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', userId),
  ]);

  const remaining =
    (profCheck.count ?? 0) +
    (postsCheck.count ?? 0) +
    (votesCheck.count ?? 0) +
    (bmCheck.count ?? 0) +
    (notifCheck.count ?? 0);

  if (remaining > 0) {
    throw new Error('Verification detected residual account records.');
  }
}

/**
 * Advances a deletion job by one confirmed stage (idempotent and resumable).
 */
export async function advanceDeletionJob(jobId: string, expectedUserId: string): Promise<DeletionJobPublic> {
  const admin = getSupabaseAdminClient();
  const { data: raw, error: getErr } = await admin
    .from('account_deletion_jobs')
    .select('*')
    .eq('id', jobId)
    .eq('user_id', expectedUserId)
    .maybeSingle();

  if (getErr || !raw) {
    throw new AccountDeletionHttpError(404, 'JOB_NOT_FOUND', 'Deletion job not found.');
  }

  const job = raw as unknown as DeletionJobRow;
  if (job.status === 'completed') {
    return toPublicDeletionJob(job);
  }

  // If resuming from a failed stage, flip back to processing cleanly
  if (job.status === 'failed') {
    await admin
      .from('account_deletion_jobs')
      .update({ status: 'processing', error_code: null, error_message: null })
      .eq('id', job.id);
  }

  const nextStage = Math.max(3, job.completed_stages + 1);
  const userId = job.user_id;

  try {
    if (nextStage === 3) {
      await runStage3Discussions(userId, job.snapshot?.postIds || []);
      return await persistProgress(job.id, 3, 4, 34, DELETION_STAGES[3].label);
    }

    if (nextStage === 4) {
      await runStage4Comments(userId);
      return await persistProgress(job.id, 4, 5, 46, DELETION_STAGES[4].label);
    }

    if (nextStage === 5) {
      await runStage5VotesAndBookmarks(userId);
      return await persistProgress(job.id, 5, 6, 58, DELETION_STAGES[5].label);
    }

    if (nextStage === 6) {
      await runStage6NotificationsReportsProfile(userId);
      return await persistProgress(job.id, 6, 7, 70, DELETION_STAGES[6].label);
    }

    if (nextStage === 7) {
      await runStage7GoogleDriveMedia(userId, job.snapshot?.media);
      return await persistProgress(job.id, 7, 8, 84, DELETION_STAGES[7].label);
    }

    // Stages 8 & 9 execute together as final verified step
    await runStage8And9AuthDeleteAndVerify(userId);
    const { data: doneRow, error: doneErr } = await admin
      .from('account_deletion_jobs')
      .update({
        status: 'completed',
        current_stage: 9,
        completed_stages: 9,
        progress_percent: 100,
        stage_label: 'Your account has been deleted',
        snapshot: {},
        error_code: null,
        error_message: null,
        completed_at: new Date().toISOString(),
      })
      .eq('id', job.id)
      .select('*')
      .single();

    if (doneErr || !doneRow) {
      throw new Error('Could not record completion status.');
    }

    return toPublicDeletionJob(doneRow as unknown as DeletionJobRow);
  } catch (err) {
    const code = err instanceof AccountDeletionHttpError ? err.code : 'STAGE_EXECUTION_FAILED';
    const safeMsg =
      err instanceof AccountDeletionHttpError
        ? err.message
        : 'An error occurred during account cleanup. Your progress is saved — click Retry to continue safely.';

    console.error(`[accountDeletion] job=${job.id} stage=${nextStage} error:`, err);

    const { data: failedRow } = await admin
      .from('account_deletion_jobs')
      .update({
        status: 'failed',
        current_stage: nextStage,
        error_code: code,
        error_message: safeMsg,
      })
      .eq('id', job.id)
      .select('*')
      .single();

    if (failedRow) {
      return toPublicDeletionJob(failedRow as unknown as DeletionJobRow);
    }
    throw new AccountDeletionHttpError(500, code, safeMsg);
  }
}

async function persistProgress(
  jobId: string,
  completedStages: number,
  nextStage: number,
  progressPercent: number,
  nextLabel: string
): Promise<DeletionJobPublic> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from('account_deletion_jobs')
    .update({
      status: 'processing',
      completed_stages: completedStages,
      current_stage: nextStage,
      progress_percent: progressPercent,
      stage_label: nextLabel,
      error_code: null,
      error_message: null,
    })
    .eq('id', jobId)
    .select('*')
    .single();

  if (error || !data) throw new Error('Failed to persist deletion stage progress.');
  return toPublicDeletionJob(data as unknown as DeletionJobRow);
}

export async function getDeletionJobStatus(jobId: string, expectedUserId: string): Promise<DeletionJobPublic> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from('account_deletion_jobs')
    .select('*')
    .eq('id', jobId)
    .eq('user_id', expectedUserId)
    .maybeSingle();

  if (error || !data) {
    throw new AccountDeletionHttpError(404, 'JOB_NOT_FOUND', 'Deletion job not found.');
  }
  return toPublicDeletionJob(data as unknown as DeletionJobRow);
}
