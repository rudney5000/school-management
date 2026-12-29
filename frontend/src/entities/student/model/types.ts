export type Student = {
  id: string;
  firstName: string;
  lastName: string;
  /** Most students have none. */
  email?: string | null;
  phone?: string;
  address?: string;
  gender: 'male' | 'female';
  image?: string;
  /** A photo is kept for this student: ask for it with `useStudentPhoto`. */
  hasPhoto?: boolean;
  dateOfBirth: string;
  birthPlace?: string | null;
  /** The school's registration number; null for a student who has none yet. */
  matricule?: string | null;
  nationality?: string | null;
  /** `day`, `boarding` or `half_boarding`. */
  regime?: 'day' | 'boarding' | 'half_boarding' | null;
  /** Placed in the school by the State; null while unknown. */
  stateAssigned?: boolean | null;
  enrollmentDate: string;
  subSchoolId: string;
  parentId?: string;
  /** Class the student is currently enrolled in, null when none. */
  classId?: string | null;
  className?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
};
