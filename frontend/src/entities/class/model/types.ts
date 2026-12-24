/** The stage of schooling a class belongs to. */
export const CLASS_CYCLES = ['preschool', 'primary', 'lower_secondary', 'upper_secondary'] as const;
export type ClassCycle = (typeof CLASS_CYCLES)[number];

export type Class = {
  id: string;
  name: string;
  gradeLevel?: string | undefined;
  /** The branch of the upper secondary school (A, C, D, TI, G…); none before it. */
  series?: string | null;
  cycle?: ClassCycle | null;
  capacity: number;
  subSchoolId: string;
  studentsCount?: number;
  teacher?: string[];
  isActive?: boolean;
};
