-- ============================================================================
-- R/ornate — Migration 006: Admin-Only Account Creation & User Management
-- Adds forced first-login password change flag, admin action rate-limiting,
-- and hardens privileged column guards on profiles.
-- Idempotent: Safe to re-run in Supabase SQL Editor.
-- ============================================================================

-- 1. Support optional forced password change on first login
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Harden privileged columns guard so members cannot escalate role, status, or must_change_password directly
CREATE OR REPLACE FUNCTION public.guard_profile_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    NEW.role := OLD.role;
    NEW.status := OLD.status;
    NEW.must_change_password := OLD.must_change_password;
  END IF;
  RETURN NEW;
END;
$$;

-- 3. Server-only rate limiting log for admin user-management actions
CREATE TABLE IF NOT EXISTS public.admin_action_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL,
  action TEXT NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_action_attempts_time
  ON public.admin_action_attempts (admin_id, action, attempted_at DESC);

ALTER TABLE public.admin_action_attempts ENABLE ROW LEVEL SECURITY;
