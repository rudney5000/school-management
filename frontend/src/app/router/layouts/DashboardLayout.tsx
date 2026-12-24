import { Outlet, useParams, useRouter, useRouterState } from '@tanstack/react-router';
import { setSelectedSubSchoolId } from '@entities/sub-school/model/slice';
import type { UserRole } from '@features/auth/model/dto/RegisterDto';
import { Sidebar } from '@/widgets/sidebar/sidebar';
import { Header } from '@/widgets/header/Header';
import { useAppDispatch, useAppSelector } from '@shared/store/hooks';
import { useState, useEffect } from 'react';
import { VideoCallOverlay } from '@features/video-call/ui/VideoCallOverlay';
import { useCapabilities } from '@entities/capabilities';
import { SyncBanner } from '@/widgets/sync-banner/SyncBanner';
import { useSchoolBrand } from '@entities/sub-school';

export function DashboardLayout() {
  const auth = useAppSelector((state) => state.auth);
  const capabilities = useCapabilities();
  // The colour of the school on screen, for every page of the dashboard.
  useSchoolBrand();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isMobile, setIsMobile] = useState(false);

  // Only when the width crosses the breakpoint: on a phone a resize also fires when
  // the address bar shows or hides, which must not close the menu.
  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 1023px)');
    const apply = () => {
      setIsMobile(narrow.matches);
      setSidebarOpen(!narrow.matches);
    };

    apply();
    narrow.addEventListener('change', apply);
    return () => narrow.removeEventListener('change', apply);
  }, []);

  // On a phone the menu covers the page: choosing a page closes it.
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  useEffect(() => {
    if (window.matchMedia('(max-width: 1023px)').matches) setSidebarOpen(false);
  }, [pathname]);

  // An account tied to a school only ever receives that school's data: an address
  // naming another one would show its own figures under the wrong name. The administrator
  // of a group is the exception: the address is the campus they work in, and the API checks
  // that it is one of their school (see shared/api/campus).
  const { subSchoolId } = useParams({ strict: false }) as { subSchoolId?: string };
  const dispatch = useAppDispatch();
  const router = useRouter();
  useEffect(() => {
    if (!subSchoolId || subSchoolId === 'select') return;
    if (auth.role !== 'admin' && auth.subSchoolId && auth.subSchoolId !== subSchoolId) {
      router.history.replace(pathname.replace(subSchoolId, auth.subSchoolId));
      return;
    }
    dispatch(setSelectedSubSchoolId(subSchoolId));
  }, [auth.role, auth.subSchoolId, subSchoolId, pathname, dispatch, router]);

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
    <div className="flex h-dvh bg-app overflow-hidden text-foreground">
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
          className="fixed inset-0 bg-black/50 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="flex flex-col flex-1 min-w-0 min-h-0 p-3 lg:pl-0">
        <div className="flex flex-col flex-1 min-w-0 min-h-0 bg-card rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.06),0_4px_16px_rgba(23,85,236,0.04)] overflow-hidden">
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
