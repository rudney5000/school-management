import { useTranslation } from '@shared/lib';
import type {
  ChangeSubject,
  ChangeTargetName,
  ChangeValue,
} from '@entities/change-request/model/types';

const NUMERIC = new Set(['score', 'maxScore', 'coefficient']);

/** How a request's record, fields and values read, in the user's language. */
export function useChangeWording() {
  const { t, locale } = useTranslation();

  const day = (iso: string) =>
    // A plain day, not an instant: no time zone may move it.
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
      new Date(`${iso}T00:00:00Z`),
    );

  return {
    field: (name: string) => t(`changeRequests.field.${name}`),
    value: (field: string, value: ChangeValue) => {
      if (value === null || value === '') return '—';
      if (field === 'status') return t(`changeRequests.attendance.${value}`);
      return NUMERIC.has(field) ? Number(value).toLocaleString(locale) : value;
    },
    subject: (tableName: ChangeTargetName, subject: ChangeSubject) =>
      [
        t(`changeRequests.type.${tableName}`),
        subject.courseName,
        subject.gradeType && t(`changeRequests.gradeType.${subject.gradeType}`),
        subject.periodName,
        subject.date && day(subject.date),
      ]
        .filter(Boolean)
        .join(' · '),
  };
}
