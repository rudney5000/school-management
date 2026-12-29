/** The roles a director hands to a member of the staff from the accounts screen. */
export type StaffRole = 'secretary' | 'treasurer' | 'worker';
export const STAFF_ROLES: StaffRole[] = ['secretary', 'treasurer', 'worker'];

export interface StaffAccount {
  userId: string;
  role: string;
  /** The roles handed out here can be changed or turned off; the school's own cannot. */
  managed: boolean;
  isActive: boolean;
  email: string | null;
  phone: string | null;
  username: string | null;
  lastLoginAt: string | null;
}

/** A member of the staff, with their account if they have one. */
export interface StaffMember {
  workerId: string;
  firstName: string;
  lastName: string;
  jobTitle: string | null;
  email: string;
  phone: string | null;
  account: StaffAccount | null;
}

export interface CreateStaffAccountDto {
  workerId: string;
  role: StaffRole;
  /** What the person signs in with; the email of their staff record when left out. */
  identifier?: { type: 'email' | 'phone' | 'username'; value: string };
}

/** The one-time code to hand over in person: the person chooses their password with it. */
export interface HandoverCode {
  code: string;
  expiresAt: string;
}
