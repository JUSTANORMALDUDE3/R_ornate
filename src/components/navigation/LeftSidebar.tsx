import { memo } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion, type Transition } from 'motion/react';
import {
  Bookmark,
  BookOpen,
  Calendar,
  Clock,
  FileText,
  Flame,
  HelpCircle,
  Home,
  Info,
  LifeBuoy,
  Megaphone,
  MessageCircle,
  MessageSquareText,
  PanelLeftClose,
  PanelLeftOpen,
  SearchX,
  Shield,
  ShoppingBag,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  JELLY_SPRING,
  MICRO_SPRING,
  REDUCED_FADE_TRANSITION,
  SIDEBAR_SPRING,
  backdropVariants,
} from '../../animations';
import { useAuth } from '../../hooks/useAuth';
import { useForumMeta } from '../../hooks/useForumMeta';
import { Logo } from '../common/Logo';

interface LeftSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface SidebarNavItemProps {
  to: string;
  active: boolean;
  title: string;
  icon: typeof Home;
  badge?: number;
  isMini: boolean;
  pillLayoutId: string;
  pillTransition: Transition;
  reducedMotion: boolean | null;
  onClick: () => void;
}

const SidebarNavItem = memo(function SidebarNavItem({
  to,
  active,
  title,
  icon: Icon,
  badge,
  isMini,
  pillLayoutId,
  pillTransition,
  reducedMotion,
  onClick,
}: SidebarNavItemProps) {
  return (
    <Link
      to={to}
      onClick={onClick}
      title={title}
      aria-current={active ? 'page' : undefined}
      className={`group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
        active
          ? 'text-[var(--th-selected-text)]'
          : 'text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]'
      }`}
    >
      {!active && (
        <span
          className="absolute inset-0 rounded-xl bg-[var(--th-surface-hover)] opacity-0 transition-opacity group-hover:opacity-100"
          aria-hidden="true"
        />
      )}

      {active && (
        <motion.span
          layoutId={pillLayoutId}
          transition={pillTransition}
          className="absolute inset-0 rounded-xl bg-[var(--th-selected-bg)]"
          aria-hidden="true"
        />
      )}

      <motion.span
        className="relative z-10 shrink-0"
        animate={reducedMotion ? undefined : { scale: active ? 1.06 : 1 }}
        transition={MICRO_SPRING}
      >
        <Icon className="h-4 w-4" />
      </motion.span>

      <AnimatePresence initial={false}>
        {!isMini && (
          <motion.span
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -6 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="relative z-10 flex flex-1 items-center justify-between min-w-0"
          >
            <span className="truncate">{title}</span>
            {typeof badge === 'number' && (
              <span
                className={`ml-2 rounded-md px-1.5 py-0.5 text-[11px] ${
                  active
                    ? 'bg-[var(--th-bg)]/20 text-[var(--th-selected-text)]'
                    : 'bg-[var(--th-badge-bg)] text-[var(--th-text-secondary)]'
                }`}
              >
                {badge}
              </span>
            )}
          </motion.span>
        )}
      </AnimatePresence>
    </Link>
  );
});

function getCategoryIcon(slug: string) {
  switch (slug) {
    case 'general':
      return MessageSquareText;
    case 'announcements':
      return Megaphone;
    case 'questions':
      return HelpCircle;
    case 'recommendations':
      return Sparkles;
    case 'events':
      return Calendar;
    case 'marketplace':
      return ShoppingBag;
    case 'lost-and-found':
      return SearchX;
    case 'discussions':
      return MessageCircle;
    case 'help-and-support':
      return LifeBuoy;
    default:
      return Tag;
  }
}

export const LeftSidebar = memo(function LeftSidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: LeftSidebarProps) {
  const { categories } = useForumMeta();
  const { user } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const reducedMotion = useReducedMotion();

  const activeCategory = searchParams.get('category') || 'all';
  const activeSort = searchParams.get('sort') || 'latest';
  const pillTransition = reducedMotion ? REDUCED_FADE_TRANSITION : JELLY_SPRING;
  const collapseTransition = reducedMotion ? REDUCED_FADE_TRANSITION : SIDEBAR_SPRING;

  const renderContent = (isMobileDrawer: boolean) => {
    const isMini = !isMobileDrawer && collapsed;
    const pillLayoutId = isMobileDrawer
      ? 'mobile-sidebar-active-pill'
      : 'left-sidebar-active-pill';

    return (
      <LayoutGroup id={isMobileDrawer ? 'left-sidebar-mobile' : 'left-sidebar-desktop'}>
        <div
          className={`flex flex-col justify-between py-4 px-2.5 ${
            isMobileDrawer ? 'h-full overflow-y-auto' : ''
          }`}
        >
          <div className="space-y-6">
            {/* Drawer header or collapse button */}
            {isMobileDrawer ? (
              <div className="flex items-center justify-between px-2 pb-2 border-b border-[var(--th-border)]">
                <Logo />
                <button
                  type="button"
                  onClick={onCloseMobile}
                  className="rounded-lg p-1.5 text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
                  aria-label="Close navigation menu"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            ) : (
              <div className={`flex items-center ${isMini ? 'justify-center' : 'justify-between px-2'}`}>
                <AnimatePresence initial={false}>
                  {!isMini && (
                    <motion.span
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.14 }}
                      className="text-[11px] font-semibold tracking-wider text-[var(--th-text-secondary)] uppercase whitespace-nowrap"
                    >
                      Navigation
                    </motion.span>
                  )}
                </AnimatePresence>
                <motion.button
                  type="button"
                  onClick={onToggleCollapse}
                  whileTap={reducedMotion ? undefined : { scale: 0.94 }}
                  title={isMini ? 'Expand sidebar' : 'Collapse sidebar'}
                  className="rounded-lg p-1.5 text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
                  aria-label={isMini ? 'Expand sidebar' : 'Collapse sidebar'}
                >
                  {isMini ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
                </motion.button>
              </div>
            )}

            {/* Main Navigation */}
            <nav className="space-y-1" aria-label="Main navigation">
              <SidebarNavItem
                to="/"
                title="Home"
                icon={Home}
                isMini={isMini}
                pillLayoutId={pillLayoutId}
                pillTransition={pillTransition}
                reducedMotion={reducedMotion}
                onClick={onCloseMobile}
                active={
                  location.pathname === '/' &&
                  activeCategory === 'all' &&
                  activeSort !== 'popular' &&
                  searchParams.get('sort') !== 'latest' &&
                  !searchParams.get('q')
                }
              />
              <SidebarNavItem
                to="/?sort=popular"
                title="Popular"
                icon={Flame}
                isMini={isMini}
                pillLayoutId={pillLayoutId}
                pillTransition={pillTransition}
                reducedMotion={reducedMotion}
                onClick={onCloseMobile}
                active={
                  location.pathname === '/' &&
                  activeSort === 'popular' &&
                  activeCategory === 'all'
                }
              />
              <SidebarNavItem
                to="/?sort=latest"
                title="Latest"
                icon={Clock}
                isMini={isMini}
                pillLayoutId={pillLayoutId}
                pillTransition={pillTransition}
                reducedMotion={reducedMotion}
                onClick={onCloseMobile}
                active={
                  location.pathname === '/' &&
                  searchParams.get('sort') === 'latest' &&
                  activeCategory === 'all'
                }
              />
              <SidebarNavItem
                to="/saved"
                title="Saved"
                icon={Bookmark}
                isMini={isMini}
                pillLayoutId={pillLayoutId}
                pillTransition={pillTransition}
                reducedMotion={reducedMotion}
                onClick={onCloseMobile}
                active={location.pathname === '/saved'}
              />
              <SidebarNavItem
                to="/my-posts"
                title="My Posts"
                icon={FileText}
                isMini={isMini}
                pillLayoutId={pillLayoutId}
                pillTransition={pillTransition}
                reducedMotion={reducedMotion}
                onClick={onCloseMobile}
                active={location.pathname === '/my-posts'}
              />
              {user?.role === 'admin' && (
                <SidebarNavItem
                  to="/admin"
                  title="Admin Panel"
                  icon={Shield}
                  isMini={isMini}
                  pillLayoutId={pillLayoutId}
                  pillTransition={pillTransition}
                  reducedMotion={reducedMotion}
                  onClick={onCloseMobile}
                  active={location.pathname === '/admin'}
                />
              )}
            </nav>

            {/* Categories (filters over the unified R/ornate forum) */}
            <div className="border-t border-[var(--th-border)] pt-4">
              {!isMini && (
                <div className="mb-2 flex items-center justify-between px-3">
                  <span className="text-[11px] font-semibold tracking-wider text-[var(--th-text-secondary)] uppercase">
                    Categories
                  </span>
                  {activeCategory !== 'all' && location.pathname === '/' && (
                    <Link
                      to="/"
                      onClick={onCloseMobile}
                      className="text-[11px] font-semibold text-[var(--th-accent)] hover:underline"
                    >
                      All
                    </Link>
                  )}
                </div>
              )}
              <nav className="space-y-1" aria-label="Topic categories">
                {categories.map((cat) => (
                  <SidebarNavItem
                    key={cat.id}
                    to={`/?category=${encodeURIComponent(cat.slug)}`}
                    title={cat.name}
                    icon={getCategoryIcon(cat.slug)}
                    badge={cat.post_count}
                    isMini={isMini}
                    pillLayoutId={pillLayoutId}
                    pillTransition={pillTransition}
                    reducedMotion={reducedMotion}
                    onClick={onCloseMobile}
                    active={location.pathname === '/' && activeCategory === cat.slug}
                  />
                ))}
              </nav>
            </div>

            {/* Additional Section */}
            <div className="border-t border-[var(--th-border)] pt-4">
              {!isMini && (
                <p className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-[var(--th-text-secondary)] uppercase">
                  Community
                </p>
              )}
              <nav className="space-y-1" aria-label="Community info">
                <SidebarNavItem
                  to="/info/about"
                  title="About R/ornate"
                  icon={Info}
                  isMini={isMini}
                  pillLayoutId={pillLayoutId}
                  pillTransition={pillTransition}
                  reducedMotion={reducedMotion}
                  onClick={onCloseMobile}
                  active={location.pathname === '/info/about'}
                />
                <SidebarNavItem
                  to="/info/guidelines"
                  title="Community Guidelines"
                  icon={BookOpen}
                  isMini={isMini}
                  pillLayoutId={pillLayoutId}
                  pillTransition={pillTransition}
                  reducedMotion={reducedMotion}
                  onClick={onCloseMobile}
                  active={location.pathname === '/info/guidelines'}
                />
                <SidebarNavItem
                  to="/info/help"
                  title="Help"
                  icon={HelpCircle}
                  isMini={isMini}
                  pillLayoutId={pillLayoutId}
                  pillTransition={pillTransition}
                  reducedMotion={reducedMotion}
                  onClick={onCloseMobile}
                  active={location.pathname === '/info/help'}
                />
              </nav>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {!isMini && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="mt-6 px-3 pt-4 border-t border-[var(--th-border)] text-[11px] text-[var(--th-text-secondary)] whitespace-nowrap"
              >
                <p className="font-semibold text-[var(--th-text-primary)]">One Unified Forum</p>
                <p className="mt-0.5">All neighbors &amp; friends in R/ornate.</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </LayoutGroup>
    );
  };

  return (
    <>
      {/* Desktop persistent collapsible sidebar with smooth width transition */}
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 68 : 256 }}
        transition={collapseTransition}
        className="hidden lg:block shrink-0 border-r border-[var(--th-border)] bg-[var(--th-nav-bg)] overflow-x-clip"
      >
        <div className="[@media(min-height:960px)]:sticky [@media(min-height:960px)]:top-16">
          {renderContent(false)}
        </div>
      </motion.aside>

      {/* Mobile / Tablet Slide-over Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
            <motion.div
              variants={backdropVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="fixed inset-0 bg-[var(--th-backdrop)] backdrop-blur-xs"
              onClick={onCloseMobile}
            />
            <motion.aside
              initial={reducedMotion ? { opacity: 0 } : { x: -290, opacity: 0.9 }}
              animate={reducedMotion ? { opacity: 1 } : { x: 0, opacity: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { x: -290, opacity: 0.9 }}
              transition={collapseTransition}
              className="relative z-10 w-72 max-w-[85vw] bg-[var(--th-nav-bg)] border-r border-[var(--th-border)] shadow-xl"
            >
              {renderContent(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
});
