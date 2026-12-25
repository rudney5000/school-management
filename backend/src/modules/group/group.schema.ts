import {
  enrollmentExportQuerySchema,
  enrollmentQuerySchema,
} from '@/modules/statistics/statistics.schema';

/** The overview is read over a school year, as the statistics of one campus are. */
export const groupOverviewQuerySchema = enrollmentQuerySchema;

/** The same, as a spreadsheet headed in the language asked for. */
export const groupExportQuerySchema = enrollmentExportQuerySchema;
