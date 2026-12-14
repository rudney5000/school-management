/** A request to open a school (backend: POST /api/school-signups). */
export interface SchoolSignupInput {
  establishmentType: 'school' | 'higher';
  schoolName: string;
  countryCode: string;
  city: string;
  commune?: string;
  district: string;
  address?: string;
  phone: string;
  email?: string;
  studentCount?: number;
  levels: SchoolLevel[];
  gradingChoice?: GradingChoice;
  gradingOther?: string;
  requesterFirstName: string;
  requesterLastName: string;
  requesterRole: 'director' | 'promoter' | 'other';
  requesterPhone: string;
  requesterEmail: string;
  consent: true;
  locale: 'fr' | 'en' | 'ru' | 'ln';
  /** A trap for programs: people never see nor fill it. */
  website?: string;
}

/** A city with the communes and quarters schools added (GET /api/school-signups/places). */
export interface AddedPlace {
  name: string;
  communes: string[];
  quarters: string[];
}

export type SchoolLevel = 'preschool' | 'primary' | 'secondary';
export type GradingChoice = 'percent' | 'french' | 'other';

export type SignupStatus = 'pending' | 'accepted' | 'rejected';

/** A request as the platform sees it (backend: GET /api/school-signups). */
export interface SignupRequest {
  id: string;
  reference: string;
  status: SignupStatus;
  establishmentType: 'school' | 'higher';
  schoolName: string;
  countryCode: string;
  city: string;
  commune: string | null;
  district: string;
  address: string | null;
  phone: string;
  email: string | null;
  studentCount: number | null;
  levels: SchoolLevel[];
  gradingChoice: GradingChoice | null;
  gradingOther: string | null;
  requesterFirstName: string;
  requesterLastName: string;
  requesterRole: 'director' | 'promoter' | 'other';
  requesterPhone: string;
  requesterEmail: string;
  locale: string;
  createdAt: string;
  decidedAt: string | null;
  rejectionReason: string | null;
  schoolId: string | null;
  subSchoolId: string | null;
}

/** What to check before accepting (GET /api/school-signups/:id). */
export interface SignupChecks {
  similarSchools: { id: string; name: string; code: string }[];
  similarRequests: { id: string; reference: string; status: SignupStatus }[];
  emailInUse: boolean;
  phoneInUse: boolean;
}

export type SignupDetail = SignupRequest & { checks: SignupChecks };

/** What the platform corrects or completes when accepting (POST …/accept). */
export interface AcceptSignupInput {
  department?: string;
  city?: string;
  commune?: string;
  district?: string;
  countryName?: string;
  countryCode?: string;
  grading?: 'percent' | 'french';
}

/** The one-time code that opens the director's account: shown once, never kept. */
export interface AccessCode {
  identifier: string;
  code: string;
  expiresAt: string;
}

export type AcceptedSignup = AccessCode & { schoolId: string; subSchoolId: string };
