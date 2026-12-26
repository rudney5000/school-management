/**
 * Who works on the money of a school, in one place so a role is added once. The treasurer owns
 * all of it; the director and the admin keep what they had, and the secretary still takes
 * payments and writes down expenses, but never sets a fee, cancels a line or runs the payroll.
 */

/** Takes payments, follows the accounts and the cash, writes down what is spent. */
export const FINANCE_COLLECTORS = ['admin', 'director', 'secretary', 'treasurer'] as const;

/** Sets the fees, cancels a payment or an expense, runs the payroll and reads the figures. */
export const FINANCE_MANAGERS = ['admin', 'director', 'treasurer'] as const;

/** Reads what a person is paid: those who write it down. */
export const SALARY_READERS = [
  'super_admin',
  'admin',
  'director',
  'secretary',
  'treasurer',
] as const;
