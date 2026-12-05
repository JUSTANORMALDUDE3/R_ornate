-- ============================================================================
-- R/ornate — Migration 003: Atomic Soft-Delete RPC & Post Insert Guards
-- Idempotent: Safe to re-run in Supabase SQL Editor
-- ============================================================================

CREATE OR REPLACE FUNCTION public.soft_delete_post(target_post_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_post RECORD;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_member() THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT id, author_id, deleted_at
  INTO v_post
  FROM public.posts
  WHERE id = target_post_id;

  IF NOT FOUND OR v_post.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Discussion not found.';
  END IF;

  IF v_post.author_id <> v_uid AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'You do not have permission to delete this discussion.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.posts
  SET deleted_at = NOW()
  WHERE id = target_post_id;
END;
$$;

REVOKE ALL ON FUNCTION public.soft_delete_post(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.soft_delete_post(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_post_insert_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    NEW.is_pinned := FALSE;
    NEW.is_locked := FALSE;
    NEW.deleted_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_posts_guard_insert ON public.posts;
CREATE TRIGGER trg_posts_guard_insert
  BEFORE INSERT ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.guard_post_insert_privileged_columns();
