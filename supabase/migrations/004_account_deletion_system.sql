-- ============================================================================
-- R/ornate — Migration 004: Permanent Account Deletion System
-- Preserves other users' comment threads & unresolved moderation reports,
-- adds server-tracked deletion jobs, rate-limit tracking, and Drive retry queue.
-- Idempotent: Safe to re-run in Supabase SQL Editor.
-- ============================================================================

-- 1. Preserve reply threads authored by other members when a parent commenter deletes their account
DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT c.conname INTO v_constraint_name
  FROM pg_constraint c
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
  WHERE c.conrelid = 'public.comments'::regclass
    AND c.contype = 'f'
    AND a.attname = 'author_id';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.comments DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END $$;

ALTER TABLE public.comments
  ALTER COLUMN author_id DROP NOT NULL;

ALTER TABLE public.comments
  DROP CONSTRAINT IF EXISTS comments_author_id_fkey;

ALTER TABLE public.comments
  ADD CONSTRAINT comments_author_id_fkey
  FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 2. Preserve moderation reports safely when a reporter deletes their account
DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT c.conname INTO v_constraint_name
  FROM pg_constraint c
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
  WHERE c.conrelid = 'public.reports'::regclass
    AND c.contype = 'f'
    AND a.attname = 'reporter_id';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.reports DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END $$;

ALTER TABLE public.reports
  ALTER COLUMN reporter_id DROP NOT NULL;

ALTER TABLE public.reports
  DROP CONSTRAINT IF EXISTS reports_reporter_id_fkey;

ALTER TABLE public.reports
  ADD CONSTRAINT reports_reporter_id_fkey
  FOREIGN KEY (reporter_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 3. Server-tracked account deletion jobs
CREATE TABLE IF NOT EXISTS public.account_deletion_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  current_stage INTEGER NOT NULL DEFAULT 1,
  completed_stages INTEGER NOT NULL DEFAULT 0,
  total_stages INTEGER NOT NULL DEFAULT 9,
  progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  stage_label TEXT NOT NULL DEFAULT 'Verifying account ownership',
  stage_results JSONB NOT NULL DEFAULT '[]'::jsonb,
  snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_code TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS account_deletion_active_user_uidx
  ON public.account_deletion_jobs (user_id)
  WHERE status IN ('pending', 'processing');

CREATE INDEX IF NOT EXISTS idx_account_deletion_jobs_user
  ON public.account_deletion_jobs (user_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_account_deletion_jobs_updated_at ON public.account_deletion_jobs;
CREATE TRIGGER trg_account_deletion_jobs_updated_at
  BEFORE UPDATE ON public.account_deletion_jobs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.account_deletion_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deletion_jobs_select_own ON public.account_deletion_jobs;
CREATE POLICY deletion_jobs_select_own ON public.account_deletion_jobs
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- 4. Failed verification rate-limit log (backend service_role only)
CREATE TABLE IF NOT EXISTS public.account_deletion_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deletion_attempts_user_time
  ON public.account_deletion_attempts (user_id, attempted_at DESC);

ALTER TABLE public.account_deletion_attempts ENABLE ROW LEVEL SECURITY;

-- 5. Pending Google Drive media cleanup queue for resilient retry (backend service_role only)
CREATE TABLE IF NOT EXISTS public.pending_media_cleanups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  drive_file_id TEXT NOT NULL UNIQUE,
  mime_type TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed')),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_pending_media_cleanups_updated_at ON public.pending_media_cleanups;
CREATE TRIGGER trg_pending_media_cleanups_updated_at
  BEFORE UPDATE ON public.pending_media_cleanups
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.pending_media_cleanups ENABLE ROW LEVEL SECURITY;
