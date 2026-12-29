import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { allowedOrigins } from '@/config/cors';
import { env } from '@/config/env';
import { studentsRouter } from '@/modules/students/students.router';
import { countriesRouter } from '@/modules/countries/countries.router';
import { currenciesRouter } from '@/modules/currencies/currencies.router';
import { departmentsRouter } from '@/modules/departments/departments.router';
import { citiesRouter } from '@/modules/cities/cities.router';
import { districtsRouter } from '@/modules/districts/districts.router';
import { errorHandler } from '@/middleware/error-handler';
import { authRouter } from '@/modules/auth/auth.router';
import { teachersRouter } from '@/modules/teachers/teachers.router';
import { coursesRouter } from '@/modules/courses/courses.router';
import { classesRouter } from '@/modules/classes/classes.router';
import { schedulesRouter } from '@/modules/schedules/schedules.router';
import { workersRouter } from '@/modules/workers/workers.router';
import { staffAccountsRouter } from '@/modules/staff-accounts/staff-accounts.router';
import { schoolsRouter } from '@/modules/schools/schools.router';
import { enrollmentsRouter } from '@/modules/enrollments/enrollments.router';
import { parentsRouter } from '@/modules/parents/parents.router';
import { paymentsRouter } from '@/modules/payments/payments.router';
import { subSchoolsRouter } from '@/modules/sub-schools/sub-schools.router';
import { eventsRouter } from '@/modules/events/events.router';
import {
  attendanceSummaryRouter,
  studentAttendanceRouter,
  teacherAttendanceRouter,
} from '@/modules/attendances/attendances.router';
import { examsRouter } from '@/modules/exams/exams.router';
import { academicPeriodsRouter } from '@/modules/academic-periods/academic-periods.router';
import { gradesRouter } from '@/modules/grades/grades.router';
import { chatRouter } from '@/modules/chat/chat.router';
import { attachmentsRouter } from '@/modules/attachments/attachments.router';
import { videoCallsRouter } from '@/modules/videoCalls/videoCalls.router';
import { liveSessionsRouter } from '@/modules/liveSessions/liveSessions.router';
import { reportsRouter } from '@/modules/reports/reports.router';
import { documentsRouter } from '@/modules/documents/documents.router';
import { gradingRouter } from '@/modules/grading/grading.router';
import { documentRequestsRouter } from '@/modules/document-requests/document-requests.router';
import { notificationsRouter } from '@/modules/notifications/notifications.router';
import { curriculaRouter } from '@/modules/curricula/curricula.router';
import { storageRouter } from '@/modules/storage/storage.router';
import { capabilitiesRouter } from '@/modules/capabilities/capabilities.router';
import { schoolServersRouter } from '@/modules/school-servers/school-servers.router';
import { syncRouter } from '@/modules/sync/sync.router';
import { dataHistoryRouter } from '@/modules/data-history/data-history.router';
import { changeRequestsRouter } from '@/modules/change-requests/change-requests.router';
import { cloudOnly } from '@/middleware/cloud-only';
import { announcementsRouter } from '@/modules/announcements/announcements.router';
import { cashRouter } from '@/modules/cash/cash.router';
import { groupRouter } from '@/modules/group/group.router';
import { payrollRouter } from '@/modules/payroll/payroll.router';
import { feesRouter } from '@/modules/fees/fees.router';
import { statisticsRouter } from '@/modules/statistics/statistics.router';
import { promotionsRouter } from '@/modules/promotions/promotions.router';
import { cardsRouter } from '@/modules/cards/cards.router';
import { councilRouter } from '@/modules/council/council.router';
import { backupsRouter } from '@/modules/backups/backups.router';
import { schoolSignupsRouter } from '@/modules/school-signups/school-signups.router';

export function createApp(): express.Application {
  const app = express();

  app.use(helmet());
  app.use(compression());
  app.use(cors({ origin: allowedOrigins }));
  // A school server's sync batch can hold up to 500 rows (ADR-012): more than
  // the default 100 kB. Parsed here first; the general parser then skips it.
  app.use('/api/school-servers/sync', express.json({ limit: '5mb' }));
  // The files a school's server sends (documents' PDFs, attachments) are the body itself.
  app.use('/api/school-servers/files', express.raw({ type: () => true, limit: '25mb' }));
  // A school's list of students: a thousand rows is more than the default limit.
  app.use('/api/students/import', express.json({ limit: '2mb' }));
  app.use(express.json());

  if (env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', env: env.NODE_ENV });
  });

  app.use('/api/capabilities', capabilitiesRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/students', studentsRouter);
  app.use('/api/countries', countriesRouter);
  app.use('/api/currencies', currenciesRouter);
  app.use('/api/departments', departmentsRouter);
  app.use('/api/cities', citiesRouter);
  app.use('/api/districts', districtsRouter);
  app.use('/api/teachers', teachersRouter);
  app.use('/api/schools', schoolsRouter);
  app.use('/api/courses', coursesRouter);
  app.use('/api/classes', classesRouter);
  app.use('/api/schedules', schedulesRouter);
  app.use('/api/workers', workersRouter);
  app.use('/api/staff-accounts', staffAccountsRouter);
  app.use('/api/enrollments', enrollmentsRouter);
  app.use('/api/parents', parentsRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/sub-schools', subSchoolsRouter);
  app.use('/api/events', eventsRouter);
  app.use('/api/attendances/summary', attendanceSummaryRouter);
  app.use('/api/attendances/students', studentAttendanceRouter);
  app.use('/api/attendances/teachers', teacherAttendanceRouter);
  app.use('/api/exams', examsRouter);
  app.use('/api/academic-periods', academicPeriodsRouter);
  app.use('/api/grades', gradesRouter);
  app.use('/api/chats', cloudOnly, chatRouter);
  app.use('/api/fees', cloudOnly, feesRouter);
  app.use('/api/announcements', cloudOnly, announcementsRouter);
  app.use('/api/cash', cloudOnly, cashRouter);
  app.use('/api/group', cloudOnly, groupRouter);
  app.use('/api/payroll', cloudOnly, payrollRouter);
  app.use('/api/statistics', statisticsRouter);
  app.use('/api/promotions', promotionsRouter);
  app.use('/api/cards', cloudOnly, cardsRouter);
  app.use('/api/council', cloudOnly, councilRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/attachments', attachmentsRouter);
  app.use('/api/video-calls', cloudOnly, videoCallsRouter);
  app.use('/api/live-sessions', cloudOnly, liveSessionsRouter);
  app.use('/api/documents', documentsRouter);
  app.use('/api/grading', gradingRouter);
  app.use('/api/document-requests', documentRequestsRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/curricula', curriculaRouter);
  app.use('/api/school-servers', schoolServersRouter);
  app.use('/api/sync', syncRouter);
  app.use('/api/backups', backupsRouter);
  app.use('/api/school-signups', cloudOnly, schoolSignupsRouter);
  app.use('/api/change-requests', changeRequestsRouter);
  app.use('/api/data-history', dataHistoryRouter);
  // Files on a school's local server go through the API (ADR-010 D8).
  if (env.STORAGE_DRIVER === 'disk') app.use('/api/storage', storageRouter);

  app.use(errorHandler);

  return app;
}
