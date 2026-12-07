-- ============================================================================
-- R/ornate — Migration 008: Structured WYSIWYG Rich-Text Post Storage
-- Adds backward-compatible JSON document column (content_json) alongside
-- plain-text/legacy Markdown 'content' without modifying existing posts.
-- Idempotent: Safe to re-run in Supabase SQL Editor.
-- ============================================================================

ALTER TABLE public.posts
  DROP CONSTRAINT IF EXISTS posts_content_format_check;

ALTER TABLE public.posts
  ADD CONSTRAINT posts_content_format_check
  CHECK (content_format IN ('plain', 'markdown', 'rich_json'));

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS content_json JSONB;

ALTER TABLE public.posts
  DROP CONSTRAINT IF EXISTS posts_content_json_size_check;

ALTER TABLE public.posts
  ADD CONSTRAINT posts_content_json_size_check
  CHECK (
    content_json IS NULL
    OR (jsonb_typeof(content_json) = 'object' AND octet_length(content_json::text) <= 250000)
  );
