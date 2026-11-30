import { Outlet } from '@tanstack/react-router';
import type { UserRole } from '@features/auth/model/dto/RegisterDto';
import { Sidebar } from '@/widgets/sidebar/sidebar';
import { Header } from '@/widgets/header/Header';
import { useAppSelector } from '@shared/store/hooks';
import { useState, useEffect } from 'react';
import { VideoCallOverlay } from '@features/video-call/ui/VideoCallOverlay';
import { useCapabilities } from '@entities/capabilities';
import { SyncBanner } from '@/widgets/sync-banner/SyncBanner';

export function DashboardLayout() {
  const auth = useAppSelector((state) => state.auth);
  const capabilities = useCapabilities();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 1024);
      setSidebarOpen(window.innerWidth >= 1024);
    };

    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const role: UserRole = auth.role || 'admin';
  const rawName = auth.email?.split('@')[0] || 'Admin';
  const userName = rawName
    .split(/[._-]/)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(' ');

  const userEmail = auth.email || undefined;

  const liveClass = null;
  const stats = undefined;

  return (
    <div className="flex h-screen bg-[#F4F7FB] overflow-hidden text-zinc-900">
      <Sidebar
        role={role}
        userName={userName}
        userEmail={userEmail}
        liveClass={liveClass}
        stats={stats}
        collapsed={!sidebarOpen}
        onToggle={() => setSidebarOpen(!sidebarOpen)}
        isMobile={isMobile}
      />

      {isMobile && sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-20 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="flex flex-col flex-1 min-w-0 min-h-0 p-3 pl-0">
        <div className="flex flex-col flex-1 min-w-0 min-h-0 bg-white rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.06),0_4px_16px_rgba(23,85,236,0.04)] overflow-hidden">
          {/* Only on a school's server: where its sync with the cloud stands (ADR-010 D6). */}
          <SyncBanner />
          <Header onMenuClick={() => setSidebarOpen(!sidebarOpen)} />

          <main className="isolate flex-1 min-h-0 overflow-y-auto bg-zinc-50/40">
            {/* The padding sits inside the scroll area, so a page header with `sticky top-0`
                reaches its very top instead of leaving a gap where content shows through. */}
            <div className="p-4 sm:p-6 lg:p-8">
              <Outlet />
            </div>
          </main>
        </div>
        {/* No video on a school's server (ADR-013 D6): not even its listeners. */}
        {capabilities.video && <VideoCallOverlay />}
      </div>
    </div>
  );
}
