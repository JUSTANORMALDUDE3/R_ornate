import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { forumRepository } from '../services/repository';
import type { AuthUser } from '../types/forum';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  clearClientSession: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: (user: AuthUser | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const current = await forumRepository.getCurrentUser();
      if (current) {
        await forumRepository.syncMediaSession?.();
      }
      setUser(current);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();

    if (!isSupabaseConfigured()) return;

    const { data: subscription } = getSupabaseClient().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setUser(null);
        setLoading(false);
      } else if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void refreshUser();
      }
    });

    return () => {
      subscription.subscription.unsubscribe();
    };
  }, [refreshUser]);

  const login = useCallback(async (identifier: string, password: string) => {
    const loggedIn = await forumRepository.login(identifier, password);
    await forumRepository.syncMediaSession?.();
    setUser(loggedIn);
    return loggedIn;
  }, []);

  const logout = useCallback(async () => {
    await forumRepository.clearMediaSession?.();
    await forumRepository.logout();
    setUser(null);
  }, []);

  const clearClientSession = useCallback(async () => {
    await forumRepository.clearMediaSession?.();
    if (isSupabaseConfigured()) {
      await getSupabaseClient().auth.signOut({ scope: 'local' }).catch(() => undefined);
    }
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, login, logout, clearClientSession, refreshUser, setUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
