-- ============================================================================
-- R/ornate — Migration 007: RLS & Trigger Audit Hardening
-- Ensures authenticated members cannot spoof avatar_path on profiles or
-- mutate author_id / post_id on comments directly via Supabase client.
-- Idempotent: Safe to re-run in Supabase SQL Editor.
-- ============================================================================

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
    NEW.avatar_path := OLD.avatar_path;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_comment_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    NEW.author_id := OLD.author_id;
    NEW.post_id := OLD.post_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_comments_guard_privileged ON public.comments;
CREATE TRIGGER trg_comments_guard_privileged
  BEFORE UPDATE ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.guard_comment_privileged_columns();
