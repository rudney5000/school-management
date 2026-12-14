/** A request to open a school (backend: POST /api/school-signups). */
export interface SchoolSignupInput {
  establishmentType: 'school' | 'higher';
  schoolName: string;
  countryCode: string;
  city: string;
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

export type SchoolLevel = 'preschool' | 'primary' | 'secondary';
export type GradingChoice = 'percent' | 'french' | 'other';
