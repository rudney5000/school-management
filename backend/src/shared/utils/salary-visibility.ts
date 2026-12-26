import { SALARY_READERS } from './finance-roles';

/** Who may read what a person is paid: those who write it down, and nobody else. */
const MAY_SEE_SALARY: readonly string[] = SALARY_READERS;

/** The record as the role may read it: without the salary unless the role writes it down. */
export function salaryFor<T extends object>(role: string | undefined, record: T): T {
  if (role && MAY_SEE_SALARY.includes(role)) return record;
  const copy = { ...record };
  delete (copy as { salary?: unknown }).salary;
  return copy;
}
