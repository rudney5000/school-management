import { redirect } from '@tanstack/react-router';
import { store } from '@/shared/store';

export function requireAuth({ params }: { params: { locale: string } }) {
  const { isAuthenticated } = store.getState().auth;
  if (!isAuthenticated) {
    throw redirect({
      to: '/$locale/login',
      params: {
        locale: params.locale,
      },
    });
  }
}

/** Where a signed-in person lands: the platform for its super-admin, else their campus. */
export const PLATFORM_HOME = '/$locale/platform/signups';

/** Only the platform's super-admin: anyone else goes back to their own campus. */
export function requireSuperAdmin({ params }: { params: { locale: string } }) {
  const { isAuthenticated, role } = store.getState().auth;
  if (!isAuthenticated) {
    throw redirect({ to: '/$locale/login', params: { locale: params.locale } });
  }
  if (role !== 'super_admin') {
    throw redirect({
      to: '/$locale/sub-schools/$subSchoolId/dashboard',
      params: {
        locale: params.locale,
        subSchoolId:
          store.getState().subSchool?.selectedSubSchoolId ??
          localStorage.getItem('subSchoolId') ??
          'select',
      },
    });
  }
}

export function requireGuest({ params }: { params: { locale: string } }) {
  const { isAuthenticated, role } = store.getState().auth;

  if (isAuthenticated && role === 'super_admin') {
    throw redirect({ to: PLATFORM_HOME, params: { locale: params.locale } });
  }

  if (isAuthenticated) {
    const subSchoolId =
      store.getState().subSchool?.selectedSubSchoolId ?? localStorage.getItem('subSchoolId');

    throw redirect({
      to: '/$locale/sub-schools/$subSchoolId/dashboard',
      params: {
        locale: params.locale,
        subSchoolId: subSchoolId ?? 'select',
      },
    });
  }
}

// export function requireRole(roles: string[]) {
//     const { isAuthenticated, role } = store.getState().auth
//     if (!isAuthenticated) {
//         throw redirect({ to: '/login' })
//     }
//     if (!role || !roles.includes(role)) {
//         throw redirect({ to: '/dashboard' })
//     }
// }
