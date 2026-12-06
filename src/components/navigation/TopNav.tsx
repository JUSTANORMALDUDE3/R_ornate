import { memo, useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Bell,
  Bookmark,
  ChevronDown,
  FileText,
  Home,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  Shield,
  User,
  X,
} from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { getButtonTapProps, getDropdownVariants } from '../../animations';
import { useAuth } from '../../hooks/useAuth';
import { useForumMeta } from '../../hooks/useForumMeta';
import { Avatar } from '../common/Avatar';
import { Logo } from '../common/Logo';
import { NotificationDropdown } from './NotificationDropdown';

interface TopNavProps {
  onOpenMobileMenu: () => void;
}

export const TopNav = memo(function TopNav({ onOpenMobileMenu }: TopNavProps) {
  const { user, logout } = useAuth();
  const { unreadCount } = useForumMeta();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [searchTerm, setSearchTerm] = useState(searchParams.get('q') || '');
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const tapProps = getButtonTapProps(reducedMotion);
  const dropdownVariants = getDropdownVariants(reducedMotion);

  useEffect(() => {
    setSearchTerm(searchParams.get('q') || '');
  }, [searchParams]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const next = new URLSearchParams();
    const trimmed = searchTerm.trim();
    if (trimmed) {
      next.set('q', trimmed);
    }
    const cat = searchParams.get('category');
    if (cat) next.set('category', cat);
    const sort = searchParams.get('sort');
    if (sort) next.set('sort', sort);
    navigate(`/${next.toString() ? `?${next.toString()}` : ''}`);
  }

  function clearSearch() {
    setSearchTerm('');
    const next = new URLSearchParams(searchParams);
    next.delete('q');
    if (location.pathname === '/') {
      navigate(`/${next.toString() ? `?${next.toString()}` : ''}`);
    }
  }

  async function handleLogout() {
    setUserMenuOpen(false);
    await logout();
    navigate('/login');
  }

  if (!user) return null;

  return (
    <header className="sticky top-0 z-40 shrink-0 h-16 min-h-16 border-b border-[var(--th-border)] bg-[var(--th-nav-bg)]">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 px-3 sm:px-5">
        {/* Left: Mobile drawer + Brand + Home link */}
        <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)] lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <Link to="/" className="inline-flex shrink-0 items-center" aria-label="R/ornate Home">
            <span className="inline-flex sm:hidden">
              <Logo compact />
            </span>
            <span className="hidden sm:inline-flex">
              <Logo />
            </span>
          </Link>

          <Link
            to="/"
            className={`hidden md:inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
              location.pathname === '/' && !searchParams.get('sort') && !searchParams.get('category')
                ? 'bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                : 'text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]'
            }`}
          >
            <Home className="h-4 w-4" />
            Home
          </Link>
        </div>

        {/* Center: Search bar */}
        <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-xl">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--th-text-secondary)]" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search R/ornate discussions, topics, neighbors..."
            aria-label="Search R/ornate"
            className="h-10 w-full rounded-full border border-[var(--th-border)] bg-[var(--th-input-bg)] pl-10 pr-9 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] transition focus:border-[var(--th-accent)] focus:outline-none"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={clearSearch}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </form>

        {/* Right: Create Post + Notifications + User Menu */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <motion.div {...tapProps}>
            <Link
              to="/create"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--th-btn-primary-bg)] px-3 sm:px-4 text-sm font-semibold text-[var(--th-btn-primary-text)] transition hover:bg-[var(--th-btn-primary-hover)]"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Create Post</span>
            </Link>
          </motion.div>

          {/* Notifications */}
          <div className="relative" ref={notifRef}>
            <motion.button
              type="button"
              {...tapProps}
              onClick={() => {
                setNotifOpen((prev) => !prev);
                setUserMenuOpen(false);
              }}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--th-border)] bg-[var(--th-input-bg)] text-[var(--th-text-secondary)] transition hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--th-btn-primary-bg)] px-1 text-[10px] font-bold text-[var(--th-btn-primary-text)]">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </motion.button>
            <AnimatePresence>
              {notifOpen && <NotificationDropdown onClose={() => setNotifOpen(false)} />}
            </AnimatePresence>
          </div>

          {/* Account dropdown */}
          <div className="relative" ref={userMenuRef}>
            <motion.button
              type="button"
              {...tapProps}
              onClick={() => {
                setUserMenuOpen((prev) => !prev);
                setNotifOpen(false);
              }}
              className="inline-flex items-center gap-2 rounded-full border border-[var(--th-border)] bg-[var(--th-input-bg)] py-1 pl-1 pr-2.5 transition hover:bg-[var(--th-surface-hover)]"
              aria-label="Account menu"
            >
              <Avatar name={user.display_name} color={user.avatar_color} imageUrl={user.avatar_url} size="sm" />
              <span className="hidden md:block max-w-[110px] truncate text-sm font-medium text-[var(--th-text-primary)]">
                {user.display_name}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-[var(--th-text-secondary)] transition-transform duration-200 ${
                  userMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </motion.button>

            <AnimatePresence>
              {userMenuOpen && (
                <motion.div
                  variants={dropdownVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  className="absolute right-0 mt-2 w-56 origin-top-right overflow-hidden rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface-elevated)] py-1.5 shadow-lg z-50"
                >
                  <div className="border-b border-[var(--th-border)] px-4 py-2.5">
                    <p className="truncate text-sm font-semibold text-[var(--th-text-primary)]">
                      {user.display_name}
                    </p>
                    <p className="truncate text-xs text-[var(--th-text-secondary)]">
                      @{user.username} · {user.role === 'admin' ? 'Administrator' : 'Member'}
                    </p>
                  </div>

                  <Link
                    to="/profile"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-sm text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                  >
                    <User className="h-4 w-4 text-[var(--th-text-secondary)]" />
                    Profile
                  </Link>
                  <Link
                    to="/settings"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-sm text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                  >
                    <Settings className="h-4 w-4 text-[var(--th-text-secondary)]" />
                    Settings
                  </Link>
                  <Link
                    to="/my-posts"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-sm text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                  >
                    <FileText className="h-4 w-4 text-[var(--th-text-secondary)]" />
                    My Posts &amp; Drafts
                  </Link>
                  <Link
                    to="/saved"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-sm text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                  >
                    <Bookmark className="h-4 w-4 text-[var(--th-text-secondary)]" />
                    Saved Posts
                  </Link>

                  {user.role === 'admin' && (
                    <Link
                      to="/admin"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-[var(--th-accent)] hover:bg-[var(--th-surface-hover)]"
                    >
                      <Shield className="h-4 w-4" />
                      Admin Dashboard
                    </Link>
                  )}

                  <div className="my-1 border-t border-[var(--th-border)]" />

                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm font-medium text-[var(--th-danger-btn)] hover:bg-[var(--th-surface-hover)]"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </header>
  );
});
