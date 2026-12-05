-- ============================================================================
-- R/ornate — Phase 3: Initial PostgreSQL Schema, Triggers, Indexes & RLS
-- Target: Supabase PostgreSQL 15+
-- Idempotent: Safe to re-run in Supabase SQL Editor
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Tables
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  avatar_color TEXT NOT NULL DEFAULT '#8E5E53',
  bio TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_uidx
  ON public.profiles (LOWER(username));

CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 180),
  content TEXT NOT NULL DEFAULT '' CHECK (char_length(content) <= 10000),
  content_format TEXT NOT NULL DEFAULT 'markdown' CHECK (content_format IN ('plain', 'markdown')),
  tags TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 5),
  image_url TEXT,
  link_url TEXT,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
  edited_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_comment_id UUID REFERENCES public.comments(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 5000),
  edited_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('post', 'comment')),
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  comment_id UUID REFERENCES public.comments(id) ON DELETE CASCADE,
  vote_type SMALLINT NOT NULL CHECK (vote_type IN (-1, 1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT votes_target_exclusivity CHECK (
    (target_type = 'post' AND post_id IS NOT NULL AND comment_id IS NULL) OR
    (target_type = 'comment' AND comment_id IS NOT NULL AND post_id IS NULL)
  ),
  CONSTRAINT votes_user_post_unique UNIQUE (user_id, post_id),
  CONSTRAINT votes_user_comment_unique UNIQUE (user_id, comment_id)
);

CREATE TABLE IF NOT EXISTS public.bookmarks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, post_id)
);

CREATE TABLE IF NOT EXISTS public.media_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  uploader_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  storage_provider TEXT NOT NULL DEFAULT 'google_drive' CHECK (storage_provider IN ('google_drive')),
  drive_file_id TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  media_kind TEXT NOT NULL CHECK (media_kind IN ('image', 'video')),
  file_size BIGINT NOT NULL CHECK (file_size > 0),
  public_url TEXT NOT NULL,
  thumbnail_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('reply_post', 'reply_comment', 'post_interaction', 'announcement')),
  reference_id UUID,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('post', 'comment')),
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  comment_id UUID REFERENCES public.comments(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 1000),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT reports_target_exclusivity CHECK (
    (target_type = 'post' AND post_id IS NOT NULL AND comment_id IS NULL) OR
    (target_type = 'comment' AND comment_id IS NOT NULL AND post_id IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS public.forum_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. Performance Indexes
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_categories_sort
  ON public.categories (sort_order, name);

CREATE INDEX IF NOT EXISTS idx_posts_feed
  ON public.posts (status, is_pinned DESC, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_posts_category
  ON public.posts (category_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_posts_author
  ON public.posts (author_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_comments_post
  ON public.comments (post_id, parent_comment_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_comments_author
  ON public.comments (author_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_votes_post
  ON public.votes (post_id)
  WHERE post_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_votes_comment
  ON public.votes (comment_id)
  WHERE comment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_bookmarks_user
  ON public.bookmarks (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_media_post
  ON public.media_attachments (post_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_media_uploader
  ON public.media_attachments (uploader_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient
  ON public.notifications (recipient_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reports_status
  ON public.reports (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created
  ON public.activity_logs (created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. Helper Functions & Triggers
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_active_member()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid() AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin' AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  raw_username TEXT;
  clean_username TEXT;
  candidate_username TEXT;
  raw_display_name TEXT;
BEGIN
  raw_username := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'username'), ''),
    split_part(COALESCE(NEW.email, 'member'), '@', 1)
  );

  clean_username := regexp_replace(lower(raw_username), '[^a-z0-9_.-]+', '_', 'g');
  clean_username := trim(both '_' from clean_username);

  IF char_length(clean_username) < 2 THEN
    clean_username := 'member_' || substr(replace(NEW.id::text, '-', ''), 1, 6);
  END IF;

  candidate_username := left(clean_username, 28);
  IF EXISTS (SELECT 1 FROM public.profiles WHERE LOWER(username) = LOWER(candidate_username)) THEN
    candidate_username := left(clean_username, 20) || '_' || substr(replace(NEW.id::text, '-', ''), 1, 6);
  END IF;

  raw_display_name := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    candidate_username
  );

  INSERT INTO public.profiles (id, username, display_name, avatar_color, role, status)
  VALUES (
    NEW.id,
    candidate_username,
    left(raw_display_name, 60),
    '#8E5E53',
    'member',
    'active'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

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
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_post_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    NEW.author_id := OLD.author_id;
    NEW.is_pinned := OLD.is_pinned;
    NEW.is_locked := OLD.is_locked;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_profiles_guard_privileged ON public.profiles;
CREATE TRIGGER trg_profiles_guard_privileged
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_privileged_columns();

DROP TRIGGER IF EXISTS trg_posts_updated_at ON public.posts;
CREATE TRIGGER trg_posts_updated_at
  BEFORE UPDATE ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_posts_guard_privileged ON public.posts;
CREATE TRIGGER trg_posts_guard_privileged
  BEFORE UPDATE ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.guard_post_privileged_columns();

DROP TRIGGER IF EXISTS trg_comments_updated_at ON public.comments;
CREATE TRIGGER trg_comments_updated_at
  BEFORE UPDATE ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_reports_updated_at ON public.reports;
CREATE TRIGGER trg_reports_updated_at
  BEFORE UPDATE ON public.reports
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_forum_settings_updated_at ON public.forum_settings;
CREATE TRIGGER trg_forum_settings_updated_at
  BEFORE UPDATE ON public.forum_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- 4. Row-Level Security (RLS)
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forum_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- Profiles
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_active_member() OR public.is_admin());

DROP POLICY IF EXISTS profiles_update ON public.profiles;
CREATE POLICY profiles_update ON public.profiles
  FOR UPDATE TO authenticated
  USING ((id = auth.uid() AND public.is_active_member()) OR public.is_admin())
  WITH CHECK ((id = auth.uid() AND public.is_active_member()) OR public.is_admin());

-- Categories
DROP POLICY IF EXISTS categories_select ON public.categories;
CREATE POLICY categories_select ON public.categories
  FOR SELECT TO authenticated
  USING (public.is_active_member());

DROP POLICY IF EXISTS categories_admin_insert ON public.categories;
CREATE POLICY categories_admin_insert ON public.categories
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS categories_admin_update ON public.categories;
CREATE POLICY categories_admin_update ON public.categories
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS categories_admin_delete ON public.categories;
CREATE POLICY categories_admin_delete ON public.categories
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Posts
DROP POLICY IF EXISTS posts_select ON public.posts;
CREATE POLICY posts_select ON public.posts
  FOR SELECT TO authenticated
  USING (
    (deleted_at IS NULL AND public.is_active_member() AND (status = 'published' OR author_id = auth.uid()))
    OR public.is_admin()
  );

DROP POLICY IF EXISTS posts_insert ON public.posts;
CREATE POLICY posts_insert ON public.posts
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND author_id = auth.uid());

DROP POLICY IF EXISTS posts_update ON public.posts;
CREATE POLICY posts_update ON public.posts
  FOR UPDATE TO authenticated
  USING ((author_id = auth.uid() AND public.is_active_member() AND deleted_at IS NULL) OR public.is_admin())
  WITH CHECK ((author_id = auth.uid() AND public.is_active_member()) OR public.is_admin());

DROP POLICY IF EXISTS posts_delete_admin ON public.posts;
CREATE POLICY posts_delete_admin ON public.posts
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Comments
DROP POLICY IF EXISTS comments_select ON public.comments;
CREATE POLICY comments_select ON public.comments
  FOR SELECT TO authenticated
  USING (
    (public.is_active_member() AND EXISTS (
      SELECT 1 FROM public.posts p
      WHERE p.id = post_id AND p.deleted_at IS NULL AND (p.status = 'published' OR p.author_id = auth.uid())
    ))
    OR public.is_admin()
  );

DROP POLICY IF EXISTS comments_insert ON public.comments;
CREATE POLICY comments_insert ON public.comments
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_member()
    AND author_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.posts p
      WHERE p.id = post_id AND p.deleted_at IS NULL AND p.status = 'published' AND p.is_locked = FALSE
    )
  );

DROP POLICY IF EXISTS comments_update ON public.comments;
CREATE POLICY comments_update ON public.comments
  FOR UPDATE TO authenticated
  USING ((author_id = auth.uid() AND public.is_active_member() AND deleted_at IS NULL) OR public.is_admin())
  WITH CHECK ((author_id = auth.uid() AND public.is_active_member()) OR public.is_admin());

DROP POLICY IF EXISTS comments_delete_admin ON public.comments;
CREATE POLICY comments_delete_admin ON public.comments
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Votes (posts & comments)
DROP POLICY IF EXISTS votes_select ON public.votes;
CREATE POLICY votes_select ON public.votes
  FOR SELECT TO authenticated
  USING (public.is_active_member());

DROP POLICY IF EXISTS votes_insert ON public.votes;
CREATE POLICY votes_insert ON public.votes
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND user_id = auth.uid());

DROP POLICY IF EXISTS votes_update ON public.votes;
CREATE POLICY votes_update ON public.votes
  FOR UPDATE TO authenticated
  USING (public.is_active_member() AND user_id = auth.uid())
  WITH CHECK (public.is_active_member() AND user_id = auth.uid());

DROP POLICY IF EXISTS votes_delete ON public.votes;
CREATE POLICY votes_delete ON public.votes
  FOR DELETE TO authenticated
  USING (public.is_active_member() AND user_id = auth.uid());

-- Bookmarks
DROP POLICY IF EXISTS bookmarks_select ON public.bookmarks;
CREATE POLICY bookmarks_select ON public.bookmarks
  FOR SELECT TO authenticated
  USING (public.is_active_member() AND user_id = auth.uid());

DROP POLICY IF EXISTS bookmarks_insert ON public.bookmarks;
CREATE POLICY bookmarks_insert ON public.bookmarks
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND user_id = auth.uid());

DROP POLICY IF EXISTS bookmarks_delete ON public.bookmarks;
CREATE POLICY bookmarks_delete ON public.bookmarks
  FOR DELETE TO authenticated
  USING (public.is_active_member() AND user_id = auth.uid());

-- Media Attachments
DROP POLICY IF EXISTS media_select ON public.media_attachments;
CREATE POLICY media_select ON public.media_attachments
  FOR SELECT TO authenticated
  USING (
    (public.is_active_member() AND (
      uploader_id = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.posts p
        WHERE p.id = post_id AND p.deleted_at IS NULL AND (p.status = 'published' OR p.author_id = auth.uid())
      )
    ))
    OR public.is_admin()
  );

DROP POLICY IF EXISTS media_insert ON public.media_attachments;
CREATE POLICY media_insert ON public.media_attachments
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND uploader_id = auth.uid());

DROP POLICY IF EXISTS media_update ON public.media_attachments;
CREATE POLICY media_update ON public.media_attachments
  FOR UPDATE TO authenticated
  USING ((public.is_active_member() AND uploader_id = auth.uid()) OR public.is_admin())
  WITH CHECK ((public.is_active_member() AND uploader_id = auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS media_delete ON public.media_attachments;
CREATE POLICY media_delete ON public.media_attachments
  FOR DELETE TO authenticated
  USING ((public.is_active_member() AND uploader_id = auth.uid()) OR public.is_admin());

-- Notifications
DROP POLICY IF EXISTS notifications_select ON public.notifications;
CREATE POLICY notifications_select ON public.notifications
  FOR SELECT TO authenticated
  USING (public.is_active_member() AND recipient_id = auth.uid());

DROP POLICY IF EXISTS notifications_insert ON public.notifications;
CREATE POLICY notifications_insert ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND (actor_id = auth.uid() OR public.is_admin()));

DROP POLICY IF EXISTS notifications_update ON public.notifications;
CREATE POLICY notifications_update ON public.notifications
  FOR UPDATE TO authenticated
  USING (public.is_active_member() AND recipient_id = auth.uid())
  WITH CHECK (public.is_active_member() AND recipient_id = auth.uid());

-- Reports
DROP POLICY IF EXISTS reports_select ON public.reports;
CREATE POLICY reports_select ON public.reports
  FOR SELECT TO authenticated
  USING (reporter_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS reports_insert ON public.reports;
CREATE POLICY reports_insert ON public.reports
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND reporter_id = auth.uid());

DROP POLICY IF EXISTS reports_admin_update ON public.reports;
CREATE POLICY reports_admin_update ON public.reports
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS reports_admin_delete ON public.reports;
CREATE POLICY reports_admin_delete ON public.reports
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Forum Settings
DROP POLICY IF EXISTS forum_settings_select ON public.forum_settings;
CREATE POLICY forum_settings_select ON public.forum_settings
  FOR SELECT TO authenticated
  USING (public.is_active_member());

DROP POLICY IF EXISTS forum_settings_admin_write ON public.forum_settings;
CREATE POLICY forum_settings_admin_write ON public.forum_settings
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Activity Logs
DROP POLICY IF EXISTS activity_logs_admin_select ON public.activity_logs;
CREATE POLICY activity_logs_admin_select ON public.activity_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS activity_logs_insert ON public.activity_logs;
CREATE POLICY activity_logs_insert ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND actor_id = auth.uid());
