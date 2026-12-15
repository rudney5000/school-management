export type Teacher = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  address?: string | null;
  gender: 'male' | 'female';
  image?: string;
  dateOfBirth: string;
  subSchoolId: string;
  hireDate: string;
  qualification?: string | null;
  specialization?: string | null;
  isActive: boolean;
  /** Classes the teacher is in the timetable of, or teaches a course of. */
  classes?: Array<{ id: string; name: string }>;
};
