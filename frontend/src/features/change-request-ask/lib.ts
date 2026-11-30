import type { ChangeValues, CreateChangeRequestDto } from '@entities/change-request';

/** Fields that must hold a figure; a grade's score alone may be left empty. */
const FIGURES = new Set(['score', 'maxScore', 'coefficient']);

/** The record's values as the form edits them. */
export const toForm = (values: ChangeValues): Record<string, string> =>
  Object.fromEntries(
    Object.entries(values).map(([field, value]) => [
      field,
      value === null ? '' : FIGURES.has(field) ? String(Number(value)) : value,
    ]),
  );

/**
 * What the form asks to change, and only that. Null when a figure that cannot be
 * empty is, so the request is not sent half filled.
 */
export function changedFields(
  initial: Record<string, string>,
  edited: Record<string, string>,
): CreateChangeRequestDto['changes'] | null {
  const changes: CreateChangeRequestDto['changes'] = {};
  for (const [field, value] of Object.entries(edited)) {
    if (value === initial[field]) continue;
    if (value === '') {
      if (field === 'maxScore' || field === 'coefficient') return null;
      changes[field] = null;
    } else {
      changes[field] = FIGURES.has(field) ? Number(value) : value;
    }
  }
  return changes;
}
