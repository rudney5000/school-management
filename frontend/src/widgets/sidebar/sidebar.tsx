import { useParams, useRouterState } from '@tanstack/react-router';
import { cn } from '@shared/lib/utils';
import { navByRole, type NavGroup } from './nav-items';
import { ChevronLeft, School, X, LogOut } from 'lucide-react';
import { useTranslation } from '@shared/lib/useTranslation';
import type { UserRole } from '@features/auth/model/dto/RegisterDto';
import { getInitials } from '@shared/lib/getInitial';
import { useOwnPhotoUrl } from '@entities/account-photo';
import {
  LocaleLink,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  Button,
} from '@shared/ui';
import { useAppDispatch, useAppSelector } from '@/shared/store/hooks';
import { logout } from '@features/auth/store/auth-slice';
import { useLocaleRoute } from '@shared/lib';
import { useCapabilities } from '@entities/capabilities';
import { subSchoolLogoUrl, useCurrentSubSchoolId, useSubSchool } from '@entities/sub-school';
import { useChangeRequestContext } from '@entities/change-request';

type SidebarProps = {
  role?: UserRole;
  userName?: string;
  userEmail?: string;
  liveClass?: {
    code: string;
    name: string;
    room: string;
  } | null;
  stats?: {
    classes: number;
    students: number;
    term: string;
  };
  collapsed?: boolean;
  onToggle?: () => void;
  isMobile?: boolean;
};

export function Sidebar({
  role = 'admin',
  userName = 'Admin',
  userEmail,
  liveClass,
  stats,
  collapsed = false,
  onToggle,
  isMobile = false,
}: SidebarProps) {
  const { t, locale } = useTranslation();
  const routerState = useRouterState();
  const currentPath = routerState.location.pathname;
  const dispatch = useAppDispatch();
  const { localeRoute } = useLocaleRoute();
  // The narrow rail of icons. On a phone, a closed sidebar is off screen instead.
  const mini = collapsed && !isMobile;

  const handleLogout = () => {
    // logout() removes the session's keys; the rest (language, chosen server)
    // belongs to this workstation and stays.
    dispatch(logout());
    const loginRoute = localeRoute('/login');
    window.location.href = loginRoute.to;
  };

  const capabilities = useCapabilities();
  // The logo of the campus on screen takes the place of the icon of the menu.
  const campusId = useCurrentSubSchoolId();
  const schoolId = useAppSelector((state) => state.auth.schoolId);
  const ownPhoto = useOwnPhotoUrl();
  const { data: campus } = useSubSchool(
    campusId && campusId !== 'select' ? campusId : undefined,
    schoolId ?? undefined,
  );
  const logo = subSchoolLogoUrl(campus);
  const { subSchoolId } = useParams({ strict: false }) as { subSchoolId?: string };
  // Asked only for the roles that have the entry: the others are refused.
  const { data: changeRequests } = useChangeRequestContext(
    subSchoolId,
    navByRole[role].some((group) => group.items.some((item) => item.changeRequests)),
  );
  // Entries for what this API does not offer are left out, then empty groups.
  const groups: NavGroup[] = navByRole[role]
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          (!item.requires || capabilities[item.requires]) &&
          (!item.changeRequests || changeRequests?.relevant),
      ),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <TooltipProvider delayDuration={0}>
      <aside
        className={cn(
          'flex flex-col shrink-0 h-dvh bg-gradient-to-b from-brand to-brand-end',
          'transition-[width,transform] duration-200 ease-in-out overflow-hidden',
          isMobile
            ? cn(
                // Above the dimmed page, which is itself above the sticky header.
                'fixed inset-y-0 left-0 z-40 w-[260px]',
                collapsed ? '-translate-x-full' : 'translate-x-0',
              )
            : cn('sticky top-0 z-30 lg:relative', collapsed ? 'w-[64px]' : 'w-[260px]'),
        )}
      >
        <div
          className={cn(
            'relative flex items-center shrink-0 border-b border-brand-foreground/10',
            mini ? 'flex-col gap-2 py-3' : 'gap-3 px-4 h-16',
          )}
        >
          <div
            className={cn(
              'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-sm overflow-hidden',
              // A logo is drawn for a white page: it keeps one, whatever the colour of the menu.
              logo ? 'bg-white' : 'bg-brand-foreground/15 backdrop-blur-sm',
            )}
          >
            {logo ? (
              <img src={logo} alt={campus?.name ?? ''} className="size-full object-contain p-0.5" />
            ) : (
              <School className="w-5 h-5 text-brand-foreground" />
            )}
          </div>

          <div className={cn('flex flex-col leading-tight min-w-0', mini && 'hidden')}>
            <LocaleLink
              to="/"
              className="flex items-center gap-3 hover:opacity-80 transition-opacity"
            >
              <span className="text-[15px] font-bold tracking-tight text-brand-foreground truncate">
                EcoLinga
              </span>
            </LocaleLink>
            <span className="text-[10px] font-medium uppercase tracking-widest text-brand-foreground/50">
              {t('dashboard.tagline')}
            </span>
          </div>

          {isMobile ? (
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggle}
              className="absolute right-1 top-1/2 -translate-y-1/2 z-10 h-6 w-6 rounded-full bg-brand border border-brand-foreground/30 text-brand-foreground hover:bg-brand-hover"
              aria-label={t('dashboard.aria.close')}
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          ) : (
            <button
              onClick={onToggle}
              className={cn(
                !mini && 'absolute right-1 top-1/2 -translate-y-1/2 z-10',
                'shrink-0 w-6 h-6 rounded-full bg-brand border border-brand-foreground/30',
                'flex items-center justify-center',
                'hover:bg-brand-hover transition-colors',
              )}
              aria-label={collapsed ? t('dashboard.aria.expand') : t('dashboard.aria.collapse')}
            >
              <ChevronLeft
                className={cn(
                  'w-3.5 h-3.5 text-brand-foreground transition-transform duration-250',
                  collapsed && 'rotate-180',
                )}
              />
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-5 scrollbar-thin">
          {groups.map((group) => (
            <div key={group.groupKey}>
              {mini ? (
                <div className="mx-2 mb-2 h-px bg-brand-foreground/15" />
              ) : (
                <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-brand-foreground/40">
                  {t(group.groupKey)}
                </p>
              )}
              <ul className="space-y-1">
                {group.items.map((item) => {
                  const fullPath = `/${locale}${item.path}`;
                  const isActive =
                    currentPath === fullPath || currentPath.startsWith(fullPath + '/');
                  const Icon = item.icon;

                  const linkContent = (
                    <LocaleLink
                      to={item.path}
                      className={cn(
                        'flex items-center py-2.5 rounded-xl text-[13px] transition-all duration-200 group',
                        mini ? 'justify-center' : 'gap-3 px-3',
                        isActive
                          ? 'bg-card text-brand-ink font-semibold shadow-sm'
                          : 'text-brand-foreground/75 hover:bg-brand-foreground/10 hover:text-brand-foreground',
                      )}
                    >
                      <Icon
                        className={cn(
                          'w-[18px] h-[18px] shrink-0 transition-colors',
                          isActive
                            ? 'text-brand-ink'
                            : 'text-brand-foreground/60 group-hover:text-brand-foreground',
                        )}
                      />
                      <span className={mini ? 'sr-only' : 'flex-1 truncate'}>
                        {t(item.labelKey)}
                      </span>
                      {item.badge && !mini && (
                        <span
                          className={cn(
                            'flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-semibold',
                            isActive
                              ? 'bg-brand/10 text-brand-ink'
                              : 'bg-brand-foreground/20 text-brand-foreground',
                          )}
                        >
                          {item.badge}
                        </span>
                      )}
                    </LocaleLink>
                  );

                  return (
                    <li key={item.path}>
                      {mini ? (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="block">{linkContent}</span>
                          </TooltipTrigger>
                          <TooltipContent
                            side="right"
                            className="bg-brand text-brand-foreground border-none shadow-lg"
                          >
                            {t(item.labelKey)}
                            {item.badge && (
                              <span className="ml-1.5 text-xs opacity-70">{item.badge}</span>
                            )}
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        linkContent
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {liveClass && (
          <div className="shrink-0 mx-2.5 mb-2 px-3 py-2.5 rounded-xl bg-brand-foreground/10 backdrop-blur-sm border border-brand-foreground/10">
            {mini ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse block mx-auto" />
                </TooltipTrigger>
                <TooltipContent side="right">
                  {liveClass.code} · {t('dashboard.live')}
                </TooltipContent>
              </Tooltip>
            ) : (
              <>
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  <span className="text-[11px] font-semibold text-brand-foreground">
                    {liveClass.code} · {t('dashboard.period', { number: 3 })} ·{' '}
                    {t('dashboard.live')}
                  </span>
                </div>
                <p className="text-[10px] text-brand-foreground/60 truncate">
                  {liveClass.name} · {liveClass.room}
                </p>
              </>
            )}
          </div>
        )}

        <div
          className={cn(
            'shrink-0 mx-2.5 mb-4 rounded-2xl bg-brand-foreground/10 backdrop-blur-sm border border-brand-foreground/10',
            mini ? 'py-2' : 'p-3',
          )}
        >
          <div className={cn('flex items-center', mini ? 'flex-col gap-2' : 'gap-3')}>
            <Tooltip>
              <TooltipTrigger asChild>
                <div
                  className={cn(
                    'rounded-full bg-brand-foreground/20 flex items-center justify-center shrink-0 ring-2 ring-brand-foreground/20 cursor-default',
                    mini ? 'w-8 h-8' : 'w-9 h-9',
                  )}
                >
                  {ownPhoto ? (
                    <img
                      src={ownPhoto}
                      alt={userName}
                      className="size-full rounded-full object-cover"
                    />
                  ) : (
                    <span className="text-[12px] font-semibold text-brand-foreground">
                      {getInitials(userName)}
                    </span>
                  )}
                </div>
              </TooltipTrigger>
              {mini && (
                <TooltipContent side="right">
                  <p className="font-medium">{userName}</p>
                  {userEmail && <p className="text-xs opacity-70">{userEmail}</p>}
                </TooltipContent>
              )}
            </Tooltip>

            <div className={cn('flex-1 min-w-0', mini && 'hidden')}>
              <p className="text-[13px] font-semibold text-brand-foreground truncate">{userName}</p>
              {userEmail && (
                <p className="text-[11px] text-brand-foreground/50 truncate">{userEmail}</p>
              )}
            </div>

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={handleLogout}
                  className={cn(
                    'shrink-0 w-8 h-8 rounded-lg bg-brand-foreground/10 hover:bg-brand-foreground/20',
                    'flex items-center justify-center transition-colors',
                    'text-brand-foreground/70 hover:text-brand-foreground',
                  )}
                  aria-label={t('user.logout')}
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              {mini && <TooltipContent side="right">{t('user.logout')}</TooltipContent>}
            </Tooltip>
          </div>

          {stats && !mini && (
            <div className="grid grid-cols-3 divide-x divide-brand-foreground/15 mt-3 pt-3 border-t border-brand-foreground/10">
              <div className="flex flex-col items-center px-1">
                <span className="text-[14px] font-bold text-brand-foreground">{stats.classes}</span>
                <span className="text-[9px] text-brand-foreground/50 uppercase tracking-wide">
                  {t('dashboard.stats.classes')}
                </span>
              </div>
              <div className="flex flex-col items-center px-1">
                <span className="text-[14px] font-bold text-brand-foreground">
                  {stats.students}
                </span>
                <span className="text-[9px] text-brand-foreground/50 uppercase tracking-wide">
                  {t('dashboard.stats.students')}
                </span>
              </div>
              <div className="flex flex-col items-center px-1">
                <span className="text-[14px] font-bold text-brand-foreground">{stats.term}</span>
                <span className="text-[9px] text-brand-foreground/50 uppercase tracking-wide">
                  {t('dashboard.stats.term')}
                </span>
              </div>
            </div>
          )}
        </div>
      </aside>
    </TooltipProvider>
  );
}
