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
