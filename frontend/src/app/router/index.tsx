import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  redirect,
  RouterProvider,
} from '@tanstack/react-router';
import { queryClient } from '@shared/api/query-client';
import { HomeLayout } from '@app/router/layouts/HomeLayout';
import { HomePage } from '@/pages/home/HomePage';
import { NotFoundPage } from '@/pages/404/NotFoundPage';
import { FAQPage } from '@/pages/faq/FAQPage';
import { FeaturesPage } from '@/pages/features/FeaturesPage';
import { UsersPage } from '@/pages/users/UsersPage';
import { AuthLayout } from '@app/router/layouts/AuthLayout';
import { requireGuest, requireSuperAdmin } from '@app/router/guards';
import { PlatformLayout } from '@app/router/layouts/PlatformLayout';
import { LoginPage } from '@/pages/login/LoginPage';
import i18n from '@app/i18n/i18n';
import { DashboardLayout } from '@app/router/layouts/DashboardLayout';
import { DEFAULT_LOCALE, SUPPORT_LOCALES } from '@shared/config/i18n/locale-config';

type RouterContext = {
  isAuthenticated: () => boolean;
  userRole: () => string | null;
};

function LocaleOutlet() {
  return <Outlet />;
}

const rootRoute = createRootRoute({
  component: LocaleOutlet,
  notFoundComponent: NotFoundPage,
});

const indexRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({
      to: '/$locale',
      params: { locale: DEFAULT_LOCALE },
    });
  },
});

const localeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/$locale',
  beforeLoad: async ({ params }) => {
    const locale = params.locale as string;

    if (!SUPPORT_LOCALES.includes(locale as never)) {
      throw redirect({
        to: '/$locale',
        params: {
          locale: SUPPORT_LOCALES[0],
        },
      });
    }

    await i18n.changeLanguage(locale);
  },
  component: LocaleOutlet,
});

// Opened from the QR code printed on issued documents: public, outside /$locale.
const verifyCardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'verify/card/$cardId',
  component: lazyRouteComponent(() => import('@/pages/verify/VerifyCardPage')),
});

const verifyDocumentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'verify/$documentId',
  component: lazyRouteComponent(() => import('@/pages/verify/VerifyDocumentPage')),
});

const homeLayoutRoute = createRoute({
  getParentRoute: () => localeRoute,
  id: 'home-layout',
  component: HomeLayout,
});

const authLayoutRoute = createRoute({
  getParentRoute: () => localeRoute,
  id: 'auth-layout',
  component: AuthLayout,
  beforeLoad: requireGuest,
});

const dashboardLayoutRoute = createRoute({
  getParentRoute: () => localeRoute,
  id: 'dashboard',
  component: DashboardLayout,
  beforeLoad: ({ context, params }) => {
    const ctx = context as RouterContext;

    if (!ctx.isAuthenticated()) {
      throw redirect({
        to: '/$locale/login',
        params: { locale: params.locale },
      });
    }
  },
  notFoundComponent: NotFoundPage,
});

const platformLayoutRoute = createRoute({
  getParentRoute: () => localeRoute,
  path: 'platform',
  component: PlatformLayout,
  beforeLoad: requireSuperAdmin,
  notFoundComponent: NotFoundPage,
});

const platformSignupsRoute = createRoute({
  getParentRoute: () => platformLayoutRoute,
  path: 'signups',
  component: lazyRouteComponent(() => import('@/pages/platform/PlatformSignupsPage')),
});

const platformCurrenciesRoute = createRoute({
  getParentRoute: () => platformLayoutRoute,
  path: 'currencies',
  component: lazyRouteComponent(() => import('@/pages/platform/PlatformCurrenciesPage')),
});

const homeRoute = createRoute({
  getParentRoute: () => homeLayoutRoute,
  path: '/',
  component: HomePage,
});

const faqRoute = createRoute({
  getParentRoute: () => homeLayoutRoute,
  path: 'faq',
  component: FAQPage,
});

const featuresRoute = createRoute({
  getParentRoute: () => homeLayoutRoute,
  path: 'features',
  component: FeaturesPage,
});

const usersRoute = createRoute({
  getParentRoute: () => homeLayoutRoute,
  path: 'users',
  component: UsersPage,
});

const registerSchoolRoute = createRoute({
  getParentRoute: () => homeLayoutRoute,
  path: 'register-school',
  component: lazyRouteComponent(() => import('@/pages/register-school/RegisterSchoolPage')),
});

const resetPasswordRoute = createRoute({
  getParentRoute: () => authLayoutRoute,
  path: 'reset-password',
  component: lazyRouteComponent(() => import('@/pages/reset-password/ResetPasswordPage')),
});

const loginRoute = createRoute({
  getParentRoute: () => authLayoutRoute,
  path: 'login',
  component: LoginPage,
});

/** The campus the administrator was last working in, to know when it changes. */
let workedCampus: string | null = null;

export const subSchoolRoute = createRoute({
  getParentRoute: () => dashboardLayoutRoute,
  path: 'sub-schools/$subSchoolId',
  // What was read in one campus is not what the next one holds: many reads are kept under a key
  // that does not name the campus, so a change of campus starts from an empty cache.
  beforeLoad: ({ params }) => {
    if (localStorage.getItem('role') === 'admin') {
      if (workedCampus !== null && workedCampus !== params.subSchoolId) queryClient.clear();
      workedCampus = params.subSchoolId;
    }
  },
  component: LocaleOutlet,
});

const dashboardRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'dashboard',
  component: lazyRouteComponent(() =>
    import('@/pages/dashboard').then((m) => ({ default: m.DashboardPage })),
  ),
});

const studentRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'students',
  component: lazyRouteComponent(() => import('@/pages/student/StudentsPage')),
});

const studentDetailRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'students/$studentId',
  component: lazyRouteComponent(() => import('@/pages/student/StudentDetailsPage')),
});

const teacherDetailRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'teachers/$teacherId',
  component: LocaleOutlet,
});

const parentDetailRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'parents/$parentId',
  component: LocaleOutlet,
});

const teachersRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'teachers',
  component: lazyRouteComponent(() => import('@/pages/teacher/TeachersPage')),
});

const parentsRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'parents',
  component: lazyRouteComponent(() => import('@/pages/parent/ParentsPage')),
});

const classesRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'classes',
  component: lazyRouteComponent(() => import('@/pages/class/ClassPage')),
});

const coursesRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'courses',
  component: lazyRouteComponent(() => import('@/pages/courses/CoursesPage')),
});

const scheduleRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'schedules',
  component: lazyRouteComponent(() => import('@/pages/schedule/SchedulePage')),
});

const eventsRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'events',
  component: lazyRouteComponent(() => import('@/pages/event/EventPage')),
});

const attendancesRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'attendances',
  component: lazyRouteComponent(() => import('@/pages/attendances/AttendancesPage')),
});

const assessmentsRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'assessments',
  component: lazyRouteComponent(() =>
    import('@/pages/exams/AssessmentsPage').then((m) => ({ default: m.AssessmentsPage })),
  ),
});

const chatRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'messages',
  component: lazyRouteComponent(() =>
    import('@/pages/chat/ChatRoutePage').then((m) => ({ default: m.ChatRoutePage })),
  ),
});

const reportsRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'reports',
  component: lazyRouteComponent(() =>
    import('@/pages/reports').then((m) => ({ default: m.ReportsPage })),
  ),
});

const curriculaRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'curricula',
  component: lazyRouteComponent(() => import('@/pages/curricula/CurriculaPage')),
});

const changeRequestsRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'change-requests',
  component: lazyRouteComponent(() => import('@/pages/change-requests/ChangeRequestsPage')),
});

const dataHistoryRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'history',
  component: lazyRouteComponent(() => import('@/pages/data-history/DataHistoryPage')),
});

const settingsRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'settings',
  component: lazyRouteComponent(() => import('@/pages/settings/SettingsPage')),
});

const schoolsRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'schools',
  component: lazyRouteComponent(() => import('@/pages/schools/SchoolsPage')),
});

const documentsRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'documents',
  component: lazyRouteComponent(() => import('@/pages/documents/DocumentsPage')),
});

const myDocumentsRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'my-documents',
  component: lazyRouteComponent(() => import('@/pages/documents/MyDocumentsPage')),
});

const studentCardsRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'cards',
  component: lazyRouteComponent(() => import('@/pages/cards/StudentCardsPage')),
});

const myFeesRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'my-fees',
  component: lazyRouteComponent(() => import('@/pages/my-fees/MyFeesPage')),
});

const feesRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'fees',
  component: lazyRouteComponent(() => import('@/pages/fees/FeesPage')),
});

const cashRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'cash',
  component: lazyRouteComponent(() => import('@/pages/cash/CashPage')),
});

const groupRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'group',
  component: lazyRouteComponent(() => import('@/pages/group/GroupPage')),
});

const announcementsRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'announcements',
  component: lazyRouteComponent(() => import('@/pages/announcements/AnnouncementsPage')),
});

const payrollRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'payroll',
  component: lazyRouteComponent(() => import('@/pages/payroll/PayrollPage')),
});

const staffAccountsRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'staff-accounts',
  component: lazyRouteComponent(() => import('@/pages/staff-accounts/StaffAccountsPage')),
});

const statisticsRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'statistics',
  component: lazyRouteComponent(() => import('@/pages/statistics/StatisticsPage')),
});

const promotionsRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'promotions',
  component: lazyRouteComponent(() => import('@/pages/promotions/PromotionsPage')),
});

const documentTemplatesRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'documents/templates',
  component: lazyRouteComponent(() => import('@/pages/document-templates/DocumentTemplatesPage')),
});

const documentTemplateRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'documents/templates/$templateId',
  component: lazyRouteComponent(() => import('@/pages/document-templates/TemplateDetailPage')),
});

const documentTemplateEditorRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'documents/templates/$templateId/edit',
  component: lazyRouteComponent(() => import('@/pages/document-templates/TemplateEditorPage')),
});

const issueDocumentRoute = createRoute({
  getParentRoute: () => subSchoolRoute,
  path: 'documents/new/$templateId',
  validateSearch: (search: Record<string, unknown>): { requestId?: string } =>
    typeof search.requestId === 'string' ? { requestId: search.requestId } : {},
  component: lazyRouteComponent(() => import('@/pages/documents/IssueDocumentPage')),
});

const routeTree = rootRoute.addChildren([
  indexRedirectRoute,
  verifyCardRoute,
  verifyDocumentRoute,
  localeRoute.addChildren([
    homeLayoutRoute.addChildren([
      homeRoute,
      featuresRoute,
      usersRoute,
      faqRoute,
      registerSchoolRoute,
    ]),
    authLayoutRoute.addChildren([loginRoute, resetPasswordRoute]),
    platformLayoutRoute.addChildren([platformSignupsRoute, platformCurrenciesRoute]),
    dashboardLayoutRoute.addChildren([
      subSchoolRoute.addChildren([
        dashboardRoute,
        schoolsRoute,
        studentRoute,
        studentDetailRoute,
        teachersRoute,
        parentsRoute,
        classesRoute,
        coursesRoute,
        curriculaRoute,
        settingsRoute,
        changeRequestsRoute,
        dataHistoryRoute,
        teacherDetailRoute,
        parentDetailRoute,
        scheduleRoute,
        eventsRoute,
        attendancesRoute,
        assessmentsRoute,
        chatRoute,
        reportsRoute,
        documentsRoute,
        myDocumentsRoute,
        feesRoute,
        cashRoute,
        announcementsRoute,
        groupRoute,
        payrollRoute,
        staffAccountsRoute,
        statisticsRoute,
        promotionsRoute,
        myFeesRoute,
        studentCardsRoute,
        documentTemplatesRoute,
        documentTemplateRoute,
        documentTemplateEditorRoute,
        issueDocumentRoute,
      ]),
    ]),
  ]),
]);

export const router = createRouter({
  routeTree,
  context: {
    isAuthenticated: () => !!localStorage.getItem('accessToken'),
    userRole: () => localStorage.getItem('role'),
  },
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

export const AppRouter = () => <RouterProvider router={router} />;
