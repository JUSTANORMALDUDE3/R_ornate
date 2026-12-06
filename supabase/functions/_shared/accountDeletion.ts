import { createClient } from 'npm:@supabase/supabase-js@2';
import { deleteDriveFile, ensureDriveFolders, getDriveFileMetadata } from './googleDrive.ts';
import { getSupabaseAdminClient, getSupabaseUrl, type VerifiedMember } from './supabase.ts';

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
  completed_at: string | null;
}

export const DELETION_STAGES: Array<{ step: number; label: string; targetPercent: number }> = [
  { step: 1, label: 'Verifying account ownership', targetPercent: 11 },
  { step: 2, label: 'Preparing account deletion', targetPercent: 22 },
  { step: 3, label: 'Deleting discussions and drafts', targetPercent: 34 },
  { step: 4, label: 'Cleaning up comments and replies', targetPercent: 46 },
  { step: 5, label: 'Removing votes and bookmarks', targetPercent: 58 },
  { step: 6, label: 'Cleaning notifications and profile', targetPercent: 70 },
  { step: 7, label: 'Removing private uploaded media', targetPercent: 84 },
  { step: 8, label: 'Removing authentication credentials', targetPercent: 94 },
  { step: 9, label: 'Your account has been deleted', targetPercent: 100 },
];

const MAX_FAILED_ATTEMPTS_PER_15M = 5;

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function getTokenSecret(): string {
  const secret =
    Deno.env.get('ACCOUNT_DELETION_SECRET') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!secret) throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY for deletion job token.');
  return secret;
}

async function signHmac(data: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(getTokenSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return toBase64Url(new Uint8Array(sigBuf));
}

export async function createDeletionJobToken(jobId: string, userId: string): Promise<string> {
  const enc = new TextEncoder();
  const payload = toBase64Url(
    enc.encode(JSON.stringify({ jid: jobId, uid: userId, exp: Date.now() + 24 * 60 * 60 * 1000 }))
  );
  const sig = await signHmac(payload);
  return `${payload}.${sig}`;
}

export async function verifyDeletionJobToken(
  token: string | undefined | null
): Promise<{ jobId: string; userId: string } | null> {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expected = await signHmac(payload);
  if (sig.length !== expected.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) {
    diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  if (diff !== 0) return null;

  try {
    const decoded = new TextDecoder().decode(fromBase64Url(payload));
    const parsed = JSON.parse(decoded) as { jid?: string; uid?: string; exp?: number };
    if (!parsed.jid || !parsed.uid || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return { jobId: parsed.jid, userId: parsed.uid };
  } catch {
    return null;
  }
}

export function toPublicDeletionJob(row: DeletionJobRow): DeletionJobPublic {
  const stages: DeletionStageInfo[] = DELETION_STAGES.map((def) => {
    let state: StageState = 'pending';
    if (row.status === 'completed' || def.step <= row.completed_stages) {
      state = 'completed';
    } else if (def.step === row.current_stage) {
      state = row.status === 'failed' ? 'failed' : 'active';
    }
    return { step: def.step, label: def.label, state };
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
  try {
    await admin.from('account_deletion_attempts').insert({ user_id: userId });
  } catch {
    // Non-fatal
  }
}

export async function startDeletionJob(params: {
  caller: VerifiedMember;
  password: string;
  confirmUsername: string;
}): Promise<{ job: DeletionJobPublic; jobToken: string }> {
  const { caller, password, confirmUsername } = params;
  const admin = getSupabaseAdminClient();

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
      jobToken: await createDeletionJobToken(typed.id, caller.id),
    };
  }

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

  if (confirmUsername.trim() !== caller.username) {
    await recordFailedAttempt(caller.id);
    throw new AccountDeletionHttpError(
      400,
      'USERNAME_MISMATCH',
      `Please enter your exact username "${caller.username}" to confirm.`
    );
  }

  if (!caller.email || !password) {
    await recordFailedAttempt(caller.id);
    throw new AccountDeletionHttpError(
      400,
      'PASSWORD_REQUIRED',
      'Current password is required to verify your identity.'
    );
  }

  const url = getSupabaseUrl();
  const authKey = Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!authKey) {
    throw new AccountDeletionHttpError(500, 'SERVER_CONFIG_ERROR', 'Authentication service unavailable.');
  }

  const verifyClient = createClient(url, authKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: reauthData, error: reauthErr } = await verifyClient.auth.signInWithPassword({
    email: caller.email,
    password,
  });

  if (reauthErr || !reauthData.user || reauthData.user.id !== caller.id) {
    await recordFailedAttempt(caller.id);
    throw new AccountDeletionHttpError(401, 'REAUTH_FAILED', 'Incorrect password. Reauthentication failed.');
  }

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

  await admin.from('account_deletion_attempts').delete().eq('user_id', caller.id);
  return await createInitializedDeletionJob(caller.id);
}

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
    jobToken: await createDeletionJobToken(jobRow.id, targetUserId),
  };
}

async function runStage3Discussions(userId: string, postIds: string[]): Promise<void> {
  const admin = getSupabaseAdminClient();
  const { data: currentPosts, error: fetchErr } = await admin
    .from('posts')
    .select('id')
    .eq('author_id', userId);
  if (fetchErr) throw new Error(fetchErr.message);

  const allPostIds = Array.from(
    new Set([...postIds, ...(currentPosts || []).map((p) => p.id as string)])
  );

  if (allPostIds.length > 0) {
    const { data: attachedMedia } = await admin
      .from('media_attachments')
      .select('id, uploader_id')
      .in('post_id', allPostIds);

    const thirdPartyIds = (attachedMedia || [])
      .filter((m) => m.uploader_id !== userId)
      .map((m) => m.id as string);

    if (thirdPartyIds.length > 0) {
      await admin.from('media_attachments').update({ post_id: null }).in('id', thirdPartyIds);
    }

    const { error: delPostsErr } = await admin.from('posts').delete().in('id', allPostIds);
    if (delPostsErr) throw new Error(delPostsErr.message);
  }

  await admin.from('posts').delete().eq('author_id', userId);
}

async function runStage4Comments(userId: string): Promise<void> {
  const admin = getSupabaseAdminClient();
  const { data: userComments, error: fetchErr } = await admin
    .from('comments')
    .select('id, parent_comment_id, created_at')
    .eq('author_id', userId)
    .order('created_at', { ascending: false });

  if (fetchErr) throw new Error(fetchErr.message);
  if (!userComments || userComments.length === 0) return;

  const userCommentIds = userComments.map((c) => c.id as string);
  const { data: votesErrCheck } = await admin.from('votes').delete().in('comment_id', userCommentIds);
  void votesErrCheck;

  for (const c of userComments) {
    const commentId = c.id as string;
    const { count: childCount, error: childErr } = await admin
      .from('comments')
      .select('id', { count: 'exact', head: true })
      .eq('parent_comment_id', commentId);

    if (childErr) throw new Error(childErr.message);

    if ((childCount ?? 0) > 0) {
      const { error: anonymizeErr } = await admin
        .from('comments')
        .update({
          author_id: null,
          content: '[Comment by deleted user]',
          deleted_at: new Date().toISOString(),
        })
        .eq('id', commentId);
      if (anonymizeErr) throw new Error(anonymizeErr.message);
    } else {
      const { error: delErr } = await admin.from('comments').delete().eq('id', commentId);
      if (delErr) throw new Error(delErr.message);
    }
  }
}

async function runStage5VotesAndBookmarks(userId: string): Promise<void> {
  const admin = getSupabaseAdminClient();
  const [votesRes, bookmarksRes] = await Promise.all([
    admin.from('votes').delete().eq('user_id', userId),
    admin.from('bookmarks').delete().eq('user_id', userId),
  ]);
  if (votesRes.error) throw new Error(votesRes.error.message);
  if (bookmarksRes.error) throw new Error(bookmarksRes.error.message);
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

  const { data: avatarFiles } = await admin.storage.from('avatars').list(userId, { limit: 100 });
  if (avatarFiles && avatarFiles.length > 0) {
    const paths = avatarFiles
      .map((f) => `${userId}/${f.name}`)
      .filter((p) => p.startsWith(`${userId}/`));
    if (paths.length > 0) {
      await admin.storage.from('avatars').remove(paths).catch(() => undefined);
    }
  }

  await admin
    .from('profiles')
    .update({
      avatar_url: null,
      avatar_path: null,
      bio: '',
      display_name: 'Deleted Member',
    })
    .eq('id', userId);
}

async function runStage7GoogleDriveMedia(
  userId: string,
  snapshotMedia?: DeletionJobRow['snapshot']['media']
): Promise<void> {
  const admin = getSupabaseAdminClient();
  const { data: currentMedia, error: fetchErr } = await admin
    .from('media_attachments')
    .select('id, drive_file_id, public_url, mime_type, post_id, uploader_id')
    .eq('uploader_id', userId);

  if (fetchErr) throw new Error(fetchErr.message);

  const byId = new Map<string, { id: string; drive_file_id: string; public_url: string; mime_type: string }>();
  for (const m of snapshotMedia || []) {
    byId.set(m.id, m);
  }
  for (const m of currentMedia || []) {
    byId.set(m.id as string, {
      id: m.id as string,
      drive_file_id: m.drive_file_id as string,
      public_url: m.public_url as string,
      mime_type: m.mime_type as string,
    });
  }

  if (byId.size === 0) return;

  let folders: Awaited<ReturnType<typeof ensureDriveFolders>> | null = null;
  try {
    folders = await ensureDriveFolders();
  } catch {
    folders = null;
  }

  const allowedFolders = folders
    ? new Set([folders.imagesId, folders.videosId, folders.textId])
    : null;

  for (const item of byId.values()) {
    const { count: sharedRows } = await admin
      .from('media_attachments')
      .select('id', { count: 'exact', head: true })
      .eq('drive_file_id', item.drive_file_id)
      .neq('uploader_id', userId);

    const urlMatches = await admin
      .from('posts')
      .select('id', { count: 'exact', head: true })
      .neq('author_id', userId)
      .or(`image_url.eq.${item.public_url},content.ilike.%${item.id}%`);

    const isShared = (sharedRows ?? 0) > 0 || (urlMatches.count ?? 0) > 0;
    if (isShared) {
      await admin.from('media_attachments').delete().eq('id', item.id).eq('uploader_id', userId);
      continue;
    }

    let safeToDeleteFromDrive = true;
    if (allowedFolders) {
      try {
        const meta = await getDriveFileMetadata(item.drive_file_id);
        safeToDeleteFromDrive = Boolean(meta.parents?.some((p) => allowedFolders.has(p)));
      } catch (metaErr) {
        if ((metaErr as Error).message.toLowerCase().includes('not found')) {
          safeToDeleteFromDrive = false;
        }
      }
    }

    if (safeToDeleteFromDrive) {
      try {
        await deleteDriveFile(item.drive_file_id);
      } catch (driveErr) {
        const msg = driveErr instanceof Error ? driveErr.message : 'Drive API deletion error';
        try {
          await admin.from('pending_media_cleanups').upsert(
            {
              drive_file_id: item.drive_file_id,
              mime_type: item.mime_type,
              status: 'pending',
              last_error: msg,
            },
            { onConflict: 'drive_file_id' }
          );
        } catch {
          // Non-fatal queue insert failure
        }
      }
    }

    await admin.from('media_attachments').delete().eq('id', item.id).eq('uploader_id', userId);
  }
}

async function runStage8And9AuthDeleteAndVerify(userId: string): Promise<void> {
  const admin = getSupabaseAdminClient();
  const [remPosts, remMedia, remVotes, remBookmarks] = await Promise.all([
    admin.from('posts').select('id', { count: 'exact', head: true }).eq('author_id', userId),
    admin.from('media_attachments').select('id', { count: 'exact', head: true }).eq('uploader_id', userId),
    admin.from('votes').select('id', { count: 'exact', head: true }).eq('user_id', userId),
    admin.from('bookmarks').select('id', { count: 'exact', head: true }).eq('user_id', userId),
  ]);

  if (
    (remPosts.count ?? 0) > 0 ||
    (remMedia.count ?? 0) > 0 ||
    (remVotes.count ?? 0) > 0 ||
    (remBookmarks.count ?? 0) > 0
  ) {
    throw new AccountDeletionHttpError(
      409,
      'CLEANUP_INCOMPLETE',
      'Some account records remained and require verification before removing authentication.'
    );
  }

  await admin.from('profiles').delete().eq('id', userId);

  const { error: authDelErr } = await admin.auth.admin.deleteUser(userId);
  if (authDelErr && !authDelErr.message.toLowerCase().includes('not found')) {
    throw new AccountDeletionHttpError(
      500,
      'AUTH_DELETE_FAILED',
      'Failed to permanently remove Supabase Auth account. Please retry.'
    );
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
