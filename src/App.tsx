import { useRef } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useOutlet } from 'react-router-dom';
import { getPageVariants } from './animations';
import { ToastContainer } from './components/common/ToastContainer';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { ForumMetaProvider } from './hooks/useForumMeta';
import { ToastProvider } from './hooks/useToast';
import { MainLayout } from './layouts/MainLayout';
import { AccountDeletedPage } from './pages/AccountDeletedPage';
import { AccountSettingsPage } from './pages/AccountSettingsPage';
import { AdminPage } from './pages/AdminPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { CreatePostPage } from './pages/CreatePostPage';
import { DeleteAccountPage } from './pages/DeleteAccountPage';
import { FeedPage } from './pages/FeedPage';
import { InfoPage } from './pages/InfoPage';
import { LoginPage } from './pages/LoginPage';
import { MyPostsPage } from './pages/MyPostsPage';
import { PostDetailPage } from './pages/PostDetailPage';
import { ProfilePage } from './pages/ProfilePage';
import { SavedPage } from './pages/SavedPage';

function getRouteOrder(pathname: string): number {
  if (pathname === '/') return 0;
  if (pathname === '/saved') return 1;
  if (pathname === '/my-posts') return 2;
  if (pathname === '/admin') return 3;
  if (pathname.startsWith('/info/')) return 4;
  if (pathname.startsWith('/profile')) return 5;
  if (pathname.startsWith('/settings')) return 6;
  if (pathname.startsWith('/post/')) return 7;
  if (pathname.startsWith('/create') || pathname.startsWith('/edit/')) return 8;
  return 0;
}

function ProtectedShell() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const outlet = useOutlet();
  const reducedMotion = useReducedMotion();

  const prevOrderRef = useRef(getRouteOrder(location.pathname));
  const prevPathRef = useRef(location.pathname);
  const directionRef = useRef(1);

  if (prevPathRef.current !== location.pathname) {
    const nextOrder = getRouteOrder(location.pathname);
    directionRef.current = nextOrder >= prevOrderRef.current ? 1 : -1;
    prevOrderRef.current = nextOrder;
    prevPathRef.current = location.pathname;
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--th-bg)]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--th-border)] border-t-[var(--th-accent)]" />
          <p className="text-xs text-[var(--th-text-secondary)]">Loading R/ornate...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.must_change_password && location.pathname !== '/settings/password') {
    return <Navigate to="/settings/password" replace />;
  }

  const hideRightSidebar =
    location.pathname.startsWith('/create') ||
    location.pathname.startsWith('/edit/') ||
    location.pathname.startsWith('/admin') ||
    location.pathname.startsWith('/settings');

  const pageVariants = getPageVariants(reducedMotion);

  return (
    <MainLayout hideRightSidebar={hideRightSidebar}>
      <div className="relative w-full">
        <AnimatePresence mode="wait" initial={false} custom={directionRef.current}>
          <motion.div
            key={location.pathname}
            custom={directionRef.current}
            variants={pageVariants}
            initial="enter"
            animate="center"
            exit="exit"
            className="w-full"
          >
            {outlet}
          </motion.div>
        </AnimatePresence>
      </div>
    </MainLayout>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <ForumMetaProvider>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/account-deleted" element={<AccountDeletedPage />} />
                <Route element={<ProtectedShell />}>
                  <Route path="/" element={<FeedPage />} />
                  <Route path="/create" element={<CreatePostPage />} />
                  <Route path="/edit/:id" element={<CreatePostPage />} />
                  <Route path="/post/:id" element={<PostDetailPage />} />
                  <Route path="/saved" element={<SavedPage />} />
                  <Route path="/my-posts" element={<MyPostsPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/profile/:username" element={<ProfilePage />} />
                  <Route path="/settings" element={<AccountSettingsPage />} />
                  <Route path="/settings/password" element={<ChangePasswordPage />} />
                  <Route path="/settings/delete-account" element={<DeleteAccountPage />} />
                  <Route path="/info/:section" element={<InfoPage />} />
                  <Route path="/admin" element={<AdminPage />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              <ToastContainer />
            </ForumMetaProvider>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </MotionConfig>
  );
}

export default App;
