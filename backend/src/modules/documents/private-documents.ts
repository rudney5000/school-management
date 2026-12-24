/**
 * Documents that carry what a person is paid. The staff who work with documents all see the list
 * of the issued ones, so these are read, issued and revoked by those who run the payroll only.
 */
const PRIVATE_TYPES: readonly string[] = ['payslip'];
const MAY_READ_PRIVATE: readonly string[] = ['super_admin', 'director', 'admin'];

export const isPrivateType = (type: string): boolean => PRIVATE_TYPES.includes(type);

export const mayReadPrivate = (role: string): boolean => MAY_READ_PRIVATE.includes(role);
