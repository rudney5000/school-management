import { createSelector } from '@reduxjs/toolkit';
import type { RootState } from '@shared/store';
import type { UserRole } from '@features/auth/model/dto/RegisterDto';

export const selectRole = (state: RootState) => state.auth.role;

export const selectIsAdminOrDirector: (state: RootState) => boolean = createSelector(
  selectRole,
  (role) => role === 'admin' || role === 'director',
);

// Who may write what follows the API: a teacher records students, not teachers.
const RECORDS_STUDENTS: UserRole[] = ['admin', 'director', 'secretary', 'super_admin', 'teacher'];
const RECORDS_TEACHERS: UserRole[] = ['admin', 'director', 'secretary', 'super_admin'];

export const selectAttendancePermission: (state: RootState) => {
  canEditStudents: boolean;
  canEditTeachers: boolean;
  canView: boolean;
} = createSelector(selectRole, (role) => ({
  canEditStudents: role !== null && RECORDS_STUDENTS.includes(role),
  canEditTeachers: role !== null && RECORDS_TEACHERS.includes(role),
  canView:
    role !== null &&
    (['admin', 'director', 'secretary', 'teacher', 'student', 'parent'] as UserRole[]).includes(
      role,
    ),
}));

export const selectAccessToken = (state: RootState) => state.auth.accessToken;
export const selectUserId = (state: RootState) => state.auth.userId;
export const selectSubSchoolId = (state: RootState) => state.auth.subSchoolId;
export const selectSchoolId = (state: RootState) => state.auth.schoolId;
export const selectEmail = (state: RootState) => state.auth.email;
export const selectPhone = (state: RootState) => state.auth.phone;
export const selectUsername = (state: RootState) => state.auth.username;
