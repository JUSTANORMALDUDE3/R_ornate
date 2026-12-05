import { isSupabaseConfigured } from '../lib/supabase';
import type { ForumRepository } from './forumRepository';
import { localApiRepository } from './localApiRepository';
import { SupabaseForumRepository } from './supabaseRepository';

/**
 * Active repository selected by environment configuration.
 * Uses Supabase when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are configured;
 * otherwise falls back to the local Express/SQLite API repository.
 */
export const forumRepository: ForumRepository = isSupabaseConfigured()
  ? new SupabaseForumRepository()
  : localApiRepository;
