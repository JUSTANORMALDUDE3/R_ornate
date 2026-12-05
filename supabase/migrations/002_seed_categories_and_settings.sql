-- ============================================================================
-- R/ornate — Phase 3: Seed Categories & Forum Settings
-- Idempotent: Safe to re-run in Supabase SQL Editor
-- ============================================================================

INSERT INTO public.categories (slug, name, description, sort_order)
VALUES
  ('general', 'General', 'Everyday neighborhood chat, updates, and casual conversations.', 1),
  ('announcements', 'Announcements', 'Official community updates, maintenance alerts, and shared notices.', 2),
  ('questions', 'Questions', 'Ask neighbors about building facilities, local services, or anything else.', 3),
  ('recommendations', 'Recommendations', 'Trusted restaurants, repair specialists, movies, books, and local spots.', 4),
  ('events', 'Events', 'Weekend gatherings, game nights, rooftop meetups, and community plans.', 5),
  ('marketplace', 'Marketplace', 'Buy, sell, swap, or give away items with neighbors you know.', 6),
  ('lost-and-found', 'Lost & Found', 'Report misplaced keys, packages, pets, or items found around the building.', 7),
  ('discussions', 'Discussions', 'Open threads for sharing ideas to make our community even better.', 8),
  ('help-and-support', 'Help & Support', 'Lend a hand, borrow a tool, or request quick neighborly assistance.', 9)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  sort_order = EXCLUDED.sort_order;

INSERT INTO public.forum_settings (key, value)
VALUES
  ('community_created_at', NOW()::text),
  ('community_notice', '')
ON CONFLICT (key) DO NOTHING;
