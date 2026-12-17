import { createSlice, type PayloadAction, type Slice } from '@reduxjs/toolkit';
import type { AttendanceStatus } from '@entities/attendances';

type AttendanceTab = 'students' | 'teachers' | 'staff';

export type PendingChange = {
  /** Which record it becomes once saved. */
  kind: 'student' | 'teacher';
  personId: string;
  date: string;
  status: AttendanceStatus;
  courseId?: string;
};

type AttendanceFilters = {
  from: string | null;
  to: string | null;
  status: AttendanceStatus | null;
  page: number;
  limit: number;
};

type AttendanceState = {
  activeTab: AttendanceTab;
  selectedStudentAttendanceId: string | null;
  selectedTeacherAttendanceId: string | null;
  filters: AttendanceFilters;
  pendingChanges: PendingChange[];
  editingDate: string | null;
};

const initialState: AttendanceState = {
  activeTab: 'students',
  selectedStudentAttendanceId: null,
  selectedTeacherAttendanceId: null,
  filters: {
    from: null,
    to: null,
    status: null,
    page: 1,
    limit: 20,
  },
  pendingChanges: [],
  editingDate: null,
};

export const attendanceSlice: Slice<AttendanceState> = createSlice({
  name: 'attendance',
  initialState,
  reducers: {
    setActiveTab: (state, action: PayloadAction<AttendanceTab>) => {
      state.activeTab = action.payload;
      state.selectedStudentAttendanceId = null;
      state.selectedTeacherAttendanceId = null;
    },

    setSelectedStudentAttendanceId: (state, action: PayloadAction<string | null>) => {
      state.selectedStudentAttendanceId = action.payload;
    },

    setSelectedTeacherAttendanceId: (state, action: PayloadAction<string | null>) => {
      state.selectedTeacherAttendanceId = action.payload;
    },

    setFilters: (state, action: PayloadAction<Partial<AttendanceFilters>>) => {
      state.filters = { ...state.filters, ...action.payload };
    },

    resetFilters: (state) => {
      state.filters = initialState.filters;
    },
    markPendingAttendance: (state, action: PayloadAction<PendingChange>) => {
      const { personId, date, courseId } = action.payload;
      const idx = state.pendingChanges.findIndex(
        (c) => c.personId === personId && c.date === date && c.courseId === courseId,
      );
      if (idx !== -1) {
        state.pendingChanges[idx] = action.payload;
      } else {
        state.pendingChanges.push(action.payload);
      }
    },

    clearPendingChanges: (state) => {
      state.pendingChanges = [];
    },
    setEditingDate: (state, action: PayloadAction<string | null>) => {
      state.editingDate = action.payload;
    },
    /** Gives up the unsaved cells of one day. */
    discardPendingDate: (state, action: PayloadAction<Pick<PendingChange, 'kind' | 'date'>>) => {
      const { kind, date } = action.payload;
      state.pendingChanges = state.pendingChanges.filter((c) => c.kind !== kind || c.date !== date);
    },
    /** Drops what has been saved; a cell changed again meanwhile stays unsaved. */
    forgetSavedChanges: (state, action: PayloadAction<PendingChange[]>) => {
      state.pendingChanges = state.pendingChanges.filter(
        (c) =>
          !action.payload.some(
            (saved) =>
              saved.kind === c.kind &&
              saved.personId === c.personId &&
              saved.date === c.date &&
              saved.status === c.status,
          ),
      );
    },
  },
});

export const {
  setActiveTab,
  setSelectedStudentAttendanceId,
  setSelectedTeacherAttendanceId,
  setFilters,
  resetFilters,
  markPendingAttendance,
  clearPendingChanges,
  discardPendingDate,
  forgetSavedChanges,
  setEditingDate,
} = attendanceSlice.actions;
