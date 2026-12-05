import { useState, type ReactNode } from 'react';
import { LeftSidebar } from '../components/navigation/LeftSidebar';
import { RightSidebar } from '../components/navigation/RightSidebar';
import { TopNav } from '../components/navigation/TopNav';

interface MainLayoutProps {
  children: ReactNode;
  hideRightSidebar?: boolean;
}

export function MainLayout({ children, hideRightSidebar = false }: MainLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[var(--th-bg)] text-[var(--th-text-primary)] flex flex-col">
      <TopNav onOpenMobileMenu={() => setMobileDrawerOpen(true)} />

      <div className="mx-auto flex w-full max-w-[1440px] flex-1">
        <LeftSidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          mobileOpen={mobileDrawerOpen}
          onCloseMobile={() => setMobileDrawerOpen(false)}
        />

        <main className="min-w-0 flex-1 px-3 py-5 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1060px] gap-6 items-start">
            <div className="min-w-0 flex-1">{children}</div>
            {!hideRightSidebar && <RightSidebar />}
          </div>
        </main>
      </div>
    </div>
  );
}
